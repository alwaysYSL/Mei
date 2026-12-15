# Phase 0 — Temuan

Status: **selesai**. Build 1 diuji di HP. Uji lanjutan dengan build 2 ditunda atas keputusan pengguna, karena desain Mei sudah menangani semua risiko yang tersisa (lihat "Keputusan akhir").

## Keputusan akhir

| Area | Keputusan | Dasar |
|---|---|---|
| Renderer | Streamdown (`streamdown/core`) + `@streamdown/code` + `@streamdown/math` dengan `singleDollarTextMath: true` dan escape `$` mata uang | Lancar di stream sungguhan. Model memakai `$…$` untuk rumus inline |
| Shiki | Dibatasi ke bahasa umum, dimuat di latar belakang setelah aplikasi terbuka | APK 8,3 MB dengan semua bahasa. Render pertama sempat tersendat 554 ms |
| CSP | Dipakai apa adanya (blueprint 11.B) | Bridge berjalan, tidak ada pelanggaran |
| Streaming | `fetch()` + parser `sse.ts` | Berjalan di WebView |
| Secure storage | `capacitor-secure-storage-plugin`, lewat `core/platform/secrets.ts` | Simpan, baca, hapus berhasil |
| Preset Kenari | `maxTokensField: "max_tokens"`, `streamUsage: false`, `reasoningParam: "reasoning_effort"` | Uji parameter |
| `max_tokens` | Tidak dikirim secara default | Token reasoning ikut terhitung |
| Reasoning | Ambil `reasoning_content`, atau `reasoning` jika tidak ada. Jangan digabung | Kenari mengirim keduanya dengan isi sama |
| Error | `error.code`/`error.type` dulu, status HTTP sebagai cadangan. Body dibaca sebagai teks | 401 berupa teks, model tidak ada berupa 400 |
| Rate limit | Tampilkan sisa kuota, antrean dengan hitung mundur saat habis | Model gratis 5 request per menit |
| Keep-awake | Default aktif | Uji background tidak sampai pada kesimpulan, jadi dipilih opsi aman |

## Ditunda

| Uji | Penanganan di desain |
|---|---|
| Stream di background dan layar terkunci | Isi disimpan berkala, status `interrupted`, tombol Lanjutkan |
| `reasoning_effort` diterima atau tidak | Fallback: jika ditolak 400, ulangi tanpa parameter dan ingat per model |
| Secure storage setelah update APK | Jika gagal dibaca, minta key dimasukkan ulang. Terbukti saat update pertama Mei |
| Error 402 | Dipetakan dari status dan `error.code` |
| Satuan harga | v1 hanya menampilkan badge "Gratis" |

Build 2 aplikasi uji (`mei-phase0-build-2.apk`) tetap tersedia jika ingin menjalankan uji di atas nanti.

---

Terakhir diperbarui: 15 Desember 2026.

Perangkat uji: Realme RMX2193, Android 11, WebView Chrome 158.

---

## Ringkasan

| # | Uji | Hasil | Status |
|---|---|---|---|
| 1 | Bridge Capacitor dan CSP ketat | `bridgeOk: true`, tidak ada pelanggaran CSP | ✅ Selesai |
| 2 | CORS di WebView | `GET /models` lewat `fetch()` berhasil (96 model, 1,1 detik). Origin WebView `https://localhost` | ✅ Selesai |
| 3 | Streaming | Berjalan. Byte pertama ±1,3 detik, teks pertama ±2,3 detik pada model reasoning gratis | ✅ Selesai |
| 4 | Parameter dan error | Sebagian besar terjawab. Uji `reasoning_effort` kena rate limit, diulang di build 2 | ⏳ Sebagian |
| 5 | Renderer | Lancar untuk stream sungguhan. Rumus inline `$…$` tidak dirender di build 1 | ⏳ Diulang di build 2 |
| 6 | Background | Stream terlalu pendek (±20 detik) untuk menguji background, dan event lifecycle tidak tercatat | ⏳ Diulang di build 2 |
| 7 | Secure storage | Simpan, baca, dan daftar key berhasil. Nilai sampai 4000 karakter berhasil | ✅ Selesai |
| 8 | Bertahan setelah update | Menunggu build 2 | ⏳ |
| 9 | Satuan harga | Belum | ⏳ |

---

## Kenari

### Rate limit model gratis

- **5 request per jangka waktu** untuk model gratis (`x-ratelimit-limit: 5`). Kode error-nya `free_quota_rpm`, jadi kemungkinan besar per menit.
- Header `x-ratelimit-remaining` berkurang setiap request, dan `x-ratelimit-reset` berisi waktu reset (Unix detik).
- Saat habis: status **429**, `retry-after` dalam detik, body JSON:
  ```json
  {"error":{"code":"free_quota_rpm","message":"free-model rate limit reached; slow down and retry","param":null,"type":"rate_limit_exceeded"}}
  ```

