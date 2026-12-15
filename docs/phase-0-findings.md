# Phase 0 — Temuan

Status: **berjalan**. Bagian yang bisa diuji tanpa API key dan tanpa perangkat sudah selesai. Sisanya menunggu uji di HP dengan aplikasi uji `spikes/phase0`.

Terakhir diperbarui: 15 Desember 2026.

---

## Sudah terverifikasi

### Kenari

| Hal | Hasil |
|---|---|
| CORS | Preflight `OPTIONS` untuk `/models` dan `/chat/completions` mengembalikan `access-control-allow-origin: *`, mengizinkan header `authorization, content-type`, `max-age` 86400 |
| Header yang bisa dibaca JavaScript | `x-request-id`, `request-id`, `retry-after`, `x-ratelimit-limit`, `x-ratelimit-remaining`, `x-ratelimit-reset` |
| `GET /models` | Bisa diakses tanpa API key. 96 model, 11 gratis (ID berakhiran `:free`) |
| Field metadata model | `id`, `name`, `owned_by`, `context_length`, `modalities.input/output`, `pricing` (`free`, `currency: IDR`, `input`, `output`, `unit: micro_idr_per_1m_tokens`, `tiers`, `cache_read`, `cache_write`), `reasoning`, `reasoning_options`, `supported_reasoning_levels`, `reasoning_toggle`, `tool_call`, `sunset_at`, `endpoints`, `protocols` |
| 401 tanpa header Authorization | Status 401, `content-type: text/plain`, body `missing authorization` |
| 401 dengan key salah | Status 401, `content-type: text/plain`, body `invalid key` |

**Dampak ke desain:** body error Kenari berupa teks biasa, bukan JSON berformat OpenAI (`{"error":{"message":...}}`). Pemetaan error (blueprint 8.F) harus membaca body sebagai teks dulu, lalu mencoba parse JSON, dan menampilkan teksnya jika bukan JSON.

### Capacitor 9

| Hal | Hasil |
|---|---|
| Bridge JavaScript | Disuntikkan dengan `WebViewCompat.addDocumentStartJavaScript` jika WebView mendukung `DOCUMENT_START_SCRIPT`. Fallback-nya menyisipkan tag `<script>` inline ke HTML, yang akan diblokir CSP `script-src 'self'`. Pada WebView modern seharusnya jalur pertama yang dipakai. Dipastikan di perangkat (lihat "Menunggu uji di HP") |
| `CapacitorHttp` | Mengembalikan `Promise<HttpResponse>` berisi respons lengkap. Tidak bisa streaming |
| Template Android | `minSdk 26`, `compileSdk 37`, `targetSdk 37`, Java 21, Android Gradle Plugin 9.4.1, Gradle 9.8.2 |
| Build di GitHub Actions | Berhasil pada percobaan pertama di `ubuntu-latest` dengan Node 24 dan Temurin 21. Tidak perlu memasang Android SDK manual |
| Ukuran APK uji | 8,3 MB. Folder web 13 MB, sebagian besar grammar bahasa Shiki (375 file) |

**Dampak ke desain:** Shiki di aplikasi utama dibatasi ke bahasa yang umum dipakai (misalnya ts, js, tsx, json, bash, python, html, css, sql, md, yaml, kotlin, java, go, rust) agar APK tetap kecil.

### Plugin secure storage (`capacitor-secure-storage-plugin` 0.15.0)

Dari membaca kode sumber Android plugin ini:

- Kunci dibuat di Android Keystore sebagai pasangan kunci **RSA 2048**, dan nilai dienkripsi dengan **`RSA/ECB/PKCS1Padding`**. Ciphertext disimpan di `SharedPreferences`.
- Konsekuensinya, panjang nilai maksimal sekitar 245 byte. API key umumnya jauh lebih pendek, tetapi batas ini diuji di HP.
- RSA PKCS#1 v1.5 adalah skema lama. Untuk data lokal yang hanya bisa diakses aplikasi ini, risikonya rendah, tetapi AES-GCM dengan kunci Keystore adalah pilihan yang lebih modern.

