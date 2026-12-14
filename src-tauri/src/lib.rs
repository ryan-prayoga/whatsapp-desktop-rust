mod accounts;
mod applock;
mod commands;
mod downloads;
mod tray;

use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // 1. Plugins
    builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = accounts::active_window(app) {
                let _ = accounts::show_window(&window);
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(accounts::Accounts::default())
        .manage(applock::AppLock::default())
        .manage(commands::Badges::default())
        .manage(commands::UpdateInstall::default())
        .manage(downloads::Downloads::default());

    // 2. Invoke Handlers
    builder = builder.invoke_handler(tauri::generate_handler![
        accounts::list_accounts,
        accounts::add_account,
        accounts::open_account,
        applock::get_app_lock,
        applock::set_app_lock,
        applock::lock_app,
        applock::unlock_app,
        applock::unlock_app_with_secret,
        applock::set_app_lock_secret,
        applock::clear_app_lock_secret,
        commands::send_notification,
        commands::toggle_always_on_top,
        commands::open_download_dir,
        commands::open_external_url,
        commands::update_dock_badge,
        downloads::begin_download,
        downloads::append_download,
        downloads::finish_download,
        downloads::cancel_download,
        commands::get_download_dir,
        commands::get_always_on_top,
        commands::reset_download_dir,
        commands::pick_download_dir,
        commands::get_autostart_status,
        commands::toggle_autostart,
        commands::check_for_updates,
        commands::download_and_install_update,
        commands::set_native_theme,
    ]);

    // 3. Setup & App Lifecycle
    builder
        .setup(|app| {
            let dir = commands::get_effective_download_dir(app.handle());
            if let Err(err) = app.state::<downloads::Downloads>().recover(&dir) {
                log::warn!("Gagal membersihkan unduhan sementara: {err}");
            }

            // Setup System Tray
            if let Err(e) = tray::create_tray(app.handle()) {
                eprintln!("Failed to create system tray: {}", e);
            }

            // Lock before the first window exists so it opens behind the lock screen.
            applock::init(app.handle());
            accounts::create_main_window(app.handle())?;

            // macOS Menu Bar (Cut, Copy, Paste, Undo, Redo, Select All)
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::{Menu, PredefinedMenuItem, Submenu};
                let handle = app.handle();
                let app_menu = Submenu::with_items(
                    handle,
                    "WhatsApp",
                    true,
                    &[
                        &PredefinedMenuItem::about(handle, Some("About WhatsApp Desk"), None)?,
                        &PredefinedMenuItem::separator(handle)?,
                        &PredefinedMenuItem::hide(handle, Some("Hide WhatsApp"))?,
                        &PredefinedMenuItem::hide_others(handle, Some("Hide Others"))?,
                        &PredefinedMenuItem::show_all(handle, Some("Show All"))?,
                        &PredefinedMenuItem::separator(handle)?,
                        &PredefinedMenuItem::quit(handle, Some("Quit WhatsApp Desk"))?,
                    ],
                )?;

                let edit_menu = Submenu::with_items(
                    handle,
                    "Edit",
                    true,
                    &[
                        &PredefinedMenuItem::undo(handle, None)?,
                        &PredefinedMenuItem::redo(handle, None)?,
                        &PredefinedMenuItem::separator(handle)?,
                        &PredefinedMenuItem::cut(handle, None)?,
                        &PredefinedMenuItem::copy(handle, None)?,
                        &PredefinedMenuItem::paste(handle, None)?,
                        &PredefinedMenuItem::select_all(handle, None)?,
                    ],
                )?;

                let window_menu = Submenu::with_items(
                    handle,
                    "Window",
                    true,
                    &[
                        &PredefinedMenuItem::minimize(handle, None)?,
                        &PredefinedMenuItem::fullscreen(handle, None)?,
                        &PredefinedMenuItem::close_window(handle, None)?,
                    ],
                )?;

                let menu = Menu::with_items(handle, &[&app_menu, &edit_menu, &window_menu])?;
                handle.set_menu(menu)?;
            }

            Ok(())
        })
        // 4. Window Events: Close-to-Hide behavior (Cmd+W or red button hides instead of quitting)
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                WindowEvent::Focused(true) => accounts::remember_window(app, window.label()),
                WindowEvent::CloseRequested { api, .. }
                    if app.tray_by_id("main-tray").is_some() && window.hide().is_ok() =>
                {
                    api.prevent_close();
                    applock::lock(app);
                }
                WindowEvent::Destroyed => {
                    app.state::<downloads::Downloads>()
                        .cancel_window(window.label());
                    commands::forget_badge(app, window.label());
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