**Dampak ke desain:**

- Mei menampilkan sisa kuota dari `x-ratelimit-remaining`, dan hitung mundur dari `retry-after` saat kena 429.
- Fitur yang memakai request tambahan (judul otomatis lewat model) tetap default mati, karena satu judul memakan 20% kuota per menit.
- Retry otomatis setelah 429 hanya dilakukan sekali, setelah `retry-after` selesai.

### Format error

| Kondisi | Status | `content-type` | Body |
|---|---|---|---|
| Tanpa Authorization | 401 | `text/plain` | `missing authorization` |
| Key salah | 401 | `text/plain` | `invalid key` |
| Parameter tidak valid (`temperature: 5`) | 400 | `application/json` | `{"error":{"code":"bad_request","message":"temperature must be in [0, 2]",...}}` |
| Model tidak ada | **400**, bukan 404 | `application/json` | `{"error":{"code":"model_not_found","message":"model not found: …",...}}` |
| Rate limit | 429 | `application/json` | `{"error":{"code":"free_quota_rpm",...,"type":"rate_limit_exceeded"}}` |
| Kredit habis (402) | Belum terlihat | | |

**Dampak ke desain (blueprint 8.F):** pemetaan error memakai `error.code` atau `error.type` dari body JSON lebih dulu, lalu status HTTP sebagai cadangan. Body dibaca sebagai teks, lalu dicoba di-parse sebagai JSON. Contoh: "model tidak ditemukan" harus dikenali dari `code: model_not_found` walaupun statusnya 400.

### Format stream

- Standar OpenAI: `data: {...}` per chunk, diakhiri `data: [DONE]`. Tidak ada baris komentar keep-alive.
- Chunk pertama: `delta: { content: "", role: "assistant" }`.
- **Reasoning dikirim di dua field sekaligus dengan isi yang sama:** `delta.reasoning` dan `delta.reasoning_content`. Parser harus mengambil salah satunya saja (utamakan `reasoning_content`), tidak digabung. Di build 1 aplikasi uji keliru menggabungkan keduanya, sehingga `reasoningChars` tercatat dua kali lipat. Sudah diperbaiki di build 2.
- **Usage selalu dikirim** di chunk terakhir (yang berisi `finish_reason`), **tanpa perlu `stream_options`**. `stream_options.include_usage` juga diterima tanpa error. Untuk preset Kenari: `streamUsage: false`.
- `finish_reason`: `stop` atau `length`.

### Parameter

| Parameter | Hasil |
|---|---|
| `max_tokens` | Dihormati (`finish_reason: length`, `completion_tokens: 20`) |
| `max_completion_tokens` | Dihormati, hasil sama |
| `stream_options` | Diterima, tidak mengubah apa-apa |
| `temperature` | Divalidasi `[0, 2]` |
| `reasoning_effort` | Belum terjawab (kena rate limit). Diulang di build 2, termasuk nilai `none` |

**Temuan penting:** pada model reasoning, **token reasoning ikut dihitung dalam `max_tokens`**. Dengan `max_tokens: 20`, seluruh kuota habis untuk reasoning dan jawaban kosong. Di uji background skenario B, model reasoning menghabiskan 8000 token untuk berpikir dan tidak menulis jawaban sama sekali (`finish: length`, teks 0 karakter).

**Dampak ke desain:**

- `max_tokens` default **tidak dikirim**. Jika pengguna mengisinya untuk model reasoning, UI menampilkan peringatan bahwa token reasoning ikut terhitung.
- Jika jawaban berakhir `finish: length` dengan teks kosong, pesannya spesifik: "Model kehabisan token saat berpikir", dengan tombol untuk mengulang tanpa batas token atau dengan reasoning lebih rendah.
- Hampir semua model gratis Kenari adalah model reasoning (10 dari 11). Pengaturan reasoning effort menjadi penting untuk kecepatan dan kuota.

### Metadata model

- 96 model: 11 gratis, 72 reasoning, 70 vision.
- `sunset_at` berupa Unix detik (contoh `1797407999`), bukan string tanggal.
- `supported_reasoning_levels` berbeda per model. Contoh: `none/low/medium/high`, `low/…/max`, `minimal/…/max`, atau kosong. `reasoning_toggle: true` hanya di dua model gratis (`glm-4-6v-flash:free`, `glm-4-7-flash:free`).
- `reasoning` bisa `null` (contoh `glm-4-6v-flash:free`), jadi harus diperlakukan sebagai "tidak diketahui".

---

## Capacitor dan WebView

