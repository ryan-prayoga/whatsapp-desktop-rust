use std::{
    collections::HashSet,
    fs, io,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const PRIMARY_NAME: &str = "Akun utama";
const APP_TITLE: &str = "WhatsApp Desk";
const MAX_NAME_CHARS: usize = 40;
const THEMES: [&str; 3] = ["dark", "light", "system"];
/// Hues that stay readable with dark text on WhatsApp's light and dark themes.
const COLORS: [&str; 8] = [
    "#00a884", "#53bdeb", "#ffb02e", "#f15c6d", "#a78bfa", "#ff8a3d", "#e879f9", "#94a3b8",
];
const UNSUPPORTED: &str =
    "Beberapa akun memerlukan macOS 14 atau yang lebih baru, Windows, atau Linux.";

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Account {
    id: u64,
    name: String,
}

/// Saved accounts in display order, plus settings every account shares.
/// IDs name WebView profiles on disk, so they are never reused.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Registry {
    next_id: u64,
    accounts: Vec<Account>,
    open_on_start: bool,
    theme: Option<String>,
    badge_enabled: Option<bool>,
}

impl Default for Registry {
    fn default() -> Self {
        Self {
            next_id: 1,
            accounts: vec![Account {
                id: 0,
                name: PRIMARY_NAME.into(),
            }],
            open_on_start: true,
            theme: None,
            badge_enabled: None,
        }
    }
}

impl Registry {
    /// Repairs a hand-edited or older file: one primary account, unique IDs,
    /// and a next ID past every ID ever written.
    fn normalized(mut self) -> Self {
        let mut seen = HashSet::new();
        self.accounts.retain(|account| seen.insert(account.id));
        if !seen.contains(&0) {
            self.accounts.insert(
                0,
                Account {
                    id: 0,
                    name: PRIMARY_NAME.into(),
                },
            );
        }
        let past_last = self.accounts.iter().map(|a| a.id + 1).max().unwrap_or(1);
        self.next_id = self.next_id.max(past_last).max(1);
        if self
            .theme
            .as_deref()
            .is_some_and(|theme| !THEMES.contains(&theme))
        {
            self.theme = None;
        }
        self
    }

    fn position(&self, id: u64) -> Option<usize> {
        self.accounts.iter().position(|account| account.id == id)
    }

    /// Trims a new name and checks that no other account uses it.
    fn checked_name(&self, name: &str, renaming: Option<u64>) -> Result<String, String> {
        let name = name.trim();
        if name.is_empty()
            || name.chars().count() > MAX_NAME_CHARS
            || name.chars().any(char::is_control)
        {
            return Err(format!(
                "Gunakan nama akun sepanjang 1–{MAX_NAME_CHARS} karakter."
            ));
        }
        let taken = self.accounts.iter().any(|account| {
            Some(account.id) != renaming && account.name.to_lowercase() == name.to_lowercase()
        });
        if taken {
            return Err("Nama akun sudah dipakai.".into());
        }
        Ok(name.into())
    }
}

#[derive(Deserialize)]
#[serde(untagged)]
enum StoredRegistry {
    /// The first release saved only the names of the added accounts.
    Legacy(Vec<String>),
    Current(Registry),
}

fn load_registry(path: &Path) -> Result<Registry, String> {
    let data = match fs::read(path) {
        Ok(data) => data,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(Registry::default()),
        Err(err) => return Err(format!("Daftar akun tidak bisa dibuka: {err}")),
    };
    let stored = serde_json::from_slice(&data)
        .map_err(|err| format!("Daftar akun tidak bisa dibaca: {err}"))?;
    Ok(match stored {
        StoredRegistry::Current(registry) => registry,
        StoredRegistry::Legacy(names) => {
            let mut registry = Registry::default();
            for (index, name) in names.into_iter().enumerate() {
                registry.accounts.push(Account {
                    id: index as u64 + 1,
                    name,
                });
            }
            registry
        }
    }
    .normalized())
}