**Opsi untuk aplikasi utama** (diputuskan setelah uji di HP):

1. Pakai plugin ini apa adanya, jika uji di HP lancar.
2. Tulis plugin Capacitor kecil di dalam proyek Mei: kunci AES-256-GCM di Android Keystore, ciphertext di `SharedPreferences`. Sekitar 100 baris Kotlin, tanpa dependensi pihak ketiga, dan bisa diaudit sendiri.

Rekomendasi awal: opsi 2, karena lebih sederhana dikontrol dan tidak bergantung pada pemeliharaan plugin pihak ketiga.

### Streamdown 2.8.3

- `streamdown/core` adalah versi tanpa `rehype-raw`, sehingga HTML dari model ditampilkan sebagai teks. Ini yang dipakai.
- Math lewat `@streamdown/math` (KaTeX), syntax highlighting lewat `@streamdown/code` (Shiki).
- `$$…$$` dirender secara default. `$…$` inline hanya jika `singleDollarTextMath: true`. Default-nya mati agar teks seperti "$25" tidak dianggap rumus. Pra-pemrosesan `\( \)` menjadi `$ $` hanya berguna jika opsi ini aktif. Pilihannya diputuskan dari uji visual di HP.
- Komponen Streamdown memakai token warna gaya shadcn (`--background`, `--muted`, dan lainnya) yang harus didefinisikan sendiri.

### Kode yang bisa dipakai ulang

Diuji manual dengan input sulit:

- `src/lib/sse.ts`: event terpotong di beberapa chunk jaringan, `\r\n`, baris komentar, event dengan beberapa baris `data:`, dan event terakhir tanpa baris kosong penutup. Semua terbaca benar.
- `src/lib/math-preprocess.ts`: `\( \)` dan `\[ \]` diubah, isi inline code dan code block tidak tersentuh.

---

## Menunggu uji di HP

Aplikasi uji: **[rilis pra-terbit `phase0`](https://github.com/alwaysYSL/Mei/releases/tag/phase0)**. Application ID `com.alwaysysl.mei.phase0`, terpisah dari Mei.

| # | Uji | Tab | Pertanyaan |
|---|---|---|---|
| 1 | Bridge dan CSP | Laporan (entri `startup` dan `csp`) | Apakah `bridgeOk: true` dan tidak ada pelanggaran CSP? |
| 2 | CORS di WebView | Koneksi → GET /models (fetch) | Apakah daftar model termuat di WebView? |
| 3 | Streaming | Koneksi → Uji streaming | Apakah teks muncul bertahap? Berapa lama sampai teks pertama? |
| 4 | Parameter dan error | Parameter → Jalankan semua | Nama parameter max tokens, usage di stream, nama field reasoning, `reasoning_effort`, format error 400 dan 404 |
| 5 | Renderer | Render → Simulasi, lalu Dari model | Apakah tampilan rapi dan lancar? Catat masalah visual di kolom catatan |
| 6 | Background | Background, skenario A–D | Apakah stream bertahan saat pindah aplikasi atau layar dikunci? |
| 7 | Secure storage | Koneksi → Simpan key / Muat key, Storage → Uji panjang | Apakah simpan dan baca berhasil? Di panjang berapa gagal? |
| 8 | Bertahan setelah update | Storage → Tulis marker, lalu pasang build berikutnya | Apakah marker dan API key masih terbaca? |
| 9 | Satuan harga | — | Arti `micro_idr_per_1m_tokens`. Akan dicocokkan dengan harga di dashboard Kenari |

Belum bisa diuji: error 402 (kredit habis) dan 429 (rate limit), karena tidak bisa dipicu dengan sengaja. Aplikasi uji mencatat status apa pun yang muncul selama pengujian, jadi jika salah satunya terjadi, formatnya ikut tercatat.
