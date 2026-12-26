# WhatsApp Desk · QC setelah perbaikan

14 Desember 2026 · main · basis aaccd80 · macOS arm64 · Rust 1.90.0 · Node 20.19.0

## Regresi panel stiker macOS · 26 Desember 2026

Saat WhatsApp Desk 0.3.8 macet, `sample` pada proses WebContent menunjukkan 512 antrean `org.webkit.ImageDecoder` menunggu di `AsyncImageDecoder`. Thread utama menunggu balasan IPC untuk `BlobRegistryProxy::blobSize`.

Untuk mengulang uji pembanding, gunakan WKWebView macOS dengan 80 gambar WebP animasi 512 × 512, enam frame per gambar, masing-masing memakai URL Blob berbeda. Tampilkan semua gambar bersamaan pada ukuran 24 × 24. Setelah dua detik, ukur jumlah thread proses WebContent dengan `ps -M -p PID`. Pada macOS 27.3.1, pengaturan bawaan menghasilkan 88 thread. Setelah decoding asinkron gambar animasi dimatikan, hasilnya 14 thread dan warna frame masih berubah.

Uji lanjutan mengganti isi panel tujuh kali setiap 500 ms dengan 100 gambar baru per putaran. WKWebView mencapai putaran ketujuh dan tetap menjawab evaluasi JavaScript. Uji ini memakai halaman sintetis. Saat memperbarui macOS, periksa juga panel stiker akun utama dan tambahan karena setter WebKit yang dipakai bersifat privat. Pastikan animasi bergerak, panel dapat ditutup dan kolom pesan merespons setelah beberapa kali berpindah paket.

## Regresi titik merah pada Dock

Pada kode awal, uji WebKit mereproduksi enam kasus yang memunculkan titik tanpa angka global. Kasus ini meliputi simbol di judul, label aksesibilitas, elemen tersembunyi, jumlah di baris chat, pemulihan fokus dan penanda yang tertinggal setelah jumlah global hilang. [Uji browser](qc/badge-perf.cjs) kini mengharuskan badge kosong dalam keenam kasus dan tetap mengharuskan angka 3 muncul jika judul menunjukkan 3. Runtime tidak lagi memindai daftar chat untuk menentukan badge. Keenam kasus lulus di WebKit dan Chromium. Pada masing-masing ukuran daftar simulasi, 700 mutasi label tidak memicu pemindaian daftar. Build bertanda tangan dari basis 6c0e19a dengan perbaikan badge dipasang terpisah dari pekerjaan multiakun. Setelah aplikasi dibuka, pemeriksaan aksesibilitas Dock menunjukkan AXStatusLabel kosong. Pengujian ini tidak mengirim pesan ke akun nyata.

## Verifikasi setelah perbaikan terakhir · 14 Desember 2026

Build lokal macOS arm64 versi 0.2.9 sudah dipasang di /Applications. Instalasi sebelumnya dicadangkan. Tidak ada perubahan manual pada daftar izin Keychain. Rilis publik belum dijalankan.

| Masalah | Perbaikan dan hasil |
|---|---|
| Badge bertahan saat tab diganti | [Runtime](src-tauri/assets/injected.js) melacak judul ketika tab menampilkan jumlah, tanpa bergantung pada identitas elemen DOM. Uji tombol lama, tombol baru, seluruh navigasi baru, dan judul masuk berikutnya lulus di WebKit dan Chromium. Salinan native terisolasi mengirim 6 kemudian kosong setelah penggantian tombol. |
| IPC menggantung | Permintaan memiliki batas waktu 900 ms. Status terkini dikirim saat antrean kembali tersedia. Respons lama yang selesai setelah batas waktu memicu rekonsiliasi jika nilainya sudah berubah. Kedua browser berhasil mengosongkan badge sebelum dan sesudah respons lama tiba. |
| Identitas build berubah setiap update | [Skrip build](scripts/build.cjs) memilih identitas Apple Development untuk macOS lokal. Pemeriksaan ketat codesign lulus pada bundle baru dan aplikasi terpasang. Salinan build lama yang ditandatangani ulang serta build baru menghasilkan persyaratan identitas yang sama. Pemeriksaan eksplisit build baru terhadap persyaratan salinan lama lulus. |
| Distribusi | [Workflow](.github/workflows/release.yml) mensyaratkan Developer ID Application untuk macOS dan memeriksa tanda tangan universal sebelum publikasi. Konfigurasi secret, notarization dan eksekusi di GitHub Actions belum diverifikasi. |

