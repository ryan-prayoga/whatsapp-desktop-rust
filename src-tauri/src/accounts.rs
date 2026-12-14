use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const PRIMARY_NAME: &str = "Akun utama";

pub struct Accounts {
    operations: tauri::async_runtime::Mutex<()>,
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
            active_window: Mutex::new("main".into()),
            supported,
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

#[derive(Serialize)]
pub struct AccountList {
    current: String,
    supported: bool,
    accounts: Vec<AccountEntry>,
}

#[derive(Serialize)]
struct AccountEntry {
    id: usize,
    label: String,
    name: String,
}

fn account_label(id: usize) -> String {
    if id == 0 {
        "main".into()
    } else {
        format!("account-{id}")
    }
}

fn account_path(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join("accounts.json"))
}

fn load_accounts(path: &Path) -> Result<Vec<String>, String> {
    match fs::read(path) {
        Ok(data) => serde_json::from_slice(&data)
            .map_err(|err| format!("Daftar akun tidak bisa dibaca: {err}")),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(err) => Err(format!("Daftar akun tidak bisa dibuka: {err}")),
    }
}

fn save_accounts(path: &Path, names: &[String]) -> Result<(), Box<dyn std::error::Error>> {
    let dir = path.parent().expect("account config directory");
    fs::create_dir_all(dir)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    serde_json::to_writer(&mut temp, names)?;
    temp.as_file().sync_all()?;
    temp.persist(path)?;
    Ok(())
}

pub fn remember_window(app: &AppHandle, label: &str) {
    if let Ok(mut active) = app.state::<Accounts>().active_window.lock() {
        *active = label.into();
    }
}

pub fn active_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.state::<Accounts>()
        .active_window
        .lock()
        .ok()
        .and_then(|label| app.get_webview_window(&label))
        .or_else(|| app.get_webview_window("main"))
        .or_else(|| app.webview_windows().into_values().next())
}

pub fn show_window(window: &WebviewWindow) -> tauri::Result<()> {
    window.show()?;
    window.unminimize()?;
    window.set_focus()
}

#[tauri::command]
pub fn list_accounts(window: WebviewWindow) -> Result<AccountList, String> {
    let app = window.app_handle();
    let path = account_path(app).map_err(|err| err.to_string())?;
    let names = load_accounts(&path)?;
    let accounts = std::iter::once(PRIMARY_NAME)
        .chain(names.iter().map(String::as_str))
        .enumerate()
        .map(|(id, name)| AccountEntry {
            id,
            label: account_label(id),
            name: name.into(),
        })
        .collect();
    Ok(AccountList {
        current: window.label().into(),
        supported: app.state::<Accounts>().supported,
        accounts,
    })
}

#[tauri::command]
pub async fn add_account(app: AppHandle, name: String) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 40 || name.chars().any(char::is_control) {
        return Err("Gunakan nama akun sepanjang 1–40 karakter.".into());
    }
    let state = app.state::<Accounts>();
    check_support(&state)?;
    let _operation = state.operations.lock().await;
    let path = account_path(&app).map_err(|err| err.to_string())?;
    let mut names = load_accounts(&path)?;
    if std::iter::once(PRIMARY_NAME)
        .chain(names.iter().map(String::as_str))
        .any(|existing| existing.to_lowercase() == name.to_lowercase())
    {
        return Err("Nama akun sudah dipakai.".into());
    }
    let id = names.len() + 1;
    let window =
        create_window(&app, id, name, false).map_err(|err| format!("Gagal membuka akun: {err}"))?;
    names.push(name.into());
    if let Err(err) = save_accounts(&path, &names) {
        let _ = window.destroy();
        return Err(format!("Gagal menyimpan akun: {err}"));
    }
    show_window(&window).map_err(|err| format!("Gagal membuka akun: {err}"))
}