fn save_registry(path: &Path, registry: &Registry) -> Result<(), String> {
    let write = || -> Result<(), Box<dyn std::error::Error>> {
        let dir = path.parent().ok_or("folder konfigurasi tidak valid")?;
        fs::create_dir_all(dir)?;
        let mut temp = tempfile::NamedTempFile::new_in(dir)?;
        serde_json::to_writer_pretty(&mut temp, registry)?;
        temp.as_file().sync_all()?;
        temp.persist(path)?;
        Ok(())
    };
    write().map_err(|err| format!("Gagal menyimpan akun: {err}"))
}

#[derive(Default)]
struct Transient {
    privacy: bool,
    muted: bool,
}

pub struct Accounts {
    operations: tauri::async_runtime::Mutex<()>,
    registry: Mutex<Registry>,
    /// Set when the saved list exists but cannot be read. Nothing is saved or
    /// deleted then, so a damaged file never costs the other accounts' logins.
    load_error: Mutex<Option<String>>,
    transient: Mutex<Transient>,
    active_window: Mutex<String>,
    supported: bool,
}

impl Default for Accounts {
    fn default() -> Self {
        #[cfg(target_os = "macos")]
        let supported = std::process::Command::new("/usr/bin/sw_vers")
            .arg("-productVersion")
            .output()
            .ok()
            .filter(|output| output.status.success())
            .and_then(|output| macos_major(&output.stdout))
            .is_some_and(|major| major >= 14);
        #[cfg(not(target_os = "macos"))]
        let supported = cfg!(any(target_os = "windows", target_os = "linux"));
        Self {
            operations: Default::default(),
            registry: Default::default(),
            load_error: Default::default(),
            transient: Default::default(),
            active_window: Mutex::new("main".into()),
            supported,
        }
    }
}

impl Accounts {
    fn snapshot(&self) -> Registry {
        lock(&self.registry).clone()
    }

    /// Accounts this system can open, in display order.
    fn usable(&self) -> Vec<Account> {
        let registry = lock(&self.registry);
        registry
            .accounts
            .iter()
            .filter(|account| self.supported || account.id == 0)
            .cloned()
            .collect()
    }

    fn check_writable(&self) -> Result<(), String> {
        match lock(&self.load_error).as_ref() {
            Some(err) => Err(format!(
                "{err}. Perbaiki atau pindahkan file accounts.json, lalu buka ulang aplikasi."
            )),
            None => Ok(()),
        }
    }

    fn check_support(&self) -> Result<(), String> {
        if self.supported {
            Ok(())
        } else {
            Err(UNSUPPORTED.into())
        }
    }
}

#[cfg(target_os = "macos")]
fn macos_major(version: &[u8]) -> Option<u32> {
    std::str::from_utf8(version)
        .ok()?
        .trim()
        .split('.')
        .next()?
        .parse()
        .ok()
}

fn account_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("accounts.json"))
        .map_err(|err| err.to_string())
}

pub fn label_for(id: u64) -> String {
    if id == 0 {
        "main".into()
    } else {
        format!("account-{id}")
    }
}

fn id_for(label: &str) -> Option<u64> {
    if label == "main" {
        Some(0)
    } else {
        label.strip_prefix("account-")?.parse().ok()
    }
}

fn color_for(id: u64) -> &'static str {
    COLORS[(id % COLORS.len() as u64) as usize]
}

/// Writes the new list first and only then makes it current.
fn commit(app: &AppHandle, registry: Registry) -> Result<(), String> {
    save_registry(&account_path(app)?, &registry)?;
    *lock(&app.state::<Accounts>().registry) = registry;
    Ok(())
}

pub fn init(app: &AppHandle) {
    let state = app.state::<Accounts>();
    match account_path(app).and_then(|path| load_registry(&path)) {
        Ok(registry) => *lock(&state.registry) = registry,
        Err(err) => {
            log::warn!("{err}");
            *lock(&state.load_error) = Some(err);
        }
    }
}

/// One menu or switcher row.
pub struct Entry {
    pub id: u64,
    pub label: String,
    pub name: String,
    pub unread: u64,
}

