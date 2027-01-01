//! Reads and replaces text files so that a failure at any moment leaves either
//! the complete old file or the complete new one. Knows nothing about what the
//! text means.

use std::ffi::OsString;
use std::fs::{self, File, OpenOptions};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use sha2::{Digest, Sha256};
use tempfile::NamedTempFile;

#[derive(Debug, PartialEq, Serialize)]
pub struct TextFile {
    pub content: String,
    pub hash: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FailureReason {
    NoPermission,
    DiskFull,
    Locked,
    Unavailable,
}

/// Why a file cannot be read.
#[derive(Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum ReadFailure {
    Failed(FailureReason),
    Content(ContentProblem),
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ContentProblem {
    /// The bytes are not UTF-8.
    NotText,
}

impl From<FailureReason> for ReadFailure {
    fn from(reason: FailureReason) -> Self {
        Self::Failed(reason)
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum WriteResult {
    Saved {
        hash: String,
    },
    /// The file is not the one that the caller expected.
    #[serde(rename_all = "camelCase")]
    Conflict {
        /// `None` when there is no file at this path.
        actual_hash: Option<String>,
    },
    Failed {
        reason: FailureReason,
    },
}

/// A path and what is there now.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    pub path: String,
    /// `None` when there is no file, or when it cannot be read.
    pub hash: Option<String>,
}

/// Gives nothing for a path that cannot be sent as text: a lossy copy would
/// be another file.
pub fn look_at(path: &Path) -> Option<Place> {
    Some(Place {
        path: path.to_str()?.to_owned(),
        hash: hash_of_file(&real_path(path)).ok().flatten(),
    })
}

/// Long enough for a slow drive that works.
const LOOKUP_LIMIT: Duration = Duration::from_secs(2);

/// Whether two paths are one file, however they are written. A drive that has
/// stopped answering must not hold up a save to another one, so after a while
/// only the paths themselves are compared.
pub fn is_same_file(path: &Path, other: &Path) -> bool {
    let (paths, others) = (path.to_path_buf(), other.to_path_buf());
    path == other
        || within(LOOKUP_LIMIT, move || are_one_file(&paths, &others))
            .unwrap_or_else(|| folded(path) == folded(other))
}

/// Gives nothing when the answer takes too long. The question then goes on
/// without anybody waiting for it.
fn within<T: Send + 'static>(
    limit: Duration,
    question: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || sender.send(question()));
    receiver.recv_timeout(limit).ok()
}

fn are_one_file(path: &Path, other: &Path) -> bool {
    let (real, real_other) = (real_path(path), real_path(other));
    // Also answers for a file that is gone, or that another program is just
    // replacing.
    folded(&real) == folded(&real_other)
        // One network folder can have several names. Some drives give all files
        // the same number, so the name must fit too.
        || (real.file_name().map(Path::new).map(folded)
            == real_other.file_name().map(Path::new).map(folded)
            && same_file::is_same_file(path, other).unwrap_or(false))
}

/// A path in the form in which Windows and macOS compare names, unless somebody
/// changed that for a folder or disk.
fn folded(path: &Path) -> OsString {
    let Some(text) = path.to_str() else {
        return path.into();
    };
    #[cfg(target_os = "macos")]
    let text = &unicode_normalization::UnicodeNormalization::nfc(text).collect::<String>();
    if cfg!(any(windows, target_os = "macos")) {
        text.to_lowercase().into()
    } else {
        text.into()
    }
}

/// The moments of a write at which a test can interfere.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Step {
    Compare,
    CreateTemporary,
    Write,
    Flush,
    CompareAgain,
    Rename,
}

pub fn read(path: &Path) -> Result<TextFile, ReadFailure> {
    let bytes = fs::read(real_path(path)).map_err(|error| reason(&error))?;
    let hash = hash(&bytes);
    let content =
        String::from_utf8(bytes).map_err(|_| ReadFailure::Content(ContentProblem::NotText))?;
    Ok(TextFile { content, hash })
}

/// Replaces the file only if it still has the expected hash. `None` expects
/// that there is no file yet.
pub fn write(path: &Path, content: &str, expected_hash: Option<&str>) -> WriteResult {
    write_in_steps(path, content, expected_hash, |_| Ok(()))
}

