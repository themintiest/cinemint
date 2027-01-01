// A release build on Windows would otherwise open a console window beside the app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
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

    // Every source must be the app itself or Tauri's IPC. The one exception is
    // the style attribute: the editor reads it in pasted HTML, where it may say
    // to keep repeated spaces. Style tags stay blocked: the editor sets its own
    // styles through the CSSOM, and Tiptap's <style> tag is off.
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
        assert!(
            policy["style-src-attr"].contains("'unsafe-inline'"),
            "pasted text loses repeated spaces"
        );
        for (directive, sources) in policy {
            let allowed: &[&str] = match directive.as_str() {
                "connect-src" => &["ipc:", "http://ipc.localhost"],
                "style-src-attr" => &["'unsafe-inline'"],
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
