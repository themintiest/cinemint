//! What the window can ask for.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use tauri::{Runtime, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::text_file::{self, FailureReason, Place, ReadFailure, TextFile, WriteResult};

/// The files that the writer chose in a dialog of the system since the app
/// started. The window can read and write no others.
#[derive(Default)]
pub struct ChosenFiles(Mutex<HashSet<PathBuf>>);

impl ChosenFiles {
    pub fn add(&self, path: PathBuf) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(path);
    }

    fn contains(&self, path: &Path) -> bool {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(path)
    }
}

/// Asks which file to open, and gives its path exactly as the system does.
/// Gives nothing when the writer cancels.
#[tauri::command(async)]
pub fn choose_open_path<R: Runtime>(
    window: WebviewWindow<R>,
    chosen: State<'_, ChosenFiles>,
    file_type: String,
    extension: String,
) -> Result<Option<String>, FailureReason> {
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(file_type, &[&extension])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|_| FailureReason::Unavailable)?;
    // A lossy copy would be the path of another file.
    let text = path.to_str().ok_or(FailureReason::Unavailable)?.to_owned();
    chosen.add(path);
    Ok(Some(text))
}

/// Asks where to save, and asks before choosing a file that exists. Also says
/// what is there, because that is what the writer agreed to replace. Gives
/// nothing when the writer cancels.
#[tauri::command(async)]
pub fn choose_save_path<R: Runtime>(
    window: WebviewWindow<R>,
    chosen: State<'_, ChosenFiles>,
    suggested_name: String,
    file_type: String,
    extension: String,
) -> Result<Option<Place>, FailureReason> {
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name(suggested_name)
        .add_filter(file_type, &[&extension])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|_| FailureReason::Unavailable)?;
    let place = text_file::look_at(&path).ok_or(FailureReason::Unavailable)?;
    chosen.add(path);
    Ok(Some(place))
}

#[tauri::command(async)]
pub fn is_same_file(chosen: State<'_, ChosenFiles>, path: PathBuf, other: PathBuf) -> bool {
    chosen.contains(&path) && chosen.contains(&other) && text_file::is_same_file(&path, &other)
}

#[tauri::command(async)]
pub fn read_text_file(
    chosen: State<'_, ChosenFiles>,
    path: PathBuf,
) -> Result<TextFile, ReadFailure> {
    if !chosen.contains(&path) {
        return Err(FailureReason::NoPermission.into());
    }
    text_file::read(&path)
}

#[tauri::command(async)]
pub fn write_text_file(
    chosen: State<'_, ChosenFiles>,
    path: PathBuf,
    content: String,
    expected_hash: Option<String>,
) -> WriteResult {
    if !chosen.contains(&path) {
        return WriteResult::Failed {
            reason: FailureReason::NoPermission,
        };
    }
    text_file::write(&path, &content, expected_hash.as_deref())
}
