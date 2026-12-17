# Rilis dan build APK

- Setiap build APK, baik Mei Dev (pre-release) maupun rilis, disimpan sebagai riwayat. Jangan menimpa, mengganti, atau menghapus rilis atau APK lama.
- Mei Dev: satu pre-release per build dengan tag `dev-build-N` (`.github/workflows/android-dev.yml`). Build 19 ke bawah ada di rilis lama `dev`.
- Rilis: satu GitHub Release per tag `vX.Y.Z` (`.github/workflows/android-release.yml`), dengan catatan dari `docs/release-notes/vX.Y.Z.md`. Buat file catatan itu sebelum tag dibuat.
- Penomoran: `vX.Y.0` untuk fitur baru, `vX.Y.Z` untuk perbaikan bug, `v2.0.0` hanya untuk perubahan yang tidak cocok dengan versi lama (docs/BLUEPRINT.md bagian 15).
