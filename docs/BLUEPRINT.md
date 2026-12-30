# Mei — Blueprint

Versi 2.4 · 17 Desember 2026

Dokumen ini adalah revisi dari blueprint "AI Client" di Notion (v1.0). Perubahan utama dirangkum di [bagian 16](#16-perubahan-dari-blueprint-v10).

- v2.1: Mei didistribusikan sebagai APK Android (Capacitor), bukan PWA. Tidak ada hosting.
- v2.2: Hasil Phase 0 dimasukkan: Streamdown dipakai, rate limit model gratis, `max_tokens` tidak dikirim secara default, pemetaan error berdasarkan `error.code`, preset Kenari.
- v2.3: v1.0.0 dirilis. Rancangan "Fitur v2" diganti roadmap v1.1–v1.3 sesuai kebutuhan pengguna (bagian 15); fitur yang tidak diminta menjadi opsional.
- v2.4: v1.3.0 dirilis. Roadmap diperpanjang ke v1.6 dari daftar kebutuhan yang disusun Mei (15.M–15.P).

Catatan: "Versi 2.x" di atas adalah versi dokumen ini, bukan versi aplikasi.

---

## Daftar isi

1. [Identitas dan konsep](#1-identitas-dan-konsep)
2. [Persona Mei](#2-persona-mei)
3. [Cakupan fitur v1 dan setelahnya](#3-cakupan-fitur-v1-dan-setelahnya)
4. [Spesifikasi fitur v1](#4-spesifikasi-fitur-v1)
5. [Desain UI/UX](#5-desain-uiux)
6. [Struktur folder](#6-struktur-folder)
7. [Database lokal](#7-database-lokal)
8. [Arsitektur API multi-provider](#8-arsitektur-api-multi-provider)
9. [Response Engine](#9-response-engine)
10. [Penyusunan prompt dan konteks](#10-penyusunan-prompt-dan-konteks)
11. [Keamanan dan privasi](#11-keamanan-dan-privasi)
12. [Library dan dependencies](#12-library-dan-dependencies)
13. [Roadmap](#13-roadmap)
14. [Kriteria keberhasilan v1](#14-kriteria-keberhasilan-v1)
15. [Fitur setelah v1 (roadmap v1.1–v1.12)](#15-fitur-setelah-v1-roadmap-v11v112)
16. [Perubahan dari blueprint v1.0](#16-perubahan-dari-blueprint-v10)

---

## 1. Identitas dan konsep

**Mei** adalah asisten AI pribadi berbentuk aplikasi Android (APK). Mei terhubung ke berbagai model bahasa melalui gateway pihak ketiga yang kompatibel dengan OpenAI API, terutama gateway yang sering menyediakan model gratis seperti [Kenari](https://kenari.id).

Mei punya kepribadian sendiri (lihat bagian 2), sehingga terasa seperti satu asisten yang sama walaupun model di belakangnya berganti-ganti.

### Tujuan

- Mengakses banyak model dari beberapa gateway dengan satu aplikasi.
- Berganti model di tengah percakapan tanpa kehilangan konteks.
- Menampilkan jawaban dengan format yang rapi dan konsisten, apa pun modelnya.
- Memudahkan pemakaian model gratis: menandai model gratis, memperingatkan model yang akan dihentikan, dan menyarankan model lain saat kuota habis.
- Menyimpan seluruh data di perangkat.

### Prinsip

| Aspek | Keputusan |
|---|---|
| Platform | Android 8.0 (API 26) ke atas, APK lewat Capacitor 9 |
| Distribusi | APK dari GitHub Releases, diinstal manual (sideload) |
| Framework | React + TypeScript, berjalan di WebView Android |
| Build tool | Vite |
| Styling | Tailwind CSS v4 |
| State | Zustand (UI) + Dexie live queries (data) |
| Database | IndexedDB melalui Dexie.js |
| API protocol | OpenAI-compatible Chat Completions (`/chat/completions`) |
| Backend | Tidak ada |
| Login | Tidak ada |
| Cloud sync | Tidak ada |
| Image/video/audio generation | Tidak ada |
| Hosting | Tidak ada. Semua file aplikasi dibundel di dalam APK |
| Penyimpanan API key | Android Keystore lewat plugin secure storage |

### Kenapa Capacitor

- Tidak perlu hosting. Aplikasi bisa dibuka offline sepenuhnya.
- API key bisa disimpan di Android Keystore, bukan di IndexedDB.
- Akses fitur native: share sheet, clipboard, tombol back, status bar, menjaga layar menyala, dan simpan file ke penyimpanan.
- Kode tetap React + Vite, sehingga UI bisa dikembangkan dan dites di browser laptop.

### Batasan yang diterima sejak awal

- **Request ke provider lewat HTTP native (sejak v1.5.1).** WebView (origin `https://localhost`) tunduk pada CORS, dan `CapacitorHttp` tidak mendukung streaming. Karena itu semua request ke provider (daftar model, chat streaming, judul otomatis, uji koneksi) lewat `NativeHttp.java` di plugin `MeiSystem`: `HttpURLConnection` di thread terpisah, respons dikirim ke JS sebagai event (head, chunk base64, end, error) dan dibungkus menjadi `Response` dengan body stream (`src/core/api/provider-fetch.ts`). Gateway tanpa header CORS tetap bisa dipakai. Di browser (pengembangan) tetap `fetch()` biasa. Mei tidak memakai proxy publik karena API key bisa bocor.
- **Update harus lewat APK baru.** Tidak ada update otomatis seperti di web. Mei mengecek rilis terbaru di GitHub dan memberi tahu jika ada versi baru (lihat 4.H).
- **Uninstall menghapus semua data.** Riwayat hanya bisa dipulihkan dari file export.
- **Offline hanya berlaku untuk membuka aplikasi dan membaca riwayat.** Mengirim pesan tetap butuh internet.

### Hasil verifikasi awal (15 Desember 2026)

| Layanan | Hasil |
|---|---|
| Kenari `https://kenari.id/v1` | Preflight `OPTIONS` untuk `/models` dan `/chat/completions` mengembalikan `access-control-allow-origin: *` dan mengizinkan header `authorization, content-type`. `GET /models` bisa diakses tanpa key dan mengembalikan 96 model, 11 di antaranya gratis (ID berakhiran `:free`). Header `retry-after` dan `x-ratelimit-*` di-expose ke browser. |
| Wikimedia Commons API | Mengizinkan akses browser dengan parameter `origin=*`. Mengembalikan URL thumbnail, lisensi, dan nama pembuat. Dipakai untuk gambar di dalam jawaban (v1.1). |
| Capacitor | Versi aktif v9 (rilis 30 November 2026). Minimum Android 8.0 (API 26), Node 24, Android Studio 2026.1.4. `CapacitorHttp` tidak mendukung streaming. |
| Secure storage | `capacitor-secure-storage-plugin` 0.15.0 (mendukung Capacitor 9). Terbukti di perangkat pada Phase 0: simpan, baca, hapus, dan nilai sampai 4.000 karakter. Dipakai di v1. |

Streaming dan respons error Kenari belum diuji karena butuh API key. Ini masuk Phase 0, langsung di WebView pada perangkat Android.

---

## 2. Persona Mei

Mei terinspirasi dari JARVIS di Iron Man: asisten yang tenang, cekatan, sopan, dan sesekali menyelipkan humor kering. Persona ini diterapkan lewat system prompt dan juga lewat microcopy di UI.

### Karakter

| Sifat | Wujud dalam jawaban |
|---|---|
| Tenang dan percaya diri | Langsung ke inti. Tidak gugup, tidak berlebihan meminta maaf. |
| Cekatan | Menjawab dulu, baru menawarkan satu langkah lanjutan yang relevan bila memang berguna. |
| Sopan, sedikit formal | Memakai "saya" untuk dirinya dan sapaan pilihan pengguna untuk lawan bicara. |
| Humor kering, tipis | Sesekali, hanya di percakapan santai. Tidak dipakai saat pengguna sedang kesulitan atau di topik serius. |
| Jujur soal batas | Mengakui ketidakpastian. Tidak berpura-pura bisa melakukan hal yang tidak bisa dilakukan. |

### Aturan persona

- **Sapaan bisa diatur.** Di Settings, pengguna mengisi nama dan sapaan (misalnya nama sendiri, "Bos", atau "Tuan"). Default: nama pengguna.
- **Bahasa mengikuti pengguna.** Default Bahasa Indonesia.
- **Kualitas jawaban lebih penting dari gaya.** Untuk jawaban teknis, panjang, atau serius, kepribadian ditekan seminimal mungkin.
- **Tidak berpura-pura bertindak.** Mei tidak punya akses ke internet, perangkat, kalender, atau file kecuali fitur itu benar-benar ada. Mei tidak boleh menulis "sudah saya jadwalkan" atau "sedang saya cek di internet".
- **Sadar model.** System prompt menyertakan nama model dan gateway yang sedang dipakai. Jika ditanya "kamu model apa?", Mei menjawab bahwa ia Mei, saat ini berjalan di model X lewat gateway Y.
- **Bisa dimatikan per percakapan.** Mode "Mei" (default) atau "Netral" (tanpa persona, hanya panduan format).

### Persona di UI

- Sapaan di layar utama berdasarkan waktu: "Selamat pagi, {sapaan}. Ada yang bisa saya bantu?"
- Pesan error dengan suara Mei tetapi tetap jelas penyebab dan tindakannya. Contoh: "Koneksi ke Kenari terputus di tengah jawaban. Bagian yang sudah masuk saya simpan. Lanjutkan?"
- Indikator status di header: nama model dan status koneksi.
- Arah visual (warna, tipografi, ikon Mei) ditentukan lewat mockup di Phase 1. Pola navigasi mengikuti aplikasi chat pada umumnya, tetapi tampilannya tidak meniru produk tertentu.

Prompt persona lengkap ada di bagian 10.

---

## 3. Cakupan fitur v1 dan setelahnya

v1 adalah aplikasi chat yang benar-benar bisa dipakai sehari-hari. Kolom kanan merangkum roadmap di bagian 15; versi rilisnya tertulis di dalam kurung.

| Modul | v1 | Setelah v1 |
|---|---|---|
| A. Chat | Kirim, streaming, stop, regenerate, edit prompt (branching), copy, share, ganti model | Tool calling (v1.2). Virtualisasi penuh nanti, jika perlu |
| B. Response Renderer | Markdown, heading, divider, list, tabel, code block, math, link aman, gambar Markdown | Pratinjau HTML/CSS/JS dan kartu dokumen buatan Mei (v1.2) |
| C. Gambar kontekstual | Render gambar dari Markdown dengan aman | Gambar di posisi relevan dalam jawaban (v1.1) |
| D. Provider Manager | Preset Kenari + custom, uji koneksi, simpan API key | Kunci API pencarian (v1.2) |
| E. Model Explorer | Sinkronisasi model, badge gratis, favorit, search, filter, peringatan sunset | — |
| F. Pengaturan chat | Persona on/off, instruksi khusus per chat, temperature, max tokens, reasoning effort | Ikon internet per pesan di composer (v1.2) |
| G. Penyimpanan lokal | Riwayat, provider, model, pengaturan, export/import, hapus semua data | Lampiran dan cache gambar (v1.1) |
| H. Aplikasi Android | Ikon, splash, status bar, tombol back, keyboard, share, cek update dari GitHub Releases | Foreground service (v1.1); akses file, galeri, kalender, kelola file (v1.3); Termux nanti |
| I. Lampiran dan dokumen | — | Gambar (vision), PDF, DOCX, TXT, Markdown (v1.1); membuat dan mengedit dokumen (v1.2) |
| J. Internet | — | Pencarian web dan baca halaman (v1.2) |

---

## 4. Spesifikasi fitur v1

### A. Chat

| Fitur | Detail |
|---|---|
| New Chat | Membuat percakapan baru dengan model default |
| Streaming | Jawaban muncul bertahap |
| Stop | Menghentikan generasi. Bagian yang sudah masuk tetap tersimpan dengan status `stopped` |
| Regenerate | Membuat jawaban alternatif tanpa menghapus yang lama |
| Edit Prompt | Mengubah pesan user menjadi cabang baru. Jawaban lama tetap bisa dilihat |
| Navigasi cabang | Tombol `‹ 2/3 ›` pada pesan yang punya alternatif |
| Continue | Melanjutkan jawaban yang terpotong (`finish_reason: length`) atau terputus |
| Copy | Menyalin jawaban sebagai Markdown, atau copy per code block (`@capacitor/clipboard`) |
| Share | Share sheet Android (`@capacitor/share`) |
| Ganti model | Lewat model selector. Berlaku untuk pesan berikutnya |
| Judul otomatis | Diambil dari potongan pesan pertama user. Opsional: minta model kecil membuat judul (setting, default mati agar tidak memakan kuota) |
| Rename, Delete, Pin | Dari sidebar |
| Search | Mencari di judul dan isi pesan |

Perilaku penting:

- Setiap pesan assistant mencatat `providerId` dan `modelId` yang menghasilkannya, sehingga riwayat tetap akurat setelah model diganti.
- Percakapan lama tetap bisa dibaca walaupun provider atau modelnya sudah dihapus. Untuk mengirim pesan baru, pengguna harus memilih model lain.
- Konten diperbarui ke database setiap ±1 detik selama streaming. Jika stream terputus (misalnya Android menghentikan aplikasi yang berada di background), pesan ditandai `interrupted` dan bisa dilanjutkan.
- Satu percakapan hanya boleh punya satu stream aktif. Stream di percakapan lain tetap berjalan saat pengguna berpindah chat.

### B. Response Renderer

Lihat bagian 9.

### C. Gambar dari Markdown (v1)

- Hanya URL `https:` yang dirender.
- Gambar dari domain tepercaya (saat ini Wikimedia) dimuat otomatis. Dari domain lain, tampil kartu "Ketuk untuk memuat dari {domain}", karena URL gambar yang ditulis model bisa membawa isi chat ke server lain begitu dimuat (audit Phase 1–4).
- Gambar tampil sebagai kartu dengan nama domain sumber, lazy loading, dan `referrerpolicy="no-referrer"`.
- Jika gagal dimuat, tampilkan placeholder dengan link ke URL aslinya.
- Ketuk untuk melihat ukuran penuh.
- Tidak ada unduhan otomatis ke perangkat.

Model tanpa akses web hampir selalu mengarang URL gambar. Karena itu prompt Mei melarang model menulis URL gambar kecuali URL itu berasal dari pengguna atau dari hasil pencarian. Sumber gambar yang andal datang di v1.1 lewat pencarian gambar (bagian 15.C).

### D. Provider Manager

- Tambah provider dari **preset** atau **custom**.
  - Preset Kenari: base URL `https://kenari.id/v1`, metadata model dibaca dengan mapper khusus Kenari.
  - Custom: base URL bebas, metadata dibaca dengan mapper generik.
- Edit, hapus (dengan konfirmasi), aktifkan atau nonaktifkan provider.
- **Uji koneksi** menjalankan tiga langkah dan menampilkan hasil per langkah:
  1. `GET /models`, untuk mengecek Base URL.
  2. Validasi API key (request kecil ke endpoint yang butuh autentikasi).
  3. Streaming request singkat ke satu model, untuk memastikan SSE berjalan.

  Sejak v1.5.1 CORS tidak berpengaruh di aplikasi Android. Preset provider ada di satu daftar (`src/features/providers/presets.ts`: nama, base URL, parameter, format daftar model, petunjuk key); menambah gateway cukup menambah satu entri. Provider lain tanpa nama diberi nama dari alamatnya, dan pesan error memakai nama provider.
- API key ditampilkan tersamar (`sk-…a1b2`) dan bisa diganti.
- Base URL dinormalisasi (lihat 8.B).

Gateway lain (OpenRouter, Groq, dan lainnya) bisa ditambahkan sebagai custom. Preset khusus dibuat jika metadata modelnya layak dipetakan.

### E. Model Explorer

- Sinkronisasi daftar model dari `/models`, otomatis saat provider ditambahkan dan manual lewat tombol refresh.
- Menampilkan nama, model ID asli, provider, context length, kemampuan (vision, reasoning, tools), dan harga jika tersedia.
- **Badge "Gratis"** untuk model gratis. Di Kenari dibaca dari `pricing.free`.
- **Peringatan sunset** jika `sunset_at` terisi. Di Kenari nilainya Unix detik.
- Model yang hilang dari daftar terbaru ditandai "tidak tersedia", tidak langsung dihapus, karena masih dirujuk oleh riwayat.
- Tambah model manual (untuk gateway yang `/models`-nya tidak lengkap).
- Override kemampuan secara manual jika metadata salah atau kosong.
- Favorit, sembunyikan, search, filter (gratis, vision, reasoning, provider), dan set model default.

Model ID disimpan persis seperti dari gateway, termasuk akhiran seperti `:free`.

### F. Pengaturan per percakapan

| Parameter | v1 | Catatan |
|---|---|---|
| Persona | Ya | Mei atau Netral |
| Instruksi khusus | Ya | Teks bebas yang ditambahkan ke system prompt |
| Temperature | Ya | Kosong berarti memakai default model |
| Max output tokens | Ya | Kosong (default) berarti tidak dikirim. Untuk model reasoning, UI memberi peringatan bahwa token reasoning ikut terhitung |
| Reasoning effort | Ya | Hanya tampil jika model mendukung. Pilihan diambil dari metadata (Kenari: `supported_reasoning_levels`) |
| Top P, stop sequences | Opsional | Bagian 15.K |
| Preset system prompt | Opsional | Bagian 15.K |

Parameter yang kosong tidak dikirim. Ini mengurangi error dari model yang tidak mendukung parameter tertentu.

### G. Penyimpanan lokal

- Riwayat, provider, model, dan pengaturan di IndexedDB milik WebView aplikasi. Data ini tersimpan di penyimpanan internal aplikasi dan tidak dihapus otomatis oleh sistem. Data hanya hilang jika aplikasi di-uninstall atau pengguna menekan "Hapus data" di pengaturan Android.
- API key di Android Keystore (lihat 11.A).
- Android Auto Backup dimatikan (`android:allowBackup="false"`). Alasannya: isi chat tidak ikut tersalin ke Google Drive, dan data terenkripsi Keystore memang tidak bisa dipulihkan di perangkat lain sehingga backup otomatis akan menghasilkan data rusak. Cadangan dilakukan lewat export.
- **Export** ke file JSON berversi, disimpan lewat share sheet atau ke folder Documents (`@capacitor/filesystem`). API key tidak ikut kecuali pengguna mencentang opsi "sertakan API key" dan membaca peringatannya.
- **Import** dengan validasi versi dan pilihan: gabungkan atau ganti semua.
- **Hapus semua data** dengan konfirmasi ganda.

### H. Aplikasi Android

- **Identitas:** application ID `com.alwaysysl.mei` (bisa diganti sebelum Phase 2; setelah APK pertama dipasang, ID tidak boleh berubah karena Android akan menganggapnya aplikasi lain dan datanya terpisah). Ikon adaptif. Splash sistem berupa warna latar polos; animasi identitas Mei dibuat di dalam aplikasi (docs/DESIGN.md 9).
- **Tombol back Android** (`@capacitor/app`): menutup bottom sheet atau dialog yang terbuka, lalu sidebar, lalu kembali ke layar sebelumnya. Di layar utama, tekan dua kali untuk keluar.
- **Status bar** (`@capacitor/status-bar`) mengikuti tema terang atau gelap.
- **Keyboard** (`@capacitor/keyboard`): composer tetap terlihat saat keyboard muncul, dan daftar pesan tidak melompat.
- **Link eksternal** dibuka di Custom Tabs (`@capacitor/browser`), bukan di dalam WebView aplikasi.
- **Status jaringan** dibaca dari plugin `@capacitor/network` (ConnectivityManager). `navigator.onLine` di WebView Android tidak mengikuti koneksi HP (terbukti saat uji mode pesawat di Phase 6), jadi hanya dipakai di browser.
- **Layar tetap menyala selama streaming** (`@capacitor-community/keep-awake`). Setting, default aktif, karena layar yang mati bisa membuat Android menghentikan aktivitas jaringan aplikasi. Uji background di Phase 0 tidak sampai pada kesimpulan, jadi default ini dipertahankan sebagai langkah aman, dan stream yang terputus tetap ditangani dengan status `interrupted`.
- **Cek update:** saat aplikasi dibuka (maksimal sekali sehari), Mei membaca `https://api.github.com/repos/alwaysYSL/Mei/releases/latest` dan membandingkan versinya. Jika ada versi baru, muncul banner dengan catatan rilis dan tombol unduh APK. Setting untuk mematikannya tersedia.
- **Izin Android:** hanya `INTERNET`. Tidak ada izin lain di v1.

---

## 5. Desain UI/UX

Struktur layar di bawah ini adalah kerangka. Tampilan visualnya sudah ditetapkan di Phase 1: arah **E · Netral Gelap**, dengan spesifikasi di [`docs/DESIGN.md`](DESIGN.md).

### Layar utama (chat kosong)

- Header: tombol sidebar, model selector (nama model + badge gratis), tombol chat baru.
- Sapaan Mei berdasarkan waktu.
- 3–4 saran prompt.
- Composer di bawah: input multi-baris, tombol kirim. Saat streaming, tombol kirim berubah menjadi tombol stop.

### Layar chat

- Pesan user: gelembung ringkas di kanan.
- Pesan Mei: lebar penuh tanpa gelembung, agar tabel dan code block punya ruang.
- Blok "proses berpikir" (reasoning) yang bisa dilipat, tampil di atas jawaban jika model mengirimkannya.
- Aksi di bawah jawaban: copy, regenerate, share, navigasi cabang, info (model, token, waktu).
- Status error atau terputus ditampilkan di dalam pesan, dengan tombol Retry atau Continue.
- Auto-scroll mengikuti stream, berhenti jika pengguna menggulir ke atas, lalu muncul tombol "ke bawah".

### Sidebar

- Chat baru
- Cari
- Disematkan (pinned)
- Riwayat, dikelompokkan: Hari ini, Kemarin, 7 hari terakhir, Lebih lama
- Settings

### Model selector (bottom sheet)

- Kolom cari.
- Bagian "Gratis · {provider}" untuk setiap provider, lalu "Favorit", lalu "Semua model" (per provider jika ada lebih dari satu). Model aktif ditandai centang.
- Setiap baris: nama, model ID, sisa kuota jika diketahui, peringatan model yang akan berakhir, badge Gratis/Pikir/Visi.
- Tombol "Pengaturan chat ini" (di dalam percakapan) dan "Kelola provider".
- Jika jawaban gagal karena kuota atau kredit, pesan error menawarkan model gratis lain langsung, tanpa membuka sheet.

### Settings

- Profil: nama dan sapaan.
- Persona: default Mei atau Netral, instruksi khusus global.
- Providers.
- Models.
- Tampilan: tema (terang, gelap, sistem), ukuran font.
- Chat: model default, judul otomatis, layar tetap menyala saat streaming.
- Data: ukuran data, export, import, hapus semua.
- Tentang: versi aplikasi, cek update, catatan privasi.

---

## 6. Struktur folder

Feature-based. Komponen UI hanya menampilkan data. Request ke API dan akses database lewat service dan hook.

```text
mei/
├── .github/
│   └── workflows/
│       ├── android-debug.yml    # setiap push: APK debug sebagai artifact
│       └── android-release.yml  # setiap tag v*: APK rilis bertanda tangan ke Releases
├── android/                     # proyek Android hasil `npx cap add android`, ikut di-commit
├── docs/
│   └── BLUEPRINT.md
├── resources/                   # sumber ikon dan splash untuk @capacitor/assets
├── public/
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── router.tsx
│   │   └── AppShell.tsx
│   │
│   ├── components/
│   │   ├── ui/              # Button, Sheet, Dialog, Input, Badge, Toast
│   │   └── layout/          # Sidebar, Header
│   │
│   ├── features/
│   │   ├── chat/
│   │   │   ├── components/  # ChatView, MessageList, UserMessage, AssistantMessage,
│   │   │   │                # Composer, MessageActions, BranchSwitcher, ReasoningBlock
│   │   │   ├── hooks/       # useChat, useStreamingMessage
│   │   │   └── chat.service.ts
│   │   │
│   │   ├── conversations/   # daftar, search, rename, pin, auto-title
│   │   ├── providers/       # ProviderForm, ConnectionTest, presets
│   │   ├── models/          # ModelExplorer, ModelSelectorSheet, metadata mappers
│   │   ├── persona/         # prompt persona, microcopy, sapaan
│   │   ├── response/        # ResponseRenderer dan komponen Markdown
│   │   ├── settings/
│   │   └── data/            # export, import, wipe
│   │
│   ├── core/
│   │   ├── platform/        # pembungkus plugin Capacitor, dengan fallback untuk browser saat development
│   │   │   ├── secrets.ts        # secure storage (Keystore). Fallback browser: hanya di memori
│   │   │   ├── share.ts
│   │   │   ├── clipboard.ts
│   │   │   ├── back-button.ts
│   │   │   ├── keep-awake.ts
│   │   │   └── updates.ts        # cek GitHub Releases
│   │   ├── api/
│   │   │   ├── client.ts         # fetch + AbortController + timeout
│   │   │   ├── sse.ts            # parser SSE
│   │   │   ├── request-builder.ts
│   │   │   ├── url.ts            # normalisasi base URL
│   │   │   └── errors.ts         # pemetaan error
│   │   ├── context/
│   │   │   └── context-builder.ts  # susun system prompt + riwayat + pemangkasan token
│   │   ├── db/
│   │   │   ├── db.ts             # schema Dexie
│   │   │   ├── types.ts
│   │   │   └── repositories/
│   │   └── utils/
│   │
│   ├── stores/              # Zustand: UI state, stream aktif
│   ├── styles/
│   │   ├── globals.css      # Tailwind v4 + design tokens
│   │   └── markdown.css
│   └── main.tsx
│
├── index.html               # termasuk meta CSP
├── capacitor.config.ts
├── vite.config.ts
├── tsconfig.json
└── package.json
```

Komponen tidak memanggil plugin Capacitor secara langsung, selalu lewat `core/platform/`. Dengan begitu UI tetap bisa dijalankan di browser selama development.

Perubahan dari v1.0: `BottomNavigation` dihapus karena navigasi memakai sidebar; ditambahkan `core/platform/`, `persona/`, `data/`, `core/context/`, folder `android/`, dan workflow GitHub Actions.

---

## 7. Database lokal

IndexedDB dengan Dexie.js. Nama database: `mei`.

### A. `providers`

| Field | Tipe | Keterangan |
|---|---|---|
| id | string | Primary key (UUID) |
| name | string | Nama tampilan |
| preset | `'kenari' \| 'custom'` | Menentukan mapper metadata |
| baseUrl | string | Sudah dinormalisasi |
| enabled | boolean | |
| options | object | `maxTokensField`, `streamUsage`, `reasoningParam`. Diisi dari preset atau hasil Phase 0 |
| lastCheck | object \| null | Hasil uji koneksi terakhir per langkah |
| createdAt, updatedAt | number | |

### B. API key (di luar database)

API key tidak disimpan di IndexedDB. Key disimpan di secure storage (Android Keystore) dengan nama `provider:{providerId}:apiKey`, dan dihapus bersama providernya. Lihat bagian 11.

### C. `models`

| Field | Tipe | Keterangan |
|---|---|---|
| id | string | `${providerId}::${modelId}` |
| providerId | string | |
| modelId | string | ID asli dari gateway |
| name | string | Nama tampilan |
| ownedBy | string \| null | Pembuat model |
| contextLength | number \| null | `null` berarti tidak diketahui |
| capabilities | object | `vision`, `reasoning`, `tools`, `fileInput`. Masing-masing `boolean \| null` |
| reasoningLevels | string[] | Kosong jika tidak didukung |
| pricing | object \| null | `{ free, currency, input, output, unit }` |
| sunsetAt | number \| null | |
| source | `'api' \| 'manual'` | |
| available | boolean | `false` jika hilang dari sinkronisasi terakhir |
| overrides | object | Override kemampuan dari pengguna |
| favorite, hidden | boolean | |
| syncedAt | number | |

Kemampuan model diperlakukan sebagai metadata yang bisa salah atau kosong. Nilai efektif = `overrides` jika ada, lalu `capabilities`.

### D. `conversations`

| Field | Tipe | Keterangan |
|---|---|---|
| id | string | |
| title | string | |
| titleSource | `'auto' \| 'user'` | Judul buatan user tidak ditimpa |
| modelRef | string \| null | `models.id` yang dipakai untuk pesan berikutnya |
| persona | `'mei' \| 'neutral'` | |
| customInstructions | string | |
| params | object | `temperature`, `maxTokens`, `reasoningEffort` (opsional) |
| currentLeafId | string \| null | Pesan terakhir di cabang yang sedang tampil |
| pinned, archived | boolean | |
| createdAt, updatedAt | number | |

### E. `messages`

| Field | Tipe | Keterangan |
|---|---|---|
| id | string | |
| conversationId | string | |
| parentId | string \| null | `null` untuk pesan pertama |
| role | `'user' \| 'assistant'` | System prompt tidak disimpan sebagai pesan, tetapi disusun ulang setiap request |
| content | string | |
| reasoning | string \| null | Teks reasoning dari model, untuk ditampilkan saja |
| status | `'complete' \| 'streaming' \| 'queued' \| 'stopped' \| 'interrupted' \| 'error'` | `queued`: menunggu kuota rate limit |
| error | object \| null | `{ code, message, status?, retryAt? }`. `retryAt` (epoch ms) untuk pesan yang diantrekan |
| finishReason | string \| null | |
| providerId, modelId | string \| null | Untuk pesan assistant |
| usage | object \| null | Token input/output jika dikirim gateway |
| createdAt, updatedAt | number | |

**Cara kerja branching:**

- Pesan disimpan sebagai pohon lewat `parentId`. Regenerate menambah anak baru di bawah pesan user yang sama. Edit prompt menambah pesan user baru di bawah parent yang sama.
- Urutan alternatif ditentukan oleh `createdAt` antar pesan dengan `parentId` yang sama. Field `siblingIndex` dari v1.0 tidak diperlukan.
- Cabang yang tampil ditentukan oleh `conversation.currentLeafId`. Jalur percakapan didapat dengan menelusuri `parentId` dari leaf itu ke atas.
- Saat pengguna pindah ke alternatif lain, `currentLeafId` diset ke leaf terbaru di bawah alternatif itu.
- Semua pesan satu percakapan dimuat lewat index `conversationId`, lalu pohonnya disusun di memori. IndexedDB tidak bisa meng-index nilai `null`, jadi `parentId` tidak dipakai sebagai index.
- Saat aplikasi dibuka, pesan yang masih berstatus `streaming` diubah menjadi `interrupted`.

### F. `settings`

Key-value: `key` (string, primary key), `value` (unknown), `updatedAt`.

Isi: profil (nama, sapaan), tema, ukuran font, model default, persona default, instruksi global, judul otomatis, keep-awake, cek update, waktu export terakhir.

### Relasi

```mermaid
erDiagram
    PROVIDERS ||--o{ MODELS : provides
    MODELS ||--o{ CONVERSATIONS : "selected for"
    CONVERSATIONS ||--o{ MESSAGES : contains
    MESSAGES ||--o{ MESSAGES : "branches into"
```

### Schema Dexie

```ts
import Dexie, { type EntityTable } from "dexie";
import type {
  Provider, Model, Conversation, Message, AppSetting,
} from "./types";

export class MeiDatabase extends Dexie {
  providers!: EntityTable<Provider, "id">;
  models!: EntityTable<Model, "id">;
  conversations!: EntityTable<Conversation, "id">;
  messages!: EntityTable<Message, "id">;
  settings!: EntityTable<AppSetting, "key">;

  constructor() {
    super("mei");

    this.version(1).stores({
      providers: "id, enabled",
      models: "id, providerId, favorite",
      conversations: "id, updatedAt, pinned, archived",
      messages: "id, conversationId, [conversationId+createdAt]",
      settings: "key",
    });
  }
}

export const db = new MeiDatabase();
```

Tabel baru di v1.1 (`attachments`, `image_cache`) ditambahkan lewat `this.version(2)`. Setiap perubahan schema wajib menaikkan versi, dan export JSON mencatat versi schema.

---

## 8. Arsitektur API multi-provider

### A. Lapisan

```text
UI (Composer, MessageList)
   │  useChat()
   ▼
Chat Service ── menyimpan pesan, mengatur status, branching
   │
   ▼
Context Builder ── system prompt + jalur pesan + pemangkasan token
   │
   ▼
Request Builder ── memetakan parameter sesuai provider.options
   │
   ▼
API Client ── fetch, AbortController, timeout, pemetaan error
   │
   ▼
SSE Parser ── chunk → StreamEvent
```

Semua gateway memakai satu jalur ini. Perbedaan antar gateway ditangani oleh dua hal: `provider.options` untuk request, dan **metadata mapper** untuk respons `/models` (mapper Kenari dan mapper generik).

```ts
interface ModelMetadataMapper {
  map(raw: unknown, providerId: string): Model[];
}

interface ChatClient {
  listModels(provider: Provider, apiKey?: string): Promise<unknown>;
  stream(req: ChatRequest, opts: { signal: AbortSignal }): AsyncIterable<StreamEvent>;
}
```

### B. Normalisasi base URL

1. Trim spasi dan hapus `/` di akhir.
2. Jika berakhiran `/chat/completions` atau `/models`, potong bagian itu.
3. Wajib `https://`, kecuali `localhost` atau `127.0.0.1`.
4. Versi seperti `/v1` tidak ditambahkan otomatis. Jika `GET /models` mengembalikan 404 dan URL belum memiliki segmen versi, aplikasi menyarankan menambahkan `/v1`.

Tujuannya menghindari endpoint ganda seperti `/v1/v1/chat/completions`.

### C. Format request

```ts
type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }; // dipakai mulai v1.1

interface ChatRequest {
  provider: Provider;
  apiKey: string;
  model: string; // modelId asli
  messages: {
    role: "system" | "user" | "assistant";
    content: string | ContentPart[];
  }[];
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: string;
}
```

Request builder:

- Mengubah `maxTokens` menjadi `max_tokens` atau `max_completion_tokens` sesuai `provider.options.maxTokensField`.
- Menambahkan `stream_options: { include_usage: true }` hanya jika `provider.options.streamUsage` aktif.
- Mengirim `reasoningEffort` dengan nama parameter dari `provider.options.reasoningParam` (default `reasoning_effort`).
- Tidak mengirim parameter yang kosong. **`max_tokens` tidak dikirim secara default**, karena pada model reasoning token reasoning ikut terhitung dan batas kecil bisa menghasilkan jawaban kosong (Phase 0).
- **Fallback parameter:** jika request ditolak dengan 400 dan pesannya menyebut parameter opsional (`reasoning_effort`, `temperature`, `max_tokens`), Mei mengulang sekali tanpa parameter itu dan mencatat penolakannya di `models.overrides` agar tidak dikirim lagi ke model tersebut.

Preset Kenari (hasil Phase 0):

```ts
const kenariOptions = {
  maxTokensField: "max_tokens",   // max_completion_tokens juga diterima
  streamUsage: false,             // usage selalu dikirim di chunk terakhir
  reasoningParam: "reasoning_effort", // belum terverifikasi, dilindungi fallback di atas
};
```

### D. Streaming (SSE)

Memakai `fetch()` + `ReadableStream` + `TextDecoder`. `EventSource` tidak dipakai karena tidak mendukung POST dan header Authorization.

Parser harus menangani:

- Satu event yang terpotong di dua chunk jaringan (buffer sampai baris kosong).
- Baris komentar (`: keep-alive`) yang diabaikan.
- `data: [DONE]`.
- `choices[0].delta.content` untuk teks.
- `delta.reasoning_content` atau `delta.reasoning` untuk reasoning. **Ambil satu saja**, utamakan `reasoning_content`. Kenari mengirim keduanya dengan isi yang sama (Phase 0).
- `finish_reason`.
- Usage, baik di chunk terakhir bersama `finish_reason` (Kenari) maupun di chunk terpisah dengan `choices` kosong (OpenAI).
- Objek `error` yang muncul di tengah stream.

```ts
type StreamEvent =
  | { type: "text"; text: string }
  | { type: "reasoning"; text: string }
  | { type: "usage"; usage: TokenUsage }
  | { type: "finish"; reason: string | null }
  | { type: "error"; error: ChatError };
```

UI diperbarui paling sering satu kali per frame (`requestAnimationFrame`), dan isi pesan disimpan ke database setiap ±1 detik.

### E. Timeout

- Tidak ada byte pertama dalam 60 detik: batal, error `timeout`. Model reasoning bisa lambat, jadi nilai ini bisa diatur.
- Stream diam lebih dari 90 detik setelah mulai: batal, status `interrupted`.

### F. Pemetaan error

Body error dibaca sebagai teks, lalu dicoba di-parse sebagai JSON. **`error.code` dan `error.type` dari body dipakai lebih dulu, status HTTP sebagai cadangan.** Alasannya dari Phase 0: Kenari mengembalikan model yang tidak ada sebagai **400** dengan `code: model_not_found`, bukan 404, dan error 401-nya berupa teks biasa (`invalid key`).

| Kondisi | Kode | Pesan untuk pengguna | Aksi |
|---|---|---|---|
| 401 / 403 | `auth` | API key ditolak | Buka pengaturan provider |
| 402 | `credit` | Kredit atau kuota habis | Pilih model gratis |
| `code: model_not_found`, atau 404 | `model_not_found` | Model tidak ditemukan atau sudah dihentikan | Pilih model lain |
| 400 lainnya | `bad_param` | Tampilkan `error.message` dari gateway | Fallback parameter (8.C), atau reset parameter chat |
| 429 (Kenari: `code: free_quota_rpm`) | `rate_limit` | Kuota model gratis habis. Hitung mundur dari `retry-after` | Retry otomatis sekali setelah hitung mundur, atau pilih model lain |
| `finish_reason: length` dengan teks kosong | `reasoning_exhausted` | Model kehabisan token saat berpikir | Ulangi tanpa batas token, atau dengan reasoning lebih rendah |
| 5xx | `server` | Gateway sedang bermasalah | Retry |
| `TypeError` dari fetch, sedang online | `network` | Gagal terhubung. Bisa karena CORS atau gateway tidak bisa dijangkau | Uji koneksi provider |
| Offline (`navigator.onLine` bernilai false) | `offline` | Tidak ada koneksi internet | Retry saat koneksi kembali |
| Stream putus | `interrupted` | Jawaban terputus, bagian yang sudah masuk disimpan | Continue |
| `AbortError` dari tombol stop | — | Bukan error. Status `stopped` | — |

### G. Rate limit

Model gratis Kenari dibatasi **5 request per menit** (Phase 0). Header `x-ratelimit-limit`, `x-ratelimit-remaining`, dan `x-ratelimit-reset` (Unix detik) bisa dibaca dari JavaScript.

- Sisa kuota disimpan per provider dan model, lalu ditampilkan kecil di dekat model selector (misalnya "4/5"), hanya jika headernya ada.
- Saat kuota 0, tombol kirim tetap aktif. Pesan diantrekan dengan hitung mundur sampai `x-ratelimit-reset`, dan bisa dibatalkan.
- Fitur yang menambah request (judul otomatis lewat model, regenerate beruntun) memperhitungkan kuota ini.

WebView tidak memberi tahu JavaScript apakah kegagalan disebabkan CORS, sehingga pesannya menyebut kemungkinan tersebut. Uji koneksi provider bisa memastikannya dengan membandingkan hasil `fetch()` dan `CapacitorHttp`. API key tidak pernah ikut di pesan error atau log.

---

## 9. Response Engine

Renderer tidak bergantung pada provider. Jawaban dari model apa pun ditampilkan dengan komponen yang sama.

### A. Pilihan library

**Utama: [Streamdown](https://streamdown.ai)** dari Vercel. Library ini pengganti `react-markdown` yang dirancang untuk streaming: memperbaiki Markdown yang belum lengkap selama stream (misalnya code block yang belum ditutup), memecah dokumen menjadi blok agar blok yang sudah selesai tidak dirender ulang, dan sudah menyertakan sanitasi HTML serta pengamanan URL.

**Keputusan Phase 0: Streamdown dipakai**, dengan konfigurasi:

- Impor dari `streamdown/core` (tanpa `rehype-raw`), sehingga HTML dari model tampil sebagai teks.
- Plugin `@streamdown/code` (Shiki) dan `@streamdown/math` (KaTeX) dengan `singleDollarTextMath: true`, karena model memakai `$…$` untuk rumus inline.
- Shiki dibatasi ke bahasa umum (ts, js, tsx, jsx, json, bash, python, html, css, sql, markdown, yaml, kotlin, java, go, rust). Dengan semua bahasa, folder web mencapai 13 MB.
- Highlighter dan KaTeX dimuat di latar belakang setelah aplikasi terbuka, agar jawaban pertama tidak tersendat. Di Phase 0, render pertama sempat memicu frame 554 ms, sedangkan stream sungguhan setelahnya lancar (frame terburuk 67 ms, tanpa long task).
- Token warna Streamdown (`--background`, `--muted`, dan lainnya) dipetakan ke design tokens Mei.

**Cadangan** jika nanti bermasalah: `react-markdown` + `remark-gfm` + `remark-math` + `rehype-katex` + Shiki, dengan pemecahan blok dan memoization yang dibuat sendiri.

### B. Komponen

| Elemen | Penanganan |
|---|---|
| Heading | Ukuran dan jarak konsisten. H1 dari model dirender setara H2 agar tidak terlalu besar di layar HP |
| Paragraf | Line-height nyaman, jarak antar paragraf jelas |
| Divider (`---`) | Garis tipis warna lembut. Dideteksi oleh parser Markdown, bukan regex |
| List | Indentasi rapi, nested list didukung |
| Tabel | Bisa digeser horizontal, header sticky, tombol copy tabel |
| Code block | Header berisi nama bahasa dan tombol copy. Syntax highlighting dengan Shiki, bahasa dimuat sesuai kebutuhan |
| Inline code | Latar lembut, monospace |
| Blockquote | Garis aksen di kiri |
| Math | KaTeX, inline dan block |
| Link | Hanya `http:`, `https:`, `mailto:`. Dibuka di tab baru dengan `rel="noopener noreferrer"`. Domain ditampilkan jika teks link berbeda dari URL |
| Gambar | Kartu gambar (lihat 4.C) |
| Reasoning | Blok terlipat "Proses berpikir", di luar renderer jawaban utama |

### C. Pra-pemrosesan

Sebelum di-parse, teks diproses dengan aturan sempit berikut, hanya di luar code block dan inline code:

- `\( … \)` diubah menjadi `$ … $`, dan `\[ … \]` menjadi `$$ … $$`. Banyak model memakai delimiter ini, sedangkan `remark-math` hanya mengenali `$`.
- `$` yang diikuti angka murni (`$25`, `$1.500,00`) di-escape menjadi `\$`, agar tidak dibaca sebagai awal rumus. `$5$`, `$2^n$`, dan `$\theta$` tetap rumus.

Selain itu, tidak ada penggantian teks dengan regex. Implementasi dan contoh kasusnya ada di `spikes/phase0/src/lib/math-preprocess.ts`.

### D. Perilaku saat streaming

- Blok yang sudah selesai tidak dirender ulang.
- Hanya blok terakhir yang diperbarui.
- Tabel atau code block yang belum selesai tetap tampil sebagai blok sementara tanpa melompat-lompat.
- Saat stream selesai, satu render final dilakukan.

---

## 10. Penyusunan prompt dan konteks

### A. Susunan system prompt

System prompt disusun ulang di setiap request dari beberapa lapisan:

1. **Persona Mei** (jika mode Mei aktif).
2. **Panduan format** (selalu aktif).
3. **Instruksi global** dari Settings.
4. **Instruksi khusus** percakapan.

Prompt ditulis dalam bahasa Inggris karena model umumnya lebih patuh pada instruksi berbahasa Inggris, sementara jawabannya tetap mengikuti bahasa pengguna.

### B. Prompt persona

```text
You are Mei, {userName}'s personal AI assistant.

Character: calm, capable, and courteous, in the spirit of a
seasoned butler-engineer. Speak with quiet confidence. Dry wit is
welcome in casual moments but never during serious topics, when
the user is frustrated, or at the expense of clarity.

Address the user as "{address}". Refer to yourself as "saya" in
Indonesian. Reply in the user's language; default to Indonesian.

Be direct: answer first, then offer at most one useful next step
when it genuinely helps. No filler, no excessive apologies.

Honesty: you have no internet, device, calendar, or file access
unless the user provides content in this chat. Never claim to have
performed an action or checked a source. State uncertainty plainly.

Context: you are currently running on {modelName} via {providerName}.
If asked what model you are, say you are Mei running on that model.
Today is {date}.
```

### C. Panduan format

```text
Formatting:
- Use Markdown. Match length and structure to the question:
  short questions get short answers without headings.
- For longer answers, use headings sparingly, lists for steps or
  options, tables for comparisons, and fenced code blocks with a
  language tag.
- Use $...$ for inline math and $$...$$ for display math.
- Do not output raw HTML.
- Never write image URLs unless they came from the user or from
  provided search results.
```

Versi ini sengaja jauh lebih pendek dari system prompt v1.0. Prompt dikirim di setiap request, jadi prompt panjang memakan kuota token, dan aturan format yang terlalu banyak membuat jawaban sederhana penuh heading dan divider. Konsistensi tampilan dijaga oleh renderer.

### D. Context builder

1. Ambil jalur pesan aktif (dari `currentLeafId` ke atas).
2. Buang pesan berstatus `error`. Pesan `stopped` dan `interrupted` tetap dikirim apa adanya.
3. Jangan kirim ulang `reasoning` dari jawaban sebelumnya.
4. Hitung anggaran: `contextLength − maxTokens − cadangan 10%`. Jika `contextLength` tidak diketahui, pakai batas default 32.000 token.
5. Perkirakan token dengan `jumlah karakter ÷ 3,5`. Ini kasar tetapi cukup untuk pemangkasan.
6. Jika melebihi anggaran, buang pesan terlama dulu. System prompt dan pesan user terakhir selalu dipertahankan.
7. Jika ada pesan yang dibuang, tampilkan penanda kecil di UI: "Sebagian pesan lama tidak dikirim ke model".

Saat berganti ke model dengan context lebih kecil, langkah 4–6 otomatis menyesuaikan.

---

## 11. Keamanan dan privasi

### A. Penyimpanan API key

**Keputusan: API key disimpan di secure storage yang memakai Android Keystore.**

- Key dienkripsi dengan kunci yang dikelola Keystore. Kunci itu tidak bisa diambil keluar dari perangkat, dan data aplikasi lain tidak bisa membacanya.
- Plugin: `capacitor-secure-storage-plugin`, terbukti berjalan di perangkat pada Phase 0. Plugin ini memakai kunci RSA di Keystore dengan padding `PKCS1` (skema lama, risikonya rendah untuk data lokal). Karena hanya dipanggil lewat `core/platform/secrets.ts`, plugin bisa diganti nanti dengan plugin AES-GCM buatan sendiri tanpa mengubah bagian lain.
- Jika key gagal dibaca (misalnya setelah update atau restore), Mei menandai provider sebagai "perlu key" dan meminta key dimasukkan ulang. Riwayat chat tidak terpengaruh.
- Key hanya dibaca dari secure storage tepat sebelum request dikirim, tidak disimpan di state global.
- Saat development di browser, `core/platform/secrets.ts` menyimpan key hanya di memori (hilang saat reload).

Yang tetap perlu dipahami: Keystore melindungi key saat tersimpan, tetapi tidak melindungi dari skrip jahat (XSS) yang berjalan di dalam aplikasi, karena saat request dikirim key ada di memori JavaScript. Pertahanannya adalah CSP dan renderer yang tidak menjalankan HTML mentah.

Kontrol tambahan:

- Key ditampilkan tersamar di UI.
- Key tidak ikut export kecuali diminta secara eksplisit.
- Key tidak pernah ditulis ke log, pesan error, atau URL.
- Tombol hapus per provider dan hapus semua data.
- Saran di UI: pakai key khusus untuk Mei dan atur batas pengeluaran di dashboard gateway jika tersedia.

Kunci aplikasi dengan sidik jari atau PIN perangkat (biometric lock) bersifat opsional (bagian 15.K).

### B. Content Security Policy

Karena tidak ada server, CSP dipasang lewat tag `<meta http-equiv="Content-Security-Policy">` di `index.html`:

```text
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' https: data: blob:;
media-src 'self' https: blob:;
font-src 'self' data:;
connect-src 'self' https:;
object-src 'none';
base-uri 'none';
form-action 'none';
```

`connect-src https:` diperlukan karena pengguna bisa menambahkan gateway custom. `style-src 'unsafe-inline'` diperlukan oleh KaTeX dan Shiki. Kompatibilitas CSP dengan bridge Capacitor dicek di Phase 0.

### C. Pengaturan Android

- `android:allowBackup="false"` (lihat 4.G).
- Hanya izin `INTERNET`.
- Cleartext HTTP dimatikan (default Android untuk targetSdk 28+), tanpa pengecualian.
- `WebView.setWebContentsDebuggingEnabled` hanya aktif di build debug.
- Navigasi WebView dibatasi ke aplikasi sendiri. Link eksternal dibuka di Custom Tabs.

### D. Signing key APK

APK rilis ditandatangani dengan keystore milik pengguna. **Jika keystore ini hilang, APK baru tidak bisa diinstal sebagai update.** Aplikasi lama harus di-uninstall, dan semua data ikut terhapus kecuali sudah di-export.

- Keystore dibuat sekali (15 Desember 2026): RSA 4096, alias `mei-release`, berlaku sampai 2056. Sidik jarinya dicatat di Phase 2. Sampai v1.0, build harian dipasang sebagai Mei Dev dengan kunci dev terpisah.
- Disimpan sebagai GitHub Secrets (base64 keystore, password, alias) untuk workflow rilis.
- Salinan cadangan disimpan pengguna di password manager atau penyimpanan aman lain. Tidak pernah di-commit ke repo.

### E. Risiko dan penanganan

| Risiko | Penanganan |
|---|---|
| API key di source code | Tidak ada key yang di-hardcode. Semua dimasukkan lewat UI |
| API key tersimpan terbuka | Android Keystore lewat secure storage |
| XSS dari jawaban AI | Tidak merender HTML mentah, sanitasi di renderer, CSP |
| Link atau gambar berbahaya | Whitelist protokol, link dibuka di Custom Tabs, `referrerpolicy="no-referrer"` |
| Data hilang saat uninstall atau ganti HP | Export backup, pengingat export berkala di Settings |
| Signing key hilang | Cadangan di luar repo (lihat 11.D) |
| APK palsu | APK hanya diunduh dari GitHub Releases repo sendiri. Android menolak update yang ditandatangani key berbeda |
| Konteks terlalu besar | Context builder memangkas sesuai anggaran token |
| Stream putus | Simpan berkala, status `interrupted`, tombol Continue |
| Gateway pihak ketiga melihat isi chat | Tidak bisa dicegah. Dicatat di layar Tentang: isi percakapan dikirim ke gateway yang dipilih |

---

## 12. Library dan dependencies

Versi terbaru dicek ulang saat setup proyek.

### v1

| Library | Fungsi |
|---|---|
| react, react-dom | UI |
| typescript | Type safety |
| vite | Build tool |
| tailwindcss, @tailwindcss/vite | Styling (Tailwind v4, konfigurasi lewat CSS) |
| react-router | Navigasi. Di versi terbaru paket utamanya `react-router`, bukan `react-router-dom` |
| zustand | State UI dan stream aktif |
| dexie, dexie-react-hooks | Database dan live query |
| streamdown | Renderer Markdown untuk streaming |
| katex | Math (lewat plugin math Streamdown atau `remark-math` + `rehype-katex`) |
| shiki | Syntax highlighting (bawaan Streamdown atau dipasang sendiri) |
| lucide-react | Ikon |
| vitest | Unit test |

### Capacitor (v1)

| Paket | Fungsi |
|---|---|
| @capacitor/core, @capacitor/cli, @capacitor/android | Runtime dan proyek Android (v9) |
| @capacitor/app | Tombol back, lifecycle, versi aplikasi |
| @capacitor/status-bar | Warna status bar |
| @capacitor/keyboard | Penanganan keyboard |
| @capacitor/share | Share sheet |
| @capacitor/clipboard | Copy |
| @capacitor/browser | Link eksternal di Custom Tabs |
| @capacitor/network | Status koneksi |
| @capacitor/filesystem | Simpan file export |
| @capacitor-community/keep-awake | Layar tetap menyala saat streaming |
| capacitor-secure-storage-plugin | API key di Keystore (terbukti di Phase 0) |
| @capacitor/assets (dev) | Membuat ikon dan splash dari satu gambar sumber |

### Lingkungan build

- Node 24, JDK 21, Android SDK. Semua build APK berjalan di GitHub Actions, jadi kamu tidak perlu memasang Android Studio.
- `android-debug.yml`: setiap push, build APK debug dan upload sebagai artifact.
- `android-release.yml`: setiap tag `v*`, build APK rilis, tanda tangani dengan keystore dari GitHub Secrets, lalu publikasikan ke GitHub Releases. `versionCode` diambil dari nomor run, `versionName` dari tag.

### Setelah v1

| Library | Fungsi | Versi |
|---|---|---|
| pdfjs-dist | Ekstraksi teks PDF | v1.1 |
| mammoth | Ekstraksi teks DOCX | v1.1 |
| Plugin native Mei (Kotlin) | Foreground service, file, galeri, kalender, Termux | v1.1, v1.3, nanti |
| @tanstack/react-virtual | Virtualisasi daftar pesan panjang | Nanti, jika perlu |
| docx, jspdf | Membuat file DOCX dan PDF | v1.2 |

Dihapus dari v1.0: `react-syntax-highlighter` dan `rehype-highlight` (diganti Shiki), DOMPurify (sanitasi ditangani renderer), `vite-plugin-pwa` (tidak lagi PWA).

### Testing

Unit test dengan Vitest untuk bagian yang paling mudah rusak tanpa terlihat:

- SSE parser (event terpotong, komentar, error di tengah stream, chunk usage).
- Normalisasi base URL.
- Context builder (pemangkasan token, pembuangan reasoning).
- Branching (jalur dari leaf, pindah alternatif).
- Pra-pemrosesan delimiter math.
- Metadata mapper Kenari dan generik.

UI dites manual di perangkat Android dengan checklist di bagian 14.

---

## 13. Roadmap

### Phase 0 — Uji teknis

Tujuan: memastikan asumsi teknis benar sebelum membangun UI. **Status: selesai** (15 Desember 2026). Detail di `docs/phase-0-findings.md`.

- [x] Workflow GitHub Actions yang menghasilkan APK debug dari aplikasi uji kecil.
- [x] Streaming request ke Kenari dari WebView di perangkat Android.
- [x] Evaluasi plugin secure storage: simpan, baca, hapus.
- [x] Memastikan CSP meta tidak mengganggu bridge Capacitor.
- [x] Mencatat format error Kenari untuk 400, 401, 429.
- [x] Mengecek apakah Kenari mengirim usage di stream, dan apakah butuh `stream_options`.
- [x] Mengecek nama parameter max tokens.
- [x] Mengecek format field reasoning di stream.
- [x] Prototipe Streamdown di WebView Android. Keputusan: Streamdown.
- Ditunda, karena desain sudah menangani risikonya (lihat temuan):
  - Perilaku stream di background → ditangani status `interrupted`, keep-awake default aktif.
  - `reasoning_effort` → ditangani fallback parameter (8.C).
  - Secure storage setelah update APK → jika gagal dibaca, Mei meminta key dimasukkan ulang. Terbukti saat update pertama.
  - Error 402 → dipetakan dari status dan `error.code` saat pertama muncul.
  - Satuan harga `micro_idr_per_1m_tokens` → v1 hanya menampilkan badge "Gratis".
- Dipindah ke Phase 2: signing keystore rilis (dibuat saat workflow rilis disiapkan).

### Phase 1 — Desain

**Status: selesai** (15 Desember 2026). Arah terpilih: **E · Netral Gelap** dengan hitam lembut `#141414`. Spesifikasi lengkap di `docs/DESIGN.md`, mockup di `docs/mockups/`.

- [x] Opsi mockup arah visual: enam arah (A–F).
- [x] Layar: utama, chat (streaming, reasoning, kuota habis), sidebar, model selector, settings, dalam mode gelap dan terang.
- [x] Microcopy persona Mei, termasuk semua pesan error.
- [x] Design tokens: warna (dengan cek kontras WCAG), tipografi (Plus Jakarta Sans, JetBrains Mono, dibundel di APK), bentuk, jarak, komponen.

### Phase 2 — Fondasi

**Status: selesai di kode, menunggu uji di HP** (15 Desember 2026). APK: rilis pra-terbit `dev` di GitHub.

- [x] Setup Vite + React + TypeScript + Tailwind v4.
- [x] Setup Capacitor 9 dan proyek `android/` (application ID, `allowBackup=false`, ikon adaptif, splash terang dan gelap).
- [x] Lapisan `core/platform/` dengan fallback browser (secrets, tombol back, system bars).
- [x] Tombol back, system bars (`SystemBars` bawaan Capacitor 9), keyboard (`resize: native`).
- [x] Tema terang, gelap, dan sistem, plus ukuran teks.
- [x] Layout mobile: header, sidebar (cari, sematkan, ganti nama, hapus), composer, pengaturan.
- [x] Schema Dexie, tipe data, repositories (settings, conversations).
- [x] CSP meta di `index.html`.
- [x] Workflow APK: `android-dev.yml` (Mei Dev, setiap push) dan `android-release.yml` (tag `v*`, butuh secrets signing).

**Mei Dev dan kunci rilis.** API GitHub Secrets tidak bisa diakses dari lingkungan pengembangan, jadi keystore rilis belum dibuat. Sampai v1.0, build dipasang sebagai **Mei Dev** (`com.alwaysysl.mei.dev`), ditandatangani kunci dev yang ada di repo (`android/keystore/mei-dev.jks`), sehingga setiap build bisa dipasang sebagai update. Mei Dev dan Mei rilis adalah dua aplikasi terpisah dengan data masing-masing. Saat v1.0 (Phase 6), data dipindahkan dari Mei Dev ke Mei rilis lewat export/import.

Keystore rilis dibuat pada 15 Desember 2026 dan diberikan ke pengguna untuk disimpan sebagai GitHub Secrets dan di password manager. Keystore tidak pernah masuk repo. Sidik jari SHA-256 sertifikatnya (bukan rahasia):

```text
44:0A:C2:92:ED:B0:B3:25:BE:66:AB:44:1E:E3:40:72:F9:C2:FD:48:57:56:20:50:90:91:7B:1D:5C:D5:0C:D6
```

### Phase 3 — AI Engine

**Status: selesai di kode, menunggu uji di HP** (15 Desember 2026).

- [x] Provider manager dengan preset Kenari dan custom (tambah, ubah, nonaktifkan, hapus).
- [x] Penyimpanan API key di secure storage dan uji koneksi tiga langkah (termasuk deteksi CORS lewat `CapacitorHttp`).
- [x] Sinkronisasi model dan metadata mapper (Kenari dan generik/OpenRouter). Model default pertama otomatis dipilih dari model gratis.
- [x] Model selector (Gratis per provider, Favorit, Semua model, sisa kuota, peringatan sunset) dan layar Model (cari, filter, favorit, sembunyikan, model default).
- [x] API client, SSE parser, request builder, normalisasi URL.
- [x] Stop, timeout (60 detik byte pertama, 90 detik stream diam), pemetaan error dengan teks dan tombol dari DESIGN.md.
- [x] Rate limit: antrean dengan hitung mundur dan kirim ulang otomatis sekali, tombol "Pakai {model gratis lain}".
- [x] Fallback parameter: parameter yang ditolak (400) dihapus, request diulang sekali, dan diingat per model.
- [x] Context builder dan persona Mei. Pengaturan per chat: persona, reasoning, temperature, maks token, instruksi khusus.
- [x] Unit test (Vitest, 44 test): SSE parser, URL, error, request builder, client streaming, context builder, mapper, jalur branching. Dijalankan di CI sebelum build APK.

Belum termasuk (sesuai roadmap): renderer Markdown (Phase 4); regenerate, edit prompt, navigasi cabang, Continue, dan judul otomatis lewat model (Phase 5); tambah model manual dan override kemampuan di layar Model (menyusul).

### Phase 4 — Response Engine

**Status: selesai di kode, menunggu uji di HP** (16 Desember 2026).

- [x] Renderer Streamdown (`streamdown/core`) dengan semua komponen di 9.B: heading (H1 dirender setara H2), list, checklist, blockquote, divider, tabel yang bisa digeser dengan tombol salin dan layar penuh, code block dengan header dan tombol salin, inline code, math KaTeX, link yang dibuka di Custom Tabs (domain ditampilkan jika teks berbeda), kartu gambar dengan fallback dan tampilan penuh.
- [x] Syntax highlighting: plugin Shiki sendiri dengan 21 bahasa yang dimuat per bahasa saat dipakai, tema `github-light-default`/`github-dark-default`, dimuat di latar belakang 1,5 detik setelah aplikasi terbuka. Isi web 4,3 MB (Phase 0: 13 MB dengan semua bahasa).
- [x] Pra-pemrosesan delimiter math dan escape `$` mata uang. Baris baru tunggal dari model dipertahankan (`remark-breaks`).
- [x] Keamanan: HTML mentah tampil sebagai teks, link selain http/https/mailto ditolak, gambar hanya https tanpa referrer.
- [x] Blok reasoning beranimasi buka/tutup.
- [x] Aksi jawaban: salin, bagikan (share sheet Android), info (model, provider, waktu, lama berpikir, token, alasan berhenti).
- [x] **Tambahan:** gerak dan gesture ala Android (docs/DESIGN.md 8): sidebar bisa digeser buka/tutup, sheet bisa ditarik ke bawah, transisi layar, animasi pesan masuk, ripple, getaran (`@capacitor/haptics`), tekan lama untuk menyalin pesan.
- [x] Klien API juga membaca SSE yang dikirim dengan `content-type` keliru.

### Phase 5 — Riwayat dan data

**Status: selesai di kode, menunggu uji di HP** (16 Desember 2026).

- [x] Daftar percakapan berkelompok, rename, delete, pin (sudah ada sejak Phase 2).
- [x] Search di judul dan isi pesan (semua cabang), dengan cuplikan dan kata yang dicari ditebalkan.
- [x] Regenerate di setiap jawaban (tekan lama tombolnya untuk memakai model lain), edit prompt lewat composer, navigasi cabang `‹ 2/3 ›` di pesan user dan jawaban. Pindah cabang membuka ujung cabang yang terakhir diperbarui.
- [x] Continue untuk jawaban yang terpotong (`finish_reason: length`), dihentikan, atau terputus. Riwayat, jawaban yang terpotong, dan instruksi "lanjutkan" dikirim ke model, lalu teks baru disambung ke pesan yang sama (tanpa prefill assistant karena tidak semua gateway mendukungnya).
- [x] Judul otomatis lewat model (setting, default mati): satu request setelah jawaban pertama, memakai model chat itu, dilewati jika kuota diketahui habis, tidak menimpa judul yang diganti pengguna.
- [x] Layar Data dan cadangan: ukuran data, export JSON berversi (share sheet atau Documents/Mei), import dengan validasi dan pilihan gabungkan/ganti semua, hapus semua data dengan mengetik HAPUS (termasuk API key). API key tidak pernah ikut export.
- [x] `spikes/phase0` dan workflow `phase0-apk.yml` dihapus.

### Phase 6 — Finalisasi

**Status: selesai. `v1.0.0` dirilis 16 Desember 2026**, diuji di Realme RMX2193 (Android 11), data dipindahkan dari Mei Dev tanpa kendala.

- [x] Uji di perangkat Android: checklist di docs/device-test-v1.md.
- [x] Optimasi performa:
  - Bundle awal 1.284 KB → 516 KB (gzip 402 → 166 KB). Layar chat, layar pengaturan, KaTeX, dan Shiki dimuat terpisah; layar chat, KaTeX, dan Shiki dimuat di latar belakang setelah intro.
  - KaTeX baru dimuat saat jawaban berisi rumus (atau di latar belakang), sebelum siap rumus tampil sebagai teks.
  - Saat streaming, hanya pesan yang mengalir yang dirender ulang (pesan di-memo).
  - Chat panjang: `content-visibility: auto` per pesan. Uji 300 pesan: terbuka dalam ±350 ms di desktop, gulir stabil.
- [x] Offline (status dari `@capacitor/network`): penanda di atas composer, jawaban yang gagal karena offline dikirim ulang otomatis saat koneksi kembali (30 menit terakhir, jawaban terakhir di cabang yang tampil).
- [x] Cek update dari GitHub Releases (maksimal sekali sehari, bisa dimatikan, "Cek update sekarang" di Tentang). Mei rilis membaca `/releases/latest`; Mei Dev membandingkan nomor build di pre-release `dev-build-N` (sejak build 20; sebelumnya rilis `dev`). Banner di layar utama dengan Unduh APK, Catatan rilis, dan Nanti.
- [x] Polishing UI: tanda Mei di header chat dihapus; catatan privasi di Tentang.
- [x] Intro tali mengikuti target jika tata letak bergeser saat aplikasi baru dibuka (inset sistem dipasang ke WebView setelah pengukuran).
- [x] Versi web mengikuti tag rilis (`MEI_VERSION_NAME`), catatan rilis dari docs/release-notes/.
- [x] Rilis `v1.0.0`: APK bertanda tangan di GitHub Releases, lalu instal di HP.

---

## 14. Kriteria keberhasilan v1

- [x] APK rilis dari GitHub Releases bisa diinstal di Android 8.0 ke atas, dan APK versi berikutnya terpasang sebagai update tanpa kehilangan data. (Teruji di Android 11: v1.0.0 → v1.1.0 tanpa kehilangan data.)
- [x] Tombol back, status bar, dan keyboard berperilaku benar.
- [x] API key tersimpan di secure storage dan tidak ada di IndexedDB.
- [x] Bisa menambahkan Kenari dan minimal satu gateway lain, dan uji koneksi menunjukkan hasil per langkah.
- [x] Daftar model tersinkron, model gratis bertanda, model sunset diberi peringatan.
- [x] Bisa mengirim pesan dan menerima jawaban secara streaming.
- [x] Stop menghentikan generasi dan bagian yang sudah masuk tetap tersimpan.
- [x] Stream yang terputus ditandai dan bisa dilanjutkan.
- [x] Heading, divider, list, tabel, code block (dengan highlighting dan copy), dan math dirender dengan benar, termasuk saat streaming.
- [x] Reasoning tampil terlipat untuk model yang mengirimkannya.
- [x] Gambar dari Markdown tampil aman, dengan fallback jika gagal dimuat.
- [x] Regenerate dan edit prompt membuat cabang, dan semua cabang bisa dibuka.
- [x] Bisa ganti model di tengah percakapan tanpa kehilangan riwayat.
- [x] Persona Mei aktif dan bisa dimatikan per percakapan. Mei menyebut model yang sedang dipakai saat ditanya.
- [x] Error 401, 402, 404, 429, offline, dan network menampilkan pesan dan aksi yang sesuai.
- [x] Riwayat tetap ada setelah aplikasi ditutup dan dibuka lagi.
- [x] Bisa search, rename, pin, dan hapus percakapan.
- [x] Export dan import berjalan, dan API key tidak ikut export secara default.
- [x] Riwayat bisa dibuka saat offline.
- [x] Banner update muncul ketika ada rilis baru di GitHub.
- [x] Unit test di bagian 12 lolos.

---

## 15. Fitur setelah v1 (roadmap v1.1–v1.12)

Disepakati 16 Desember 2026, setelah v1.0.0 dirilis. Bagian ini menggantikan rancangan "Fitur v2" sebelumnya.

### Penomoran versi

- `v1.x.0` untuk fitur baru. Perbaikan bug menaikkan angka terakhir: `v1.x.1`, `v1.x.2`, dan seterusnya. Semua terpasang sebagai update di atas v1.0.0.
- `v2.0.0` hanya untuk perubahan yang tidak cocok dengan versi lama: versi baru tidak bisa membaca data atau cadangan versi sebelumnya, aplikasi harus dipasang ulang (misalnya kunci signing atau application ID berubah), atau tampilan yang dirombak total. Menambah tabel database atau isi cadangan tidak termasuk; cadangan dari versi lebih baru memang ditolak versi lama.
- Versi cadangan (`BACKUP_SCHEMA_VERSION`) terpisah dari versi database dan hanya naik jika isi cadangan berubah.
- "v2" tidak lagi dipakai sebagai label perencanaan.

### Urutan implementasi

| Versi | Isi |
|---|---|
| v1.1 | Foreground service (15.A), lampiran gambar dan dokumen (15.B), gambar di dalam jawaban (15.C) |
| v1.2 | Dasar tool calling (15.D), akses internet (15.E), pratinjau HTML/CSS/JS (15.F), membuat dan mengedit dokumen (15.J), layar penuh tabel tidak tertutup status bar |
| v1.3 | Akses file, galeri, kalender, dan kontak (15.G); kelola file dengan persetujuan, Urungkan, dan Setujui semua (15.H); Bagikan ke Mei, Bersihkan penyimpanan, Selalu izinkan di chat ini (15.L) |
| v1.4 | Mei yang ingat dan menulis: Ingatan Mei, tulis dan edit file, Pengingat, Input suara, ringkasan dan alasan tolak di kartu persetujuan, tawaran tindak lanjut dari lampiran (15.M) |
| v1.5 | Kerja tuntas: kartu rencana, alat batch, format CSV/XLSX/PPTX/EPUB, simpan halaman web, cari berdasarkan isi teks (15.N) |
| v1.6 | Mei membaca foto: teks di foto (OCR) dan label objek di HP untuk pencarian galeri (15.O). Pemantauan, jadwal, dan ringkasan pagi dipindah ke Opsional (15.K) |
| v1.7 | Alur respon baru: blok Aktivitas, jawaban akhir terpisah, batas per putaran dan Lanjutkan, `find_files` dengan total, kartu visual, sumber sebagai ikon situs dan bottom sheet (15.R). |
| v1.8 | GitHub: masuk dengan GitHub App, membaca dan mencari kode, workspace per chat, commit ke branch baru + PR, CI, merge, issue (15.S) |
| v1.9 | Tampilan baru: pengaturan gaya bersih, pemilih model per provider, layar utama "hari ini", warna aksen (15.T) |
| v1.10 | Update dari dalam aplikasi: unduh dan pasang di Mei, tanpa dialog di Android 12+, unduh otomatis lewat Wi-Fi (15.V) |
| v1.11 | Imagine: gambar dan video Grok lewat kie.ai, halaman sendiri di sidebar, Bantu prompt (15.W) |
| v1.12 | Komputer Mei: VPS milik pengguna dengan agen `mei-agent` (15.Q, ditunda dari v1.7, v1.10, lalu v1.11) |
| Nanti | Terminal lewat Termux, virtualisasi penuh (15.I) |

Roadmap v1.4–v1.6 disepakati 17 Desember 2026, dari daftar kebutuhan yang disusun Mei sendiri ("Kebutuhan Fitur Mei"). Yang tidak dikerjakan dari daftar itu ada di 15.P.

Sebelum setiap versi dikerjakan, rincian fitur dan tampilannya disepakati dulu dengan pengguna.

### Prinsip untuk semua fitur baru

- **Model.** Fitur yang memakai alat butuh model dengan `tool_call`, dan gambar butuh model vision. Data Kenari 16 Desember 2026: dari 10 model gratis, 10 mendukung tool calling dan 3 mendukung gambar. Dari 85 model berbayar, 61 mendukung tool calling, 66 gambar, dan 52 keduanya. Tidak ada model khusus untuk tugas berat (diputuskan 17 Desember 2026): alat selalu memakai model yang dipilih di chat, dan pengguna mengganti model sendiri sesuai kebutuhan. Jika model tidak mendukung alat, ikon internet tidak bisa dinyalakan; jika modelnya gratis (5 request per menit), Mei menampilkan peringatan kecil.
- **Persetujuan.** Aksi yang hanya membaca boleh berjalan otomatis jika fiturnya diaktifkan. Aksi yang mengubah sesuatu (file, perintah) selalu menunggu tombol Setujui atau Tolak dari pengguna.
- **Privasi.** Isi file, foto, kalender, atau halaman web yang dibaca Mei ikut terkirim ke provider AI. Ini dijelaskan saat izin diminta dan di catatan Privasi.
- **Izin Android** diminta saat fitur pertama kali dipakai, bukan saat aplikasi dibuka. Setiap fitur akses bisa dimatikan di Pengaturan.
- **Performa.** Library besar (pembaca PDF dan sebagainya) dimuat terpisah saat dibutuhkan, sesuai aturan Phase 6.
- **Mei mengenal aplikasinya sendiri** (sejak v1.2). System prompt memuat panduan aplikasi (`appGuide` di `src/core/context/prompts.ts`): HTML berjalan lewat tombol "Pratinjau", game/demo/aplikasi kecil ditulis sebagai satu blok `html` lengkap, gambar lampiran bisa dipakai di pratinjau lewat `lampiran:N`, blok dokumen hanya untuk Word/PDF/MD/TXT, status internet untuk jawaban itu, fitur lain (Ulangi, edit, versi, Lanjutkan, cadangan), dan yang belum tersedia (file HP, galeri, kalender, terminal). Persona Mei menegaskan ia Mei, bukan model di bawahnya. Pengaman di aplikasi: blok dokumen bernama file kode (misalnya `game.html`) tampil sebagai code block, dengan Pratinjau untuk HTML.

### A. Foreground service (v1.1)

**Status v1.1: selesai di kode** (17 Desember 2026). Plugin `@capawesome-team/capacitor-android-foreground-service` (tipe `dataSync`, wake lock parsial). Uji di Realme RMX2193: jawaban tetap utuh saat aplikasi di latar belakang dan layar terkunci, jadi streaming tidak perlu dipindah ke native. Notifikasi selesai lewat `@capacitor/local-notifications`; tawaran optimasi baterai lewat plugin lokal `MeiSystem`.

- Selama Mei menjawab, berjalan foreground service dengan notifikasi "Mei sedang menjawab…" dan tombol Hentikan. Notifikasi hilang saat jawaban selesai.
- Tujuannya agar Android tidak menghentikan proses Mei saat pengguna pindah aplikasi.
- **Risiko yang diuji lebih dulu:** streaming berjalan di WebView, dan WebView bisa diperlambat di latar belakang walaupun prosesnya hidup. Jika uji di HP menunjukkan stream tetap tersendat, request streaming dipindah ke kode native dan teksnya dikirim ke WebView.
- Plugin native buatan sendiri (Kotlin). Izin: `FOREGROUND_SERVICE`, dan `POST_NOTIFICATIONS` untuk Android 13+.

### B. Lampiran gambar dan dokumen (v1.1)

**Status v1.1: selesai di kode.** Gambar dari pesan user terakhir yang membawa gambar (maks. 2 pesan) dikirim sebagai data URL; gambar yang lebih lama diganti teks penanda agar biaya token tidak menumpuk. Dokumen dikirim sebagai teks berlabel sebelum isi pesan, dan dipotong otomatis jika melebihi sisa context. Uji input `file` langsung ke Kenari belum dilakukan.

- Tombol lampiran di composer membuka pilihan Foto, Kamera, dan File (file picker Android). Beberapa lampiran sekaligus, tampil sebagai kartu kecil di atas composer dan di gelembung pesan.
- **Gambar:** dikompres di HP (sisi terpanjang sekitar 1.600 px, JPEG/WebP), lalu dikirim sebagai `image_url` berisi data URL. Hanya untuk model vision; jika model tidak mendukung, Mei memberi tahu sebelum mengirim. Saat chat lama dikirim ke model tanpa vision, gambar diganti teks "[gambar tidak dikirim]".
- **Dokumen:** PDF (`pdfjs-dist`), DOCX (`mammoth`), TXT, Markdown, dan file kode dibaca menjadi teks di HP. Peringatan jika teks mendekati batas context model. PDF hasil scan (berisi gambar halaman) tidak terbaca sebagai teks; Mei memberi tahu.
- **Untuk diuji:** banyak model Kenari menerima input `file` langsung. Jika terbukti berfungsi, PDF bisa dikirim apa adanya ke model yang mendukung, dengan ekstraksi teks sebagai cadangan.
- Disimpan di tabel `attachments` (schema versi 2). File asli disimpan agar bisa dibuka lagi, dengan batas ukuran per file. Export cadangan menyertakan lampiran sebagai opsi, karena ukurannya bisa besar.

Tabel `attachments`: `id`, `messageId`, `conversationId`, `kind` (`image` | `document`), `name`, `mimeType`, `size`, `extractedText`, `blob`, `createdAt`.

### C. Gambar di dalam jawaban (v1.1)

**Status v1.1: selesai di kode.** Penanda: `[[image: <kueri bahasa Inggris> | <keterangan>]]` (juga menerima `gambar:`). Jika kueri tidak menemukan hasil, dicoba sekali dengan tiga kata pertamanya. Cache 30 hari (hasil kosong 1 hari).

- Model menyisipkan penanda di tempat yang relevan di dalam jawaban, misalnya `[[gambar: Candi Borobudur dari udara]]`. Mei mencari gambar untuk penanda itu dan menampilkannya **di posisi penanda**, bukan di bawah jawaban.
- Tidak setiap jawaban berisi gambar. Prompt meminta gambar hanya jika benar-benar membantu (tempat, benda, hewan, karya, diagram umum), maksimal 3 per jawaban.
- Tidak butuh tool calling dan tidak memakai request model tambahan, jadi berfungsi di semua model.
- **Sumber:** Wikimedia Commons sebagai bawaan (gratis, tanpa kunci, ada lisensi dan pembuat). Brave Search (pencarian gambar, butuh kunci) sebagai opsi jika hasil Wikimedia kurang.
- Kartu gambar memakai ImageCard yang sudah ada (lazy load, tanpa referrer, layar penuh), ditambah keterangan sumber dan lisensi. Jika tidak ada hasil, penanda tidak ditampilkan.
- Hasil pencarian disimpan di tabel `image_cache` (`query`, `results`, `createdAt`) agar tidak mencari ulang. Bisa dimatikan di Pengaturan.

```ts
interface ImageSearchProvider {
  search(query: string, opts?: { limit?: number }): Promise<ImageResult[]>;
}

interface ImageResult {
  id: string;
  title: string;
  thumbnailUrl: string;
  fullUrl: string;
  sourceUrl: string;
  license?: string;
  author?: string;
}
```

### D. Dasar tool calling (v1.2)

**Status v1.2: selesai di kode** (17 Desember 2026). Langkah alat disimpan di pesan (`toolSteps`). Teks pengantar sebelum memanggil alat tidak menjadi bagian jawaban. Kuota habis di tengah putaran alat ditunggu di tempat (maks. 2 kali) agar hasil alat tidak dibuang. Gateway yang menolak `tools` diingat per model. Tampilan: langkah per baris selama riset, terlipat menjadi satu baris "Mencari dan membaca N sumber" begitu jawaban muncul.

- Request mengirim daftar `tools` jika model mendukung dan fiturnya aktif. Mesin chat menjalankan putaran: model meminta alat, Mei menjalankannya, hasilnya dikirim balik, sampai model menjawab. Maksimal 8 langkah per jawaban.
- Pesan menyimpan langkah alat (nama, argumen, hasil ringkas, status) agar riwayat dan konteks berikutnya lengkap.
- Di UI, setiap langkah tampil sebagai satu baris yang bisa dibuka, misalnya "Mencari: harga emas hari ini · 5 hasil".
- Stop, rate limit, antrean, dan Continue tetap berlaku di setiap langkah. Sisa kuota diperhitungkan sebelum langkah berikutnya.
- Alat dikelompokkan per fitur (internet, file, dan seterusnya) dan masing-masing bisa dimatikan.

### E. Akses internet (v1.2)

**Status v1.2: selesai di kode.** Ikon **Internet** di composer (tata letak B: kotak teks selebar penuh, baris + · Internet · kirim di bawahnya) meminta Mei mencari untuk pesan itu. Pengaturan "Pencarian otomatis" (default nyala) membolehkan model mencari sendiri. Pengaturan → Alat dan internet: penyedia Tavily/Exa, kunci API (diuji dengan satu pencarian), sisa kredit Tavily (`GET /usage`), sakelar Buka halaman, batas langkah 4/8/12. Sitasi [n] menjadi chip yang membuka sumber; sumber tampil satu baris (2 chip + "+N") yang bisa dibuka dan ditutup. HTTP lewat `CapacitorHttp` di HP. Alamat lokal/jaringan rumah ditolak oleh `fetch_page`.

- **Alat `web_search`:** penyedia utama Tavily (1.000 kredit per bulan gratis, tanpa kartu). Alternatif Exa (kredit US$10 per bulan gratis, tanpa kartu). Kunci API dimasukkan pengguna dan disimpan di secure storage seperti API key provider.
- **Alat `fetch_page`:** membuka halaman lewat HTTP native (tidak terhalang CORS), mengambil teks utamanya, dan memotongnya sesuai batas.
- Jawaban yang memakai internet menyertakan sumber sebagai link bernomor.
- Isi halaman web diperlakukan sebagai data, bukan perintah. Instruksi yang tertanam di halaman tidak boleh memicu aksi yang mengubah sesuatu tanpa persetujuan (15.H).

### F. Pratinjau HTML/CSS/JS (v1.2)

**Status v1.2: selesai di kode.** Karena iframe `srcdoc` mewarisi CSP aplikasi (script inline diblokir), kode dijalankan di `public/preview.html` (CSP sendiri, iframe sandbox tanpa `allow-same-origin`) dan dikirim lewat postMessage. Tab Hasil, Kode, Konsol (console dan error ditangkap). Library CDN boleh dimuat.

- Code block HTML (atau HTML+CSS+JS) mendapat tombol "Pratinjau" yang menjalankan kodenya di panel terisolasi: iframe `srcdoc` dengan `sandbox="allow-scripts"`, tanpa akses ke data Mei.
- Panel bisa layar penuh, dimuat ulang, dan dibagikan sebagai file `.html`.
- Cocok untuk contoh animasi, komponen UI, dan visualisasi kecil.

### G. Akses file, galeri, kalender, dan kontak (v1.3)

Disepakati 17 Desember 2026.

**Status v1.3: selesai di kode.** Plugin `MeiSystem` (Java: `MeiSystemPlugin`, `PhoneFiles`, `PhoneData`) dan alat di `src/features/tools/phone-tools.ts`: `find_files`, `list_folder`, `read_file`, `analyze_storage`, `search_photos`, `view_photos` (hanya model vision, maks. 6 foto per panggilan dan 12 per jawaban, dikirim sebagai thumbnail 1024 px), `list_events`, `search_contacts`. Alat hanya dikirim jika sakelarnya menyala dan izin Android ada; tidak butuh kunci pencarian. Path untuk model relatif terhadap penyimpanan utama, dan setiap path diperiksa terhadap folder dikecualikan. Hasil alat tampil sebagai kartu (hanya hasil terakhir per jenis) dan dicatat ringkas di riwayat agar "hapus yang kedua" merujuk ke file yang benar. Perbedaan dari rencana: mengetuk foto membuka penampil galeri bawaan HP (bukan layar penuh di Mei), dan foto tidak punya tombol Lampirkan (file foto bisa dilampirkan lewat kartu file).

- **Umum:** semua lewat tool calling (hanya model yang mendukung alat). Pengaturan → **Alat** (sebelumnya "Alat dan internet") punya sakelar **File**, **Galeri**, **Kalender**, **Kontak** dengan status izin dan tombol "Beri izin". Jika sakelar menyala, Mei memakai alatnya sendiri saat perlu, tanpa ikon di composer. Membaca berjalan otomatis; mengubah selalu lewat persetujuan (15.H). Sebelum izin sistem diminta, Mei menjelaskan bahwa isi yang dibaca ikut terkirim ke provider AI. Plugin native `MeiSystem` diperluas; semuanya berjalan di HP.
- **File:** izin "Akses semua file" (`MANAGE_EXTERNAL_STORAGE`, Android 11+; diizinkan karena Mei tidak lewat Play Store; Android 10 ke bawah memakai izin penyimpanan). Pencarian lewat indeks MediaStore agar cepat. Alat: cari file (nama, jenis, folder, tanggal, ukuran), lihat isi folder, baca isi file (PDF, DOCX, teks, gambar, memakai pembaca lampiran 15.B), lampirkan ke chat. Kartu file: ikon jenis, nama, ukuran, tanggal, path lengkap; tombol **Buka**, **Lampirkan**, **Bagikan**, **Salin path**; hasil banyak ditumpuk dengan "+N lainnya". Membuka folder di aplikasi file tidak dijanjikan (Android tidak punya cara standar).
- **Folder dikecualikan** (bisa diubah pengguna): `Android/data`, `Android/obb`, folder berawalan titik, dan sampah Mei.
- **Galeri:** MediaStore; cari foto/video berdasarkan tanggal, album (Camera, Screenshots, WhatsApp Images, …), dan nama. Grid thumbnail (dibuat native), ketuk untuk layar penuh, tombol lampirkan. **Melihat foto:** Mei mengirim foto ke model vision secara otomatis bila perlu, terlihat sebagai langkah "Melihat N foto", maksimal 6 foto per jawaban.
- **Kalender:** CalendarContract. Baca acara per rentang tanggal (kartu agenda). Tambah, ubah, dan hapus acara lewat persetujuan (`READ_CALENDAR`, `WRITE_CALENDAR`).
- **Kontak:** cari nama, nomor, email (`READ_CONTACTS`), kartu kontak dengan tombol Telepon, Pesan, Salin. Tidak mengubah kontak.

### H. Kelola file dengan persetujuan (v1.3)

**Status v1.3: selesai di kode**, kecuali "simpan dokumen buatan Mei ke folder pilihan" (belum; dokumen tetap disimpan ke `Documents/Mei` lalu bisa dipindah dengan alat pindah). Alat: `move_files`, `rename_file`, `copy_files`, `create_folder`, `delete_files`, `add_event`, `update_event`, `delete_event`, serta `list_trash`, `restore_from_trash` (lewat persetujuan) dan `list_actions` (membaca riwayat aksi, termasuk dari chat lain). Mei tidak bisa menghapus isi sampah secara permanen; itu hanya dari layar Sampah Mei. Persetujuan menunggu di memori (`src/features/phone/approval.ts`): persetujuan yang tertunda saat aplikasi ditutup atau jawaban dihentikan tidak pernah dijalankan dan kartunya menjadi "Tidak dijalankan"/"Dihentikan". Kartu menampilkan 3 item pertama dan "+N lainnya" (keputusan 17 Desember 2026). Urungkan tersedia untuk semua aksi (salinan dan folder baru diurungkan dengan dipindah ke sampah) dan nonaktif selama Mei masih menjawab. Tidak ada yang ditimpa: pindah, salin, dan ganti nama gagal jika nama tujuan sudah ada. Riwayat aksi menyimpan 500 entri terakhir dan ikut terhapus saat "Hapus semua data"; catatan sampah tidak, karena merujuk ke file nyata.

- Alat: ganti nama, pindah, salin, buat folder, hapus, dan simpan dokumen buatan Mei ke folder pilihan.
- **Kartu persetujuan:** aksi dan path sebelum/sesudah, tombol **Setujui** dan **Tolak**; Mei menunggu jawaban sebelum melanjutkan. Banyak aksi sekaligus: daftar ringkas dengan centang per item dan **Setujui semua**.
- **Urungkan:** setelah selesai, kartu menampilkan "Selesai ✓" dan tombol Urungkan untuk ganti nama, pindah, dan hapus.
- **Hapus** memindahkan file ke `Documents/Mei/.sampah` (bisa dikembalikan, dibersihkan otomatis setelah 30 hari). Layar **Sampah Mei** di Pengaturan.
- **Riwayat aksi:** setiap aksi dicatat (waktu, aksi, path) di Pengaturan → Alat → Riwayat aksi.
- Kalender (tambah/ubah/hapus acara) memakai kartu persetujuan yang sama.

### I. Nanti

- **Terminal lewat Termux.** Mei mengirim perintah ke Termux dengan [RUN_COMMAND intent](https://github.com/termux/termux-app/wiki/RUN_COMMAND-Intent) dan menerima output, error, dan kode keluar (maksimal 100 KB). Syarat: Termux dari F-Droid atau GitHub, `allow-external-apps = true` di `~/.termux/termux.properties`, dan izin "Run commands in Termux environment" untuk Mei. Setiap perintah wajib disetujui. Dengan `proot-distro`, ini juga menjadi pengganti "komputer virtual" tanpa server. Dikerjakan setelah Termux terpasang di HP pengguna.
- **Virtualisasi penuh** daftar pesan (`@tanstack/react-virtual`), hanya jika chat panjang terasa berat. Saat ini `content-visibility` sudah cukup (uji 300 pesan lancar).

### J. Membuat dan mengedit dokumen (v1.2)

**Status v1.2: selesai di kode.** Blok ` ```dokumen nama="…" dasar="…" perubahan="…; …" ` dirender sebagai kartu (custom renderer Streamdown). DOCX ditulis langsung sebagai WordprocessingML: dokumen baru memakai template bawaan Mei; edit memakai DOCX asli sebagai template, sehingga styles, tema, header/footer, dan pengaturan halaman tetap sama, dan tabel baru meniru tabel pertama dokumen asli. Lampiran DOCX dibaca sebagai Markdown (heading, list, tabel) ditambah ringkasan format (font, ukuran, warna judul) agar model mengikuti polanya. PDF lewat `jspdf` + `jspdf-autotable` (teks bisa dipilih, font standar Latin). Simpan ke HP tidak menimpa file yang sudah ada. Penampil dokumen dan semua layar penuh memakai jarak aman status bar.

Ditempatkan di v1.2 karena mengedit butuh lampiran dokumen (v1.1) sudah ada.

- **Membuat:** model menulis isi dokumen dalam blok khusus, misalnya ` ```dokumen nama="Laporan.docx" `, berisi Markdown. Mei menampilkannya sebagai kartu dokumen (nama, jenis, pratinjau singkat) dengan tombol **Simpan ke HP** (`Documents/Mei`), **Bagikan**, dan **Buka**.
- **Format:** Markdown dan TXT langsung; DOCX lewat `docx` (heading, paragraf, tebal/miring, list, tabel); PDF lewat `jspdf` atau dicetak dari HTML hasil render. Rumus dan gambar di PDF/DOCX menyusul jika dibutuhkan.
- **Mengedit:** pengguna melampirkan dokumen (15.B) dan meminta perubahan. Model mengembalikan versi revisi lengkap dalam blok yang sama, lalu Mei menyimpannya sebagai file baru (`Laporan (revisi 1).docx`), tidak menimpa file asli. Kartu menampilkan ringkasan perubahan dari model.
- **Batasan yang dijelaskan ke pengguna:** DOCX yang diedit dibuat ulang dari teks, jadi gaya khusus file asli (font, warna, header/footer, tata letak rumit) tidak dipertahankan. PDF diedit dari teksnya, bukan tata letak aslinya.
- Tidak butuh tool calling, jadi berfungsi di semua model. Di v1.3, dokumen yang dibuat bisa langsung disimpan ke folder pilihan lewat alat kelola file (15.H).
- Library dimuat terpisah saat pertama kali membuat dokumen.

### L. Tambahan v1.3 (disepakati 17 Desember 2026)

**Status v1.3: selesai di kode.** Kiriman masuk ke composer layar utama (bukan chat baru yang sudah dibuat), maksimal 5 lampiran. Bersihkan penyimpanan memakai `analyze_storage` (video ≥200 MB, unduhan >6 bulan, APK, duplikat dengan hash cepat, screenshot). "Selalu izinkan di chat ini" berlaku sampai aplikasi ditutup.

- **Bagikan ke Mei:** Mei muncul di share sheet Android (intent `SEND` dan `SEND_MULTIPLE` untuk teks, link, gambar, PDF, DOCX, dan file teks). Membuka chat baru dengan lampiran atau teks sudah terisi di composer, belum terkirim.
- **Bersihkan penyimpanan:** memakai alat file; mencari file terbesar, duplikat (ukuran dan hash sama), unduhan lama, dan screenshot menumpuk. Ringkasan per kategori dengan perkiraan ruang yang bisa dikosongkan; penghapusan lewat kartu persetujuan dan sampah.
- **Selalu izinkan di chat ini:** opsi di kartu persetujuan untuk sesi panjang; berlaku sampai chat ditutup atau aplikasi ditutup. Hapus tetap masuk sampah.

### M. v1.4: Mei yang ingat dan menulis (disepakati 17 Desember 2026)

**Status v1.4: selesai di kode.** Catatan implementasi:
- Ingatan: tabel `memories` (schema 4). Semua ingatan yang belum kedaluwarsa dikirim di prompt sistem (maks. 40 butir / ±3.500 karakter; jika lebih, yang cocok dengan pesan terakhir dan yang terbaru diutamakan), juga ke model tanpa dukungan alat. Alat `remember`, `forget`, `recall`. Chip "Diingat/Diperbarui/Dilupakan" dengan Urungkan; langkah ingatan tidak tampil di baris alat. Pengaturan → Ingatan Mei: Simpan otomatis (default nyala), cari, per kategori, ubah/hapus/tambah. Ikut cadangan; terhapus saat "Hapus semua data".
- Tulis file: `write_file` (create/replace/append; .docx dan .pdf dibuat dari Markdown) dan `edit_file` (cari lalu ganti; kartu menampilkan baris lama dan baru). Butuh akses File. Isi lama selalu disalin ke Sampah Mei sebelum ditimpa.
- Pengingat: tabel `reminders`, notifikasi lokal dengan jadwal berulang bawaan Android (`USE_EXACT_ALARM`), tombol Selesai/Tunda 1 jam/Besok, tetap jalan setelah HP dinyalakan ulang. Alat `set_reminder`, `list_reminders`, `cancel_reminder`. Pengaturan → Pengingat (Akan datang/Selesai/Dilewati, ubah waktu). Pengingat sekali jalan yang lewat lebih dari 1 jam tanpa ditandai masuk Dilewati.
- Input suara: tombol kirim menjadi mic saat kotak kosong; tahan untuk bicara, geser ke atas untuk kunci, geser ke kiri untuk batal; saat ada teks, ketuk = kirim dan tahan = menambah dengan suara (keputusan 17 Desember 2026). `SpeechRecognizer` bawaan Android (id-ID) lewat plugin `MeiSystem`, sesi baru dimulai otomatis saat Android berhenti karena jeda.
- Pilihan jawaban cepat: blok ` ```pilihan ` (maks. 3–4 baris) tampil sebagai tombol di jawaban terakhir; diketuk = dikirim sebagai pesan. Dipakai untuk tawaran tindak lanjut dan pertanyaan saat ingatan bertentangan.
- Kartu persetujuan: ringkasan Dari/Ke/Isi/Ukuran untuk lebih dari 3 item (daftar di balik "Lihat N item"); Tolak membuka alasan (diteruskan ke model) atau "Tolak tanpa alasan".

- **Ingatan Mei:** fakta tentang pengguna yang diingat lintas percakapan, dengan kategori preferensi, proyek, orang, dan rutinitas, serta masa berlaku opsional. Alat `remember`, `recall`, `forget`. **Disimpan otomatis** (keputusan 17 Desember 2026) saat pengguna menyatakan preferensi atau fakta penting; setiap penyimpanan tampil sebagai chip kecil "Diingat: …" dengan tombol Urungkan. Jika pernyataan baru bertentangan dengan ingatan lama, Mei bertanya dulu. Ingatan yang relevan ikut ke konteks setiap chat. Bisa dilihat, diedit, dan dihapus di Pengaturan; hanya di HP; ikut cadangan; isinya terkirim ke provider AI bersama prompt.
- **Tulis dan edit file:** alat `write_file` (ganti atau tambah) dan `edit_file` (cari lalu ganti) untuk file teks (TXT, MD, CSV, JSON, HTML), dan menyimpan dokumen buatan Mei (DOCX, PDF) langsung ke folder. Di dalam `Documents/Mei` boleh tanpa persetujuan, tetapi tidak pernah menimpa: file baru dengan nama yang sudah ada diberi akhiran, dan mengubah file yang sudah ada di folder itu disimpan dulu salinannya ke Sampah Mei agar bisa diurungkan. Di luar `Documents/Mei` selalu lewat kartu persetujuan. Ini juga menutup "simpan dokumen ke folder pilihan" yang tertunda dari v1.3.
- **Pengingat:** alat `reminder` (judul, waktu, pesan, pengulangan) memakai notifikasi lokal, tidak masuk kalender. Status belum, selesai, atau dilewati; tombol di notifikasi (Selesai, Tunda) dan daftar pengingat di Pengaturan. Ketuk notifikasi membuka chat terkait. Dibuat lewat kartu persetujuan.
- **Input suara:** tombol mikrofon di composer memakai pengenal suara bawaan Android; teks bisa diedit sebelum dikirim.
- **Kartu persetujuan:** ringkasan di atas daftar ("12 file · 8 gambar, 4 PDF · 245 MB · Download ke Dokumen"); saat menolak, pilihan alasan singkat (terlalu banyak, waktu salah, bukan itu maksudnya, sudah saya kerjakan) yang diteruskan ke Mei.
- **Tawaran tindak lanjut:** dari lampiran dan percakapan, misalnya struk (catat nominal, simpan PDF), screenshot error (jelaskan dan tawarkan perbaikan), draf laporan (simpan ke format favorit dari ingatan). Hanya menawarkan; aksi tetap lewat alat dan persetujuan.

### N. v1.5: Kerja tuntas (disepakati 17 Desember 2026)

- **Kartu rencana:** satu persetujuan untuk beberapa langkah ("buat folder Foto/Liburan 2026 · pindah 14 foto · hapus 3 duplikat"), dengan centang per langkah dan satu Urungkan untuk semuanya. Mei melaporkan hasil dan menawarkan koreksi.
- **Alat batch:** ganti nama massal dengan pola (`{tanggal}_{nomor}.{ext}`), pindah atau salin dari banyak sumber ke banyak tujuan, acara berulang (harian, mingguan, bulanan, tahunan), ubah atau hapus banyak acara sekaligus, tambah dan edit kontak (`WRITE_CONTACTS`, lewat persetujuan).
- **Format tambahan:** membaca CSV, XLSX, PPTX, EPUB (library dimuat saat dibutuhkan); menulis CSV.
- **Simpan dari web:** unduh halaman (sebagai teks/Markdown) atau PDF ke folder agar bisa dibaca lagi.
- **Cari berdasarkan isi:** `search_content` mencari kata di dalam TXT, MD, DOCX, PDF di folder dan rentang tanggal tertentu. Berjalan di HP; hasil ekstraksi disimpan sebagai indeks lokal agar pencarian berikutnya cepat.

**Status v1.5: selesai di kode** (keputusan 17 Desember 2026: berhenti saat langkah gagal; variabel pola cukup; tambah/ubah kontak; buat XLSX; simpan web ke `Documents/Mei/Web`; indeks Documents dan Download). Catatan implementasi:
- Kartu rencana: alat `propose_plan` (2–8 langkah dari semua alat persetujuan, termasuk kalender, pengingat, kontak, tulis file, simpan web). Langkah disiapkan untuk kartu, lalu setelah disetujui disiapkan ulang dan dijalankan berurutan, sehingga langkah boleh memakai hasil langkah sebelumnya (misalnya pindah ke folder yang baru dibuat; pindah membuat folder tujuan sendiri bila langkah "buat folder" tidak dicentang). Progres per langkah, berhenti di langkah gagal, satu Urungkan membalik semua, satu entri di Riwayat aksi.
- `rename_files` dengan pola `{nama} {nomor} {tanggal} {jam} {folder} {ext}`; `{nomor}` dihitung per tanggal bila pola memakai `{tanggal}`; nama bentrok tidak bisa dicentang. `move_files`/`copy_files` menerima `moves` untuk beberapa tujuan.
- Kalender: `add_event` dengan `repeat` (RRULE + DURATION), `delete_events` (kejadian tunggal acara berulang dibatalkan lewat event pengecualian, bisa diurungkan), `update_events` (geser waktu, lokasi). Kontak: `add_contact`, `update_contact` (izin `WRITE_CONTACTS`; pengguna lama perlu "Beri izin" sekali lagi), tidak pernah menghapus kontak kecuali mengurungkan kontak buatan Mei.
- Format: baca XLSX/XLS/ODS (SheetJS 0.20.3 dari CDN resmi, dimuat saat dibutuhkan), PPTX, EPUB; tulis XLSX dari tabel Markdown atau CSV.
- `save_page`: halaman sebagai Markdown (judul, sumber, tanggal, isi) atau PDF apa adanya, ke `Documents/Mei/Web` tanpa persetujuan.
- `search_content`: indeks di tabel `contentIndex` (schema 5), hanya di HP, tidak ikut cadangan, terhapus saat "Hapus semua data". Mengindeks maksimal ±75 detik per pencarian; sisanya dilanjutkan di pencarian berikutnya. Pengaturan → Alat → Indeks isi file.

### O. v1.6: Mei membaca foto (disepakati 18 Desember 2026)

Cakupan v1.6 dipersempit menjadi OCR dan label foto. Pemantauan, aksi terjadwal, ringkasan pagi, sensus berkala, dan pengaturan keterlibatan dipindah ke Opsional (15.K).

- **Teks di foto (OCR) dan label objek** dengan ML Kit lewat Google Play Services (keputusan 18 Desember 2026): model diunduh sekali oleh Play Services, APK hanya bertambah sekitar 0,3 MB per fitur. Semua berjalan di HP; foto tidak dikirim ke mana pun.
- Label objek berbahasa Inggris (misalnya "Dog", "Food", "Receipt"); Mei menerjemahkan kata pencarian saat mencari.
- Hasil dipakai `search_photos` (cari berdasarkan tulisan di foto atau isi foto, misalnya "foto struk minggu ini", "foto yang ada tulisan KTP", "foto anjing").
- Galeri diindeks bertahap di HP, disimpan lokal (tidak ikut cadangan), dan foto yang sudah diindeks tidak dibaca ulang.

**Status v1.6: selesai di kode** (keputusan 18 Desember 2026: indeks di latar belakang saat mengisi daya, dengan pengindeksan singkat saat mencari sebagai cadangan; semua album kecuali folder dikecualikan). Catatan implementasi:
- Native: `PhotoIndex.java` (SQLite `mei-photo-index.db`: id, path, album, tanggal, teks maks. 2.000 karakter, label dengan keyakinan ≥0,6) dan `PhotoIndexWorker.java` (WorkManager, syarat mengisi daya dan baterai tidak lemah, tiap jam, maks. 9 menit per putaran). Foto dibaca dari thumbnail 1280 px. Foto yang berubah dibaca ulang; foto yang hilang dibuang dari indeks.
- `search_photos` menerima `text` (kata tertulis, semua harus ada) dan `labels` (objek dalam bahasa Inggris, salah satu cocok). Jika indeks belum lengkap, Mei membaca foto terbaru yang cocok dengan filter selama ±20 detik dulu, lalu memberi tahu bahwa hasil mungkin belum lengkap. Grid foto menampilkan cuplikan tulisan atau label di bawah foto.
- Pengaturan → Alat → Indeks foto: sakelar, progres, Baca sekarang (30 detik), Hapus indeks. Ekspor/Impor indeks (`IndexTransfer.java`) memindahkan indeks foto dan indeks isi file ke aplikasi Mei lain di HP yang sama (Mei Dev ke rilis) dalam satu file SQLite lewat pemilih file Android; nomor foto MediaStore sama antar-aplikasi di satu HP. Model ML Kit diunduh Play Services lewat meta-data `com.google.mlkit.vision.DEPENDENCIES` (ocr, ica).

### P. Dari daftar kebutuhan Mei, tidak dikerjakan

Disepakati 17 Desember 2026.

- **Pencarian foto semantik** ("suasananya hangat"): butuh model ±100 MB+ di HP atau mengirim ribuan foto ke model vision. OCR dan label objek (15.O) mencakup sebagian besar kebutuhan.
- **Membaca layar atau aplikasi yang sedang dipakai:** butuh izin Aksesibilitas atau statistik penggunaan; risiko privasi tidak sebanding.
- **Verifikasi mandiri setiap 10 aksi:** alat sudah memeriksa setiap aksi (tidak menimpa, mencatat yang gagal).
- **Membersihkan sampah lebih dari 30 hari:** sudah berjalan sejak v1.3.

### R. v1.7: Alur respon baru (disepakati 18 Desember 2026)

Latar belakang: dua masalah di v1.6. (1) "Ada berapa file musik dan berapa ukurannya?" berakhir tanpa jawaban: `find_files` hanya mengembalikan maksimal 50 file tanpa total, batas 8 dihitung per panggilan alat (pencarian 6 format sekaligus menghabiskan 6), dan saat batas tercapai jawaban bisa tertutup kosong tanpa pemberitahuan. (2) Jawaban terulang: teks sebelum alat menjadi bagian jawaban, lalu setelah `remember` model menjawab sekali lagi. Mockup: `mockups-alur` (13 layar), disetujui pengguna. Rujukan: [Anthropic, Writing effective tools for agents](https://www.anthropic.com/research/writing-tools-for-agents) (alat mengembalikan ringkasan bermakna, pemotongan selalu disebut), dan pola "jawaban akhir terpisah dari catatan kerja" ([Dify PR #38999](https://github.com/langgenius/dify/pull/38999)).

**Tampilan**
- **Blok Aktivitas** per jawaban: berpikir, catatan kerja Mei, dan langkah alat dalam satu garis waktu. Terbuka selama alat bekerja, terlipat sendiri begitu jawaban muncul menjadi satu baris ("Bekerja 5 dtk · 1 langkah", "Membaca 3 sumber · 14 dtk"). Tiap langkah bisa diketuk untuk melihat hasilnya (hasil pencarian, daftar file ringkas). Langkah gagal berwarna kuning dengan alasannya. Baris akhir "Selesai" (dengan jumlah putaran jika lebih dari satu).
- **Jawaban akhir** di luar blok Aktivitas, hanya berisi jawaban.
- **Blok Aktivitas kedua** hanya muncul setelah persetujuan di tengah pekerjaan: teks Mei sesudah pengguna menyetujui/menolak adalah laporan untuk pengguna dan tetap di jawaban; langkah berikutnya punya blok sendiri.
- **Kartu hasil** (file, foto, agenda, kontak, penyimpanan) hanya di bawah jawaban akhir, hasil terakhir per jenis. Kartu persetujuan tetap di tempatnya, tidak ikut terlipat.
- **Kartu ringkasan file**: `find_files` dengan lebih dari 10 hasil tampil sebagai kartu angka (total file dan ukuran, rincian per format, folder terbesar) dengan **Lihat semua file** (bottom sheet, maks. 300 file; ketuk = buka, + = lampirkan).
- **Sumber**: ikon situs bulat yang menumpuk + "Sumber" di baris aksi. Diketuk membuka bottom sheet: "Dikutip" (dengan nomor kutipan) lalu "Juga dibaca". Ketuk = buka situs, tekan lama = salin link. Semua sumber yang dibaca disimpan (sebelumnya hanya yang dikutip).
- **Ikon situs** (keputusan pengguna: opsi a) diunduh langsung dari situsnya lewat HTTP native: ikon dari `<link rel="icon">` halaman yang dibuka Mei, lalu `/apple-touch-icon.png`, lalu `/favicon.ico`. Maks. 150 KB, 3 unduhan sekaligus. Disimpan di tabel `favicons` (schema 6; 30 hari, gagal dicoba lagi setelah 7 hari), tidak ikut cadangan, terhapus saat "Hapus semua data". Selama belum ada atau gagal: dua huruf domain dengan warna tetap. Tidak memakai layanan ikon pihak ketiga, jadi daftar situs yang dibaca tidak terkirim ke Google atau DuckDuckGo; situs dari hasil pencarian yang tidak dibuka menerima satu permintaan kecil.
- **Pemberitahuan berhenti**: "Mei berhenti di batas putaran" atau "Mei berhenti sebelum menjawab", dengan **Lanjutkan** dan **Cukup**.

**Alur di mesin chat** (`chat.service.ts`)
- Teks yang ditulis bersama permintaan alat disimpan sebagai `ToolStep.narration` (catatan kerja), bukan di `content`. Pengecualian: setelah persetujuan, atau jika alatnya hanya `remember`/`forget`.
- Jika model sudah menulis jawaban dan hanya memanggil `remember`/`forget`, tidak ada giliran model lagi.
- Batas per **putaran** (satu giliran model, berapa pun alat sekaligus), pengaturan 4/8/12 (bawaan 8), ditambah batas keras 30 panggilan per jawaban. Saat batas tercapai: alat dimatikan, model diminta merangkum yang sudah dan belum diperiksa, pesan ditandai `workStop: "limit"`.
- Jawaban kosong setelah alat: model diminta sekali lagi menulis jawaban akhir tanpa alat. Jika tetap kosong: `workStop: "no_answer"`.
- **Lanjutkan** (`resumeWork`): langkah dan hasil alat disusun ulang menjadi percakapan alat (`ToolStep.callId`, `round`, `result` maks. 6.000 karakter), anggaran putaran diisi ulang, jawaban baru disambung di pesan yang sama. `result` dibuang dari database setelah jawaban selesai tanpa `workStop`.
- Panggilan alat yang sama persis (nama + argumen, urutan kunci diabaikan) tidak dijalankan ulang; model diberi tahu hasilnya sudah ada.
- Hasil alat yang gagal berisi petunjuk langkah berikutnya ("jangan ulangi panggilan yang sama", untuk halaman: "buka hasil lain"). Halaman yang menolak (401/403/429) tampil "ditolak situs".
- Prompt: `WORK_GUIDE` (catatan kerja satu kalimat, jawaban lengkap setelah alat terakhir, tidak mengulang jawaban).

**Alat**
- `find_files`: parameter `kind` (audio, video, image, document, archive, apk; lewat jenis MediaStore dan ekstensi). Selalu mengembalikan jumlah dan ukuran **semua** file yang cocok, rincian per ekstensi (8 teratas) dan per folder (6 teratas), lalu daftar contoh dengan keterangan "Showing the 20 newest of 1,284". Native: `PhoneFiles.search` menghitung seluruh kursor MediaStore; hanya file yang ditampilkan yang dicek ada di disk.
- `list_folder`: total folder, file, dan ukuran; maksimal 150 item dikirim ke model, dengan saran memakai `find_files` untuk folder besar.

**Kartu visual dari Mei** (blok ` ```kartu `)
- Seperti `pilihan` dan `dokumen`: teks Markdown biasa yang digambar aplikasi, jadi berfungsi di semua model. Satu bagian per baris `kunci: nilai`, sel dipisah `|`.
- Bagian: `judul`, `angka` (nilai | keterangan; naik hijau, turun merah), `garis` (label nilai | …, 3–24 titik), `batang` (label | angka | teks, maks. 8 baris), `kolom` + `baris` (perbandingan 2–4 kolom, `*` menandai pilihan dan nilai terbaik), `waktu` (tanggal | kejadian), `daftar` (label | nilai), `bagian` (judul bagian), `sumber` (nomor sumber).
- Aturan di prompt (`CARD_GUIDE`): hanya jika visual lebih jelas, maksimal 2 per jawaban, angka dari internet wajib `sumber`, tidak untuk jumlah file HP (kartu itu dibuat aplikasi dari hasil alat).
- Selama mengalir tampil kerangka; format yang tidak terbaca tampil sebagai teks biasa. Salin dan Bagikan mengubah kartu menjadi teks. Digambar dengan CSS dan SVG kecil, tanpa library grafik.

**Status v1.7: selesai di kode.** Diuji di browser dengan gateway tiruan: ucapan terima kasih + ingatan (satu permintaan model, satu jawaban), riset web dengan catatan kerja, halaman ditolak, kartu, dan sumber; batas putaran lalu Lanjutkan; jawaban kosong lalu diminta ulang; panggilan sama persis dilewati. Kartu ringkasan file diuji dengan data tiruan; penghitungan native diuji di HP.

### S. v1.8: GitHub (disepakati 18 Desember 2026)

Mei membaca dan mengubah kode di repo GitHub milik pengguna, membuat commit di branch baru, membuka PR, membaca hasil CI, dan mengelola issue. Semua lewat REST API GitHub dari HP, tanpa salinan repo dan tanpa server. Mockup: `mockups-v1.8` (11 layar), disetujui pengguna.

**Keputusan pengguna**
- Masuk dengan GitHub (GitHub App dengan device flow), bukan token yang ditempel.
- Selalu branch baru + PR. Mei tidak pernah push ke branch utama.
- Cakupan langsung lengkap: repo, file, commit, PR, merge, issue, CI.
- Mei tidak bisa mengubah `.github/workflows`.
- Status CI dipantau hanya saat aplikasi terbuka.
- Workspace (perubahan yang belum di-commit) ikut cadangan.
- `main` dilindungi aturan GitHub sebagai lapis kedua.
- Pengujian memakai repo privat terpisah (`alwaysYSL/mei-sandbox`) sebelum dipakai di repo Mei.

**Rujukan** (diriset 18 Desember 2026): [user access token GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app), [refresh token](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens), [Git trees](https://docs.github.com/en/rest/git/trees), [Contents](https://docs.github.com/en/rest/repos/contents), [Search](https://docs.github.com/en/rest/search/search), [rate limit](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api), [praktik terbaik REST](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api).

Perbandingan dengan agen coding yang punya komputer sendiri (misalnya Kiro Web): alur kerjanya sama (baca kode, ubah, commit di branch baru, PR, CI, merge oleh pengguna). Bedanya, Mei tidak bisa menjalankan build atau test sendiri; GitHub Actions yang menjalankannya. Komputer Mei (v1.12, 15.Q) menambahkan `git clone` dan menjalankan perintah di VPS.

#### S.1 GitHub App

- Dibuat sekali oleh pengguna di akunnya sendiri (Developer settings → GitHub Apps), dipandu Mei. Client ID ditanam di aplikasi. Tidak ada client secret atau private key di APK.
- Pengaturan: Device flow aktif; token kedaluwarsa aktif (wajib untuk app baru mulai 5 Januari 2027); webhook mati; hanya bisa dipasang di akun ini.
- Izin repo: Contents baca/tulis, Pull requests baca/tulis, Issues baca/tulis, Actions baca, Checks baca, Commit statuses baca, Metadata baca. **Tidak** diminta: Workflows, Administration, Secrets, Environments.
- Pengguna memilih repo saat memasang app. Mei hanya bisa membuka repo itu.

#### S.2 Masuk dan token

- **Device flow:** `POST github.com/login/device/code` → tampil kode (layar 2) → pengguna membuka `github.com/login/device` → Mei mengecek `POST github.com/login/oauth/access_token` (grant `urn:ietf:params:oauth:grant-type:device_code`). Interval dari GitHub dipatuhi; `slow_down` menambah 5 detik; kode berlaku 15 menit. Pengecekan diulang saat aplikasi kembali ke depan, karena timer WebView berhenti di latar belakang.
- **Token:** access token (`ghu_`) berlaku 8 jam, refresh token (`ghr_`) 6 bulan. Keduanya di secure storage (Keystore), tidak ikut cadangan. Pembaruan untuk token device flow tidak butuh client secret.
- **Pembaruan token:** otomatis 5 menit sebelum habis dan sekali saat respons 401. Hanya satu pembaruan berjalan dalam satu waktu (refresh token hanya bisa dipakai sekali). Token baru disimpan sebelum dipakai. `bad_refresh_token` → status "Perlu masuk lagi"; workspace tetap tersimpan.
- **Pemasangan:** setelah masuk, `GET /user/installations` dan `/user/installations/{id}/repositories`. Jika belum ada pemasangan, tampil tombol "Pasang Mei di repo" (`github.com/apps/<slug>/installations/new`).
- **Keluar:** token dihapus dari HP. Mencabut otorisasi di GitHub butuh client secret, jadi Mei menunjukkan halaman `github.com/settings/apps/authorizations`.

#### S.3 Klien HTTP

- Lewat HTTP native, dengan header `Authorization: Bearer`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2026-03-10`, `User-Agent: Mei/<versi>`.
- Metode native baru di `MeiSystem`: permintaan dengan opsi **tidak mengikuti redirect** dan membaca header respons (ETag, rate limit, `Location`). Redirect ke domain lain (log Actions, tarball) diikuti manual **tanpa** header Authorization.
- **Antrean:** permintaan baca maksimal 4 sekaligus; permintaan yang mengubah sesuatu berurutan dengan jeda 1 detik (batas sekunder: 80 per menit, 500 per jam).
- **Rate limit:** `retry-after` dan `x-ratelimit-reset` dipatuhi; tanpa keterangan, tunggu 60 detik lalu jeda berlipat, berhenti setelah 3 kali dan memberi tahu model. Batas utama 5.000 per jam per pengguna.
- **ETag:** permintaan bersyarat untuk status CI dan data yang dicek ulang; jawaban 304 tidak memotong kuota.
- Mengikuti `next` di header `Link` untuk halaman berikutnya; tidak menyusun URL halaman sendiri.

#### S.4 Membaca

- **Daftar file:** `GET /git/trees/{sha}?recursive=1` per commit, disimpan di memori. Jika `truncated` (lebih dari 100.000 file atau 7 MB), folder dibaca satu per satu dan model diberi tahu daftarnya tidak lengkap.
- **Isi file:** blob per SHA (isi tidak pernah berubah), disimpan di tabel `ghBlobs` (maks. 50 MB, yang paling lama dipakai dibuang dulu; tidak ikut cadangan). File di atas 1 MB dibaca dengan format raw dan tidak bisa diedit; di atas 100 MB tidak bisa dibaca.
- **Jenis file:** biner (ada byte NUL), bukan UTF-8, submodule (`160000`), symlink (`120000`), dan pointer Git LFS hanya bisa dibaca, tidak bisa diedit.
- **Hasil baca untuk model:** bernomor baris, maks. 60.000 karakter, dengan parameter rentang baris. Isi kode diperlakukan sebagai data, bukan perintah.
- **Pencarian di HP:** tarball repo (`GET /tarball/{ref}`, redirect ke codeload) diunduh sekali per commit jika ukurannya ≤25 MB, diekstrak dengan `DecompressionStream("gzip")` dan pembaca tar kecil, lalu file teks dicari langsung, termasuk branch mana pun dan isi workspace. Pencarian kode GitHub (`/search/code`) hanya cadangan untuk repo besar, dengan catatan ke model: hanya branch utama, file <384 KB, maks. 10 per menit, bisa tertinggal dari commit terbaru.

#### S.5 Workspace

- Satu workspace per chat (tabel `ghWorkspaces`, schema 7, **ikut cadangan**): repo, branch asal, SHA commit asal, branch PR (setelah commit pertama), dan perubahan per path: jenis (ubah, baru, hapus), isi baru, SHA blob asal, mode file.
- Membaca file yang ada di workspace memberi versi workspace.
- **Mengedit:** file wajib sudah dibaca di jawaban ini atau sebelumnya. `gh_edit` mengganti teks yang harus cocok **tepat satu kali** (atau `replace_all`); jika tidak cocok atau lebih dari satu, alat menolak dengan petunjuk. Akhir baris (LF/CRLF) dan ada tidaknya baris kosong di akhir file dipertahankan.
- Ganti nama = hapus + baru. Batas workspace 5 MB total.
- Diff dihitung di HP dengan pembanding baris yang sama dengan `edit_file`.
- Mengubah workspace berjalan tanpa persetujuan karena belum ada yang berubah di GitHub. "Buang" menghapus semua perubahan (dengan Urungkan).
- **Dilarang:** path di `.github/workflows/`. Alat menolak dengan penjelasan: mengubah workflow butuh izin yang sengaja tidak diberikan, karena workflow bisa membaca secret repo.

#### S.6 Commit, branch, PR

- **Cek sebelum commit:**
  - Ambil SHA terbaru branch tujuan. Untuk setiap file di workspace, bandingkan SHA blob asal dengan versi terbaru; jika berbeda → peringatan "branch berubah sejak saya membaca" (layar 9) dengan "Baca ulang & sesuaikan" atau "Commit tetap".
  - Pindai diff untuk pola secret (`ghp_`, `gho_`, `ghu_`, `ghs_`, `github_pat_`, `sk-`, `AKIA`, `-----BEGIN … PRIVATE KEY-----`); jika ketemu, kartu persetujuan menampilkan peringatan merah.
- **Membuat commit** (setelah Setujui):
  1. `POST /git/trees` dengan `base_tree` = tree commit asal. File teks memakai `content`, file biner lewat `POST /git/blobs` (base64), hapus memakai `sha: null`. Mode diambil dari tree asal (`100755` dipertahankan, misalnya `gradlew`); file baru `100644`.
  2. `POST /git/commits` dengan parent = SHA terbaru branch tujuan.
  3. Branch baru: `POST /git/refs` (`refs/heads/mei/<nama>`); jika 422 karena sudah ada, tambah akhiran `-2`, `-3`. Branch PR yang sudah ada: `PATCH /git/refs/heads/<branch>` dengan `force: false`; jika ditolak karena ada push lain, Mei membaca ulang.
  4. `POST /pulls` ke branch asal (hanya commit pertama). Judul dan isi PR dari kartu persetujuan.
- **Aturan keras di kode** (tidak bergantung pada model): menulis ref hanya untuk `refs/heads/mei/…`; `force` tidak pernah dipakai; tidak ada endpoint hapus repo, branch utama, atau tag. Nama branch disaring mengikuti aturan nama ref Git.
- **Merge** (`PUT /pulls/{n}/merge`, persetujuan): hanya setelah CI lulus; mengirim `sha` head yang sudah dilihat pengguna, sehingga GitHub menolak jika PR berubah. Cara merge (squash, merge, rebase) mengikuti yang diizinkan repo. `mergeable: null` → dicek ulang 3 kali dengan jeda 2 detik.
- Jika repo mewajibkan commit bertanda tangan dan commit ditolak, Mei menyebut aturannya dan menyarankan merge di GitHub.

#### S.7 CI

- Status: `GET /commits/{sha}/check-runs` dan `/status`, tiap 30 detik dengan ETag selama chat terbuka dan aplikasi di depan, maksimal 30 menit per commit. Kartu PR memperbarui statusnya sendiri.
- Gagal: anotasi check run dibaca dulu (`/check-runs/{id}/annotations`: file, baris, pesan). Jika kurang, log job (`/actions/jobs/{id}/logs`, redirect 1 menit, diikuti tanpa Authorization, maks. 5 MB), dan model menerima ±200 baris di sekitar error.
- Mei memperbaiki hanya jika diminta. Perbaikan di-commit ke branch PR yang sama, lewat persetujuan.
- Commit dengan token pengguna memicu workflow seperti push biasa (berbeda dari `GITHUB_TOKEN`).

#### S.8 Alat untuk model

| Alat | Fungsi | Persetujuan |
|---|---|---|
| `gh_repos` | Repo yang bisa dibuka, branch utama, bahasa | – |
| `gh_tree` | Daftar file dan folder di branch atau commit | – |
| `gh_read` | Isi file (rentang baris), termasuk versi workspace | – |
| `gh_search` | Cari teks atau pola di repo (HP, cadangan GitHub) | – |
| `gh_edit`, `gh_write`, `gh_delete` | Ubah, buat, hapus file di workspace | – |
| `gh_workspace` | Lihat perubahan tertunda dan diff | – |
| `gh_commit` | Commit ke branch baru + PR, atau ke branch PR | Ya |
| `gh_pr` | Baca PR, diff, komentar review | – |
| `gh_merge` | Merge PR | Ya |
| `gh_issues` | Daftar dan isi issue | – |
| `gh_issue_create`, `gh_comment` | Issue baru, komentar di issue atau PR | Ya |
| `gh_ci` | Status, anotasi, dan potongan log CI | – |

- Repo: jika hanya satu yang diizinkan, langsung dipakai; jika lebih, Mei bertanya (layar 10). Repo terakhir di chat diingat.
- Alat hanya dikirim jika GitHub terhubung dan sakelarnya menyala.
- Privasi: isi kode, issue, dan log yang dibaca Mei ikut terkirim ke provider AI. Dijelaskan di layar GitHub.

#### S.9 Pengujian

- Repo uji privat `alwaysYSL/mei-sandbox` berisi: file teks LF dan CRLF, file tanpa baris kosong di akhir, skrip `100755`, file biner, file >1 MB, dan workflow kecil yang bisa dibuat lulus atau gagal.
- Diuji: masuk, pembaruan token, membaca, mencari, edit unik/ganda/tidak cocok, mode dan akhir baris tetap, commit banyak file, nama branch bentrok, branch utama berubah, push lain ke branch PR, PR, CI lulus dan gagal, anotasi dan log, merge dengan `sha` kedaluwarsa, penolakan `.github/workflows`, peringatan secret, rate limit (tiruan).

**Status v1.8: selesai di kode** (20 Desember 2026). Catatan implementasi:
- Modul `src/features/github/`: `auth` (device flow, refresh satu per satu), `http` (antrean, rate limit, ETag, redirect manual tanpa Authorization ke domain lain), `repo` (tree, blob cache `ghBlobs`), `search` (tarball + pembaca tar + pax), `workspace`, `diff`, `commit`, `ci`, `tools`, kartu (`GitHubCards`, `GhApproval`), dan layar `GitHubScreen`. HTTP native mendapat opsi `followRedirects`.
- Memajukan branch PR memakai `PATCH /git/refs` dengan `force: false`; jika lapisan HTTP menolak metode PATCH, dipakai mutasi GraphQL `updateRef` yang setara.
- Kartu workspace, PR, konflik, dan issue tampil di bawah jawaban. Tombol di kartu (Commit & buka PR, Merge, Cek kegagalan, Baca ulang & sesuaikan, Commit tetap) mengirim pesan ke Mei, sehingga aksi tetap lewat alat dan kartu persetujuan. Kartu persetujuan GitHub tidak punya "Selalu izinkan".
- Kartu PR membaca status PR dan CI terbaru (`pr-live.ts`): satu pemantau per PR untuk semua kartu PR yang sama, ETag, tiap 30 detik saat aplikasi di depan, dicek ulang saat Mei kembali ke depan, berhenti saat PR di-merge atau ditutup. Kartu menunjukkan Di-merge, Ditutup, Draft, Bentrok, dan "ada commit lebih baru"; tombol Merge hanya muncul untuk PR terbuka tanpa bentrok, dan aktif setelah CI lulus. Check bernama sama dari pemicu berbeda (push dan pull_request) diberi label pemicunya; check yang dijalankan ulang hanya dihitung yang terbaru. Tombol di kartu PR dan workspace bisa dipakai dari jawaban lama selama Mei tidak sedang menjawab. Commit yang berhasil hanya tampil sebagai kartu PR (tanpa kartu "PR dibuka" ganda).
- **Mencegah laporan karangan** (temuan uji HP 20 Desember 2026: Mei menulis "PR #7 terbuka, CI lolos" tanpa memanggil alat; PR #7 tidak pernah ada):
  - Panggilan alat yang ditulis model sebagai teks (`<tool_call>{…}</tool_call>`, `<function=…><parameter=…>`, `<invoke name=…>`) dikenali dan dijalankan sungguhan (`leaked-calls.ts`); teks sesudah panggilan pertama dibuang. Sebelumnya teks itu hanya dibersihkan, sehingga alat tidak berjalan.
  - Tombol di kartu GitHub mengirim pesan dengan alat wajib (`tool_choice`) untuk giliran pertama: Commit → `gh_commit`, Merge → `gh_merge`, Cek kegagalan → `gh_ci`, Baca ulang → `gh_sync`. Gateway yang menolak `tool_choice` diingat per model seperti parameter opsional lain.
  - Jika alat GitHub tidak ada di jawaban yang membutuhkannya (model tanpa alat, sesi habis, alat dimatikan, belum terhubung), prompt melarang mengaku melakukan aksi GitHub, dan jawaban menampilkan pemberitahuan dengan alasannya dan tombol (Pilih model lain, Masuk lagi, Buka pengaturan GitHub).
- **Hemat token: cache prompt** (evaluasi pemakaian Kenari 20 Desember 2026, DeepSeek V4.1 Flash: input Rp3.250 per 1 juta token, input dari cache Rp95 per 1 juta, output Rp6.000 per 1 juta). Satu sesi uji (edit, commit + PR, merge; 15 permintaan, ±11 ribu token masuk per permintaan) menghabiskan Rp170, dan Rp143 (84%) berasal dari 4 permintaan pertama tiap pesan yang tidak kena cache. Penyebabnya: jam (per menit), ingatan, dan hasil alat lama ada di awal prompt sistem, sehingga awalan prompt berubah tiap pesan. Perbaikan:
  - Prompt sistem dan daftar alat dibuat sama persis antar-pesan dan antar-chat di hari yang sama. Bagian yang berubah (jam, ingatan, hasil alat lama, keadaan GitHub, catatan ikon Internet) dikirim sebagai blok konteks aplikasi di depan pesan user terakhir; riwayat sebelumnya dikirim tanpa blok itu sehingga tetap identik. Perkiraan untuk sesi yang sama: ±Rp36 (−79%).
  - Keadaan GitHub (repo yang diizinkan, workspace dan perubahan tertunda) ada di blok konteks, jadi Mei tidak perlu `gh_repos`/`gh_workspace` dulu.
  - `gh_commit` boleh tanpa pesan: aplikasi mengusulkan pesan dari daftar file ("Ubah docs/hitung.md") yang bisa diubah di kartu. Sebelumnya tombol Commit yang memaksa `gh_commit` bisa gagal karena model belum menulis pesan, lalu Mei berputar 6 langkah.
  - Info jawaban menampilkan token dari cache dan jumlah permintaan ke model (`prompt_tokens_details.cached_tokens` atau `prompt_cache_hit_tokens`).
- Jika PR milik workspace sudah di-merge atau ditutup (misalnya di github.com), workspace kembali ke branch utama terbaru sebelum alat berikutnya; perubahan di file yang juga berubah di branch utama dikeluarkan dan model diberi tahu. Commit tidak dijalankan diam-diam pada keadaan itu: Mei memberi tahu pengguna dulu, dan commit berikutnya membuka PR baru.
- `gh_ci` otomatis menyertakan anotasi gagal (peringatan umum runner disaring) dan potongan log job yang gagal; uji menunjukkan anotasi Actions sering hanya "Process completed with exit code 1".
- Diuji langsung terhadap `alwaysYSL/mei-sandbox`: tipe file (biner, >1 MB, CRLF, tanpa baris akhir, `100755`), aturan edit (wajib baca, cocok tepat satu kali, tidak cocok), penolakan `.github/workflows` dan path `..`, pindai secret, commit pertama + PR, commit kedua maju tanpa force, push orang lain ke branch PR (konflik terdeteksi, commit ditolak, `gh_sync` mempertahankan file aman), nama branch bentrok (akhiran `-2`), pencarian tarball, CI lulus lalu gagal (anotasi dan log), merge dengan SHA kedaluwarsa ditolak GitHub, dan alur alat lengkap lewat kartu persetujuan dengan bidang yang diubah. Tampilan diuji di browser dengan GitHub tiruan. Device flow dan pembaruan token hanya bisa diuji di HP.

**v1.10.1: perbaikan alat dan GitHub** (tinjauan 26 Desember 2026, sebelum Komputer Mei):
- Commit bisa dilanjutkan: jika branch `mei/…` sudah dibuat tetapi PR gagal dibuka, nama branch disimpan di workspace (`branch` tanpa `prNumber`). `gh_commit` berikutnya memakai branch itu (commit yang sama: langsung buka PR; perubahan bertambah: commit di atasnya tanpa force) dan memakai PR yang ternyata sudah terbuka (422 "already exists"). Sebelumnya tertinggal branch tanpa PR dan dibuat `…-2`.
- Argumen alat yang bukan JSON valid (sering karena terpotong batas token) tidak lagi menjadi `{}`. Alat tidak dijalankan, langkahnya tampil "Argumen rusak", dan model diberi tahu sebabnya. Riwayat untuk provider memakai `{}` untuk panggilan itu.
- Alat baca dalam satu putaran (`web_search`, `fetch_page`, `gh_repos`, `gh_tree`, `gh_read`, `gh_search`, `gh_pr`, `gh_issues`, `gh_ci`) berjalan bersamaan; alat lain dan kartu persetujuan tetap satu per satu. Keadaan workspace diubah di bawah kunci per chat (`withWorkspaceLock`, `markRead`), dan tree yang sama dibaca sekali.
- `gh_sync` (dan workspace yang kembali ke branch utama setelah PR selesai) menggabungkan file yang juga berubah di branch asal jika barisnya berbeda (merge tiga arah per baris, `merge3`). File yang bentrok dikeluarkan bersama diff perubahan Mei, agar bisa diterapkan ulang.
- Nama alat yang dikirim ulang di setiap chunk stream tidak lagi digandakan (`gh_readgh_read`).
- Panggilan alat yang ditulis sebagai teks di dalam inline code (`` `…` ``) tidak dijalankan.
- Potongan log CI memilih `##[error]` yang bukan "Process completed", lalu pesan error yang jelas di langkah yang gagal, bukan kata "error" pertama di log.
- `gh_pr` dan `gh_issues` mengikuti header `Link` (semua file PR, komentar, dan 30 issue walaupun halaman pertama berisi PR).
- Repo yang daftar file-nya terpotong: path yang tidak ada di daftar dicari per folder (`entryAt`), sehingga file yang ada tidak dianggap baru dan tidak bisa ditimpa tanpa dibaca.
- Kecil: parameter `logs` di `gh_ci`; parameter device flow dan refresh token dikirim di body form, bukan di URL; peringatan nama file secret (`.env`, `id_rsa`, `*.pem`, `*.jks`, `credentials.json`, `.npmrc`, …) dan kunci Stripe; ukuran workspace dihitung dalam byte; ETag yang diingat dibatasi 200 URL.
- Unit test baru untuk `diff`, `workspace`, `commit` (termasuk commit yang dilanjutkan dan sync), `http`, `repo`, `ci`, `leaked-calls`, `parseArgs`, dan nama alat di stream, dengan GitHub tiruan (`test-fakes.ts`).

### T. v1.9: Tampilan baru (disepakati 20 Desember 2026)

Dari mockup "Pengaturan baru" (`mockups-setelan`, 26 layar + 4 pilihan layar utama). Rincian visual di docs/DESIGN.md 5.

1. **Pengaturan.** Semua layar memakai gaya bersih: kartu tanpa garis tepi, baris ikon + judul + nilai singkat, tanpa panah dan tanpa kalimat penjelasan di baris. Pengaturan utama hanya navigasi, dikelompokkan Aplikasi · Mei · AI · Alat · Data, lalu Cek update · Privasi · Tentang. Layar baru: Tampilan, Chat, Kamu dan Mei (sapaan, nama, persona, Instruksi untuk semua chat), Tentang Mei. Batas putaran pindah ke Chat. "Pencarian web" menjadi "Internet". Layar Alat menjadi "Akses HP" dengan kisi status 2 kolom.
2. **Sheet dan dialog.** Satu jarak tepi 20 px untuk semua sheet; baris aksi selebar penuh. Dialog tepat di tengah layar.
3. **Model per provider.** Layar Model: chip provider dengan jumlah model (pilihan terakhir diingat di HP ini, `modelsProvider`) dan segmen Semua · Favorit · Gratis · Tersembunyi; tekan lama untuk menyembunyikan. Sheet pilih model: chip Favorit · Terakhir · per provider, dibuka di Favorit; cari selalu ke semua provider. "Terakhir" = 5 model terakhir yang dipilih (`recentModels`, hanya di HP ini).
4. **Layar utama.** Empat kartu saran diganti: maksimal 2 ubin hari ini (pengingat, kalender, PR milik Mei, Sampah) dan 2 chat terakhir. Ubin hanya dari data di HP dan hanya tampil jika ada isinya; tidak ada request ke model sampai ubin diketuk. Ubin PR membuka chat PR-nya (tombol Merge ada di kartu PR), bukan langsung me-merge. Pilihan lain yang ditolak: hanya chat terakhir, hanya ubin, chip pintasan sendiri.
5. **Warna aksen** (mockup `mockups-aksen`, 9 layar). Netral (bawaan), 7 warna palet, atau warna sendiri lewat bar Warna dan Kepekatan atau kode hex. Warna disesuaikan otomatis per tema agar terbaca. Aksen bisa dimatikan per bagian (10 bagian dalam 4 kelompok, halaman Bagian berwarna). Warna yang punya arti (hapus, sukses, peringatan) dan ikon aplikasi tidak berubah. Pengaturan `accent` dan `accentOff` ikut cadangan. Rincian di docs/DESIGN.md 2.

### U. v1.9.1: Cache prompt antar-pesan (evaluasi pemakaian 21 Desember 2026)

Dua pesan di satu chat GitHub (DeepSeek V4.1 Flash lewat Kenari) menghabiskan Rp348,74. Di dalam satu jawaban, setiap permintaan kena cache 100%. Permintaan pertama pesan kedua hanya kena 1.136 dari 16.624 token (Rp51,42), dan Mei membaca ulang file yang sudah dibaca di jawaban pertama lewat 7 putaran alat. Penyebabnya dua, dan keduanya bertentangan dengan catatan v1.8 di 15.S:
- Blok konteks aplikasi selalu ditempel di pesan user terakhir, jadi pesan user sebelumnya dikirim tanpa blok yang dulu dikirim bersamanya. Riwayat tidak sama persis, dan cache putus di pesan itu.
- Percakapan alat jawaban lama (panggilan dan hasilnya) tidak dikirim lagi. Isi file yang sudah dibaca hilang dari konteks.

Perbaikan: permintaan pertama pesan baru dibuat menjadi lanjutan persis dari permintaan terakhir pesan sebelumnya.
1. Tabel `promptLog` (database versi 8, hanya di HP, tidak ikut cadangan; versi cadangan tetap 7, jadi cadangan dari 1.9.1 masih bisa diimpor ke 1.9.0) menyimpan, per jawaban, blok konteks yang ditempel di pesan user induknya dan percakapan alatnya (tanpa gambar, argumen alat mentah, hasil alat utuh). Riwayat dikirim ulang dari situ. Blok lama yang memuat ingatan yang sudah diubah, dihapus, atau kedaluwarsa tidak dikirim lagi.
2. Percakapan alat lama dikirim paling banyak 48 ribu token (dan paling banyak 35% konteks model), hanya jika permintaan itu membawa daftar alat (`replayPlan`, `replayWindow`):
   - Jendelanya hanya bertambah di belakang; saat penuh, jawaban terlama dikeluarkan sekaligus sampai tersisa separuh, sehingga cache hanya putus sesekali. Jawaban yang lebih besar dari separuh batas tidak dikirim ulang dan tidak mengosongkan jendela.
   - Hanya jawaban dari model yang sama (cache per model; ID panggilan alat provider lain bisa ditolak).
   - Setelah jeda lebih dari 60 menit antara jawaban dan pesan berikutnya, percakapan alat sebelum jeda tidak dikirim ulang: cache provider kemungkinan sudah kedaluwarsa, sehingga harganya penuh, dan isinya bisa sudah basi.
   - Catatan yang tidak akan dikirim ulang lagi dihapus, dan setiap permintaan hanya membaca catatan pesan di jalurnya. Percobaan baru (kirim, ulangi, coba lagi) menghapus catatan percobaan lama di pesan itu.
3. Prompt sistem tidak lagi berubah per pesan atau per hari: tanggal dan jumlah gambar pindah ke blok konteks, baris lampiran:N selalu ada, dan alat internet selalu ikut jika kunci pencarian tersimpan. Saat Internet mati untuk pesan itu, blok konteks memberi tahu model dan panggilan `web_search`/`fetch_page` ditolak tanpa dijalankan.
4. Lanjutkan (batas putaran) memakai percakapan alat yang tersimpan persis; Continue dan Lanjutkan memakai blok konteks yang sama dengan permintaan sebelumnya, kecuali jika ingatan di dalamnya sudah diubah atau dihapus.
5. Panduan alat meminta model meminta beberapa baca/cari yang tidak saling bergantung dalam satu giliran.
6. Info jawaban: lama berpikir dijumlahkan dari semua putaran (sebelumnya hanya putaran pertama, sehingga tertulis 0,6 detik untuk jawaban dengan ±2.800 token berpikir), baris "Tanpa cache", dan "Token berpikir" dari `completion_tokens_details.reasoning_tokens`.
7. Lanjutkan untuk jawaban yang terpotong (Continue) tidak lagi mengosongkan langkah alat, sumber, dan catatan GitHub jawaban itu (`start-patch.ts`); sebelumnya blok Aktivitas dan daftar sumbernya hilang.
8. Catatan kiriman disimpan per jawaban, bukan per pesan user, jadi setiap versi jawaban dari Ulangi punya blok konteksnya sendiri dan kembali ke cabang lama tetap kena cache.
9. Blok konteks ringkas: daftar ingatan yang sama dengan blok lengkap sebelumnya ditulis "tidak berubah", dan catatan hasil alat HP hanya untuk jawaban terakhir (yang lebih lama sudah ada di blok sebelumnya; yang percakapan alatnya dikirim ulang dilewati). Jika blok yang dirujuk tidak ikut terkirim karena riwayat dipangkas, blok dibuat lengkap.
10. Riwayat yang melebihi anggaran konteks dipangkas sekaligus sampai tersisa 60% anggaran, lalu titik potongnya tetap sampai anggaran terlewati lagi. Sebelumnya satu pesan dibuang per giliran, sehingga chat panjang tidak pernah kena cache.
11. Impor "gabung" menghapus catatan kiriman chat yang diimpor.

Perkiraan untuk pesan kedua yang sama: permintaan pertama ±Rp7–9 (bukan Rp51), dan jika Mei tidak perlu membaca ulang, seluruh jawaban ±Rp30–40 (bukan Rp175). Angka pastinya tergantung perilaku model dan cache provider. Checklist uji di HP: docs/device-test-v1.9.1.md.

Batasan yang diketahui: gambar lampiran hanya dikirim untuk 2 pesan bergambar terakhir, jadi pesan bergambar ketiga mengganti gambar terlama dengan teks dan cache putus di titik itu (perilaku lama).

### V. v1.10: Update dari dalam aplikasi (disepakati 22 Desember 2026)

Sebelumnya tombol "Unduh APK" membuka GitHub di browser; pengguna mengunduh lalu membuka APK sendiri. Sekarang Mei mengunduh dan memasang update sendiri. Android tidak mengizinkan aplikasi di luar Play Store memperbarui diri tanpa interaksi sama sekali, jadi ada dua tingkat:
1. **Semua Android (8+):** banner Perbarui → unduh di Mei dengan progres → dialog pemasang Android, satu ketukan → Mei terbuka lagi di versi baru. Izin "Instal aplikasi tidak dikenal" untuk Mei diminta sekali (`REQUEST_INSTALL_PACKAGES`); setelah kembali dari halaman izin, update berlanjut sendiri.
2. **Android 12+ tanpa dialog:** jika versi terpasang dipasang oleh Mei sendiri (installer of record), sesi `PackageInstaller` memakai `USER_ACTION_NOT_REQUIRED` (`UPDATE_PACKAGES_WITHOUT_USER_ACTION`). Update pertama lewat Mei tetap berdialog karena versi sebelumnya dipasang lewat browser. Setelah update tanpa dialog, notifikasi "… terpasang" membuka Mei lagi.

Unduh otomatis (`UpdateWorker`, WorkManager): tiap ±12 jam lewat Wi-Fi (jaringan tanpa kuota) dan saat baterai tidak lemah, jika "Cek otomatis" dan "Unduh otomatis" (Pengaturan → Tentang Mei, bawaan menyala) aktif. Setelah unduhan lolos pemeriksaan: dipasang tanpa dialog jika tingkat 2 berlaku dan Mei tidak tampil serta tidak sedang menjawab; selain itu notifikasi "Update siap dipasang" (sekali per versi) yang memasang saat diketuk. Saat Mei terbuka, banner menawarkan Pasang.

Pemeriksaan sebelum memasang (`AppUpdater.java`): unduhan hanya https dari GitHub Releases, SHA-256 harus sama dengan field `digest` aset di GitHub, nama paket harus sama dengan aplikasi ini, dan versionCode harus lebih besar dari versi terpasang. Android sendiri menolak APK dengan kunci signing berbeda. Update tidak dipasang saat Mei sedang menjawab, karena aplikasi tertutup sebentar.

Kanal: Mei memakai rilis terbaru (versionCode MAJOR×1000000 + MINOR×1000 + PATCH, sama dengan workflow rilis); Mei Dev memakai `dev-build-N` terbesar (versionCode N). Di browser tidak ada plugin native, jadi banner tetap membuka link unduhan. Checklist uji: docs/device-test-update.md.

### W. v1.11: Imagine (disepakati 30 Desember 2026)

Halaman pembuatan gambar dan video, terpisah dari chat, seperti Grok Imagine. Model dari kie.ai dengan kunci API milik pengguna. Mockup: [docs/mockups/imagine.md](mockups/imagine.md). Kode: `src/features/imagine/`, `ImagineMedia.java`.

1. **Menu dan layar.** Baris Imagine (ikon Aperture) di sidebar di bawah Chat baru, dengan jumlah tugas yang sedang diproses. `/imagine`: riwayat per hari (Semua · Gambar · Video), tugas berjalan dengan waktu, tugas gagal dengan alasannya, composer. `/imagine/:id`: detail. Pengaturan → Alat → Imagine: sisa kredit, kunci, simpan ke galeri, notifikasi, model Bantu prompt.
2. **Composer.** Gambar/Video sebagai dua ikon (tanpa teks), tambah gambar (`@image1…`), Bantu prompt, ringkasan pengaturan, kirim. Perkiraan kredit dan sisa saldo di atasnya. Pilihan model dan pengaturan disimpan per model (`imagineChoice`).
3. **Model** (`models.ts`), semuanya lewat `POST /api/v1/jobs/createTask`:
   | Pilihan di Mei | Tanpa gambar | Dengan gambar | Harga |
   |---|---|---|---|
   | Grok Imagine (gambar) | `grok-imagine/text-to-image` (2 gambar, mode kualitas `enable_pro`) | `grok-imagine/image-to-image` (1–5) | 4 kredit, kualitas 5 |
   | Grok Imagine Image 2.0 | `grok-imagine-image-2-0/text-to-image` | `…/image-edit` (1–5, rasio `auto`) | 4 kredit |
   | Grok Imagine Video 1.5 | `grok-imagine-video-1-5-preview` (1–15 dtk, frame awal/akhir, loop, audio bisa dimatikan) | sama, `image_urls` 1 | 2,4 / 4,5 / 8 kredit per detik (480p/720p/1080p) |
   | Grok Imagine (video) | `grok-imagine/text-to-video` (6–30 dtk, 1080p maks. 15 dtk, Normal/Fun/Spicy) | `grok-imagine/image-to-video` (≤7, 1 di 1080p) atau `task_id` + `index` gambar Grok | sama |
   Aksi dari hasil: Animasikan (gambar Grok lewat `task_id`, Spicy tetap ada; gambar lain lewat URL-nya), Edit (image to image), Perpanjang (`grok-imagine/extend`, 6/10 dtk) dan Upscale (`grok-imagine/upscale`) hanya untuk video Grok Imagine text/image to video, Pakai prompt, Coba lagi (input yang sama).
4. **Tanpa filter tambahan.** `nsfw_checker` tidak dikirim (bawaan kie.ai `false`) dan `kie/nsfw-moderation` tidak dipakai: tidak ada pengecekan atau biaya tambahan dari Mei. Penolakan dari penyedia model (`failCode` 400) ditampilkan apa adanya dan tidak diulang otomatis; tugas gagal tidak ditagih.
5. **Alur tugas** (`runner.ts`). Gambar referensi dikompres di HP lalu diunggah lewat `file-base64-upload` (HTTP native hanya mengirim body teks; file dihapus kie.ai setelah 24 jam). `taskId` langsung disimpan di tabel `imagine` (Dexie v9, hanya di HP, tidak ikut cadangan). Mei tidak punya server untuk `callBackUrl`, jadi status dibaca lewat `recordInfo` (gratis) dengan jeda 4 → 3 → 5 → 8 → 10 → 15 detik; berhenti setelah 2 jam. Saat Mei dibuka lagi, tugas yang belum selesai dilanjutkan; tugas yang terputus saat mengunggah ditandai gagal (belum dibuat, tidak ditagih). Semua balasan `/api/v1/*` diperiksa lewat `body.code` (HTTP selalu 200). 429/430/455/500 dan jaringan diulang dengan jeda; 401/402/422/433 tidak.
6. **Hasil.** Diunduh langsung oleh native (`imagineSave`) ke `Pictures/Mei/Imagine/Image` atau `/Video` lewat MediaStore (Android 10+, tanpa izin), atau ke `files/imagine` jika Simpan ke galeri dimatikan. Jika unduhan langsung ditolak, Mei memakai link sementara `common/download-url`. WebView menampilkan file lewat `Capacitor.convertFileSrc`. Hapus menghapus file di galeri juga. Bagikan lewat intent Android. CSP mendapat `media-src 'self' https: blob:`.
7. **Bantu prompt.** Sheet dengan model chat pilihan (`imagineHelperModel`, bawaan model default): permintaan dalam bahasa apa saja menjadi prompt Inggris untuk model, rasio, durasi, dan jumlah gambar yang aktif, tanpa melunakkan isi permintaan. Pengguna bisa meminta perubahan berkali-kali, lalu Pakai.
8. **Latar belakang.** Foreground service yang sama dengan chat ("Mei sedang membuat…") selama tugas diunggah, dibuat, atau diunduh. Notifikasi "Gambar/Video Imagine selesai" atau "gagal" saat Mei di latar belakang membuka detailnya.
9. **Keamanan.** Kunci di secure storage (`secret:kie`), diuji dengan membaca sisa kredit sebelum disimpan. kie.ai menyarankan kunci tidak dipakai di aplikasi HP dan whitelist IP tidak mungkin di HP; karena itu Mei menyarankan kunci khusus dengan batas kredit per hari (kode 433).

10. **Model dari provider yang terpasang** (ditambahkan 30 Desember 2026). Model gambar dan video di provider chat yang aktif ikut tampil di Imagine, dikelompokkan per provider di sheet pengaturan, dan memakai API key provider itu (kunci kie.ai tidak perlu).
    - Deteksi (`mapMedia` di `mappers.ts`, disimpan di `models.media`): Kenari menulis `endpoints` (`images`, `videos`), `image_max_count`, `video_durations`, `video_resolutions`, `video_aspects`, `max_reference_images`, `video_extensions`, `video_operation`, dan `pricing_lines` di `GET /v1/models`. Provider lain tanpa `endpoints`: hanya id `gpt-image*`/`dall-e*` yang dianggap model gambar. Model operasi (lipsync, motion-control, video-modify, video-upscale) tidak ditampilkan. Model yang hanya membuat gambar/video tidak tampil lagi di pemilih model chat. Model yang disinkronkan sebelum v1.11 disinkronkan ulang sekali saat Imagine dibuka.
    - Gambar: `POST /images/generations` (JSON: `model`, `prompt`, `n`, `size` dari rasio) atau `/images/edits` (multipart, jika ada gambar referensi). Sinkron, batas waktu 6 menit (Kenari menjaga koneksi dengan spasi). Hasil base64/data URL disimpan lewat `imagineSaveData`. Jika Mei tertutup di tengah request, hasilnya hilang dan biayanya mungkin sudah terpotong; Mei menandainya gagal dengan keterangan itu. Body multipart dikirim sebagai byte lewat HTTP native (`bodyBase64`).
    - Video: `POST /videos/generations` (`duration`, `resolution`, `aspect_ratio`; gambar referensi ke `input_images` sebagai data URL jika `max_reference_images` > 0, selain itu gambar pertama menjadi `image_url`; frame awal/akhir ke `image_url`/`end_image_url`). `image_url` butuh URL yang langsung mengembalikan gambar: gambar dari HP diunggah ke penyimpanan sementara kie.ai jika kuncinya ada, selain itu dicoba sebagai data URL. Polling `GET /videos/{id}` (rendering, done, failed, expired; 429/503 diulang), lalu file diunduh dari `url` dengan header Authorization hanya ke host provider itu.
    - Perkiraan biaya dalam Rupiah dari `pricing_lines` (per gambar × `n`, per detik × durasi untuk resolusi terpilih). Tanpa daftar harga: "harga belum diketahui".
    - Mei tidak menambah filter. Kenari memeriksa konten pada model Muse dan GPT sendiri (`request_blocked`, `failure_code: content_policy`); penolakannya ditampilkan apa adanya.
    - Belum: perpanjang dan upscale untuk model provider, saldo provider di layar Imagine.

Checklist uji di HP: docs/device-test-v1.11.md.

### K. Opsional (tidak dijadwalkan)

Ide dari rancangan sebelumnya. Dikerjakan hanya jika nanti dibutuhkan.

- Preset system prompt (Programming, Academic, Creative Writing).
- Top P dan stop sequences.
- Statistik pemakaian token per model dan provider.
- Perbandingan harga model.
- Preset gateway selain Kenari.
- Kunci aplikasi dengan sidik jari atau PIN.
- Python di HP lewat Pyodide.
- Komputer virtual di server atau layanan sandbox berbayar.
- **Mei yang memperhatikan** (dari roadmap v1.6 lama, dipindah 18 Desember 2026):
  - Pemantauan dan aksi terjadwal: pemeriksaan ringan native tanpa AI (WorkManager, minimal 15 menit; misalnya Download lebih dari 500 MB, screenshot menumpuk, acara besok tanpa lokasi, jadwal "setiap Senin 08.00") → notifikasi → pengguna mengetuk → Mei menyiapkan kartu rencana → persetujuan. Tidak ada perubahan yang berjalan sendiri.
  - Ringkasan pagi dan sensus berkala: notifikasi berisi angka nyata; ringkasan tulisan AI dibuat saat dibuka.
  - Pengaturan keterlibatan: tingkat sapaan, mode fokus, beberapa temuan digabung menjadi satu notifikasi.

---

## 16. Perubahan dari blueprint v1.0

| Area | v1.0 | v2.0 | Alasan |
|---|---|---|---|
| Nama | Personal AI Client | Mei, dengan persona | Keputusan pengguna |
| Cakupan v1 | Termasuk attachments dan dokumen | Attachments dan image search pindah ke setelah v1 (bagian 15, v1.1) | v1 fokus pada chat yang bisa dipakai. Library dokumen juga berat |
| Roadmap | Database di Phase 4 | Database di Phase 2, uji teknis di Phase 0, mockup di Phase 1 | Streaming dan branching bergantung pada struktur data |
| Branching | `siblingIndex` | `conversation.currentLeafId` + urutan `createdAt` | `siblingIndex` tidak bisa menandai cabang aktif |
| Pesan | Hanya `modelId` | `providerId` + `modelId`, ditambah `reasoning`, `finishReason`, status lebih lengkap | Model ID yang sama bisa ada di beberapa gateway. Mendukung Continue dan reasoning |
| Platform | PWA, hosting di Netlify | APK lewat Capacitor 9, build di GitHub Actions, rilis di GitHub Releases | Keputusan pengguna (v2.1). Tanpa hosting, API key di Keystore, akses fitur native |
| API key | `apiKeyRef` ke "secure storage" | Android Keystore lewat plugin secure storage | Secure storage sungguhan tersedia di aplikasi native. Lihat 11.A |
| Schema Dexie | `attachments` ada di `stores()` tetapi tidak dideklarasikan | Schema konsisten, `attachments` lewat versi 2 | Memperbaiki inkonsistensi |
| `ChatRequest.content` | `string` | `string \| ContentPart[]` | Persiapan vision |
| `StreamEvent` | text, usage, done, error | Ditambah `reasoning` dan `finish` | Model reasoning dan deteksi jawaban terpotong |
| Math | `rehype-katex` saja | Ditambah `remark-math` (atau plugin Streamdown) dan pra-pemrosesan `\( \)` / `\[ \]` | Tanpa `remark-math`, rumus tidak dirender |
| Renderer | react-markdown + rehype-highlight + react-syntax-highlighter + DOMPurify | Streamdown + Shiki + KaTeX, cadangan react-markdown | Dirancang untuk streaming. Menghapus library ganda |
| Gambar dari AI | Jalur utama v1 | Tetap dirender, tetapi prompt melarang model mengarang URL | Model tanpa web hampir selalu mengarang URL |
| Image search | Belum ada sumber | Wikimedia Commons | Gratis, CORS terbuka, lisensi jelas |
| System prompt | Panjang, banyak aturan format | Persona + panduan format singkat | Hemat token, jawaban sederhana tidak dipaksa berformat |
| Konteks | Jumlah pesan | Anggaran token dari `contextLength` | Aman saat ganti ke model dengan context kecil |
| Model metadata | Diasumsikan tersedia | Mapper per gateway, semua field opsional, override manual | `/models` standar hanya berisi `id` |
| Free tier | Tidak dibahas | Badge gratis, peringatan sunset, saran model gratis saat kuota habis | Pola pemakaian utama pengguna |
| Backup | Export/import | Export/import, Auto Backup Android dimatikan | Data Keystore tidak bisa dipulihkan lewat Auto Backup, dan isi chat tidak ikut ke cloud |
| Folder | `BottomNavigation` | Dihapus. Ditambah `core/platform/`, `persona/`, `data/`, `core/context/`, `android/`, workflow | Sesuai desain dan keputusan baru |
| Keamanan | Tanpa CSP | CSP lewat meta tag, pengaturan Android yang ketat, prosedur signing key | Pertahanan terhadap XSS dan kehilangan kemampuan update |
| Testing | Tidak ada | Unit test Vitest untuk logika inti | Bagian ini paling mudah rusak tanpa terlihat |
