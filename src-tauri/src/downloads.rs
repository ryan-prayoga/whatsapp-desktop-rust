use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
    time::{Duration, Instant},
};

use tauri::{
    ipc::{InvokeBody, Request},
    AppHandle, State, WebviewWindow,
};
use tempfile::NamedTempFile;

const CHUNK_BYTES: usize = 256 * 1024;
const MAX_PENDING: usize = 8;
const IDLE_TIMEOUT: Duration = Duration::from_secs(300);
const PARTIALS_DIR: &str = ".whatsapp-desk-partials";
const PARTIAL_PREFIX: &str = "download-";
const PARTIAL_SUFFIX: &str = ".part";

#[derive(Default)]
pub struct Downloads(Mutex<PendingDownloads>);

#[derive(Default)]
struct PendingDownloads {
    next_id: u64,
    files: HashMap<u64, PendingDownload>,
    initialized_dirs: HashSet<PathBuf>,
}

struct PendingDownload {
    owner: String,
    file: NamedTempFile,
    destination: PathBuf,
    filename: String,
    written: u64,
    last_write: Instant,
}

impl Downloads {
    fn lock(&self) -> Result<MutexGuard<'_, PendingDownloads>, String> {
        let mut pending = self.0.lock().map_err(|err| err.to_string())?;
        pending
            .files
            .retain(|_, download| download.last_write.elapsed() < IDLE_TIMEOUT);
        Ok(pending)
    }

    pub fn recover(&self, dir: &Path) -> Result<(), String> {
        if dir.is_dir() {
            self.lock()?
                .prepare_directory(dir)
                .map_err(|err| err.to_string())?;
        }
        Ok(())
    }

    pub fn cancel_window(&self, owner: &str) {
        if let Ok(mut pending) = self.0.lock() {
            pending.files.retain(|_, download| download.owner != owner);
        }
    }
}

impl PendingDownloads {
    fn prepare_directory(&mut self, dir: &Path) -> io::Result<PathBuf> {
        let dir = dir.canonicalize()?;
        let staging = dir.join(PARTIALS_DIR);
        // Validate on every transfer. Only sweep old files once per directory.
        match fs::symlink_metadata(&staging) {
            Ok(metadata) if !metadata.is_dir() => {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "Folder unduhan sementara tidak valid",
                ));
            }
            Ok(_) if self.initialized_dirs.contains(&dir) => return Ok(dir),
            Ok(_) => {
                for entry in fs::read_dir(&staging)? {
                    let entry = entry?;
                    let name = entry.file_name();
                    if entry.file_type()?.is_file()
                        && name.to_str().is_some_and(|name| {
                            name.starts_with(PARTIAL_PREFIX) && name.ends_with(PARTIAL_SUFFIX)
                        })
                    {
                        match fs::remove_file(entry.path()) {
                            Ok(()) => {}
                            Err(err) if err.kind() == io::ErrorKind::NotFound => {}
                            Err(err) => return Err(err),
                        }
                    }
                }
            }
            Err(err) if err.kind() == io::ErrorKind::NotFound => fs::create_dir(&staging)?,
            Err(err) => return Err(err),
        }

        self.initialized_dirs.insert(dir.clone());
        Ok(dir)
    }

    fn get_mut(&mut self, id: u64, owner: &str) -> Option<&mut PendingDownload> {
        self.files
            .get_mut(&id)
            .filter(|download| download.owner == owner)
    }

    fn take(&mut self, id: u64, owner: &str) -> Option<PendingDownload> {
        self.get_mut(id, owner)?;
        self.files.remove(&id)
    }

    fn begin(&mut self, owner: &str, dir: &Path, filename: &str) -> io::Result<u64> {
        if self.files.len() >= MAX_PENDING {
            return Err(io::Error::new(
                io::ErrorKind::WouldBlock,
                "Terlalu banyak unduhan berjalan.",
            ));
        }
        fs::create_dir_all(dir)?;
        let dir = self.prepare_directory(dir)?;
        let download = PendingDownload::new(owner, dir, filename)?;

        self.next_id += 1;
        self.files.insert(self.next_id, download);
        Ok(self.next_id)
    }
}

