//! Tray and macOS menu bar. Both list the accounts, so they are rebuilt
//! whenever an account, its unread count or the active window changes.

use tauri::{
    menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, MenuItemKind, PredefinedMenuItem},
    AppHandle, Wry,
};

use crate::accounts::{self, active_window, show_window, Entry};

fn account_item(app: &AppHandle, index: usize, entry: &Entry) -> tauri::Result<CheckMenuItem<Wry>> {
    let text = match entry.unread {
        0 => entry.name.clone(),
        n => format!("{} ({n})", entry.name),
    };
    let shortcut = (index < 9).then(|| format!("CmdOrCtrl+{}", index + 1));
    CheckMenuItem::with_id(
        app,
        format!("account:{}", entry.id),
        text,
        true,
        entry.label == accounts::active_label(app),
        shortcut.as_deref(),
    )
}

/// The account rows, "show all" and "manage", or a plain "open" with one account.
fn account_items(app: &AppHandle) -> tauri::Result<Vec<MenuItemKind<Wry>>> {
    let entries = accounts::entries(app);
    let mut items = Vec::new();
    if entries.len() > 1 {
        for (index, entry) in entries.iter().enumerate() {
            items.push(MenuItemKind::Check(account_item(app, index, entry)?));
        }
        items.push(MenuItemKind::MenuItem(MenuItem::with_id(
            app,
            "show-all",
            "Tampilkan Semua Akun",
            true,
            None::<&str>,
        )?));
    } else {
        items.push(MenuItemKind::MenuItem(MenuItem::with_id(
            app,
            "show",
            "Buka WhatsApp",
            true,
            None::<&str>,
        )?));
    }
    items.push(MenuItemKind::MenuItem(MenuItem::with_id(
        app,
        "accounts",
        "Kelola Akun…",
        true,
        None::<&str>,
    )?));
    Ok(items)
}

pub fn tray_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::new(app)?;
    // In the tray, accelerators are only labels: the menu bar and the page
    // handle the keys.
    for item in account_items(app)? {
        menu.append(&item)?;
    }
    menu.append_items(&[
        &PredefinedMenuItem::separator(app)?,
        &MenuItem::with_id(app, "pin", "Always on Top", true, Some("CmdOrCtrl+Shift+T"))?,
        &MenuItem::with_id(
            app,
            "privacy",
            "Mode Privasi",
            true,
            Some("CmdOrCtrl+Shift+P"),
        )?,
        &MenuItem::with_id(
            app,
            "mute",
            "Senyapkan Audio",
            true,
            Some("CmdOrCtrl+Shift+M"),
        )?,
        &MenuItem::with_id(
            app,
            "lock",
            "Kunci Sekarang",
            true,
            Some("CmdOrCtrl+Shift+L"),
        )?,
        &PredefinedMenuItem::separator(app)?,
        &MenuItem::with_id(
            app,
            "downloads",
            "Buka Folder Unduhan",
            true,
            Some("CmdOrCtrl+Shift+D"),
        )?,
        &MenuItem::with_id(
            app,
            "reload",
            "Muat Ulang Chat",
            true,
            Some("CmdOrCtrl+Shift+R"),
        )?,
        &PredefinedMenuItem::separator(app)?,
        &MenuItem::with_id(app, "quit", "Keluar", true, Some("CmdOrCtrl+Q"))?,
    ])?;
    Ok(menu)
}

#[cfg(target_os = "macos")]
fn app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    use tauri::menu::Submenu;
    let app_menu = Submenu::with_items(
        app,
        "WhatsApp",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("About WhatsApp Desk"), None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some("Hide WhatsApp"))?,
            &PredefinedMenuItem::hide_others(app, Some("Hide Others"))?,
            &PredefinedMenuItem::show_all(app, Some("Show All"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some("Quit WhatsApp Desk"))?,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let window_menu = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::fullscreen(app, None)?,
            &PredefinedMenuItem::close_window(app, None)?,
            &PredefinedMenuItem::separator(app)?,
        ],
    )?;
    // Cmd+1…9 live here: the menu bar receives them before the page does.
    for item in account_items(app)? {
        window_menu.append(&item)?;
    }
    Menu::with_items(app, &[&app_menu, &edit_menu, &window_menu])
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    app.set_menu(app_menu(app)?)?;
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    Ok(())
}

pub fn refresh(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        match tray_menu(app) {
            Ok(menu) => {
                let _ = tray.set_menu(Some(menu));
            }
            Err(err) => log::warn!("Gagal memperbarui menu tray: {err}"),
        }
    }
    #[cfg(target_os = "macos")]
    match app_menu(app) {
        Ok(menu) => {
            let _ = app.set_menu(menu);
        }
        Err(err) => log::warn!("Gagal memperbarui menu: {err}"),
    }
}

fn eval_active(app: &AppHandle, script: &str) {
    if let Some(window) = active_window(app) {
        let _ = window.eval(script);
    }
}

/// Handles every menu event: tray and menu bar items share their IDs.
pub fn handle(app: &AppHandle, event: MenuEvent) {
    let id = event.id.as_ref();
    if let Some(account) = id.strip_prefix("account:").and_then(|id| id.parse().ok()) {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(err) = accounts::open_account(app.clone(), account).await {
                log::warn!("{err}");
            }
            // A check item ticks itself when clicked; redraw the real state.
            crate::menus::refresh(&app);
        });
        return;
    }
    match id {
        "show" => {
            if let Some(window) = active_window(app) {
                let _ = show_window(&window);
            }
        }
        "show-all" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(err) = accounts::show_all_accounts(app).await {
                    log::warn!("{err}");
                }
            });
        }
        "accounts" => {
            if let Some(window) = active_window(app) {
                let _ = show_window(&window);
                let _ = window.eval("window.showSettingsModal?.(true);");
            }
        }
        "pin" => {
            if let Some(window) = active_window(app) {
                if let Ok(pinned) = crate::commands::toggle_always_on_top(window.clone()) {
                    let _ = window.eval(format!("window.syncPinned?.({pinned})"));
                }
            }
        }
        "privacy" => eval_active(
            app,
            "window.togglePrivacyMode?.(); window.updateModalUI?.();",
        ),
        "mute" => eval_active(app, "window.toggleMuteAudio?.(); window.updateModalUI?.();"),
        "lock" => {
            if !crate::applock::lock(app) {
                if let Some(window) = active_window(app) {
                    let _ = show_window(&window);
                    let _ = window.eval("window.showSettingsModal?.(true); window.showFloatingToast?.('Aktifkan Kunci Aplikasi terlebih dahulu');");
                }
            }
        }
        "downloads" => {
            let _ = crate::commands::open_download_dir(app.clone());
        }
        "reload" => eval_active(app, "window.requestChatReload?.(true);"),
        "quit" => app.exit(0),
        _ => {}
    }
}