pub fn entries(app: &AppHandle) -> Vec<Entry> {
    let unread = crate::commands::unread_counts(app);
    app.state::<Accounts>()
        .usable()
        .into_iter()
        .map(|account| {
            let label = label_for(account.id);
            Entry {
                id: account.id,
                unread: unread.get(&label).copied().unwrap_or(0),
                label,
                name: account.name,
            }
        })
        .collect()
}

/// The account's name, but only once there is more than one to tell apart.
pub fn display_name(app: &AppHandle, label: &str) -> Option<String> {
    let state = app.state::<Accounts>();
    let accounts = state.usable();
    if accounts.len() < 2 {
        return None;
    }
    let id = id_for(label)?;
    accounts
        .into_iter()
        .find(|account| account.id == id)
        .map(|account| account.name)
}

fn title_for(app: &AppHandle, label: &str) -> String {
    match display_name(app, label) {
        Some(name) => format!("{APP_TITLE} · {name}"),
        None => APP_TITLE.into(),
    }
}

/// Brings titles, menus and every page's account list up to date.
pub fn refresh(app: &AppHandle) {
    for window in app.webview_windows().values() {
        let _ = window.set_title(&title_for(app, window.label()));
        let _ = window.eval("window.__waDeskAccountsChanged?.()");
    }
    crate::menus::refresh(app);
}

pub fn remember_window(app: &AppHandle, label: &str) {
    let changed = {
        let state = app.state::<Accounts>();
        let mut active = lock(&state.active_window);
        let changed = *active != label;
        *active = label.into();
        changed
    };
    if changed {
        crate::menus::refresh(app);
    }
}

pub fn active_label(app: &AppHandle) -> String {
    lock(&app.state::<Accounts>().active_window).clone()
}

pub fn active_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(&active_label(app))
        .or_else(|| app.get_webview_window("main"))
        .or_else(|| app.webview_windows().into_values().next())
}

pub fn show_window(window: &WebviewWindow) -> tauri::Result<()> {
    window.show()?;
    window.unminimize()?;
    window.set_focus()
}

#[derive(Serialize)]
pub struct AccountList {
    current: String,
    supported: bool,
    open_on_start: bool,
    error: Option<String>,
    accounts: Vec<AccountEntry>,
}

#[derive(Serialize)]
struct AccountEntry {
    id: u64,
    label: String,
    name: String,
    color: &'static str,
    unread: u64,
    open: bool,
}

#[tauri::command]
pub fn list_accounts(window: WebviewWindow) -> AccountList {
    let app = window.app_handle();
    let state = app.state::<Accounts>();
    let accounts = entries(app)
        .into_iter()
        .map(|entry| AccountEntry {
            id: entry.id,
            color: color_for(entry.id),
            open: app.get_webview_window(&entry.label).is_some(),
            label: entry.label,
            name: entry.name,
            unread: entry.unread,
        })
        .collect();
    let error = lock(&state.load_error).clone();
    AccountList {
        current: window.label().into(),
        supported: state.supported,
        open_on_start: state.snapshot().open_on_start,
        error,
        accounts,
    }
}

#[tauri::command]
pub async fn add_account(app: AppHandle, name: String) -> Result<(), String> {
    let state = app.state::<Accounts>();
    state.check_support()?;
    state.check_writable()?;
    let window = {
        let _operation = state.operations.lock().await;
        let mut registry = state.snapshot();
        let name = registry.checked_name(&name, None)?;
        let id = registry.next_id;
        registry.next_id += 1;
        registry.accounts.push(Account { id, name });
        // Saved before the profile exists, so its ID is never handed out twice.
        commit(&app, registry)?;
        create_window(&app, id, false)
    };
    refresh(&app);
    window
        .and_then(|window| show_window(&window))
        .map_err(|err| format!("Akun tersimpan, tetapi jendelanya gagal dibuka: {err}"))
}

#[tauri::command]
pub async fn open_account(app: AppHandle, id: u64) -> Result<(), String> {
    let state = app.state::<Accounts>();
    let _operation = state.operations.lock().await;
    if !state.usable().iter().any(|account| account.id == id) {
        return Err(if id == 0 {
            "Akun tidak ditemukan.".into()
        } else {
            state
                .check_support()
                .err()
                .unwrap_or_else(|| "Akun tidak ditemukan.".into())
        });
    }
    open_window(&app, id)
}