impl PendingDownload {
    fn new(owner: &str, destination: PathBuf, filename: &str) -> io::Result<Self> {
        let file = tempfile::Builder::new()
            .prefix(PARTIAL_PREFIX)
            .suffix(PARTIAL_SUFFIX)
            .tempfile_in(destination.join(PARTIALS_DIR))?;
        let filename = Path::new(filename)
            .file_name()
            .and_then(|name| name.to_str())
            .filter(|name| !name.is_empty())
            .unwrap_or("whatsapp_file")
            .to_owned();

        Ok(Self {
            owner: owner.into(),
            file,
            destination,
            filename,
            written: 0,
            last_write: Instant::now(),
        })
    }

    fn append(&mut self, offset: u64, bytes: &[u8]) -> io::Result<()> {
        if offset != self.written || bytes.is_empty() || bytes.len() > CHUNK_BYTES {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "Potongan unduhan tidak valid",
            ));
        }

        self.file.write_all(bytes)?;
        self.written += bytes.len() as u64;
        self.last_write = Instant::now();
        Ok(())
    }

    fn finish(mut self, size: u64) -> io::Result<PathBuf> {
        if size != self.written {
            return Err(io::Error::new(
                io::ErrorKind::UnexpectedEof,
                "Unduhan belum lengkap",
            ));
        }

        self.file.as_file().sync_all()?;
        let dir = &self.destination;
        let name = Path::new(&self.filename);
        let stem = name
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("download");
        let extension = name.extension().and_then(|ext| ext.to_str());
        for counter in 0u64.. {
            let suffix = if counter == 0 {
                String::new()
            } else {
                format!(" ({counter})")
            };
            let ext = extension.map(|v| format!(".{v}")).unwrap_or_default();
            let limit = 255usize.saturating_sub(suffix.len() + ext.len());
            let mut end = stem.len().min(limit);
            while !stem.is_char_boundary(end) {
                end -= 1;
            }
            if end == 0 {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "Nama berkas terlalu panjang",
                ));
            }
            let target = dir.join(format!("{}{suffix}{ext}", &stem[..end]));
            match self.file.persist_noclobber(&target) {
                Ok(_) => return Ok(target),
                Err(err) if err.error.kind() == io::ErrorKind::AlreadyExists => {
                    self.file = err.file;
                }
                Err(err) => return Err(err.error),
            }
        }
        unreachable!("an unbounded sequence of filenames")
    }
}

#[tauri::command]
pub fn begin_download(
    app: AppHandle,
    window: WebviewWindow,
    downloads: State<'_, Downloads>,
    filename: String,
) -> Result<u64, String> {
    let dir = super::commands::get_effective_download_dir(&app);
    downloads
        .lock()?
        .begin(window.label(), &dir, &filename)
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub fn append_download(
    window: WebviewWindow,
    downloads: State<'_, Downloads>,
    request: Request<'_>,
) -> Result<(), String> {
    let header = |name| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.parse::<u64>().ok())
            .ok_or("Metadata unduhan tidak valid.")
    };
    let id = header("x-download-id")?;
    let offset = header("x-download-offset")?;
    let mut pending = downloads.lock()?;
    let download = pending
        .get_mut(id, window.label())
        .ok_or("Unduhan sudah berakhir.")?;

    let result = match request.body() {
        InvokeBody::Raw(bytes) => download
            .append(offset, bytes)
            .map_err(|err| err.to_string()),
        InvokeBody::Json(value) => {
            // Tauri serializes Uint8Array as a JSON array when the webview falls back to postMessage.
            value
                .as_array()
                .filter(|bytes| bytes.len() <= CHUNK_BYTES)
                .and_then(|bytes| {
                    bytes
                        .iter()
                        .map(|byte| u8::try_from(byte.as_u64()?).ok())
                        .collect::<Option<Vec<_>>>()
                })
                .ok_or_else(|| "Potongan unduhan tidak valid.".to_owned())
                .and_then(|bytes| {
                    download
                        .append(offset, &bytes)
                        .map_err(|err| err.to_string())
                })
        }
    };

    if result.is_err() {
        pending.files.remove(&id);
    }
    result
}

