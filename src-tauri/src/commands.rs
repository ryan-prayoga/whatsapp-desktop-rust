use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[tauri::command]
pub fn send_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(if title.trim().is_empty() { "WhatsApp Desk" } else { &title })
        .body(&body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_always_on_top(app: AppHandle) -> Result<bool, String> {
    if let Some(window) = app.get_webview_window("main") {
        let current = window.is_always_on_top().unwrap_or(false);
        let new_state = !current;
        window.set_always_on_top(new_state).map_err(|e| e.to_string())?;
        println!("📌 Always on Top set to: {}", new_state);
        Ok(new_state)
    } else {
        Err("Main window not found".to_string())
    }
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    if url.starts_with("http://") || url.starts_with("https://") {
        #[cfg(target_os = "macos")]
        {
            use std::process::Command;
            let _ = Command::new("open").arg(&url).status();
            Ok(())
        }
        #[cfg(not(target_os = "macos"))]
        open::that(&url).map_err(|e| e.to_string())
    } else {
        Err("Invalid URL protocol".to_string())
    }
}

#[tauri::command]
pub fn update_dock_badge(app: AppHandle, count: String) -> Result<(), String> {
    let count_clean = count.trim();

    // 1. Update System Tray Tooltip
    if let Some(tray) = app.tray_by_id("main-tray") {
        let tooltip = if count_clean.is_empty() {
            "WhatsApp Desk".to_string()
        } else if count_clean == "•" {
            "WhatsApp Desk • Pesan belum dibaca".to_string()
        } else {
            format!("WhatsApp Desk • {} pesan belum dibaca", count_clean)
        };
        let _ = tray.set_tooltip(Some(&tooltip));
    }

    // 2. Update macOS Dock Badge
    #[cfg(target_os = "macos")]
    {
        if let Some(window) = app.get_webview_window("main") {
            let label = if count_clean.is_empty() {
                None
            } else {
                Some(count_clean.to_string())
            };
            let _ = window.set_badge_label(label);
        }
    }

    Ok(())
}

fn get_default_download_dir() -> PathBuf {
    dirs::download_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("WhatsApp Downloads")
}

fn get_config_path(app: &AppHandle) -> PathBuf {
    let dir = app
        .path()
        .app_config_dir()
        .unwrap_or_else(|_| dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("whatsapp-desktop-rust"));
    dir.join("config.json")
}

fn load_custom_download_dir(app: &AppHandle) -> Option<PathBuf> {
    let path = get_config_path(app);
    if let Ok(data) = fs::read_to_string(path) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&data) {
            if let Some(dir) = val.get("download_dir").and_then(|v| v.as_str()) {
                let trimmed = dir.trim();
                if !trimmed.is_empty() {
                    return Some(PathBuf::from(trimmed));
                }
            }
        }
    }
    None
}

fn save_custom_download_dir(app: &AppHandle, dir: Option<&Path>) -> Result<(), String> {
    let path = get_config_path(app);
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let val = serde_json::json!({
        "download_dir": dir.map(|d| d.to_string_lossy().to_string())
    });
    fs::write(path, val.to_string()).map_err(|e| e.to_string())
}

pub fn get_effective_download_dir(app: &AppHandle) -> PathBuf {
    load_custom_download_dir(app).unwrap_or_else(get_default_download_dir)
}

#[tauri::command]
pub fn get_download_dir(app: AppHandle) -> String {
    get_effective_download_dir(&app).to_string_lossy().to_string()
}

#[tauri::command]
pub fn set_download_dir(app: AppHandle, path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        fs::create_dir_all(&p).map_err(|e| format!("Gagal membuat direktori: {}", e))?;
    }
    save_custom_download_dir(&app, Some(&p))?;
    Ok(p.to_string_lossy().to_string())
}

#[tauri::command]
pub fn reset_download_dir(app: AppHandle) -> Result<String, String> {
    save_custom_download_dir(&app, None)?;
    Ok(get_default_download_dir().to_string_lossy().to_string())
}