fn write_in_steps(
    path: &Path,
    content: &str,
    expected_hash: Option<&str>,
    before: impl FnMut(Step) -> io::Result<()>,
) -> WriteResult {
    try_write(path, content, expected_hash, before).unwrap_or_else(|error| WriteResult::Failed {
        reason: reason(&error),
    })
}

fn try_write(
    path: &Path,
    content: &str,
    expected_hash: Option<&str>,
    mut before: impl FnMut(Step) -> io::Result<()>,
) -> io::Result<WriteResult> {
    let path = &real_path(path);

    before(Step::Compare)?;
    if let Some(conflict) = find_conflict(path, expected_hash)? {
        return Ok(conflict);
    }
    if expected_hash.is_some() {
        // Renaming needs no permission for the file that it replaces, so a
        // read-only file would be replaced too. Opening it changes nothing.
        OpenOptions::new().write(true).open(path)?;
    }

    before(Step::CreateTemporary)?;
    // Deletes the file when it is dropped, so also after every failure below.
    let mut temporary = create_temporary(path)?;
    before(Step::Write)?;
    temporary.write_all(content.as_bytes())?;
    before(Step::Flush)?;
    flush(temporary.as_file())?;

    // Flushing can take a while on a slow disk.
    before(Step::CompareAgain)?;
    if let Some(conflict) = find_conflict(path, expected_hash)? {
        return Ok(conflict);
    }
    before(Step::Rename)?;
    if expected_hash.is_some() {
        replace(temporary, path)?;
    } else if let Err(error) = create(temporary, path) {
        // Another program was faster.
        return match (error.kind(), hash_of_file(path)?) {
            (ErrorKind::AlreadyExists, actual_hash @ Some(_)) => {
                Ok(WriteResult::Conflict { actual_hash })
            }
            _ => Err(error),
        };
    }
    flush_folder(path);

    Ok(WriteResult::Saved {
        hash: hash(content.as_bytes()),
    })
}

/// The path as the system stores it. Renaming onto a link would replace the
/// link instead of its file, and Windows needs this form for long paths.
fn real_path(path: &Path) -> PathBuf {
    let new_file_in_real_folder = || {
        let folder = fs::canonicalize(path.parent()?).ok()?;
        Some(folder.join(path.file_name()?))
    };
    fs::canonicalize(path)
        .ok()
        .or_else(new_file_in_real_folder)
        // Some virtual drives do not support the question.
        .unwrap_or_else(|| path.to_path_buf())
}

fn find_conflict(path: &Path, expected_hash: Option<&str>) -> io::Result<Option<WriteResult>> {
    let actual_hash = hash_of_file(path)?;
    Ok((actual_hash.as_deref() != expected_hash).then_some(WriteResult::Conflict { actual_hash }))
}

fn hash_of_file(path: &Path) -> io::Result<Option<String>> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(hash(&bytes))),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn hash(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// Creates an empty file beside the target, because a rename is only atomic
/// within one file system.
fn create_temporary(path: &Path) -> io::Result<NamedTempFile> {
    let folder = path.parent().ok_or(ErrorKind::InvalidInput)?;
    let mut builder = tempfile::Builder::new();
    builder.prefix(".cinemint-").suffix(".tmp");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        // What the system gives a new file. The default is private.
        builder.permissions(fs::Permissions::from_mode(0o666));
    }
    let temporary = builder.tempfile_in(folder)?;
    #[cfg(unix)]
    if let Ok(replaced) = fs::metadata(path) {
        // Some file systems have no permissions to copy.
        let _ = temporary.as_file().set_permissions(replaced.permissions());
    }
    Ok(temporary)
}

fn flush(file: &File) -> io::Result<()> {
    let flushed = file.sync_all();
    #[cfg(target_os = "macos")]
    let flushed = flushed.or_else(|error| {
        if full_flush_is_missing(&error) {
            rustix::fs::fsync(file).map_err(io::Error::from)
        } else {
            Err(error)
        }
    });
    flushed
}

/// macOS asks the drive itself to flush, which network drives may not support.
/// Any other error is real, and the system may report it only once.
#[cfg(target_os = "macos")]
fn full_flush_is_missing(error: &io::Error) -> bool {
    use rustix::io::Errno;
    matches!(
        Errno::from_io_error(error),
        Some(Errno::NOTSUP | Errno::OPNOTSUPP | Errno::NOTTY | Errno::INVAL)
    )
}

