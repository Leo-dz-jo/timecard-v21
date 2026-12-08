//! Timecard native shell.
//!
//! The whole product is the static web app in `dist/`; Rust only hosts it,
//! so the same code runs in the browser, on the desktop and on Android.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Timecard");
}