/// Opens the account at a 0-based position in the list, for Cmd/Ctrl+1…9.
#[tauri::command]
pub async fn open_account_at(app: AppHandle, index: usize) -> Result<(), String> {
    let id = app
        .state::<Accounts>()
        .usable()
        .get(index)
        .map(|account| account.id)
        .ok_or("Tidak ada akun di urutan itu.")?;
    open_account(app, id).await
}

#[tauri::command]
pub async fn show_all_accounts(app: AppHandle) -> Result<(), String> {
    let state = app.state::<Accounts>();
    let _operation = state.operations.lock().await;
    let active = active_window(&app);
    for account in state.usable() {
        open_window(&app, account.id)?;
    }
    // Leave the window the person was using in front.
    if let Some(window) = active {
        let _ = show_window(&window);
    }
    Ok(())
}

#[tauri::command]
pub async fn rename_account(app: AppHandle, id: u64, name: String) -> Result<(), String> {
    let state = app.state::<Accounts>();
    state.check_writable()?;
    {
        let _operation = state.operations.lock().await;
        let mut registry = state.snapshot();
        let name = registry.checked_name(&name, Some(id))?;
        let position = registry.position(id).ok_or("Akun tidak ditemukan.")?;
        registry.accounts[position].name = name;
        commit(&app, registry)?;
    }
    refresh(&app);
    Ok(())
}

/// Moves an account up (negative) or down (positive) in the list.
#[tauri::command]
pub async fn move_account(app: AppHandle, id: u64, offset: i32) -> Result<(), String> {
    let state = app.state::<Accounts>();
    state.check_writable()?;
    {
        let _operation = state.operations.lock().await;
        let mut registry = state.snapshot();
        let from = registry.position(id).ok_or("Akun tidak ditemukan.")?;
        let to =
            (from as i64 + offset as i64).clamp(0, registry.accounts.len() as i64 - 1) as usize;
        if from == to {
            return Ok(());
        }
        let account = registry.accounts.remove(from);
        registry.accounts.insert(to, account);
        commit(&app, registry)?;
    }
    refresh(&app);
    Ok(())
}

/// Removes an added account, closes its window and deletes its login data.
#[tauri::command]
pub async fn remove_account(app: AppHandle, id: u64) -> Result<(), String> {
    if id == 0 {
        return Err("Akun utama tidak bisa dihapus.".into());
    }
    let state = app.state::<Accounts>();
    state.check_writable()?;
    {
        let _operation = state.operations.lock().await;
        let mut registry = state.snapshot();
        let position = registry.position(id).ok_or("Akun tidak ditemukan.")?;
        registry.accounts.remove(position);
        commit(&app, registry)?;
        if let Some(window) = app.get_webview_window(&label_for(id)) {
            // A closed WebView can keep its profile busy until the app quits,
            // so log the account out now: stop the page, then clear its data.
            // The emptied profile folder is removed at the next start.
            let _ = window.hide();
            if let Ok(blank) = "about:blank".parse() {
                let _ = window.navigate(blank);
            }
            pause(300).await;
            let _ = window.clear_all_browsing_data();
            pause(500).await;
            let _ = window.destroy();
        }
    }
    refresh(&app);
    forget_profile(app, id);
    Ok(())
}

#[tauri::command]
pub async fn set_open_on_start(app: AppHandle, enabled: bool) -> Result<(), String> {
    let state = app.state::<Accounts>();
    state.check_writable()?;
    {
        let _operation = state.operations.lock().await;
        let mut registry = state.snapshot();
        registry.open_on_start = enabled;
        commit(&app, registry)?;
    }
    refresh(&app);
    Ok(())
}

#[derive(Serialize)]
pub struct SharedSettings {
    theme: Option<String>,
    badge_enabled: Option<bool>,
    privacy: bool,
    muted: bool,
}

