//! App lock: hides every WhatsApp window behind a lock screen that only
//! opens after native authentication (Touch ID or the Mac login password).
//! The lock state lives here, never in the web page, so page script cannot
//! unlock or disable it without passing authentication.

use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewWindow};

/// Lock automatically after no app window has had focus for this long.
const AUTO_LOCK_AFTER: Duration = Duration::from_secs(5 * 60);
const IDLE_CHECK_EVERY: Duration = Duration::from_secs(15);

#[derive(Default)]
pub struct AppLock {
    enabled: AtomicBool,
    locked: AtomicBool,
    unfocused_since: Mutex<Option<Instant>>,
    auth: tauri::async_runtime::Mutex<()>,
}

#[derive(Serialize, Clone, Copy)]
pub struct LockStatus {
    available: bool,
    enabled: bool,
    locked: bool,
}

#[derive(Serialize, Deserialize)]
struct LockConfig {
    enabled: bool,
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("app-lock.json"))
        .map_err(|err| err.to_string())
}

/// A missing file means the lock was never enabled. A file that exists but
/// cannot be read keeps the lock on, so a damaged file never opens the app.
fn load_enabled(path: &Path) -> bool {
    match fs::read(path) {
        Ok(data) => serde_json::from_slice::<LockConfig>(&data)
            .map(|config| config.enabled)
            .unwrap_or(true),
        Err(err) => err.kind() != io::ErrorKind::NotFound,
    }
}

fn save_enabled(path: &Path, enabled: bool) -> Result<(), String> {
    let dir = path.parent().ok_or("Lokasi konfigurasi tidak valid")?;
    fs::create_dir_all(dir).map_err(|err| err.to_string())?;
    let data = serde_json::to_vec(&LockConfig { enabled }).map_err(|err| err.to_string())?;
    let mut file = tempfile::NamedTempFile::new_in(dir).map_err(|err| err.to_string())?;
    io::Write::write_all(&mut file, &data).map_err(|err| err.to_string())?;
    file.persist(path).map_err(|err| err.to_string())?;
    Ok(())
}

impl AppLock {
    fn status(&self) -> LockStatus {
        LockStatus {
            available: auth::available(),
            enabled: self.enabled.load(Ordering::SeqCst),
            locked: self.locked.load(Ordering::SeqCst),
        }
    }

    pub fn is_locked(&self) -> bool {
        self.locked.load(Ordering::SeqCst)
    }
}

/// Reads the saved setting, locks at launch when enabled, and starts the
/// idle watcher.
pub fn init(app: &AppHandle) {
    let state = app.state::<AppLock>();
    let enabled = config_path(app)
        .map(|path| load_enabled(&path))
        .unwrap_or(true);
    state.enabled.store(enabled, Ordering::SeqCst);
    state
        .locked
        .store(enabled && auth::available(), Ordering::SeqCst);

    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(IDLE_CHECK_EVERY);
        let state = app.state::<AppLock>();
        if !state.enabled.load(Ordering::SeqCst) || state.is_locked() {
            continue;
        }
        let focused = app
            .webview_windows()
            .values()
            .any(|window| window.is_focused().unwrap_or(false));
        let Ok(mut since) = state.unfocused_since.lock() else {
            continue;
        };
        if focused {
            *since = None;
        } else if since.get_or_insert_with(Instant::now).elapsed() >= AUTO_LOCK_AFTER {
            *since = None;
            drop(since);
            lock(&app);
        }
    });
}

/// Locks every window when the lock is enabled and can be opened again.
pub fn lock(app: &AppHandle) -> bool {
    let state = app.state::<AppLock>();
    if !state.enabled.load(Ordering::SeqCst) || !auth::available() {
        return false;
    }
    if !state.locked.swap(true, Ordering::SeqCst) {
        broadcast(app);
    }
    true
}

fn apply_script(status: LockStatus) -> String {
    let json = serde_json::to_string(&status).unwrap_or_else(|_| "{}".into());
    format!("window.__waDeskApplyLock?.({json});")
}

fn broadcast(app: &AppHandle) {
    let script = apply_script(app.state::<AppLock>().status());
    for window in app.webview_windows().values() {
        let _ = window.eval(&script);
    }
}

/// Pushes the current state into a page that just finished loading.
pub fn sync_window(window: &WebviewWindow) {
    let _ = window.eval(apply_script(window.state::<AppLock>().status()));
}

#[tauri::command]
pub fn get_app_lock(app: AppHandle) -> LockStatus {
    app.state::<AppLock>().status()
}

#[tauri::command]
pub fn lock_app(app: AppHandle) -> Result<LockStatus, String> {
    if !lock(&app) {
        return Err("Aktifkan Kunci Aplikasi di Pengaturan terlebih dahulu.".into());
    }
    Ok(app.state::<AppLock>().status())
}

