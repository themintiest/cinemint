// A release build on Windows would otherwise open a console window beside the app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("the app could not start");
}

#[cfg(test)]
mod tests {
    // The identifier fixes the app data folder, so changing it would leave the
    // writer's settings and snapshots behind.
    #[test]
    fn identifier_does_not_change_by_accident() {
        let context: tauri::Context<tauri::Wry> = tauri::generate_context!(test = true);

        assert_eq!(
            context.config().identifier,
            "io.github.themintiest.cinemint"
        );
    }
}