#[tauri::command]
pub fn get_shared_settings(app: AppHandle) -> SharedSettings {
    let state = app.state::<Accounts>();
    let registry = state.snapshot();
    let transient = lock(&state.transient);
    SharedSettings {
        theme: registry.theme,
        badge_enabled: registry.badge_enabled,
        privacy: transient.privacy,
        muted: transient.muted,
    }
}

/// Stores a setting changed in one window and applies it in all the others.
/// Theme and the unread badge are saved; privacy and mute last until quit.
#[tauri::command]
pub async fn share_setting(
    window: WebviewWindow,
    key: String,
    value: serde_json::Value,
) -> Result<(), String> {
    let app = window.app_handle();
    let state = app.state::<Accounts>();
    match (key.as_str(), &value) {
        ("theme", serde_json::Value::String(theme)) if THEMES.contains(&theme.as_str()) => {
            state.check_writable()?;
            let _operation = state.operations.lock().await;
            let mut registry = state.snapshot();
            registry.theme = Some(theme.clone());
            commit(app, registry)?;
        }
        ("badge", serde_json::Value::Bool(enabled)) => {
            state.check_writable()?;
            let _operation = state.operations.lock().await;
            let mut registry = state.snapshot();
            registry.badge_enabled = Some(*enabled);
            commit(app, registry)?;
        }
        ("privacy", serde_json::Value::Bool(active)) => lock(&state.transient).privacy = *active,
        ("mute", serde_json::Value::Bool(muted)) => lock(&state.transient).muted = *muted,
        _ => return Err("Pengaturan tidak dikenal.".into()),
    }
    let script = format!(
        "window.__waDeskApplySetting?.({}, {})",
        serde_json::to_string(&key).map_err(|err| err.to_string())?,
        value
    );
    for other in app.webview_windows().values() {
        if other.label() != window.label() {
            let _ = other.eval(&script);
        }
    }
    Ok(())
}

fn open_window(app: &AppHandle, id: u64) -> Result<(), String> {
    let result = match app.get_webview_window(&label_for(id)) {
        Some(window) => show_window(&window),
        None => create_window(app, id, true).map(|_| ()),
    };
    result.map_err(|err| format!("Gagal membuka akun: {err}"))
}