#[tauri::command]
pub async fn unlock_app(app: AppHandle) -> Result<bool, String> {
    let state = app.state::<AppLock>();
    if !state.is_locked() {
        return Ok(true);
    }
    let _auth = state
        .auth
        .try_lock()
        .map_err(|_| "Autentikasi sedang berjalan.")?;
    if !auth::authenticate("membuka kunci WhatsApp Desk").await? {
        return Ok(false);
    }
    if let Ok(mut since) = state.unfocused_since.lock() {
        *since = None;
    }
    state.locked.store(false, Ordering::SeqCst);
    broadcast(&app);
    Ok(true)
}

/// Turning the lock on or off always needs authentication: enabling proves
/// the user can open it again, disabling proves the user owns the Mac.
#[tauri::command]
pub async fn set_app_lock(app: AppHandle, enabled: bool) -> Result<LockStatus, String> {
    let state = app.state::<AppLock>();
    if state.enabled.load(Ordering::SeqCst) == enabled {
        return Ok(state.status());
    }
    if !auth::available() {
        return Err("Touch ID atau kata sandi Mac tidak tersedia di perangkat ini.".into());
    }
    let _auth = state
        .auth
        .try_lock()
        .map_err(|_| "Autentikasi sedang berjalan.")?;
    let reason = if enabled {
        "mengaktifkan kunci aplikasi"
    } else {
        "menonaktifkan kunci aplikasi"
    };
    if !auth::authenticate(reason).await? {
        return Ok(state.status());
    }
    save_enabled(&config_path(&app)?, enabled)?;
    state.enabled.store(enabled, Ordering::SeqCst);
    if !enabled {
        state.locked.store(false, Ordering::SeqCst);
    }
    broadcast(&app);
    Ok(state.status())
}

#[cfg(target_os = "macos")]
mod auth {
    use std::sync::mpsc;

    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_foundation::{NSError, NSString};
    use objc2_local_authentication::{LAContext, LAError, LAPolicy};

    /// Touch ID, with the Mac login password as fallback when biometry is
    /// unavailable, not enrolled or locked out.
    const POLICY: LAPolicy = LAPolicy::DeviceOwnerAuthentication;

    pub fn available() -> bool {
        let context = unsafe { LAContext::new() };
        unsafe { context.canEvaluatePolicy_error(POLICY) }.is_ok()
    }

    /// `Ok(false)` when the user cancels the prompt.
    pub async fn authenticate(reason: &'static str) -> Result<bool, String> {
        tauri::async_runtime::spawn_blocking(move || evaluate(reason))
            .await
            .map_err(|err| err.to_string())?
    }

    fn evaluate(reason: &str) -> Result<bool, String> {
        let context = unsafe { LAContext::new() };
        unsafe { context.canEvaluatePolicy_error(POLICY) }
            .map_err(|err| err.localizedDescription().to_string())?;

        let (tx, rx) = mpsc::sync_channel(1);
        let reply = RcBlock::new(move |success: Bool, error: *mut NSError| {
            let result = if success.as_bool() {
                Ok(true)
            } else {
                match unsafe { error.as_ref() } {
                    Some(error)
                        if [
                            LAError::UserCancel,
                            LAError::SystemCancel,
                            LAError::AppCancel,
                        ]
                        .iter()
                        .any(|code| code.0 == error.code()) =>
                    {
                        Ok(false)
                    }
                    Some(error) => Err(error.localizedDescription().to_string()),
                    None => Err("Autentikasi gagal.".into()),
                }
            };
            let _ = tx.send(result);
        });
        unsafe {
            context.evaluatePolicy_localizedReason_reply(
                POLICY,
                &NSString::from_str(reason),
                &reply,
            )
        };
        rx.recv().map_err(|_| "Autentikasi terputus.".to_string())?
    }
}

#[cfg(not(target_os = "macos"))]
mod auth {
    pub fn available() -> bool {
        false
    }

    pub async fn authenticate(_reason: &'static str) -> Result<bool, String> {
        Err("Kunci aplikasi saat ini hanya tersedia di macOS.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lock_setting_survives_restart_and_fails_closed() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config/app-lock.json");
        assert!(!load_enabled(&path));

        save_enabled(&path, true).unwrap();
        assert!(load_enabled(&path));
        save_enabled(&path, false).unwrap();
        assert!(!load_enabled(&path));

        fs::write(&path, b"{rusak").unwrap();
        assert!(load_enabled(&path));
    }

    #[test]
    fn page_receives_state_as_json() {
        let script = apply_script(LockStatus {
            available: true,
            enabled: true,
            locked: false,
        });
        assert_eq!(
            script,
            r#"window.__waDeskApplyLock?.({"available":true,"enabled":true,"locked":false});"#
        );
    }
}
