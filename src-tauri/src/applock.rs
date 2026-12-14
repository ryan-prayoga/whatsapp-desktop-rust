//! App lock: hides every WhatsApp window behind a lock screen that only
//! opens after native authentication (Touch ID or the Mac login password).
//! The lock state lives here, never in the web page, so page script cannot
//! unlock or disable it without passing authentication.

use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewWindow};

/// Minutes without a focused app window before the app locks itself.
/// Zero turns automatic locking off.
const AUTO_LOCK_CHOICES: [u32; 6] = [0, 1, 5, 15, 30, 60];
const DEFAULT_AUTO_LOCK_MINUTES: u32 = 5;
const IDLE_CHECK_EVERY: Duration = Duration::from_secs(15);

#[derive(Default)]
pub struct AppLock {
    enabled: AtomicBool,
    locked: AtomicBool,
    auto_lock_minutes: AtomicU32,
    unfocused_since: Mutex<Option<Instant>>,
    auth: tauri::async_runtime::Mutex<()>,
}

#[derive(Serialize, Clone, Copy)]
pub struct LockStatus {
    available: bool,
    enabled: bool,
    locked: bool,
    auto_lock_minutes: u32,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
struct LockConfig {
    enabled: bool,
    #[serde(default = "default_auto_lock_minutes")]
    auto_lock_minutes: u32,
}

fn default_auto_lock_minutes() -> u32 {
    DEFAULT_AUTO_LOCK_MINUTES
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("app-lock.json"))
        .map_err(|err| err.to_string())
}

/// A missing file means the lock was never enabled. A file that exists but
/// cannot be read keeps the lock on, so a damaged file never opens the app.
fn load_config(path: &Path) -> LockConfig {
    let enabled = match fs::read(path) {
        Ok(data) => match serde_json::from_slice::<LockConfig>(&data) {
            Ok(config) if AUTO_LOCK_CHOICES.contains(&config.auto_lock_minutes) => return config,
            Ok(config) => config.enabled,
            Err(_) => true,
        },
        Err(err) => err.kind() != io::ErrorKind::NotFound,
    };
    LockConfig {
        enabled,
        auto_lock_minutes: DEFAULT_AUTO_LOCK_MINUTES,
    }
}

fn save_config(path: &Path, config: &LockConfig) -> Result<(), String> {
    let dir = path.parent().ok_or("Lokasi konfigurasi tidak valid")?;
    fs::create_dir_all(dir).map_err(|err| err.to_string())?;
    let data = serde_json::to_vec(config).map_err(|err| err.to_string())?;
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
            auto_lock_minutes: self.auto_lock_minutes.load(Ordering::SeqCst),
        }
    }

    fn config(&self) -> LockConfig {
        LockConfig {
            enabled: self.enabled.load(Ordering::SeqCst),
            auto_lock_minutes: self.auto_lock_minutes.load(Ordering::SeqCst),
        }
    }

    fn store(&self, app: &AppHandle, config: LockConfig) -> Result<(), String> {
        save_config(&config_path(app)?, &config)?;
        self.enabled.store(config.enabled, Ordering::SeqCst);
        self.auto_lock_minutes
            .store(config.auto_lock_minutes, Ordering::SeqCst);
        if let Ok(mut since) = self.unfocused_since.lock() {
            *since = None;
        }
        Ok(())
    }

    pub fn is_locked(&self) -> bool {
        self.locked.load(Ordering::SeqCst)
    }
}

/// Reads the saved setting, locks at launch when enabled, and starts the
/// idle watcher.
pub fn init(app: &AppHandle) {
    let state = app.state::<AppLock>();
    let config = config_path(app)
        .map(|path| load_config(&path))
        .unwrap_or(LockConfig {
            enabled: true,
            auto_lock_minutes: DEFAULT_AUTO_LOCK_MINUTES,
        });
    state.enabled.store(config.enabled, Ordering::SeqCst);
    state
        .auto_lock_minutes
        .store(config.auto_lock_minutes, Ordering::SeqCst);
    state
        .locked
        .store(config.enabled && auth::available(), Ordering::SeqCst);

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
        let minutes = state.auto_lock_minutes.load(Ordering::SeqCst);
        let Ok(mut since) = state.unfocused_since.lock() else {
            continue;
        };
        if focused || minutes == 0 {
            *since = None;
        } else if since.get_or_insert_with(Instant::now).elapsed()
            >= Duration::from_secs(u64::from(minutes) * 60)
        {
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
pub async fn unlock_app(app: AppHandle) -> Result<LockStatus, String> {
    let state = app.state::<AppLock>();
    if !state.is_locked() {
        return Ok(state.status());
    }
    let _auth = state
        .auth
        .try_lock()
        .map_err(|_| "Autentikasi sedang berjalan.")?;
    if !auth::authenticate("membuka kunci WhatsApp Desk").await? {
        return Ok(state.status());
    }
    if let Ok(mut since) = state.unfocused_since.lock() {
        *since = None;
    }
    state.locked.store(false, Ordering::SeqCst);
    broadcast(&app);
    Ok(state.status())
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
    state.store(
        &app,
        LockConfig {
            enabled,
            ..state.config()
        },
    )?;
    if !enabled {
        state.locked.store(false, Ordering::SeqCst);
    }
    broadcast(&app);
    Ok(state.status())
}

/// How long the app may sit without a focused window before it locks.
/// Changing it needs no authentication: only an unlocked app can call it,
/// and turning the lock itself off still requires Touch ID.
#[tauri::command]
pub fn set_app_lock_timeout(app: AppHandle, minutes: u32) -> Result<LockStatus, String> {
    if !AUTO_LOCK_CHOICES.contains(&minutes) {
        return Err("Durasi kunci otomatis tidak valid.".into());
    }
    let state = app.state::<AppLock>();
    if state.is_locked() {
        return Err("Buka kunci aplikasi terlebih dahulu.".into());
    }
    state.store(
        &app,
        LockConfig {
            auto_lock_minutes: minutes,
            ..state.config()
        },
    )?;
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
        let fresh = load_config(&path);
        assert!(!fresh.enabled);
        assert_eq!(fresh.auto_lock_minutes, DEFAULT_AUTO_LOCK_MINUTES);

        let saved = LockConfig {
            enabled: true,
            auto_lock_minutes: 15,
        };
        save_config(&path, &saved).unwrap();
        assert_eq!(load_config(&path), saved);

        // Settings saved before the timeout existed keep the old 5 minutes.
        fs::write(&path, br#"{"enabled":true}"#).unwrap();
        assert_eq!(load_config(&path).auto_lock_minutes, 5);

        // An unknown timeout falls back to the default, never to "off".
        fs::write(&path, br#"{"enabled":true,"auto_lock_minutes":7}"#).unwrap();
        assert_eq!(
            load_config(&path),
            LockConfig {
                enabled: true,
                auto_lock_minutes: DEFAULT_AUTO_LOCK_MINUTES
            }
        );

        fs::write(&path, b"{rusak").unwrap();
        assert!(load_config(&path).enabled);
    }

    #[test]
    fn page_receives_state_as_json() {
        let script = apply_script(LockStatus {
            available: true,
            enabled: true,
            locked: false,
            auto_lock_minutes: 15,
        });
        assert_eq!(
            script,
            r#"window.__waDeskApplyLock?.({"available":true,"enabled":true,"locked":false,"auto_lock_minutes":15});"#
        );
    }
}