**Batas uji Keychain.** Build sebelumnya memakai tanda tangan ad hoc dan gagal verifikasi bundle. Saat migrasi ke Apple Development, macOS kembali meminta izin. Log mencatat persetujuan Always Allow. Setelah aplikasi ditutup dan dibuka ulang, tidak ada permintaan Keychain baru pada log proses tersebut selama 15 detik pertama. Uji persyaratan identitas tidak membuktikan perilaku Keychain pada update nyata berikutnya. Berpindah dari Apple Development ke Developer ID juga dapat memerlukan persetujuan baru.

**Tes terakhir.** 5/5 tes Node, 4/4 tes Rust, format, Clippy dan kedua suite browser lulus. `pnpm run qc:browser` kini mencakup [skenario tambahan](qc/badge-edge.cjs). Hasil sebelumnya di bawah tetap dicatat untuk perbandingan.

### Riwayat pemeriksaan sebelum perbaikan terakhir

- Lulus 5/5 tes Node dan 4/4 tes Rust, format Rust, Clippy dengan peringatan sebagai error, serta git diff --check.
- Suite browser utama lulus di WebKit dan Chromium. Untuk 50, 500 dan 2.000 baris, 700 perubahan menghasilkan satu pemindaian per ukuran. Tidak ada pemindaian atau IPC saat diam selama 6,1 detik. Pengukuran RAM dan CPU dalam tabel berikut berasal dari putaran sebelumnya.
- Salinan Tauri terisolasi mengirim 6 lalu kosong setelah reload, 6 lalu kosong ketika label tombol yang sama berubah, dan 2 lalu kosong pada perubahan judul. Uji ini memeriksa panggilan native dengan halaman lokal.
- Versi ketiga manifest konsisten pada 0.2.9. YAML workflow dan sintaks Python terbaca. Ikon berubah selama QC sehingga paket dibangun ulang dan ikon macOS dicocokkan dengan sumber terbaru. Binary dan ikon yang terpasang berbeda dari bundle proyek pada saat pemeriksaan.
- **Risiko pengemasan** — ikon tray macOS, dua berkas izin baru, pemeriksa updater dan beberapa tes masih belum dilacak Git. Pastikan berkas tersebut masuk bersama perubahan yang merujuknya sebelum membangun di CI.
- Tidak dilakukan update nyata, publikasi, login akun baru, uji Windows/Linux atau pengujian ulang tanda tangan paket publik. Hasil terdahulu di bawah merupakan riwayat pengujian.

## Putaran sebelumnya

**Hasil lokal** — Kasus badge 6 yang bertahan setelah reload sudah memiliki uji regresi. Semua temuan audit awal ditangani di kode, konfigurasi atau dokumentasi. Pengujian memakai halaman buatan dan salinan aplikasi terpisah. Aplikasi terpasang, profil WhatsApp dan rilis publik tidak diubah.

## Badge Dock dan tooltip

Pada build awal, JavaScript memulai setiap dokumen dengan status kosong. Setelah reload dari 6 ke nol, nilai baru dianggap sama dan tidak pernah dikirim. Kegagalan penerapan native juga tidak diteruskan ke JavaScript. Tes awal hanya mengubah judul tanpa reload.

