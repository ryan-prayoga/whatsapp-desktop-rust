mod accounts;
mod applock;
mod commands;
mod downloads;
mod links;
mod menus;
mod notify;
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
        .plugin(tauri_plugin_deep_link::init())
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
        .manage(downloads::Downloads::default())
        .manage(links::LoadedPages::default());

    // 2. Invoke Handlers
    builder = builder.invoke_handler(tauri::generate_handler![
        accounts::list_accounts,
        accounts::add_account,
        accounts::open_account,
        accounts::open_account_at,
        accounts::show_all_accounts,
        accounts::rename_account,
        accounts::move_account,
        accounts::remove_account,
        accounts::set_open_on_start,
        accounts::get_shared_settings,
        accounts::share_setting,
        applock::get_app_lock,
        applock::set_app_lock,
        applock::lock_app,
        applock::unlock_app,
        applock::set_app_lock_timeout,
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

    // macOS can kill the renderer of a window that sat idle. Without a reload
    // the window stays blank until the app is force quit.
    #[cfg(target_os = "macos")]
    {
        builder = builder.on_web_content_process_terminate(|webview| {
            log::warn!("Proses web {} mati, memuat ulang", webview.label());
            if let Err(err) = webview.reload() {
                log::warn!("Gagal memuat ulang {}: {err}", webview.label());
            }
        });
    }

    // 3. Setup & App Lifecycle
    builder
        .setup(|app| {
            let dir = commands::get_effective_download_dir(app.handle());
            if let Err(err) = app.state::<downloads::Downloads>().recover(&dir) {
                log::warn!("Gagal membersihkan unduhan sementara: {err}");
            }

            // Load accounts first: the tray and menu bar list them.
            accounts::init(app.handle());

            // Setup System Tray
            if let Err(e) = tray::create_tray(app.handle()) {
                eprintln!("Failed to create system tray: {}", e);
            }

            // Lock before the first window exists so it opens behind the lock screen.
            applock::init(app.handle());
            notify::init(app.handle());
            accounts::create_startup_windows(app.handle())?;
            accounts::clean_removed_profiles(app.handle());
            links::init(app.handle());

            // macOS menu bar: app, Edit, and Window with the accounts (Cmd+1…9).
            menus::install(app.handle())?;

            Ok(())
        })
        .on_menu_event(menus::handle)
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
