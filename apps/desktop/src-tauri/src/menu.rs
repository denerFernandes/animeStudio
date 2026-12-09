//! The native menu. Every custom item's id is a command id of the webview's command registry
//! (`src/app/commands.ts`); choosing it emits the `menu` event with that id, and the webview runs
//! the command. Clipboard items are the OS's own (they act on the focused text field).

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Runtime};

/// `(command id, label, accelerator)` of a custom item; `None` draws a separator.
type Item = Option<(&'static str, &'static str, Option<&'static str>)>;

const FILE: &[Item] = &[
    Some(("project.new", "New Project…", Some("CmdOrCtrl+Shift+N"))),
    Some(("project.open", "Open Project…", Some("CmdOrCtrl+O"))),
    Some(("project.import", "Import Project Archive…", None)),
    Some(("project.export", "Export Project Archive…", None)),
    None,
    Some(("file.save", "Save", Some("CmdOrCtrl+S"))),
    Some(("file.saveAll", "Save All", Some("CmdOrCtrl+Shift+S"))),
    None,
    Some(("file.closeTab", "Close Tab", Some("CmdOrCtrl+W"))),
    Some(("project.close", "Close Project", None)),
];

const VIEW: &[Item] = &[
    Some(("app.palette", "Command Palette…", Some("CmdOrCtrl+K"))),
    None,
    Some(("workspace.project", "Project", Some("CmdOrCtrl+1"))),
    Some(("workspace.cast", "Cast", Some("CmdOrCtrl+2"))),
    Some(("workspace.character", "Character", Some("CmdOrCtrl+3"))),
    Some(("workspace.sets", "Sets", Some("CmdOrCtrl+4"))),
    Some(("workspace.scenes", "Scenes", Some("CmdOrCtrl+5"))),
    Some(("workspace.sequence", "Sequence", Some("CmdOrCtrl+6"))),
    Some(("workspace.export", "Export", Some("CmdOrCtrl+7"))),
    None,
    Some(("app.theme.cycle", "Switch Theme", None)),
];

const HELP: &[Item] = &[Some(("app.shortcuts", "Keyboard Shortcuts", None)), Some(("app.about", "About animeStudio", None))];

fn submenu<R: Runtime>(app: &AppHandle<R>, title: &str, items: &[Item]) -> tauri::Result<Submenu<R>> {
    let menu = Submenu::new(app, title, true)?;
    for item in items {
        match item {
            None => menu.append(&PredefinedMenuItem::separator(app)?)?,
            Some((id, label, accel)) => menu.append(&MenuItem::with_id(app, *id, *label, true, *accel)?)?,
        }
    }
    Ok(menu)
}

/// Builds the app's menu bar.
pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::new(app)?;
    let settings = MenuItem::with_id(app, "app.settings", "Settings…", true, Some("CmdOrCtrl+,"))?;
    let quit = MenuItem::with_id(app, "app.quit", "Quit animeStudio", true, Some("CmdOrCtrl+Q"))?;

    if cfg!(target_os = "macos") {
        let app_menu = Submenu::new(app, "animeStudio", true)?;
        app_menu.append(&MenuItem::with_id(app, "app.about", "About animeStudio", true, None::<&str>)?)?;
        app_menu.append(&PredefinedMenuItem::separator(app)?)?;
        app_menu.append(&settings)?;
        app_menu.append(&PredefinedMenuItem::separator(app)?)?;
        app_menu.append(&PredefinedMenuItem::services(app, None)?)?;
        app_menu.append(&PredefinedMenuItem::separator(app)?)?;
        app_menu.append(&PredefinedMenuItem::hide(app, None)?)?;
        app_menu.append(&PredefinedMenuItem::hide_others(app, None)?)?;
        app_menu.append(&PredefinedMenuItem::show_all(app, None)?)?;
        app_menu.append(&PredefinedMenuItem::separator(app)?)?;
        app_menu.append(&quit)?;
        menu.append(&app_menu)?;
    }

    let file = submenu(app, "File", FILE)?;
    if !cfg!(target_os = "macos") {
        file.append(&PredefinedMenuItem::separator(app)?)?;
        file.append(&settings)?;
        file.append(&PredefinedMenuItem::separator(app)?)?;
        file.append(&quit)?;
    }
    menu.append(&file)?;

    let edit = Submenu::new(app, "Edit", true)?;
    edit.append(&MenuItem::with_id(app, "edit.undo", "Undo", true, Some("CmdOrCtrl+Z"))?)?;
    edit.append(&MenuItem::with_id(app, "edit.redo", "Redo", true, Some("CmdOrCtrl+Shift+Z"))?)?;
    edit.append(&PredefinedMenuItem::separator(app)?)?;
    edit.append(&PredefinedMenuItem::cut(app, None)?)?;
    edit.append(&PredefinedMenuItem::copy(app, None)?)?;
    edit.append(&PredefinedMenuItem::paste(app, None)?)?;
    edit.append(&PredefinedMenuItem::select_all(app, None)?)?;
    menu.append(&edit)?;

    let view = submenu(app, "View", VIEW)?;
    if cfg!(target_os = "macos") {
        view.append(&PredefinedMenuItem::separator(app)?)?;
        view.append(&PredefinedMenuItem::fullscreen(app, None)?)?;
    }
    menu.append(&view)?;

    if cfg!(target_os = "macos") {
        let window = Submenu::new(app, "Window", true)?;
        window.append(&PredefinedMenuItem::minimize(app, None)?)?;
        // No "Close Window" item: Cmd+W closes the active document tab.
        window.append(&PredefinedMenuItem::maximize(app, None)?)?;
        menu.append(&window)?;
    }

    menu.append(&submenu(app, "Help", HELP)?)?;
    Ok(menu)
}

/// Sends a chosen custom item's id to the webview.
pub fn forward<R: Runtime>(app: &AppHandle<R>, id: &str) {
    let _ = app.emit("menu", id.to_string());
}
