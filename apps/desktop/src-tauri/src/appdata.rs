//! App data: the recent projects and the settings as JSON files in the app's config folder, plus
//! the window-level commands (title, reveal in the file manager, quit, the close guard). The
//! webview owns the shape of the recent list and the settings; they are stored as given.

use crate::fs::{native, write_atomic};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, Runtime, State, WebviewWindow};

/// Whether closing the main window must ask the webview first (unsaved documents).
#[derive(Default)]
pub struct CloseGuard(pub AtomicBool);

fn config_file<R: Runtime>(app: &AppHandle<R>, name: &str) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join(name))
}

fn read_json<R: Runtime>(app: &AppHandle<R>, name: &str, fallback: Value) -> Result<Value, String> {
    let path = config_file(app, name)?;
    match std::fs::read_to_string(&path) {
        Ok(text) => Ok(serde_json::from_str(&text).unwrap_or(fallback)),
        Err(_) => Ok(fallback),
    }
}

fn write_json<R: Runtime>(app: &AppHandle<R>, name: &str, value: &Value) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    write_atomic(&config_file(app, name)?, text.as_bytes())
}

#[tauri::command]
pub fn app_recent<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    read_json(&app, "recent.json", Value::Array(vec![]))
}

#[tauri::command]
pub fn app_set_recent<R: Runtime>(app: AppHandle<R>, list: Value) -> Result<(), String> {
    write_json(&app, "recent.json", &list)
}

/// The stored settings, or `null` before the first save (the webview fills in its defaults).
#[tauri::command]
pub fn app_settings<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    read_json(&app, "settings.json", Value::Null)
}

#[tauri::command]
pub fn app_set_settings<R: Runtime>(app: AppHandle<R>, settings: Value) -> Result<(), String> {
    write_json(&app, "settings.json", &settings)
}

#[tauri::command]
pub fn app_set_title<R: Runtime>(window: WebviewWindow<R>, title: String) -> Result<(), String> {
    window.set_title(&title).map_err(|e| e.to_string())
}

/// Shows a file or folder in Finder / Explorer / the Linux file manager (its folder there).
#[tauri::command]
pub fn app_reveal(path: String) -> Result<(), String> {
    let p = native(&path)?;
    if !p.exists() {
        return Err(format!("Not found: {path}"));
    }
    let status = if cfg!(target_os = "macos") {
        std::process::Command::new("open").arg("-R").arg(&p).spawn()
    } else if cfg!(target_os = "windows") {
        std::process::Command::new("explorer").arg(format!("/select,{}", p.display())).spawn()
    } else {
        let dir = if p.is_dir() { p.clone() } else { p.parent().map(|d| d.to_path_buf()).unwrap_or(p.clone()) };
        std::process::Command::new("xdg-open").arg(dir).spawn()
    };
    status.map(|_| ()).map_err(|e| format!("Cannot open the file manager: {e}"))
}

/// Turns the close guard on (unsaved documents: closing the window asks the webview, which then
/// calls [`app_quit`]) or off.
#[tauri::command]
pub fn app_set_close_guard(guard: State<'_, CloseGuard>, on: bool) {
    guard.0.store(on, Ordering::SeqCst);
}

/// Quits the app (after the webview has dealt with unsaved documents).
#[tauri::command]
pub fn app_quit<R: Runtime>(app: AppHandle<R>, guard: State<'_, CloseGuard>) {
    guard.0.store(false, Ordering::SeqCst);
    app.exit(0);
}