#[tauri::command]
pub async fn finish_download(
    window: WebviewWindow,
    downloads: State<'_, Downloads>,
    id: u64,
    size: u64,
) -> Result<(), String> {
    let download = downloads
        .lock()?
        .take(id, window.label())
        .ok_or("Unduhan sudah berakhir.")?;
    tauri::async_runtime::spawn_blocking(move || download.finish(size))
        .await
        .map_err(|err| err.to_string())?
        .map(|_| ())
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub fn cancel_download(
    window: WebviewWindow,
    downloads: State<'_, Downloads>,
    id: u64,
) -> Result<(), String> {
    downloads.lock()?.take(id, window.label());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn publishes_complete_files_without_overwriting() {
        let dir = tempfile::tempdir().unwrap();
        let original = dir.path().join("example.pdf");
        fs::write(&original, b"existing").unwrap();

        let mut pending = PendingDownloads::default();
        let id = pending.begin("main", dir.path(), "../example.pdf").unwrap();
        let mut download = pending.files.remove(&id).unwrap();
        download.append(0, b"first").unwrap();
        download.append(5, b"second").unwrap();
        let saved = download.finish(11).unwrap();

        assert_eq!(
            saved,
            dir.path().canonicalize().unwrap().join("example (1).pdf")
        );
        assert_eq!(fs::read(saved).unwrap(), b"firstsecond");
        assert_eq!(fs::read(original).unwrap(), b"existing");
        assert_eq!(
            fs::read_dir(dir.path().join(PARTIALS_DIR)).unwrap().count(),
            0
        );
    }

    #[test]
    fn rejects_invalid_chunks_and_removes_incomplete_files() {
        let dir = tempfile::tempdir().unwrap();
        let mut pending = PendingDownloads::default();
        let id = pending.begin("main", dir.path(), "example.pdf").unwrap();
        let mut download = pending.files.remove(&id).unwrap();
        assert!(download.append(1, b"wrong offset").is_err());
        assert!(download.append(0, &vec![0; CHUNK_BYTES + 1]).is_err());
        download.append(0, b"valid").unwrap();
        assert!(download.finish(6).is_err());
        assert_eq!(
            fs::read_dir(dir.path().join(PARTIALS_DIR)).unwrap().count(),
            0
        );

        let id = pending.begin("main", dir.path(), "cancelled.pdf").unwrap();
        drop(pending.files.remove(&id));
        assert_eq!(
            fs::read_dir(dir.path().join(PARTIALS_DIR)).unwrap().count(),
            0
        );
    }

    #[test]
    fn cleans_up_after_reload_and_recovers_after_an_interrupted_process() {
        let dir = tempfile::tempdir().unwrap();
        let downloads = Downloads::default();
        let id = downloads
            .lock()
            .unwrap()
            .begin("main", dir.path(), "one.pdf")
            .unwrap();
        let partial = downloads.lock().unwrap().files[&id].file.path().to_owned();
        let other_id = downloads
            .lock()
            .unwrap()
            .begin("account-1", dir.path(), "two.pdf")
            .unwrap();
        let other_partial = downloads.lock().unwrap().files[&other_id]
            .file
            .path()
            .to_owned();
        assert!(downloads
            .lock()
            .unwrap()
            .get_mut(other_id, "main")
            .is_none());
        assert!(downloads.lock().unwrap().take(other_id, "main").is_none());
        downloads.recover(dir.path()).unwrap();
        assert!(partial.exists());
        downloads.cancel_window("main");
        assert!(!partial.exists());
        assert!(other_partial.exists());
        downloads.cancel_window("account-1");

        let staging = dir.path().join(PARTIALS_DIR);
        let abandoned = staging.join("download-abandoned.part");
        let unrelated = staging.join("keep.txt");
        fs::write(&abandoned, b"partial").unwrap();
        fs::write(&unrelated, b"keep").unwrap();
        Downloads::default().recover(dir.path()).unwrap();
        assert!(!abandoned.exists());
        assert!(unrelated.exists());
    }

    #[test]
    fn recreates_staging_and_preserves_long_unicode_duplicates() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("folder");
        let mut pending = PendingDownloads::default();
        let name = format!("{}x.pdf", "é".repeat(125));
        for n in 0..3 {
            if n == 2 {
                fs::remove_dir_all(&dir).unwrap();
            }
            let id = pending.begin("main", &dir, &name).unwrap();
            let target = pending.files.remove(&id).unwrap().finish(0).unwrap();
            let saved = target.file_name().unwrap().to_str().unwrap();
            assert!(saved.len() <= 255);
            assert!(saved.ends_with(if n == 1 { " (1).pdf" } else { ".pdf" }));
        }
    }
}