/// Makes the rename itself survive a power cut. The file is already complete,
/// so a failure here is not a failed save.
fn flush_folder(path: &Path) {
    #[cfg(unix)]
    if let Some(folder) = path.parent().and_then(|folder| File::open(folder).ok()) {
        let _ = flush(&folder);
    }
    // Windows has no such call for a folder.
    #[cfg(not(unix))]
    let _ = path;
}

fn replace(temporary: NamedTempFile, path: &Path) -> io::Result<()> {
    temporary.persist(path).map_err(|failure| {
        // Opening the file for writing was allowed a moment ago, so another
        // program is holding it. Windows reports that as "access denied".
        if cfg!(windows) && failure.error.kind() == ErrorKind::PermissionDenied {
            ErrorKind::ResourceBusy.into()
        } else {
            failure.error
        }
    })?;
    Ok(())
}

/// Never replaces a file, where the file system can promise that.
fn create(temporary: NamedTempFile, path: &Path) -> io::Result<()> {
    match temporary.persist_noclobber(path) {
        // Such as a USB stick on macOS. The path was free a moment ago.
        Err(failure) if failure.error.kind() == ErrorKind::Unsupported => {
            failure.file.persist(path)?;
        }
        result => {
            result?;
        }
    }
    Ok(())
}

fn reason(error: &io::Error) -> FailureReason {
    #[cfg(windows)]
    {
        const WRITE_PROTECT: i32 = 19;
        const SHARING_VIOLATION: i32 = 32;
        const LOCK_VIOLATION: i32 = 33;
        const USER_MAPPED_FILE: i32 = 1224;
        match error.raw_os_error() {
            Some(WRITE_PROTECT) => return FailureReason::NoPermission,
            Some(SHARING_VIOLATION | LOCK_VIOLATION | USER_MAPPED_FILE) => {
                return FailureReason::Locked;
            }
            _ => {}
        }
    }
    match error.kind() {
        ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem => FailureReason::NoPermission,
        ErrorKind::StorageFull | ErrorKind::QuotaExceeded => FailureReason::DiskFull,
        ErrorKind::ResourceBusy => FailureReason::Locked,
        _ => FailureReason::Unavailable,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NAME: &str = "Mưa Đêm ở Huế.scrx";
    const NAME_IN_NFD: &str = "Mu\u{31b}a \u{110}e\u{302}m o\u{31b}\u{309} Hue\u{302}\u{301}.scrx";
    const ALL_STEPS: [Step; 6] = [
        Step::Compare,
        Step::CreateTemporary,
        Step::Write,
        Step::Flush,
        Step::CompareAgain,
        Step::Rename,
    ];

    fn folder() -> tempfile::TempDir {
        tempfile::tempdir().unwrap()
    }

    fn names(folder: &Path) -> Vec<String> {
        fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect()
    }

    fn saved(content: &str) -> WriteResult {
        WriteResult::Saved {
            hash: hash(content.as_bytes()),
        }
    }

    fn conflict(content: Option<&str>) -> WriteResult {
        WriteResult::Conflict {
            actual_hash: content.map(|content| hash(content.as_bytes())),
        }
    }

    #[test]
    fn takes_every_step_in_order() {
        let folder = folder();
        let mut steps = Vec::new();
        let result = write_in_steps(&folder.path().join(NAME), "mới", None, |step| {
            steps.push(step);
            Ok(())
        });
        assert_eq!(result, saved("mới"));
        assert_eq!(steps, ALL_STEPS);
    }

    #[test]
    fn a_failure_at_any_step_keeps_the_old_file_and_leaves_nothing_behind() {
        for (kind, expected) in [
            (ErrorKind::StorageFull, FailureReason::DiskFull),
            (ErrorKind::QuotaExceeded, FailureReason::DiskFull),
            (ErrorKind::PermissionDenied, FailureReason::NoPermission),
            (ErrorKind::ReadOnlyFilesystem, FailureReason::NoPermission),
            (ErrorKind::ResourceBusy, FailureReason::Locked),
            (ErrorKind::NotConnected, FailureReason::Unavailable),
        ] {
            for failing in ALL_STEPS {
                for old in [Some("cũ"), None] {
                    let folder = folder();
                    let path = folder.path().join(NAME);
                    if let Some(old) = old {
                        fs::write(&path, old).unwrap();
                    }
                    let old_hash = old.map(|old| hash(old.as_bytes()));
                    let result = write_in_steps(&path, "mới", old_hash.as_deref(), |step| {
                        if step == failing {
                            Err(kind.into())
                        } else {
                            Ok(())
                        }
                    });
                    assert_eq!(result, WriteResult::Failed { reason: expected });
                    assert_eq!(fs::read_to_string(&path).ok().as_deref(), old);
                    assert_eq!(names(folder.path()).len(), usize::from(old.is_some()));
                }
            }
        }
    }

    #[test]
    fn a_change_during_the_write_is_a_conflict() {
        for changed_at in [Step::Compare, Step::Write, Step::Flush, Step::CompareAgain] {
            for old in [Some("cũ"), None] {
                let folder = folder();
                let path = folder.path().join(NAME);
                if let Some(old) = old {
                    fs::write(&path, old).unwrap();
                }
                let old_hash = old.map(|old| hash(old.as_bytes()));
                let result = write_in_steps(&path, "mới", old_hash.as_deref(), |step| {
                    if step == changed_at {
                        fs::write(&path, "của người khác")?;
                    }
                    Ok(())
                });
                assert_eq!(result, conflict(Some("của người khác")));
                assert_eq!(fs::read_to_string(&path).unwrap(), "của người khác");
                assert_eq!(names(folder.path()).len(), 1);
            }
        }
    }

    #[test]
    fn a_new_file_never_replaces_one_that_appears_at_the_last_moment() {
        let folder = folder();
        let path = folder.path().join(NAME);
        let result = write_in_steps(&path, "mới", None, |step| {
            if step == Step::Rename {
                fs::write(&path, "của người khác")?;
            }
            Ok(())
        });
        assert_eq!(result, conflict(Some("của người khác")));
        assert_eq!(fs::read_to_string(&path).unwrap(), "của người khác");
        assert_eq!(names(folder.path()).len(), 1);
    }

    #[test]
    fn a_read_only_file_is_not_replaced() {
        let folder = folder();
        let path = folder.path().join(NAME);
        fs::write(&path, "cũ").unwrap();
        let writable = fs::metadata(&path).unwrap().permissions();
        let mut read_only = writable.clone();
        read_only.set_readonly(true);
        fs::set_permissions(&path, read_only).unwrap();

        let result = write(&path, "mới", Some(&hash("cũ".as_bytes())));
        let content = fs::read_to_string(&path).unwrap();
        // Windows cannot delete a read-only file with its folder.
        fs::set_permissions(&path, writable).unwrap();

        assert_eq!(
            result,
            WriteResult::Failed {
                reason: FailureReason::NoPermission
            }
        );
        assert_eq!(content, "cũ");
        assert_eq!(names(folder.path()).len(), 1);
    }

    #[test]
    fn a_place_says_what_the_file_holds() {
        let folder = folder();
        let path = folder.path().join(NAME);
        assert_eq!(look_at(&path).unwrap().hash, None);
        fs::write(&path, "cũ").unwrap();
        let place = look_at(&path).unwrap();
        assert_eq!(place.path, path.to_str().unwrap());
        assert_eq!(place.hash, Some(hash("cũ".as_bytes())));
    }

    #[test]
    fn a_file_is_the_same_however_its_path_is_written() {
        let folder = folder();
        let path = folder.path().join(NAME);
        let detour = folder
            .path()
            .join("..")
            .join(folder.path().file_name().unwrap());
        let capitals = folder.path().join(NAME.to_uppercase());
        for exists in [true, false] {
            if exists {
                fs::write(&path, "cũ").unwrap();
            } else {
                fs::remove_file(&path).unwrap();
            }
            assert!(is_same_file(&path, &path));
            assert!(is_same_file(&path, &detour.join(NAME)));
            assert_eq!(
                is_same_file(&path, &capitals),
                cfg!(any(windows, target_os = "macos"))
            );
            // Windows has two files with these names.
            assert_eq!(
                is_same_file(&path, &folder.path().join(NAME_IN_NFD)),
                cfg!(target_os = "macos")
            );
            assert!(!is_same_file(&path, &folder.path().join("Khác.scrx")));
        }
    }

    /// Needs the hidden share of the system drive, which not every PC has.
    #[cfg(windows)]
    #[test]
    fn a_file_is_the_same_through_another_name_of_its_server() {
        let folder = folder();
        let path = folder.path().join(NAME);
        fs::write(&path, "cũ").unwrap();
        fs::write(folder.path().join("Khác.scrx"), "cũ").unwrap();
        let text = path.to_str().unwrap();
        let share = PathBuf::from(format!(r"\\localhost\{}$\{}", &text[..1], &text[3..]));
        if !share.exists() {
            eprintln!("skipped: {} is not reachable", share.display());
            return;
        }
        assert!(is_same_file(&path, &share));
        assert!(!is_same_file(&path, &share.with_file_name("Khác.scrx")));
    }

    #[test]
    fn a_question_that_hangs_is_given_up() {
        let answer = within(Duration::from_millis(20), || {
            thread::sleep(Duration::from_millis(500));
            true
        });
        assert_eq!(answer, None);
        assert_eq!(within(Duration::from_secs(5), || 1), Some(1));
    }

    #[test]
    fn a_file_that_cannot_be_read_says_why() {
        let folder = folder();
        let path = folder.path().join(NAME);
        let code = |result: Result<TextFile, ReadFailure>| {
            serde_json::to_value(result.unwrap_err()).unwrap()
        };
        assert_eq!(code(read(&path)), "unavailable");
        fs::write(&path, [0xff, 0xfe, b'a', 0]).unwrap();
        assert_eq!(code(read(&path)), "notText");
        assert_eq!(
            serde_json::to_value(ReadFailure::from(FailureReason::NoPermission)).unwrap(),
            "noPermission"
        );
    }

    #[test]
    fn a_folder_that_does_not_exist_is_unavailable() {
        let folder = folder();
        let result = write(&folder.path().join("không có").join(NAME), "mới", None);
        assert_eq!(
            result,
            WriteResult::Failed {
                reason: FailureReason::Unavailable
            }
        );
    }

    #[test]
    fn a_long_path_works() {
        let root = folder();
        let folder = (0..6).fold(fs::canonicalize(root.path()).unwrap(), |path, _| {
            path.join("m".repeat(50))
        });
        fs::create_dir_all(&folder).unwrap();
        let path = folder.join(NAME);
        assert_eq!(write(&path, "một", None), saved("một"));
        let first = hash("một".as_bytes());
        assert_eq!(write(&path, "hai", Some(&first)), saved("hai"));
    }

    /// A program that lets others read and write, but not replace the file,
    /// and one that lets others do nothing.
    #[cfg(windows)]
    #[test]
    fn a_file_held_by_another_program_is_locked() {
        use std::os::windows::fs::OpenOptionsExt;
        const SHARE_READ: u32 = 1;
        const SHARE_WRITE: u32 = 2;
        for share_mode in [SHARE_READ | SHARE_WRITE, SHARE_READ, 0] {
            let folder = folder();
            let path = folder.path().join(NAME);
            fs::write(&path, "cũ").unwrap();
            let held = OpenOptions::new()
                .read(true)
                .share_mode(share_mode)
                .open(&path)
                .unwrap();
            let result = write(&path, "mới", Some(&hash("cũ".as_bytes())));
            drop(held);
            assert_eq!(
                result,
                WriteResult::Failed {
                    reason: FailureReason::Locked
                },
                "share mode {share_mode}"
            );
            assert_eq!(fs::read_to_string(&path).unwrap(), "cũ");
            assert_eq!(names(folder.path()).len(), 1);
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn only_a_missing_full_flush_is_not_an_error() {
        use rustix::io::Errno;
        for (errno, expected) in [
            (Errno::NOTSUP, true),
            (Errno::NOTTY, true),
            (Errno::IO, false),
            (Errno::NOSPC, false),
        ] {
            assert_eq!(full_flush_is_missing(&errno.into()), expected, "{errno}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_link_stays_a_link_and_permissions_stay() {
        use std::os::unix::fs::{PermissionsExt, symlink};
        let folder = folder();
        let path = folder.path().join(NAME);
        let link = folder.path().join("link.scrx");
        fs::write(&path, "cũ").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o640)).unwrap();
        symlink(&path, &link).unwrap();

        let result = write(&link, "mới", Some(&hash("cũ".as_bytes())));
        assert_eq!(result, saved("mới"));
        assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
        assert_eq!(fs::read_to_string(&path).unwrap(), "mới");
        let mode = fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o640);
    }
}
