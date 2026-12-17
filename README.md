# Mei

Asisten AI pribadi berbentuk aplikasi Android (APK, dibangun dengan Capacitor). Mei terhubung ke berbagai model lewat gateway yang kompatibel dengan OpenAI API, seperti [Kenari](https://kenari.id), dan menyimpan semua data di perangkat.

Status: Phase 4 (renderer, gerak, dan gesture) di kode. Lihat roadmap di [docs/BLUEPRINT.md](docs/BLUEPRINT.md#13-roadmap).

## Dokumen

- [docs/BLUEPRINT.md](docs/BLUEPRINT.md): rancangan lengkap
- [docs/DESIGN.md](docs/DESIGN.md): sistem desain (token, tipografi, komponen, microcopy)
- [docs/mockups](docs/mockups/README.md): mockup arah visual
- [docs/phase-0-findings.md](docs/phase-0-findings.md): hasil uji teknis

## Unduh

- **Mei Dev** (build pengembangan, satu pre-release `dev-build-N` per push): [daftar rilis](https://github.com/alwaysYSL/Mei/releases). Application ID `com.alwaysysl.mei.dev`. Build berikutnya bisa dipasang sebagai update tanpa uninstall. Build 19 ke bawah ada di rilis lama `dev`.
- Semua APK, dev maupun rilis, disimpan sebagai riwayat. Tidak ada yang ditimpa atau dihapus.

## Development

Butuh Node 24.

```bash
npm install
npm run dev        # jalankan di browser
npm run build      # typecheck + build web ke dist/
npm test           # unit test (Vitest)
npm run lint       # lint (oxlint src)
```

Di browser, plugin native tidak tersedia. API key hanya disimpan di memori (hilang saat halaman dimuat ulang) dan tombol back Android tidak aktif. Itu normal. CSP hanya dipasang di build, jadi dev server tetap jalan.

APK dibangun di GitHub Actions, jadi Android Studio tidak wajib. Untuk build lokal: `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug` (butuh JDK 21 dan Android SDK).

## Struktur

```text
src/
  app/            router, kerangka aplikasi, tema
  components/     komponen UI umum dan layout (header, sidebar)
  core/
    db/           schema Dexie, tipe data, repositories
    platform/     pembungkus plugin Capacitor dengan fallback browser
    utils/
  features/       chat, models, providers, response (renderer), persona, settings
  stores/         state UI (Zustand)
  styles/         token desain dan CSS global
android/          proyek Android (Capacitor)
resources/        sumber ikon dan splash (@capacitor/assets)
```
