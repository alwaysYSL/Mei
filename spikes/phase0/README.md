# Mei Phase 0 — aplikasi uji teknis

Aplikasi kecil untuk menguji asumsi teknis di [blueprint](../../docs/BLUEPRINT.md) bagian 13, Phase 0, langsung di perangkat Android. Ini **bukan** aplikasi Mei. Kode di folder ini akan dihapus setelah Phase 0 selesai. Bagian yang terbukti berguna (SSE parser, pra-pemrosesan math) dipindahkan ke aplikasi utama.

- Application ID: `com.alwaysysl.mei.phase0`, terpisah dari Mei.
- APK dibangun oleh workflow `.github/workflows/phase0-apk.yml` dan diunggah ke rilis pra-terbit `phase0`.
- Keystore di `android/keystore/phase0-debug.jks` hanya untuk aplikasi uji ini. Keystore ini di-commit agar setiap build bisa dipasang sebagai update. Jangan pernah dipakai untuk Mei.

## Tab

| Tab | Yang diuji |
|---|---|
| Koneksi | `GET /models` lewat `fetch()` dan `CapacitorHttp` (CORS), streaming, simpan dan muat API key di secure storage |
| Parameter | `max_tokens` vs `max_completion_tokens`, usage di stream, field reasoning, `reasoning_effort`, format error 400/401/404 |
| Render | Streamdown saat streaming: tabel, code, math, HTML mentah, link, gambar. Mengukur frame lambat dan long task |
| Background | Stream saat pindah aplikasi dan saat layar dikunci, dengan dan tanpa keep-awake |
| Storage | Marker untuk uji "tetap terbaca setelah update", batas panjang nilai |
| Laporan | Semua hasil dalam JSON. API key otomatis disensor |

## Development di browser

```bash
npm install
npm run dev
```

Di browser, plugin native tidak tersedia, jadi tab Storage dan uji `CapacitorHttp` akan gagal. Itu normal.