/// Creates the primary window, and with "open on start" the other accounts
/// hidden, so their notifications and unread counts arrive right away.
pub fn create_startup_windows(app: &AppHandle) -> tauri::Result<()> {
    create_window(app, 0, true)?;
    let state = app.state::<Accounts>();
    if !state.snapshot().open_on_start {
        return Ok(());
    }
    for account in state.usable().into_iter().filter(|account| account.id != 0) {
        if let Err(err) = create_window(app, account.id, false) {
            log::warn!("Gagal membuka akun {}: {err}", account.name);
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
const STORE_PREFIX: [u8; 8] = *b"WADesk\0\x01";

#[cfg(target_os = "macos")]
fn store_identifier(id: u64) -> [u8; 16] {
    // IDs are append-only. Never change the namespace or reuse a saved ID.
    let mut identifier = [0; 16];
    identifier[..8].copy_from_slice(&STORE_PREFIX);
    identifier[8..].copy_from_slice(&id.to_be_bytes());
    identifier
}

#[cfg(target_os = "macos")]
fn store_account(identifier: &[u8; 16]) -> Option<u64> {
    (identifier[..8] == STORE_PREFIX)
        .then(|| u64::from_be_bytes(identifier[8..].try_into().unwrap()))
}

#[cfg(not(target_os = "macos"))]
fn profiles_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_local_data_dir()?.join("accounts"))
}

fn create_window(app: &AppHandle, id: u64, visible: bool) -> tauri::Result<WebviewWindow> {
    let url = "https://web.whatsapp.com"
        .parse()
        .expect("valid WhatsApp URL");
    let platform = if cfg!(target_os = "windows") {
        "Windows NT 10.0; Win64; x64"
    } else if cfg!(target_os = "macos") {
        "Macintosh; Intel Mac OS X 10_15_7"
    } else {
        "X11; Linux x86_64"
    };
    let user_agent = format!(
        "Mozilla/5.0 ({platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36"
    );
    let label = label_for(id);
    let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::External(url))
        .title(title_for(app, &label))
        .visible(visible)
        .inner_size(1100.0, 750.0)
        .min_inner_size(450.0, 320.0)
        .resizable(true)
        // Let WhatsApp Web receive file drops through DOM drag events.
        .disable_drag_drop_handler()
        .devtools(true)
        .user_agent(&user_agent)
        .on_document_title_changed(|window, _| {
            let _ = window.set_title(&title_for(window.app_handle(), window.label()));
        })
        .on_page_load(|window, payload| {
            let loaded = matches!(payload.event(), tauri::webview::PageLoadEvent::Finished);
            window
                .state::<crate::links::LoadedPages>()
                .set(window.label(), loaded);
            if loaded {
                crate::applock::sync_window(&window);
            } else {
                window
                    .state::<crate::downloads::Downloads>()
                    .cancel_window(window.label());
            }
        })
        .initialization_script(include_str!("../assets/injected.js"));
    // Keep the default WebView data store for the original login.
    let builder = if id == 0 {
        builder
    } else {
        #[cfg(target_os = "macos")]
        let builder = builder.data_store_identifier(store_identifier(id));
        #[cfg(not(target_os = "macos"))]
        let builder = builder.data_directory(profiles_dir(app)?.join(&label));
        builder
    };
    let window = builder.build()?;
    #[cfg(target_os = "macos")]
    if let Err(err) = window.with_webview(|view| {
        use objc2::{msg_send, runtime::AnyObject, sel};

        // Repeated sticker grids can pin all 512 dispatch workers in WebCore's
        // AsyncImageDecoder, blocking even unrelated synchronous Blob IPC.
        // Decode animated frames synchronously while keeping playback enabled.
        // SAFETY: Tauri supplies a live WKWebView on the main thread. These
        // borrowed objects stay within the callback. The setter is private SPI.
        unsafe {
            let webview = view.inner().cast::<AnyObject>();
            let config: *mut AnyObject = msg_send![webview, configuration];
            let prefs: *mut AnyObject = msg_send![config, preferences];
            let supported: bool =
                msg_send![prefs, respondsToSelector: sel!(_setAnimatedImageAsyncDecodingEnabled:)];
            if supported {
                let _: () = msg_send![prefs, _setAnimatedImageAsyncDecodingEnabled: false];
            } else {
                log::warn!("WebKit animated image decoding preference unavailable");
            }
        }
    }) {
        log::warn!("Could not configure WebKit image decoding: {err}");
    }
    Ok(window)
}

async fn pause(millis: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        std::thread::sleep(Duration::from_millis(millis))
    })
    .await;
}

#[cfg(target_os = "macos")]
async fn delete_profile(app: &AppHandle, id: u64) -> Result<(), String> {
    app.remove_data_store(store_identifier(id))
        .await
        .map_err(|err| err.to_string())
}

#[cfg(not(target_os = "macos"))]
async fn delete_profile(app: &AppHandle, id: u64) -> Result<(), String> {
    let dir = profiles_dir(app)
        .map_err(|err| err.to_string())?
        .join(label_for(id));
    match fs::remove_dir_all(dir) {
        Err(err) if err.kind() != io::ErrorKind::NotFound => Err(err.to_string()),
        _ => Ok(()),
    }
}

/// Deletes a removed account's login data once its WebView has let go of it.
fn forget_profile(app: AppHandle, id: u64) {
    tauri::async_runtime::spawn(async move {
        let mut last_error = String::new();
        for attempt in 1..=5 {
            pause(400 * attempt).await;
            match delete_profile(&app, id).await {
                Ok(()) => return,
                Err(err) => last_error = err,
            }
        }
        log::warn!(
            "Data akun {id} belum terhapus ({last_error}); dicoba lagi saat aplikasi dibuka."
        );
    });
}

