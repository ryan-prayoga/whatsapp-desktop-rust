# WhatsApp Desk (Rust Edition) 🦀⚡

Klien desktop WhatsApp berbasis Rust dan Tauri v2 menggunakan WebKit di macOS, WebView2 di Windows dan WebKitGTK di Linux.

[![Download Latest Release](https://img.shields.io/github/v/release/ryan-prayoga/whatsapp-desktop-rust?label=Download%20v0.3.9&color=00a884)](https://github.com/ryan-prayoga/whatsapp-desktop-rust/releases/latest)

### 📥 Unduh Installer (Multi-Platform)

| Sistem Operasi | Berkas Installer | Tipe |
| :--- | :--- | :--- |
| **macOS** | [**WhatsApp.Desk_0.3.9_universal.dmg**](https://github.com/ryan-prayoga/whatsapp-desktop-rust/releases/latest/download/WhatsApp.Desk_0.3.9_universal.dmg) | Universal (Apple Silicon & Intel) |
| **Windows** | [**WhatsApp.Desk_0.3.9_x64-setup.exe**](https://github.com/ryan-prayoga/whatsapp-desktop-rust/releases/latest/download/WhatsApp.Desk_0.3.9_x64-setup.exe) | Setup Installer (.exe) |
| **Windows** | [**WhatsApp.Desk_0.3.9_x64_en-US.msi**](https://github.com/ryan-prayoga/whatsapp-desktop-rust/releases/latest/download/WhatsApp.Desk_0.3.9_x64_en-US.msi) | Windows MSI Installer |
| **Linux** | [**WhatsApp.Desk_0.3.9_amd64.deb**](https://github.com/ryan-prayoga/whatsapp-desktop-rust/releases/latest/download/WhatsApp.Desk_0.3.9_amd64.deb) | Debian / Ubuntu / Mint (.deb) |
| **Linux** | [**WhatsApp.Desk_0.3.9_amd64.AppImage**](https://github.com/ryan-prayoga/whatsapp-desktop-rust/releases/latest/download/WhatsApp.Desk_0.3.9_amd64.AppImage) | Universal Portable (.AppImage) |
| **Linux** | [**WhatsApp.Desk-0.3.9-1.x86_64.rpm**](https://github.com/ryan-prayoga/whatsapp-desktop-rust/releases/latest/download/WhatsApp.Desk-0.3.9-1.x86_64.rpm) | Fedora / RHEL / openSUSE (.rpm) |

---

## Performa dan pengujian

Konsumsi memori dan waktu muat bergantung pada sistem, WebView, isi percakapan dan media. [Laporan QC](QC.md) mencantumkan metode pengukuran dan batas uji.

Setelah memasang dependensi, jalankan `pnpm test` dan `cargo test --locked --manifest-path src-tauri/Cargo.toml`. Untuk regresi WebKit dan Chromium, jalankan `pnpm exec playwright install webkit chromium` lalu `pnpm run qc:browser`.

## ✨ Fitur Utama

- **Beberapa Akun:** Buka **Pusat Kontrol** (`Cmd/Ctrl + ,`) atau pilih **Kelola Akun…** di tray, masukkan nama seperti *Kerja*, pilih **Tambah akun**, lalu pindai QR di jendela baru. Setiap akun punya jendela dan sesi login sendiri, ditandai tombol berinisial di bilah kiri WhatsApp dan namanya di judul jendela.
  - **Pindah akun:** `Cmd/Ctrl + 1…9`, klik tombol berinisial di bilah kiri, menu **Window** (macOS), atau daftar akun di tray. Jumlah pesan belum dibaca tampil per akun di tray, di tombol akun, dan di Pusat Kontrol; badge Dock menjumlahkan semua akun.
  - **Kelola:** ganti nama, ubah urutan (menentukan shortcut), dan hapus akun dari Pusat Kontrol. Menghapus akun menutup jendelanya dan menghapus sesi login-nya dari perangkat. Akun utama tidak bisa dihapus.
  - **Saat aplikasi dibuka**, akun tambahan ikut dibuka di latar agar notifikasinya tetap masuk (bisa dimatikan di Pusat Kontrol). Notifikasi menyebut nama akunnya, dan di macOS mengekliknya membuka jendela akun itu langsung di chat pengirimnya.
  - Tema, indikator jumlah belum dibaca, Mode Privasi, dan senyap audio berlaku untuk semua akun sekaligus.
  - Tersedia di Windows, Linux, dan macOS 14 ke atas.
- **Sesi Login Persisten:** Kredensial dan sesi WhatsApp Web tersimpan rapi di direktori profil lokal pengguna.
- **Mode Privasi (Anti-Intip):** Tekan `Cmd/Ctrl + Shift + P` untuk menyamarkan (*blur*) pesan, gambar, dan nama kontak di tempat umum. Arahkan mouse ke pesan untuk membacanya.
- **Kunci Aplikasi dengan Touch ID (macOS):** Aktifkan **Kunci Aplikasi** di Pusat Kontrol (`Cmd + ,`). Aplikasi terkunci saat dibuka, saat jendela ditutup ke tray, setelah tidak dipakai selama durasi pilihan (1, 5, 15, 30 menit, 1 jam, atau tidak pernah; bawaan 5 menit), atau saat menekan ikon gembok di sidebar WhatsApp, `Cmd + Shift + L`, atau **Kunci Sekarang** di tray. Buka dengan Touch ID, atau kata sandi Mac jika Touch ID tidak tersedia. Mengaktifkan dan mematikan kunci juga meminta autentikasi. Selama terkunci, notifikasi hanya menampilkan "Pesan baru" tanpa nama pengirim atau isi pesan.
- **Always on Top (Pin Window):** Tekan `Cmd/Ctrl + Shift + T` untuk menyematkan jendela agar selalu berada di posisi paling depan.
- **Mute Audio Seketika:** Tekan `Cmd/Ctrl + Shift + M` untuk mematikan/menyalakan semua audio notifikasi chat.
- **Penyimpanan Unduhan Chat Permanen:** Tindakan unduh menyimpan berkas, gambar, dan PDF ke `Downloads/WhatsApp Downloads` atau folder pilihan pengguna. Membuka pratinjau PDF hanya menampilkan dokumen.
- **Badge Unread di Dock (macOS):** Badge hanya menampilkan jumlah positif dari tab Chat atau judul WhatsApp Web. Jika angkanya nol atau tidak tersedia, badge dikosongkan.
- **Menu Bar & Tray Icon:** Menu bar native Cocoa di macOS (`Cmd+C`, `Cmd+V`, `Cmd+A`, `Cmd+Z`) dan System Tray terintegrasi di semua platform.
- **Pencegatan Link Eksternal:** Tautan tautan luar otomatis dibuka di browser default sistem tanpa mengganggu jendela WhatsApp.
- **Buka Link wa.me di Aplikasi:** Di halaman wa.me, izinkan browser membuka **WhatsApp Desk**. Chat ke nomor itu terbuka di akun yang terakhir aktif dengan teks yang sudah terisi, tanpa terkirim otomatis. Tombol **WhatsApp Web** di halaman yang sama tetap membuka browser.
- **Proteksi Single-Instance:** Mencegah aplikasi terbuka ganda. Membuka aplikasi lagi akan langsung memfokuskan jendela yang sudah aktif.
- **Auto-Start saat Booting:** Dukungan peluncuran otomatis saat komputer menyala lewat sistem LaunchAgent / Registry.

---

## ⌨️ Pintasan Keyboard (Keyboard Shortcuts)

| macOS | Windows / Linux | Fungsi |
| :--- | :--- | :--- |
| `Cmd + Shift + P` | `Ctrl + Shift + P` | Toggle Mode Privasi (blur obrolan & media) |
| `Cmd + Shift + T` | `Ctrl + Shift + T` | Toggle Always on Top (pin jendela ke paling depan) |
| `Cmd + Shift + M` | `Ctrl + Shift + M` | Toggle Mute seluruh suara notifikasi |
| `Cmd + Shift + L` | — | Kunci aplikasi sekarang (buka dengan Touch ID) |
| `Cmd + Shift + D` | `Ctrl + Shift + D` | Buka folder penyimpanan unduhan chat |
| `Cmd + ,` | `Ctrl + ,` | Buka Pusat Kontrol / Pengaturan Cepat |
| `Cmd + R` / `F5` | `Ctrl + R` / `F5` | Reload percakapan WhatsApp |
| `Cmd + Shift + R` | `Ctrl + Shift + R` | Hard refresh (bersihkan cache antarmuka) |
| `Cmd + +` / `Cmd + =` | `Ctrl + +` | Zoom in tampilan |
| `Cmd + -` | `Ctrl + -` | Zoom out tampilan |
| `Cmd + 0` | `Ctrl + 0` | Reset zoom tampilan ke 100% |
| `Cmd + W` | `Alt + F4` | Menyembunyikan jendela (aplikasi tetap aktif di background) |
| `Cmd + Q` | Tray -> Keluar | Menutup aplikasi secara penuh |

---

## 🛠️ Pengembangan & Menjalankan Aplikasi Lokal

### Prasyarat
- [Node.js](https://nodejs.org/) (versi 20+) & [pnpm](https://pnpm.io/)
- [Rust](https://www.rust-lang.org/) (cargo & rustc 1.89.0+)

### Langkah Instalasi
```bash
# Clone repository
git clone https://github.com/ryan-prayoga/whatsapp-desktop-rust.git
cd whatsapp-desktop-rust

# Install dependensi
pnpm install

# Jalankan dalam mode pengembangan (Live Dev)
pnpm dev
```

### Membangun Biner Rilis (Build)
```bash
# Build biner berekstensi native (.dmg untuk macOS, .msi/.exe untuk Windows, .deb untuk Linux)
pnpm build
```
Hasil kompilasi akan berada di folder `src-tauri/target/release/bundle/`.

### Tanda tangan macOS

Untuk pengujian lokal, gunakan `pnpm build --bundles app`. Skrip memilih satu sertifikat Apple Development yang valid. Bila ada beberapa identitas, tetapkan `APPLE_SIGNING_IDENTITY` ke nama lengkap sertifikat yang sama untuk setiap build. Periksa hasilnya dengan `codesign --verify --deep --strict --verbose=2 "src-tauri/target/release/bundle/macos/WhatsApp Desk.app"`. Menjalankan Tauri langsung melewati pemilihan otomatis ini.

Peralihan dari tanda tangan ad hoc ke Apple Development atau Developer ID dapat memicu permintaan izin Keychain baru. Izin tersebut dikelola macOS. Jangan menghapus item WebCrypto untuk mengatasi dialog.

Untuk menandatangani rilis macOS, isi secret GitHub Actions `APPLE_SIGNING_IDENTITY` dengan nama lengkap Developer ID Application, `APPLE_CERTIFICATE` dengan sertifikat .p12 dalam base64, dan `APPLE_CERTIFICATE_PASSWORD`. Tanpa secret tersebut, workflow tetap merilis aplikasi macOS tanpa tanda tangan: Gatekeeper memberi peringatan saat pertama dibuka, dan Keychain dapat meminta izin lagi setelah pembaruan. Gunakan identitas yang konsisten untuk rilis berikutnya. Kunci `TAURI_SIGNING_PRIVATE_KEY` memverifikasi paket updater secara terpisah. Build lokal tanpa kunci updater melewati pembuatan artefak updater jika tidak ada override konfigurasi.

---

## 📄 Lisensi & Penafian (Disclaimer)

- **Lisensi:** Proyek ini dilisensikan di bawah [MIT License](LICENSE).
- **Penafian:** WhatsApp adalah merek dagang terdaftar dari Meta Platforms, Inc. Proyek ini adalah perangkat lunak independen pihak ketiga dan tidak berafiliasi, didukung, atau disponsori oleh Meta Platforms, Inc.
