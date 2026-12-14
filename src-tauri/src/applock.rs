//! App lock: hides every WhatsApp window behind a lock screen that opens
//! after Touch ID (or the Mac login password) or the app's own PIN or
//! password. The lock state lives here, never in the web page, so page
//! script cannot unlock or disable it without passing authentication.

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
/// Wrong PINs allowed before each further attempt has to wait.
const FREE_ATTEMPTS: u32 = 5;
const FIRST_WAIT: Duration = Duration::from_secs(30);
const LONGEST_WAIT: Duration = Duration::from_secs(15 * 60);
const SECRET_MIN_CHARS: usize = 4;
const SECRET_MAX_CHARS: usize = 128;

#[derive(Default)]
pub struct AppLock {
    enabled: AtomicBool,
    locked: AtomicBool,
    /// Argon2id PHC string of the app PIN or password.
    secret: Mutex<Option<String>>,
    attempts: Mutex<Attempts>,
    unfocused_since: Mutex<Option<Instant>>,
    auth: tauri::async_runtime::Mutex<()>,
}

#[derive(Serialize, Clone, Copy)]
pub struct LockStatus {
    /// At least one way to open the lock exists.
    available: bool,
    touch_id: bool,
    has_secret: bool,
    enabled: bool,
    locked: bool,
}

#[derive(Serialize, Deserialize, Default)]
struct LockConfig {
    enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    secret: Option<String>,
}

/// Wrong-PIN counter. After the free attempts, each failure doubles the
/// wait before the next try.
#[derive(Default)]
struct Attempts {
    failures: u32,
    blocked_until: Option<Instant>,
}

impl Attempts {
    fn check(&mut self, now: Instant) -> Result<(), String> {
        match self.blocked_until {
            Some(until) if until > now => Err(format!(
                "Terlalu banyak percobaan. Coba lagi dalam {} detik.",
                (until - now).as_secs().max(1)
            )),
            _ => Ok(()),
        }
    }