/// Deletes login data left by accounts removed in an earlier run.
pub fn clean_removed_profiles(app: &AppHandle) {
    let state = app.state::<Accounts>();
    if !state.supported || lock(&state.load_error).is_some() {
        return;
    }
    let registry = state.snapshot();
    let keep: HashSet<u64> = registry.accounts.iter().map(|account| account.id).collect();
    // Only IDs handed out before this snapshot, never one being added now.
    let removed = move |id: u64| id != 0 && id < registry.next_id && !keep.contains(&id);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        #[cfg(target_os = "macos")]
        let ids: Vec<u64> = match app.fetch_data_store_identifiers().await {
            Ok(identifiers) => identifiers.iter().filter_map(store_account).collect(),
            Err(err) => return log::warn!("Gagal membaca data akun: {err}"),
        };
        #[cfg(not(target_os = "macos"))]
        let ids: Vec<u64> = profiles_dir(&app)
            .ok()
            .and_then(|dir| fs::read_dir(dir).ok())
            .into_iter()
            .flatten()
            .filter_map(|entry| id_for(entry.ok()?.file_name().to_str()?))
            .collect();
        for id in ids.into_iter().filter(|id| removed(*id)) {
            if let Err(err) = delete_profile(&app, id).await {
                log::warn!("Gagal menghapus data akun {id}: {err}");
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_name_lists_keep_their_profile_ids() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config/accounts.json");
        assert_eq!(load_registry(&path).unwrap(), Registry::default());

        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, r#"["Kerja","Pribadi"]"#).unwrap();
        let registry = load_registry(&path).unwrap();
        let ids: Vec<_> = registry
            .accounts
            .iter()
            .map(|a| (a.id, a.name.as_str()))
            .collect();
        assert_eq!(ids, [(0, PRIMARY_NAME), (1, "Kerja"), (2, "Pribadi")]);
        assert_eq!(registry.next_id, 3);
        assert!(registry.open_on_start);

        save_registry(&path, &registry).unwrap();
        assert_eq!(load_registry(&path).unwrap(), registry);
    }

    #[test]
    fn removed_ids_are_never_reused_and_damage_is_repaired() {
        let registry = Registry {
            next_id: 2,
            accounts: vec![
                Account {
                    id: 4,
                    name: "Kerja".into(),
                },
                Account {
                    id: 4,
                    name: "Ganda".into(),
                },
            ],
            theme: Some("neon".into()),
            ..Registry::default()
        }
        .normalized();
        assert_eq!(registry.accounts[0].id, 0);
        assert_eq!(registry.accounts.len(), 2);
        assert_eq!(registry.next_id, 5);
        assert_eq!(registry.theme, None);
    }

    #[test]
    fn names_are_trimmed_unique_and_bounded() {
        let mut registry = Registry::default();
        registry.accounts.push(Account {
            id: 1,
            name: "Kerja".into(),
        });
        assert_eq!(registry.checked_name("  Toko  ", None).unwrap(), "Toko");
        assert!(registry.checked_name("kerja", None).is_err());
        assert_eq!(registry.checked_name("KERJA", Some(1)).unwrap(), "KERJA");
        assert!(registry.checked_name("akun utama", Some(1)).is_err());
        assert!(registry.checked_name("   ", None).is_err());
        assert!(registry.checked_name(&"a".repeat(41), None).is_err());
        assert!(registry.checked_name("a\nb", None).is_err());
    }

    #[test]
    fn labels_round_trip_and_colors_are_stable() {
        for id in [0, 1, 12] {
            assert_eq!(id_for(&label_for(id)), Some(id));
        }
        assert_eq!(id_for("account-x"), None);
        assert_eq!(color_for(0), COLORS[0]);
        assert_eq!(color_for(8), COLORS[0]);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_profiles_have_distinct_ids_and_parse_the_system_version() {
        assert_ne!(store_identifier(1), store_identifier(2));
        assert_eq!(&store_identifier(1)[8..], &1u64.to_be_bytes());
        assert_eq!(store_account(&store_identifier(7)), Some(7));
        assert_eq!(store_account(&[0; 16]), None);
        assert_eq!(macos_major(b"14.0\n"), Some(14));
        assert_eq!(macos_major(b"13.7.2\n"), Some(13));
        assert_eq!(macos_major(b""), None);
    }
}