- **Bridge** disuntikkan lewat `addDocumentStartJavaScript`. CSP `script-src 'self'` tidak mengganggu, dan tidak ada pelanggaran CSP yang tercatat. CSP blueprint 11.B bisa dipakai apa adanya.
- **`fetch()` streaming** berjalan normal di WebView. Jeda terbesar antar chunk 172 ms pada stream biasa.
- **`CapacitorHttp`** juga berhasil (`GET /models`, 0,7 detik), sebagai cadangan untuk gateway tanpa CORS.
- **Build di GitHub Actions** berhasil pada percobaan pertama. APK 8,3 MB. Folder web 13 MB, sebagian besar grammar bahasa Shiki (375 file).

**Dampak ke desain:** Shiki di aplikasi utama dibatasi ke bahasa yang umum dipakai agar APK tetap kecil.

---

## Renderer (Streamdown)

| Uji | Durasi | Frame lambat (>50 ms) | Frame terburuk | Long task |
|---|---|---|---|---|
| Simulasi, 2.225 karakter, 8 karakter per frame | 8,2 detik | 27 dari 320 | 554 ms | 13 (total 1,9 detik) |
| Stream sungguhan, 4.148 karakter | 25,4 detik | 10 dari 1.454 | 67 ms | 0 |

- **Stream sungguhan lancar.** Kecepatan model jauh lebih lambat dari simulasi, dan tidak ada long task.
- **Simulasi tersendat**, kemungkinan besar saat Shiki dan KaTeX pertama kali dimuat (lazy load grammar). Ini perlu diperhatikan untuk jawaban pertama setelah aplikasi dibuka. Opsinya: memuat Shiki dan grammar bahasa umum lebih awal di latar belakang.
- **Rumus inline `$…$` tampil mentah.** Catatan visual pengguna menunjukkan model menulis `$\theta$ = sudut kemiringan`, dan karena `singleDollarTextMath` mati, rumus tidak dirender. Model memang memakai `$…$` untuk rumus inline.

**Build 2 menguji:** `singleDollarTextMath: true` sebagai default, ditambah pra-pemrosesan yang meng-escape `$` mata uang (misalnya `$25`, `$1.500,00`), sementara `$5$`, `$2^n$`, dan `$\theta$` tetap dirender sebagai rumus.

---

## Background

Hasil build 1 belum bisa disimpulkan:

- Stream 1–1500 selesai dalam ±20 detik. Kemungkinan besar stream sudah selesai sebelum aplikasi benar-benar lama di background atau layar terkunci.
- Event lifecycle (`pause`, `resume`, `visibilitychange`) tidak tercatat di semua skenario.
- Skenario B gagal karena model menghabiskan token untuk reasoning, bukan karena background.

**Build 2:** stream ±2–3 menit (1–10.000), model dan `reasoning_effort: "none"` bisa dipilih, setiap event lifecycle langsung dicatat ke laporan, dan ada timer detak 1 detik untuk mendeteksi kapan JavaScript dijeda.

---

## Secure storage (`capacitor-secure-storage-plugin` 0.15.0)

- Simpan (±50–120 ms), baca, hapus, dan daftar key berhasil di perangkat.
- **Koreksi atas temuan sebelumnya:** nilai sampai 4.000 karakter berhasil. Setelah membaca ulang kode sumbernya, plugin ini memecah data menjadi beberapa blok RSA, sehingga tidak ada batas 245 byte. Waktunya naik seiring panjang (4.000 karakter: ±0,9 detik), tetapi API key hanya ±50 karakter.
- Enkripsinya tetap `RSA/ECB/PKCS1Padding` dengan kunci di Android Keystore. Ini skema lama. Untuk data lokal yang hanya bisa dibaca aplikasi ini, risikonya rendah.

**Opsi untuk aplikasi utama** (diputuskan setelah uji update):

1. Pakai plugin ini apa adanya. Sudah terbukti berjalan.
2. Tulis plugin Capacitor kecil sendiri: kunci AES-256-GCM di Android Keystore, ciphertext di `SharedPreferences`. Sekitar 100 baris Kotlin, tanpa dependensi pihak ketiga.

---

## Kode yang bisa dipakai ulang

- `src/lib/sse.ts`: diuji dengan event terpotong, `\r\n`, komentar, event multi-baris, dan event tanpa baris kosong penutup. Terbukti di stream Kenari sungguhan.
- `src/lib/math-preprocess.ts`: konversi `\( \)` dan `\[ \]`, escape `$` mata uang, isi kode tidak tersentuh.
- `src/lib/chat.ts`: pencatatan rate limit dan penantian kuota (`waitForQuota`).

---

## Belum terjawab

- `reasoning_effort` (termasuk `none`) dan bentuk respons `stream: false`.
- Perilaku stream di background dan saat layar terkunci.
- Apakah secure storage dan data tetap ada setelah update APK.
- Error 402 (kredit habis).
- Arti satuan harga `micro_idr_per_1m_tokens`.
