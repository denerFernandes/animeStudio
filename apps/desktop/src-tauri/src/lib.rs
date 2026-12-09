//! animeStudio Desktop's native side: the commands behind the webview's `Host` (one module per
//! area), the menu and the close guard. Every command returns `Result<T, String>` with a message
//! fit to show to the user; binary payloads travel as raw bodies (`tauri::ipc::Response` /
//! `Request`), never as JSON arrays of numbers.

mod appdata;
mod archive;
mod fs;
mod menu;
mod render;

use std::sync::atomic::Ordering;
use tauri::{Emitter, Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(appdata::CloseGuard::default())
        .manage(render::RenderJobs::default())
        .menu(menu::build)
        .on_menu_event(|app, event| menu::forward(app, event.id().as_ref()))
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let guarded = window.app_handle().state::<appdata::CloseGuard>().0.load(Ordering::SeqCst);
                if guarded {
                    // Unsaved documents: the webview asks, then calls `app_quit`.
                    api.prevent_close();
                    let _ = window.emit("close-requested", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            fs::fs_read_text,
            fs::fs_write_text,
            fs::fs_read_bytes,
            fs::fs_write_bytes,
            fs::fs_list,
            fs::fs_exists,
            fs::fs_mkdir,
            fs::fs_remove,
            fs::fs_rename,
            fs::fs_copy,
            archive::archive_export,
            archive::archive_import,
            appdata::app_recent,
            appdata::app_set_recent,
            appdata::app_settings,
            appdata::app_set_settings,
            appdata::app_set_title,
            appdata::app_reveal,
            appdata::app_set_close_guard,
            appdata::app_quit,
            render::ffmpeg_detect,
            render::render_start,
            render::render_frame,
            render::render_finish,
            render::render_cancel,
            render::render_open,
        ])
        .run(tauri::generate_context!())
        .expect("error while running animeStudio");
}
