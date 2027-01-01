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

    // Every source must be the app itself or Tauri's IPC. The editor needs no
    // exception for styles: it sets them through the CSSOM, which the policy
    // does not restrict, and Tiptap's own <style> tag is off.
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
