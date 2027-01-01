//! The settings file in the app data folder. The webview cannot name another
//! file, and only the interface knows what the content means.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

const FILE_NAME: &str = "settings.json";
const TEMPORARY_FILE_NAME: &str = "settings.json.tmp";

/// Gives `None` when there is no file yet.
#[tauri::command(async)]
pub fn read_settings(app: AppHandle) -> Result<Option<String>, ()> {
    read(&folder(&app)?).map_err(drop)
}

#[tauri::command(async)]
pub fn write_settings(app: AppHandle, content: String) -> Result<(), ()> {
    write(&folder(&app)?, &content).map_err(drop)
}

fn folder(app: &AppHandle) -> Result<PathBuf, ()> {
    app.path().app_data_dir().map_err(drop)
}

fn read(folder: &Path) -> io::Result<Option<String>> {
    match fs::read(folder.join(FILE_NAME)) {
        // Damaged letters must not hide the rest of the file.
        Ok(bytes) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// Replaces the file in one step, so that a crash leaves the old or the new one.
fn write(folder: &Path, content: &str) -> io::Result<()> {
    fs::create_dir_all(folder)?;
    let temporary = folder.join(TEMPORARY_FILE_NAME);
    let result = write_and_flush(&temporary, content)
        .and_then(|()| fs::rename(&temporary, folder.join(FILE_NAME)));
    if result.is_err() {
        // The first error is the one to report.
        let _ = fs::remove_file(&temporary);
    }
    result
}

fn write_and_flush(path: &Path, content: &str) -> io::Result<()> {
    let mut file = File::create(path)?;
    file.write_all(content.as_bytes())?;
    file.sync_all()
}

#[cfg(test)]
mod tests {
    use std::env;
    use std::process;

    use super::*;

    /// A folder of its own for each test, which does not exist yet.
    struct TestFolder(PathBuf);

    impl TestFolder {
        fn new(name: &str) -> Self {
            let path = env::temp_dir().join(format!("cinemint-{}-{name}", process::id()));
            let _ = fs::remove_dir_all(&path);
            Self(path)
        }

        fn file_names(&self) -> Vec<String> {
            let mut names: Vec<_> = fs::read_dir(&self.0)
                .unwrap()
                .map(|entry| entry.unwrap().file_name().into_string().unwrap())
                .collect();
            names.sort();
            names
        }
    }

    impl Drop for TestFolder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_missing_file_is_not_an_error() {
        let folder = TestFolder::new("missing");

        assert_eq!(read(&folder.0).unwrap(), None);
    }

    #[test]
    fn writing_creates_the_folder_and_replaces_the_file() {
        let folder = TestFolder::new("Mưa Đêm");

        write(&folder.0, "{\"language\":\"vi\"}").unwrap();
        write(&folder.0, "{}").unwrap();

        assert_eq!(read(&folder.0).unwrap().as_deref(), Some("{}"));
        assert_eq!(folder.file_names(), [FILE_NAME]);
    }

    #[test]
    fn a_file_that_is_not_utf_8_can_be_read() {
        let folder = TestFolder::new("not-utf-8");
        fs::create_dir_all(&folder.0).unwrap();
        fs::write(folder.0.join(FILE_NAME), b"{\"a\":\"\xff\"}").unwrap();

        assert_eq!(
            read(&folder.0).unwrap().as_deref(),
            Some("{\"a\":\"\u{fffd}\"}")
        );
    }

    #[test]
    fn a_file_that_cannot_be_replaced_is_an_error_and_leaves_nothing_behind() {
        let folder = TestFolder::new("blocked");
        fs::create_dir_all(folder.0.join(FILE_NAME).join("inside")).unwrap();

        assert!(read(&folder.0).is_err());
        assert!(write(&folder.0, "{}").is_err());
        assert_eq!(folder.file_names(), [FILE_NAME]);
    }

    #[test]
    fn a_folder_that_cannot_be_created_is_an_error() {
        let parent = TestFolder::new("no-folder");
        fs::create_dir_all(&parent.0).unwrap();
        let folder = parent.0.join("file");
        fs::write(&folder, "").unwrap();

        assert!(write(&folder, "{}").is_err());
    }
}
