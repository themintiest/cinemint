fn main() {
    // Lists the app's own commands, so that a window can call only those that
    // its capability names. Without a list, every window may call all of them.
    let commands = tauri_build::AppManifest::new().commands(&[
        "choose_open_path",
        "choose_save_path",
        "is_same_file",
        "read_settings",
        "read_text_file",
        "write_settings",
        "write_text_file",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("the Tauri build step failed");
}
