# Checklist uji perangkat v1.0

Untuk dicentang di HP sebelum dan sesudah rilis `v1.0.0` (kriteria di docs/BLUEPRINT.md bagian 14).
Uji bagian A–F di build Mei Dev terakhir, lalu bagian G di APK rilis.

Hasil: lulus di Realme RMX2193 (Android 11), 16 Desember 2026. Tersisa satu poin yang baru bisa diuji saat rilis berikutnya.

## A. Instalasi dan sistem

- [x] APK terpasang sebagai update di atas build sebelumnya, riwayat tetap ada.
- [x] Tombol back: menutup sheet/dialog/sidebar dulu, lalu kembali ke layar sebelumnya, lalu "Tekan sekali lagi untuk keluar" di layar utama.
- [x] Status bar dan navigation bar mengikuti tema terang/gelap.
- [x] Keyboard tidak menutupi composer; chat tetap di bawah saat keyboard muncul.
- [x] Intro tali berjalan mulus saat aplikasi dibuka.

## B. Provider dan model

- [x] Uji koneksi Kenari menunjukkan tiga langkah berhasil.
- [x] Tambah satu gateway lain (misalnya OpenRouter) dan uji koneksinya.
- [x] Daftar model tersinkron, model gratis bertanda, model sunset diberi peringatan.

## C. Chat

- [x] Jawaban mengalir (streaming); Stop menghentikan dan bagian yang sudah masuk tersimpan.
- [x] Heading, divider, list, tabel (geser, salin, layar penuh), code block (highlight, salin), dan rumus tampil benar, juga saat streaming.
- [x] Reasoning tampil terlipat untuk model yang mengirimkannya.
- [x] Ganti model di tengah chat tanpa kehilangan riwayat.
- [x] Tanya "kamu model apa?": Mei menyebut model yang sedang dipakai. Persona bisa dimatikan per chat.
- [x] Ulangi jawaban, tekan lama tombol ulangi untuk model lain, edit pesan, lalu buka semua versi lewat ‹ 1/2 ›.
- [x] Minta jawaban panjang dengan maks token kecil (Pengaturan chat), lalu tekan Lanjutkan.
- [x] Chat panjang (puluhan pesan) tetap lancar saat digulir.

## D. Error

- [x] API key salah → "API key ditolak" dengan tombol Buka provider.
- [x] Model gratis kena limit (kirim beberapa pesan cepat) → antrean dengan hitung mundur.
- [x] Mode pesawat → penanda "Tidak ada internet" di atas composer. Kirim pesan, matikan mode pesawat: pesan terkirim otomatis.
- [x] Riwayat bisa dibuka saat offline.

## E. Riwayat dan data

- [x] Tutup paksa aplikasi lalu buka lagi: riwayat tetap ada.
- [x] Cari kata yang hanya ada di isi jawaban; hasil menampilkan cuplikan.
- [x] Ganti nama, sematkan, dan hapus chat.
- [x] Judul otomatis (aktifkan di Pengaturan) mengganti judul chat baru setelah jawaban pertama.
- [x] Export → Bagikan file dan Simpan ke HP (Documents/Mei) berhasil; file terlihat di aplikasi Files.
- [x] Import file tadi dengan Gabungkan: tidak ada chat ganda.

## F. Update

- [x] Pengaturan → Cek update sekarang menampilkan build dev terbaru (atau "sudah versi terbaru").
- [x] Banner update di layar utama membuka unduhan APK; tombol X menyembunyikannya.

## G. Pindah ke Mei rilis (setelah tag v1.0.0)

1. Di **Mei Dev**: Pengaturan → Data dan cadangan → Export → Simpan ke HP.
2. Unduh `mei-v1.0.0.apk` dari GitHub Releases dan pasang. Mei dan Mei Dev adalah dua aplikasi terpisah.
3. Di **Mei**: Pengaturan → Data dan cadangan → Import → pilih file tadi → Ganti semua.
4. Masukkan ulang API key di Pengaturan → Provider (key tidak ikut file cadangan).
5. Cek: riwayat lengkap, chat baru bisa dikirim, Pengaturan → Versi menunjukkan 1.0.0.
6. Mei Dev boleh dihapus, atau disimpan untuk mencoba build pengembangan berikutnya.

- [x] Langkah 1–5 berhasil.
- [ ] Update berikutnya (misalnya v1.0.1) terpasang di atas v1.0.0 tanpa kehilangan data.