#[tauri::command]
pub async fn open_account(app: AppHandle, id: usize) -> Result<(), String> {
    let state = app.state::<Accounts>();
    let _operation = state.operations.lock().await;
    if id == 0 {
        return open_window(&app, 0, PRIMARY_NAME);
    }
    check_support(&state)?;
    let path = account_path(&app).map_err(|err| err.to_string())?;
    let names = load_accounts(&path)?;
    let name = names.get(id - 1).ok_or("Akun tidak ditemukan.")?;
    open_window(&app, id, name)
}

fn check_support(state: &Accounts) -> Result<(), String> {
    if state.supported {
        Ok(())
    } else {
        Err("Beberapa akun memerlukan macOS 14 atau yang lebih baru, Windows, atau Linux.".into())
    }
}

fn open_window(app: &AppHandle, id: usize, name: &str) -> Result<(), String> {
    let result = match app.get_webview_window(&account_label(id)) {
        Some(window) => show_window(&window),
        None => create_window(app, id, name, true).map(|_| ()),
    };
    result.map_err(|err| format!("Gagal membuka akun: {err}"))
}

#[cfg(target_os = "macos")]
fn store_identifier(id: usize) -> [u8; 16] {
    // IDs are append-only. Never change the namespace or reuse a saved ID.
    let mut identifier = *b"WADesk\0\x01\0\0\0\0\0\0\0\0";
    identifier[8..].copy_from_slice(&(id as u64).to_be_bytes());
    identifier
}

pub fn create_main_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    create_window(app, 0, PRIMARY_NAME, true)
}

fn create_window(
    app: &AppHandle,
    id: usize,
    name: &str,
    visible: bool,
) -> tauri::Result<WebviewWindow> {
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
    let title = if id == 0 {
        "WhatsApp Desk".to_owned()
    } else {
        format!("WhatsApp Desk · {name}")
    };
    let builder = WebviewWindowBuilder::new(app, account_label(id), WebviewUrl::External(url))
        .title(&title)
        .visible(visible)
        .inner_size(1100.0, 750.0)
        .min_inner_size(450.0, 320.0)
        .resizable(true)
        .devtools(true)
        .user_agent(&user_agent)
        .on_page_load(|window, payload| match payload.event() {
            tauri::webview::PageLoadEvent::Started => window
                .state::<crate::downloads::Downloads>()
                .cancel_window(window.label()),
            tauri::webview::PageLoadEvent::Finished => crate::applock::sync_window(&window),
        })
        .initialization_script(include_str!("../assets/injected.js"));
    if id == 0 {
        // The old window label and default WebView data store preserve its login.
        return builder.build();
    }

    let builder = builder.on_document_title_changed(move |window, _| {
        let _ = window.set_title(&title);
    });
    #[cfg(target_os = "macos")]
    let builder = builder.data_store_identifier(store_identifier(id));
    #[cfg(not(target_os = "macos"))]
    let builder = builder.data_directory(
        app.path()
            .app_local_data_dir()?
            .join("accounts")
            .join(account_label(id)),
    );
    builder.build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saved_accounts_keep_their_profile_slots_in_order() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config/accounts.json");
        assert!(load_accounts(&path).unwrap().is_empty());

        let mut names = vec!["Kerja".to_string()];
        save_accounts(&path, &names).unwrap();
        names.push("Pribadi".into());
        save_accounts(&path, &names).unwrap();

        assert_eq!(load_accounts(&path).unwrap(), names);
        assert_eq!(account_label(0), "main");
        assert_eq!(account_label(1), "account-1");
        assert_eq!(account_label(2), "account-2");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_profiles_have_distinct_ids_and_parse_the_system_version() {
        assert_ne!(store_identifier(1), store_identifier(2));
        assert_eq!(&store_identifier(1)[8..], &1u64.to_be_bytes());
        assert_eq!(macos_major(b"14.0\n"), Some(14));
        assert_eq!(macos_major(b"13.7.2\n"), Some(13));
        assert_eq!(macos_major(b""), None);
    }
}
