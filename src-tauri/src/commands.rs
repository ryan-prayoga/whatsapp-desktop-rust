use std::path::{Path, PathBuf};
use std::{collections::HashMap, fs, sync::Mutex};
use tauri::{AppHandle, Manager, WebviewWindow};

#[tauri::command]
pub fn send_notification(window: WebviewWindow, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    // A locked app must not reveal senders or message text in banners.
    let (title, body) = if window.state::<crate::applock::AppLock>().is_locked() {
        (String::new(), "Pesan baru".to_owned())
    } else {
        (title, body)
    };
    let title = if title.trim().is_empty() {
        "WhatsApp Desk"
    } else {
        &title
    };
    // With several accounts, name the one the message arrived in.
    let title = match crate::accounts::display_name(window.app_handle(), window.label()) {
        Some(account) => format!("{title} · {account}"),
        None => title.to_owned(),
    };
    window
        .app_handle()
        .notification()
        .builder()
        .title(&title)
        .body(&body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_always_on_top(window: WebviewWindow) -> Result<bool, String> {
    window.is_always_on_top().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_always_on_top(window: WebviewWindow) -> Result<bool, String> {
    let pinned = !window.is_always_on_top().map_err(|e| e.to_string())?;
    window
        .set_always_on_top(pinned)
        .map_err(|e| e.to_string())?;
    Ok(pinned)
}

#[tauri::command]
pub async fn open_external_url(url: String) -> Result<(), String> {
    let url = tauri::Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("Invalid URL protocol".into());
    }
    open::that(url.as_str()).map_err(|e| e.to_string())
}

#[derive(Default)]
pub struct Badges(Mutex<HashMap<String, u64>>);

fn total_unread(counts: &HashMap<String, u64>) -> u64 {
    counts.values().copied().fold(0, u64::saturating_add)
}

/// Confirmed unread totals per account window label.
pub fn unread_counts(app: &AppHandle) -> HashMap<String, u64> {
    app.state::<Badges>()
        .0
        .lock()
        .map(|counts| counts.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn update_dock_badge(window: WebviewWindow, count: String) -> Result<(), String> {
    let count = match count.trim() {
        "" | "•" => 0,
        value => value
            .parse::<u64>()
            .map_err(|_| "Jumlah pesan tidak valid")?,
    };
    let app = window.app_handle();
    let (changed, counts) = {
        let state = app.state::<Badges>();
        let mut counts = state.0.lock().map_err(|err| err.to_string())?;
        let previous = if count == 0 {
            counts.remove(window.label())
        } else {
            counts.insert(window.label().into(), count)
        };
        (previous.unwrap_or(0) != count, counts.clone())
    };
    // The page repeats its total to repair silent OS resets, so the badge is
    // always reapplied, but menus are rebuilt only when a count moved.
    let result = apply_badge(app, Some(&window), &counts);
    if changed {
        crate::accounts::refresh(app);
    }
    result
}

pub fn forget_badge(app: &AppHandle, label: &str) {
    let counts = {
        let state = app.state::<Badges>();
        let Ok(mut counts) = state.0.lock() else {
            return;
        };
        if counts.remove(label).is_none() {
            return;
        }
        counts.clone()
    };
    let window = app
        .webview_windows()
        .into_values()
        .find(|window| window.label() != label);
    let _ = apply_badge(app, window.as_ref(), &counts);
    crate::menus::refresh(app);
}

/// "Kerja 3, Pribadi 1" for the tray tooltip when several accounts are open.
fn unread_breakdown(app: &AppHandle, counts: &HashMap<String, u64>) -> Option<String> {
    let entries = crate::accounts::entries(app);
    if entries.len() < 2 {
        return None;
    }
    let parts: Vec<_> = entries
        .iter()
        .filter_map(|entry| {
            let count = counts.get(&entry.label).copied().unwrap_or(0);
            (count > 0).then(|| format!("{} {count}", entry.name))
        })
        .collect();
    (!parts.is_empty()).then(|| parts.join(", "))
}

fn apply_badge(
    app: &AppHandle,
    window: Option<&WebviewWindow>,
    counts: &HashMap<String, u64>,
) -> Result<(), String> {
    let count = total_unread(counts);
    #[cfg(target_os = "macos")]
    if let Some(window) = window {
        window
            .set_badge_label((count > 0).then(|| count.to_string()))
            .map_err(|err| err.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = window;
    #[cfg(not(target_os = "linux"))]
    if let Some(tray) = app.tray_by_id("main-tray") {
        let tooltip = match (count, unread_breakdown(app, counts)) {
            (0, _) => "WhatsApp Desk".to_string(),
            (n, Some(parts)) => format!("WhatsApp Desk • {n} pesan belum dibaca ({parts})"),
            (n, None) => format!("WhatsApp Desk • {n} pesan belum dibaca"),
        };
        tray.set_tooltip(Some(&tooltip))
            .map_err(|err| err.to_string())?;
    }
    #[cfg(target_os = "linux")]
    let _ = (app, count, unread_breakdown);
    Ok(())
}

fn get_default_download_dir() -> PathBuf {
    dirs::download_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("WhatsApp Downloads")
}

fn get_config_path(app: &AppHandle) -> PathBuf {
    let dir = app.path().app_config_dir().unwrap_or_else(|_| {
        dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("whatsapp-desktop-rust")
    });
    dir.join("config.json")
}

fn load_custom_download_dir(app: &AppHandle) -> Option<PathBuf> {
    let path = get_config_path(app);
    if let Ok(data) = fs::read_to_string(path) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&data) {
            if let Some(dir) = val.get("download_dir").and_then(|v| v.as_str()) {
                let path = PathBuf::from(dir);
                if path.is_absolute() && (!path.exists() || path.is_dir()) {
                    return Some(path);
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
    get_effective_download_dir(&app)
        .to_string_lossy()
        .to_string()
}

#[tauri::command]
pub fn reset_download_dir(app: AppHandle) -> Result<String, String> {
    save_custom_download_dir(&app, None)?;
    Ok(get_default_download_dir().to_string_lossy().to_string())
}

#[tauri::command]
pub async fn pick_download_dir(app: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    tauri::async_runtime::spawn_blocking(move || {
        let Some(folder) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let path = match folder {
            tauri_plugin_dialog::FilePath::Path(p) => p,
            tauri_plugin_dialog::FilePath::Url(u) => {
                u.to_file_path().map_err(|_| "Lokasi folder tidak valid")?
            }
        };
        if !path.is_absolute() || !path.is_dir() {
            return Err("Pilih direktori lokal yang valid".into());
        }
        let name = path.to_str().ok_or("Nama folder tidak valid")?.to_owned();
        save_custom_download_dir(&app, Some(&path))?;
        Ok(Some(name))
    })
    .await
    .map_err(|e| e.to_string())?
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
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.canonicalize().map_err(|e| e.to_string())?;
    if !path.is_dir() {
        return Err("Lokasi unduhan bukan direktori".into());
    }
    open::that(path).map_err(|e| e.to_string())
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

    let _install = install
        .0
        .try_lock()
        .map_err(|_| "Pembaruan sedang dipasang.")?;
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
pub fn set_native_theme(window: WebviewWindow, theme: String) -> Result<(), String> {
    let theme = match theme.to_lowercase().as_str() {
        "dark" => Some(tauri::Theme::Dark),
        "light" => Some(tauri::Theme::Light),
        _ => None,
    };
    window.set_theme(theme).map_err(|err| err.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn badge_combines_unread_across_accounts() {
        let mut counts = HashMap::from([("main".into(), 4), ("account-1".into(), 3)]);
        assert_eq!(total_unread(&counts), 7);
        counts.remove("account-1");
        assert_eq!(total_unread(&counts), 4);
        counts.clear();
        assert_eq!(total_unread(&counts), 0);
    }
}
