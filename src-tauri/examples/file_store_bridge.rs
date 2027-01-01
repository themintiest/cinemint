//! Lets the tests in TypeScript call the real file commands, through Tauri's own
//! handling of commands, arguments and permissions, but without a window.
//!
//! Reads one JSON object per line. `{"allow": path}` stands for a choice in the
//! dialog of the system; `{"command": name, "arguments": {...}}` is a call.
//! Answers each with one line, `{"ok": value}` or `{"error": value}`.

use std::io::{self, BufRead, Write};

use serde_json::{Value, json};
use tauri::{Manager, WebviewWindowBuilder, test, webview::InvokeRequest};

#[path = "../src/commands.rs"]
mod commands;
#[path = "../src/text_file.rs"]
mod text_file;

fn main() {
    let app = test::mock_builder()
        .manage(commands::ChosenFiles::default())
        .invoke_handler(tauri::generate_handler![
            commands::choose_open_path,
            commands::choose_save_path,
            commands::is_same_file,
            commands::read_text_file,
            commands::write_text_file,
        ])
        .build(tauri::generate_context!(test = true))
        .expect("the app could not start");
    let window = app
        .get_webview_window("main")
        .map_or_else(
            || WebviewWindowBuilder::new(&app, "main", Default::default()).build(),
            Ok,
        )
        .expect("the window could not open");

    for line in io::stdin().lock().lines() {
        let line = line.expect("the input cannot be read");
        let mut request: Value = serde_json::from_str(&line).expect("the input is not JSON");
        let answer = if let Some(path) = request["allow"].as_str() {
            app.state::<commands::ChosenFiles>().add(path.into());
            json!({ "ok": null })
        } else {
            let response = test::get_ipc_response(
                &window,
                InvokeRequest {
                    cmd: request["command"].as_str().unwrap_or_default().into(),
                    callback: tauri::ipc::CallbackFn(0),
                    error: tauri::ipc::CallbackFn(1),
                    url: if cfg!(windows) {
                        "http://tauri.localhost"
                    } else {
                        "tauri://localhost"
                    }
                    .parse()
                    .expect("the address is valid"),
                    body: request["arguments"].take().into(),
                    headers: Default::default(),
                    invoke_key: test::INVOKE_KEY.into(),
                },
            );
            match response.map(|body| body.deserialize::<Value>()) {
                Ok(Ok(value)) => json!({ "ok": value }),
                Ok(Err(error)) => json!({ "error": error.to_string() }),
                Err(error) => json!({ "error": error }),
            }
        };
        let mut output = io::stdout().lock();
        writeln!(output, "{answer}").expect("the answer cannot be sent");
        output.flush().expect("the answer cannot be sent");
    }
}
