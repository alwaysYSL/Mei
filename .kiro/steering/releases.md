# Rilis dan build APK

- Setiap build APK, baik Mei Dev (pre-release) maupun rilis, disimpan sebagai riwayat. Jangan menimpa, mengganti, atau menghapus rilis atau APK lama. Workflow rilis yang dijalankan ulang hanya melengkapi APK yang belum ada.
- Mei Dev: satu pre-release per build dengan tag `dev-build-N` (`.github/workflows/android-dev.yml`). N = nomor `dev-build` terakhir + 1, juga dipakai sebagai versionCode. Build 19 ke bawah ada di rilis lama `dev`.
- Rilis: satu GitHub Release per tag `vX.Y.Z` (`.github/workflows/android-release.yml`), dengan catatan dari `docs/release-notes/vX.Y.Z.md`. Urutannya:
  1. Di PR: naikkan versi di `package.json` (dan `package-lock.json`) dan tulis `docs/release-notes/vX.Y.Z.md`.
  2. Merge PR ke `main`.
  3. Buat tag `vX.Y.Z` dari commit di `main`.
  Workflow menolak tag yang commitnya belum ada di `main`, yang berbeda dengan versi `package.json`, atau yang belum punya file catatan rilis.
- Penomoran: `vX.Y.0` untuk fitur baru. Perbaikan bug menaikkan angka terakhir (`vX.Y.1`, `vX.Y.2`, …). `v2.0.0` hanya untuk perubahan yang tidak cocok dengan versi lama: versi baru tidak bisa membaca data atau cadangan lama, atau aplikasi harus dipasang ulang (docs/BLUEPRINT.md bagian 15).
- Versi cadangan (`BACKUP_SCHEMA_VERSION` di `src/core/db/backup.ts`) terpisah dari versi database Dexie, dan hanya naik jika isi cadangan berubah.