    fn record(&mut self, success: bool, now: Instant) {
        if success {
            *self = Self::default();
            return;
        }
        self.failures = self.failures.saturating_add(1);
        if self.failures >= FREE_ATTEMPTS {
            let doublings = (self.failures - FREE_ATTEMPTS).min(10);
            let wait = FIRST_WAIT.saturating_mul(1 << doublings).min(LONGEST_WAIT);
            self.blocked_until = Some(now + wait);
        }
    }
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
    match fs::read(path) {
        Ok(data) => serde_json::from_slice(&data).unwrap_or(LockConfig {
            enabled: true,
            secret: None,
        }),
        Err(err) => LockConfig {
            enabled: err.kind() != io::ErrorKind::NotFound,
            secret: None,
        },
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

fn validate_secret(secret: &str) -> Result<(), String> {
    let chars = secret.chars().count();
    if secret.trim().is_empty() || chars < SECRET_MIN_CHARS {
        return Err(format!(
            "PIN atau kata sandi minimal {SECRET_MIN_CHARS} karakter."
        ));
    }
    if chars > SECRET_MAX_CHARS {
        return Err(format!(
            "PIN atau kata sandi maksimal {SECRET_MAX_CHARS} karakter."
        ));
    }
    Ok(())
}

fn hash_secret(secret: &str) -> Result<String, String> {
    use argon2::{password_hash::PasswordHasher, Argon2};
    Argon2::default()
        .hash_password(secret.as_bytes())
        .map(|hash| hash.to_string())
        .map_err(|err| err.to_string())
}

fn verify_secret(hash: &str, secret: &str) -> bool {
    use argon2::{
        password_hash::{phc::PasswordHash, PasswordVerifier},
        Argon2,
    };
    PasswordHash::new(hash).is_ok_and(|hash| {
        Argon2::default()
            .verify_password(secret.as_bytes(), &hash)
            .is_ok()
    })
}

impl AppLock {
    fn status(&self) -> LockStatus {
        let touch_id = auth::available();
        let has_secret = self.has_secret();
        LockStatus {
            available: touch_id || has_secret,
            touch_id,
            has_secret,
            enabled: self.enabled.load(Ordering::SeqCst),
            locked: self.locked.load(Ordering::SeqCst),
        }
    }

    fn has_secret(&self) -> bool {
        self.secret.lock().is_ok_and(|secret| secret.is_some())
    }

    fn can_unlock(&self) -> bool {
        self.has_secret() || auth::available()
    }

    pub fn is_locked(&self) -> bool {
        self.locked.load(Ordering::SeqCst)
    }

    /// Checks a PIN against the stored hash, counting wrong attempts.
    fn check_secret(&self, secret: &str) -> Result<bool, String> {
        let hash = self
            .secret
            .lock()
            .map_err(|err| err.to_string())?
            .clone()
            .ok_or("PIN atau kata sandi belum diatur.")?;
        self.attempts
            .lock()
            .map_err(|err| err.to_string())?
            .check(Instant::now())?;
        let matched = verify_secret(&hash, secret);
        self.attempts
            .lock()
            .map_err(|err| err.to_string())?
            .record(matched, Instant::now());
        Ok(matched)
    }

    fn config(&self) -> LockConfig {
        LockConfig {
            enabled: self.enabled.load(Ordering::SeqCst),
            secret: self.secret.lock().ok().and_then(|secret| secret.clone()),
        }
    }

    fn open(&self) {
        if let Ok(mut attempts) = self.attempts.lock() {
            *attempts = Attempts::default();
        }
        if let Ok(mut since) = self.unfocused_since.lock() {
            *since = None;
        }
        self.locked.store(false, Ordering::SeqCst);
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
            secret: None,
        });
    state.enabled.store(config.enabled, Ordering::SeqCst);
    if let Ok(mut secret) = state.secret.lock() {
        *secret = config.secret;
    }
    state
        .locked
        .store(config.enabled && state.can_unlock(), Ordering::SeqCst);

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
    if !state.enabled.load(Ordering::SeqCst) || !state.can_unlock() {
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

async fn check_secret(app: &AppHandle, secret: String) -> Result<bool, String> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || app.state::<AppLock>().check_secret(&secret))
        .await
        .map_err(|err| err.to_string())?
}

/// Proves the person changing lock settings owns the app: with the current
/// PIN when one is typed, otherwise with Touch ID. Only the very first PIN
/// on a device without Touch ID needs no proof, since nothing is locked yet.
async fn verify_owner(
    app: &AppHandle,
    current: Option<String>,
    reason: &'static str,
) -> Result<bool, String> {
    let state = app.state::<AppLock>();
    match current.filter(|current| !current.is_empty()) {
        Some(current) => {
            let matched = check_secret(app, current).await?;
            if !matched {
                return Err("PIN atau kata sandi saat ini salah.".into());
            }
            Ok(true)
        }
        None if auth::available() => auth::authenticate(reason).await,
        None if !state.has_secret() && !state.enabled.load(Ordering::SeqCst) => Ok(true),
        None => Err("Masukkan PIN atau kata sandi saat ini.".into()),
    }
}

fn store(app: &AppHandle, config: LockConfig) -> Result<LockStatus, String> {
    save_config(&config_path(app)?, &config)?;
    let state = app.state::<AppLock>();
    state.enabled.store(config.enabled, Ordering::SeqCst);
    if let Ok(mut secret) = state.secret.lock() {
        *secret = config.secret;
    }
    if !config.enabled {
        state.locked.store(false, Ordering::SeqCst);
    }
    broadcast(app);
    Ok(state.status())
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
    state.open();
    broadcast(&app);
    Ok(true)
}

#[tauri::command]
pub async fn unlock_app_with_secret(app: AppHandle, secret: String) -> Result<bool, String> {
    let state = app.state::<AppLock>();
    if !state.is_locked() {
        return Ok(true);
    }
    let _auth = state
        .auth
        .try_lock()
        .map_err(|_| "Autentikasi sedang berjalan.")?;
    if !check_secret(&app, secret).await? {
        return Ok(false);
    }
    state.open();
    broadcast(&app);
    Ok(true)
}

/// Turning the lock on or off always needs proof: enabling shows the user
/// can open it again, disabling shows the user owns the app.
#[tauri::command]
pub async fn set_app_lock(
    app: AppHandle,
    enabled: bool,
    current: Option<String>,
) -> Result<LockStatus, String> {
    let state = app.state::<AppLock>();
    if state.enabled.load(Ordering::SeqCst) == enabled {
        return Ok(state.status());
    }
    if enabled && !state.can_unlock() {
        return Err("Atur PIN atau kata sandi terlebih dahulu.".into());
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
    if !verify_owner(&app, current, reason).await? {
        return Ok(state.status());
    }
    store(
        &app,
        LockConfig {
            enabled,
            ..state.config()
        },
    )
}

#[tauri::command]
pub async fn set_app_lock_secret(
    app: AppHandle,
    secret: String,
    current: Option<String>,
) -> Result<LockStatus, String> {
    validate_secret(&secret)?;
    let state = app.state::<AppLock>();
    let _auth = state
        .auth
        .try_lock()
        .map_err(|_| "Autentikasi sedang berjalan.")?;
    if !verify_owner(&app, current, "mengubah PIN kunci aplikasi").await? {
        return Err("Dibatalkan.".into());
    }
    let hash = tauri::async_runtime::spawn_blocking(move || hash_secret(&secret))
        .await
        .map_err(|err| err.to_string())??;
    store(
        &app,
        LockConfig {
            secret: Some(hash),
            ..state.config()
        },
    )
}

#[tauri::command]
pub async fn clear_app_lock_secret(
    app: AppHandle,
    current: Option<String>,
) -> Result<LockStatus, String> {
    let state = app.state::<AppLock>();
    if !state.has_secret() {
        return Ok(state.status());
    }
    if state.enabled.load(Ordering::SeqCst) && !auth::available() {
        return Err("Matikan Kunci Aplikasi dulu: tanpa PIN, kunci tidak bisa dibuka.".into());
    }
    let _auth = state
        .auth
        .try_lock()
        .map_err(|_| "Autentikasi sedang berjalan.")?;
    if !verify_owner(&app, current, "menghapus PIN kunci aplikasi").await? {
        return Err("Dibatalkan.".into());
    }
    store(
        &app,
        LockConfig {
            secret: None,
            ..state.config()
        },
    )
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
        Err("Touch ID hanya tersedia di macOS. Gunakan PIN atau kata sandi.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lock_setting_survives_restart_and_fails_closed() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config/app-lock.json");
        assert!(!load_config(&path).enabled);

        let hash = hash_secret("1234").unwrap();
        save_config(
            &path,
            &LockConfig {
                enabled: true,
                secret: Some(hash.clone()),
            },
        )
        .unwrap();
        let config = load_config(&path);
        assert!(config.enabled);
        assert_eq!(config.secret.as_deref(), Some(hash.as_str()));

        // Settings saved before the PIN existed still load.
        fs::write(&path, br#"{"enabled":false}"#).unwrap();
        assert!(load_config(&path).secret.is_none());

        fs::write(&path, b"{rusak").unwrap();
        assert!(load_config(&path).enabled);
    }

    #[test]
    fn secret_is_stored_as_salted_hash() {
        let first = hash_secret("rahasia 123").unwrap();
        let second = hash_secret("rahasia 123").unwrap();
        assert!(first.starts_with("$argon2id$"));
        assert!(!first.contains("rahasia"));
        assert_ne!(first, second);
        assert!(verify_secret(&first, "rahasia 123"));
        assert!(!verify_secret(&first, "rahasia 124"));
        assert!(!verify_secret("bukan hash", "rahasia 123"));
    }

    #[test]
    fn secret_length_is_checked() {
        assert!(validate_secret("123").is_err());
        assert!(validate_secret("    ").is_err());
        assert!(validate_secret("1234").is_ok());
        assert!(validate_secret(&"a".repeat(SECRET_MAX_CHARS + 1)).is_err());
    }

    #[test]
    fn wrong_pins_back_off_and_success_resets() {
        let start = Instant::now();
        let mut attempts = Attempts::default();
        for _ in 0..FREE_ATTEMPTS - 1 {
            attempts.record(false, start);
            assert!(attempts.check(start).is_ok());
        }
        attempts.record(false, start);
        assert!(attempts.check(start).is_err());
        assert!(attempts.check(start + FIRST_WAIT).is_ok());

        attempts.record(false, start + FIRST_WAIT);
        assert!(attempts.check(start + FIRST_WAIT * 2).is_err());
        assert!(attempts.check(start + FIRST_WAIT * 3).is_ok());

        attempts.record(true, start);
        assert_eq!(attempts.failures, 0);
        assert!(attempts.check(start).is_ok());
    }

    #[test]
    fn page_receives_state_as_json() {
        let script = apply_script(LockStatus {
            available: true,
            touch_id: false,
            has_secret: true,
            enabled: true,
            locked: false,
        });
        assert_eq!(
            script,
            r#"window.__waDeskApplyLock?.({"available":true,"touch_id":false,"has_secret":true,"enabled":true,"locked":false});"#
        );
    }
}