#[tauri::command]
pub fn pick_download_dir(app: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let folder = app.dialog().file().blocking_pick_folder();
    if let Some(path) = folder {
        let path_str = match path {
            tauri_plugin_dialog::FilePath::Path(p) => p.to_string_lossy().to_string(),
            tauri_plugin_dialog::FilePath::Url(u) => u.to_file_path().map(|p| p.to_string_lossy().to_string()).unwrap_or_default(),
        };
        if !path_str.is_empty() {
            set_download_dir(app, path_str.clone())?;
            return Ok(Some(path_str));
        }
    }
    Ok(None)
}

#[tauri::command]
pub fn get_autostart_status(app: AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_autostart(app: AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    let autolaunch = app.autolaunch();
    let enabled = autolaunch.is_enabled().map_err(|e| e.to_string())?;
    if enabled {
        autolaunch.disable().map_err(|e| e.to_string())?;
        println!("🚀 Auto-start disabled");
        Ok(false)
    } else {
        autolaunch.enable().map_err(|e| e.to_string())?;
        println!("🚀 Auto-start enabled");
        Ok(true)
    }
}

#[tauri::command]
pub fn open_download_dir(app: AppHandle) -> Result<(), String> {
    let dir = get_effective_download_dir(&app);
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| format!("Gagal membuat folder unduhan: {}", e))?;
    }
    println!("📁 Membuka folder unduhan: {:?}", dir);

    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        let dir_str = dir.to_string_lossy().to_string();

        let apple_script = format!(
            "tell application \"Finder\"\nactivate\nopen POSIX file \"{}\"\nend tell",
            dir_str
        );
        let status = Command::new("osascript")
            .arg("-e")
            .arg(&apple_script)
            .status();

        if let Ok(s) = status {
            if s.success() {
                return Ok(());
            }
        }

        let fallback_status = Command::new("open")
            .arg("-a")
            .arg("Finder")
            .arg(&dir)
            .status();

        if let Ok(s) = fallback_status {
            if s.success() {
                return Ok(());
            }
        }

        let _ = Command::new("open").arg(&dir).status();
        return Ok(());
    }

    #[cfg(not(target_os = "macos"))]
    open::that(&dir).map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
pub struct UpdateCheckResult {
    current_version: String,
    latest_version: Option<String>,
}

async fn available_update(app: &AppHandle) -> Result<Option<tauri_plugin_updater::Update>, String> {
    use tauri_plugin_updater::UpdaterExt;

    app.updater_builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|err| err.to_string())?
        .check()
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> Result<UpdateCheckResult, String> {
    Ok(UpdateCheckResult {
        current_version: app.package_info().version.to_string(),
        latest_version: available_update(&app).await?.map(|update| update.version),
    })
}

#[derive(Default)]
pub struct UpdateInstall(tauri::async_runtime::Mutex<()>);

#[tauri::command]
pub async fn download_and_install_update(
    app: AppHandle,
    install: tauri::State<'_, UpdateInstall>,
    expected_version: String,
) -> Result<String, String> {
    if cfg!(debug_assertions) {
        return Err("Pembaruan hanya dapat dipasang dari paket rilis.".into());
    }

    let _install = install.0.try_lock().map_err(|_| "Pembaruan sedang dipasang.")?;
    let mut update = available_update(&app)
        .await?
        .filter(|update| update.version == expected_version)
        .ok_or("Versi pembaruan berubah. Periksa pembaruan lagi.")?;

    update.timeout = Some(std::time::Duration::from_secs(600));
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|err| err.to_string())?;

    #[cfg(not(target_os = "windows"))]
    app.request_restart();

    Ok("Pembaruan berhasil dipasang.".into())
}

#[tauri::command]
pub fn set_native_theme(app: AppHandle, theme: String) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let t = match theme.to_lowercase().as_str() {
            "dark" => Some(tauri::Theme::Dark),
            "light" => Some(tauri::Theme::Light),
            _ => None,
        };
        window.set_theme(t).map_err(|e| e.to_string())?;
    }
    Ok(())
}

