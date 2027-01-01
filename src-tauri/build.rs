fn main() {
    // Commands named here need a permission. Without this list, every window
    // could call them all.
    let commands = tauri_build::AppManifest::new().commands(&["read_settings", "write_settings"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("the build of the app could not be prepared");
}
