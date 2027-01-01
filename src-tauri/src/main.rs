// A release build on Windows would otherwise open a console window beside the app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod settings;
mod text_file;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(commands::ChosenFiles::default())
        .invoke_handler(tauri::generate_handler![
            commands::choose_open_path,
            commands::choose_save_path,
            commands::is_same_file,
            commands::read_text_file,
            commands::write_text_file,
            settings::read_settings,
            settings::write_settings,
        ])
        .run(tauri::generate_context!())
        .expect("the app could not start");
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use tauri::utils::config::CspDirectiveSources;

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

    // Reload, for example with F5, would clear the text, and the search of
    // WebView2 would take Ctrl+G, which starts a Shot.
    #[test]
    fn shortcuts_of_the_webview_are_off() {
        let context: tauri::Context<tauri::Wry> = tauri::generate_context!(test = true);

        for window in &context.config().app.windows {
            assert!(!window.browser_accelerator_keys, "{}", window.label);
        }
    }

    // Every source must be the app itself or Tauri's IPC. Inline styles stay
    // blocked too: the editor sets its own through the CSSOM, Tiptap's <style>
    // tag is off, and a paste reads only plain text.
    #[test]
    fn content_security_policy_allows_nothing_from_outside() {
        let context: tauri::Context<tauri::Wry> = tauri::generate_context!(test = true);
        let security = &context.config().app.security;
        let policy: HashMap<String, CspDirectiveSources> =
            security.csp.clone().expect("the policy is missing").into();

        // Browsers allow everything in the last three when they are left out.
        for directive in ["default-src", "base-uri", "form-action", "frame-ancestors"] {
            assert!(
                policy[directive].contains("'none'"),
                "{directive} must be 'none'"
            );
        }
        for (directive, sources) in policy {
            let allowed: &[&str] = match directive.as_str() {
                "connect-src" => &["ipc:", "http://ipc.localhost"],
                _ => &["'self'", "'none'"],
            };
            for source in Vec::<String>::from(sources) {
                assert!(
                    allowed.contains(&source.as_str()),
                    "{directive} allows {source}"
                );
            }
        }
    }
}