[Runtime](src-tauri/assets/injected.js#L273) kini membedakan status belum diketahui dari nol. [Handler native](src-tauri/src/commands.rs#L49) memvalidasi nilai serta meneruskan kegagalan Dock macOS dan tooltip pada platform pendukung. Pengiriman diproses berurutan, dengan maksimum tiga percobaan ulang setelah kegagalan. Transisi ke kosong ditegaskan sekali lagi setelah 1,2 detik. Fokus, halaman yang kembali aktif, serta pemeriksaan cadangan 30 detik membantu memulihkan status yang tertinggal.

| Uji | Hasil setelah perbaikan |
|---|---|
| Judul (6) WhatsApp lalu reload ke WhatsApp | Perintah kosong terkirim pada dokumen baru. Diuji di Tauri macOS, WebKit dan Chromium. |
| Penerapan kosong pertama hilang tanpa melaporkan error | Pengiriman ulang menghapus angka lama di simulasi. |
| IPC menolak satu permintaan atau respons 8 terlambat setelah semua dibaca | Permintaan dicoba ulang. Status akhir mengikuti perubahan terbaru. |
| Judul masih 6, tab Chat menunjukkan nol atau kehilangan angka sesudah menampilkan 6 | Badge kosong. Ketika judul baru menunjukkan 7, badge mengikuti 7. |
| Enam tindakan “Mark as unread”, judul (0) atau (Beta) | Tidak ada angka palsu. |
| Indikator dimatikan lalu diaktifkan | Badge kosong saat dimatikan dan kembali mengikuti sumber saat diaktifkan. |
| Hanya tersedia penanda pesan pada baris yang terlihat | Badge kosong jika tidak ada angka global. |

**Batas akurasi** — Urutan sumber adalah jumlah eksplisit tab Chat dalam bahasa Indonesia atau Inggris, kemudian judul WhatsApp. Angka mengikuti indikator WhatsApp Web yang dapat mewakili chat, bukan selalu jumlah pesan. Jika judul tertinggal dan tidak ada indikator global lain, aplikasi tidak dapat memastikan semua chat sudah dibaca. Satu baris yang sudah dibaca tidak membuktikan nol untuk seluruh akun. Uji judul tertinggal menggunakan sinyal tambahan dari tab Chat. Perubahan struktur halaman, bahasa, arsip, chat dibisukan, sinkronisasi ponsel dan sleep perlu diuji di akun aktif.

## Performa

| Metrik | Sebelum | Sesudah |
|---|---:|---:|
| Pemindaian untuk 700 perubahan aria-label beruntun | 700 | 1 |
| Pemindaian saat diam selama 6,1 detik di WebKit / Chromium | 6 / 5 | 0 / 0 |
| Jeda awal navigasi ke perintah badge pertama pada macOS | 1.207–1.217 ms | 6–22 ms |
| Median RSS proses utama | 107,0 MiB | 93,5 MiB |
| Median jumlah RSS proses utama dan tiga proses WebKit | 160,5 MiB | 138,3 MiB |
| Median CPU gabungan saat idle | 0% | 0% |

[Uji browser](qc/badge-perf.cjs) memakai WebKit 27.2 dan Chromium 156 dengan 50, 500 dan 2.000 baris sintetis. Untuk setiap ukuran, tujuh putaran masing-masing 100 perubahan dipisahkan microtask dalam satu rangkaian. Sebelumnya median waktu per 100 perubahan pada 2.000 baris mencapai 24 ms di WebKit dan 41,6 ms di Chromium. Kini observer menggabungkan perubahan dalam jendela 32 ms. Jumlah pemindaian mencakup pekerjaan tertunda. Durasi loop sesudah perubahan tidak dibandingkan langsung karena pemindaian berpindah ke timer. Peristiwa yang tersebar dalam waktu tetap memicu pembaruan terpisah.

Pengukuran native memakai salinan release dengan ID terpisah dan HTML lokal minimal di MacBookPro18,1. Pemulihan unduhan dimatikan di salinan uji. Log merekam awal navigasi dan penerimaan perintah oleh API Dock, tanpa memeriksa piksel Dock. Tiga peluncuran ulang ke awal navigasi memerlukan 535, 520, 514 ms sebelum dan 1.250, 500, 581 ms setelah perubahan. Percepatan terukur terutama pada pengiriman badge setelah navigasi.

Pengamatan idle berlangsung sekitar 61 detik per versi. Sampel sejak detik ke-20 dengan tepat empat proses yang teridentifikasi berjumlah 75 sebelum dan 53 sesudah. Penjumlahan RSS bisa menghitung halaman memori bersama beberapa kali. Variasi proses dan cache OS membatasi perbandingan. Tidak ada klaim persentase penghematan RAM atau jaminan bebas kebocoran pada sesi panjang. Aplikasi universal 0.2.9 yang terpasang sebelumnya berukuran sekitar 35 MiB di disk. Klaim ukuran, waktu muat dan RAM yang tidak didukung pengukuran dihapus dari README.

## Temuan lain dan status verifikasi

| Area | Perbaikan | Bukti |
|---|---|---|
| Folder unduhan | Setter path bebas dihapus dari IPC, manifest dan izin. Pemilih folder berjalan di worker, memvalidasi direktori absolut. Pembukaan folder memakai argumen path langsung tanpa AppleScript. | Tes kontrak izin dan kompilasi. Dialog OS belum diuji manual. |
| Folder terhapus dan berkas duplikat | Direktori sementara diperiksa setiap transfer. Nama dipotong pada batas UTF-8 dengan ruang untuk nomor salinan dan ekstensi. | Tes Rust mencakup nama 255 byte dan pembuatan ulang folder. |
| Unduhan dan reload | Tombol, pintasan, tray dan pergantian tema menunggu transfer selesai. Hard refresh menunggu penghapusan cache dan mempertahankan parameter URL. Pencarian nama dokumen dibatasi ke elemen terkait. | Tes Node untuk penundaan reload, urutan cache, pratinjau dan unduhan ulang. |
| Pembaruan aplikasi | Penolakan instalasi setelah dialog ditutup tetap ditampilkan tanpa mengakses tombol yang sudah hilang. | Simulasi kegagalan di kedua mesin browser. |
| Pin dan pengaturan | Baca status native saat membuka dialog. Perubahan tray memperbarui UI. Penutupan menggunakan jalur pembersihan yang sama. | Uji respons tertunda, penutupan cepat dan pembacaan pin di kedua browser. |
| Tautan dan audio | Domain WhatsApp harus cocok tepat atau berbatas titik. Status mute media yang sudah ada dipulihkan. | Uji domain mirip dan video yang sudah bisu di kedua browser. |
| Zoom dan Escape | Shift dengan tanda tambah memperbesar tampilan. Escape menutup dialog teratas. | Uji kedua browser. |
| Tema native | Perintah tema terdaftar di manifest dan izin, inisialisasi dilakukan sekali. | Tes kontrak dan build. Tampilan native belum diuji manual. |
| Linux | Penutupan menyembunyikan jendela jika tray tersedia dan operasi hide sukses. Jika tidak, penutupan normal tetap diizinkan. | Telaah kode. Belum dijalankan di Linux. |
| Versi minimum | Cargo dan README memakai Rust 1.89 sesuai notify-rust terkunci. Pengujian browser memakai Node 20 ke atas. | Diuji pada Rust 1.90. Minimum 1.89 belum dijalankan langsung. |
| Rilis | Workflow menjalankan tes sebelum build. Skrip memeriksa manifest serta tanda tangan paket macOS, Windows dan Linux. | Manifest publik 0.2.9 lolos untuk 13 entri dan enam berkas unik. Verifikasi lokal memakai pustaka minisign-verify Rust sebagai pengganti CLI minisign di CI. |

## Menjalankan QC ulang

Dari root repositori setelah instalasi dependensi, jalankan perintah berikut. Browser memerlukan instalasi satu kali atau path executable melalui WEBKIT_BIN dan CHROMIUM_BIN.

```sh
pnpm test
pnpm exec playwright install webkit chromium
pnpm run qc:browser
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

Hasil lokal mencakup 5/5 tes Node, 4/4 tes Rust, kedua mesin browser, format dan Clippy. Skrip pengukuran native menggunakan direktori sementara di luar repositori. Pengujian belum mencakup sesi WhatsApp nyata, instalasi pembaruan, penandatanganan build baru, GitHub Actions, dialog sistem, tray fisik, Intel Mac, Windows atau Linux. Tidak ada rilis yang diterbitkan.
