# Checklist uji perangkat v1.0

Untuk dicentang di HP sebelum dan sesudah rilis `v1.0.0` (kriteria di docs/BLUEPRINT.md bagian 14).
Uji bagian A–F di build Mei Dev terakhir, lalu bagian G di APK rilis.

## A. Instalasi dan sistem

- [ ] APK terpasang sebagai update di atas build sebelumnya, riwayat tetap ada.
- [ ] Tombol back: menutup sheet/dialog/sidebar dulu, lalu kembali ke layar sebelumnya, lalu "Tekan sekali lagi untuk keluar" di layar utama.
- [ ] Status bar dan navigation bar mengikuti tema terang/gelap.
- [ ] Keyboard tidak menutupi composer; chat tetap di bawah saat keyboard muncul.
- [ ] Intro tali berjalan mulus saat aplikasi dibuka.

## B. Provider dan model

- [ ] Uji koneksi Kenari menunjukkan tiga langkah berhasil.
- [ ] Tambah satu gateway lain (misalnya OpenRouter) dan uji koneksinya.
- [ ] Daftar model tersinkron, model gratis bertanda, model sunset diberi peringatan.

## C. Chat

- [ ] Jawaban mengalir (streaming); Stop menghentikan dan bagian yang sudah masuk tersimpan.
- [ ] Heading, divider, list, tabel (geser, salin, layar penuh), code block (highlight, salin), dan rumus tampil benar, juga saat streaming.
- [ ] Reasoning tampil terlipat untuk model yang mengirimkannya.
- [ ] Ganti model di tengah chat tanpa kehilangan riwayat.
- [ ] Tanya "kamu model apa?": Mei menyebut model yang sedang dipakai. Persona bisa dimatikan per chat.
- [ ] Ulangi jawaban, tekan lama tombol ulangi untuk model lain, edit pesan, lalu buka semua versi lewat ‹ 1/2 ›.
- [ ] Minta jawaban panjang dengan maks token kecil (Pengaturan chat), lalu tekan Lanjutkan.
- [ ] Chat panjang (puluhan pesan) tetap lancar saat digulir.

## D. Error

- [ ] API key salah → "API key ditolak" dengan tombol Buka provider.
- [ ] Model gratis kena limit (kirim beberapa pesan cepat) → antrean dengan hitung mundur.
- [ ] Mode pesawat → penanda "Tidak ada internet" di atas composer. Kirim pesan, matikan mode pesawat: pesan terkirim otomatis.
- [ ] Riwayat bisa dibuka saat offline.

## E. Riwayat dan data

- [ ] Tutup paksa aplikasi lalu buka lagi: riwayat tetap ada.
- [ ] Cari kata yang hanya ada di isi jawaban; hasil menampilkan cuplikan.
- [ ] Ganti nama, sematkan, dan hapus chat.
- [ ] Judul otomatis (aktifkan di Pengaturan) mengganti judul chat baru setelah jawaban pertama.
- [ ] Export → Bagikan file dan Simpan ke HP (Documents/Mei) berhasil; file terlihat di aplikasi Files.
- [ ] Import file tadi dengan Gabungkan: tidak ada chat ganda.

## F. Update

- [ ] Pengaturan → Cek update sekarang menampilkan build dev terbaru (atau "sudah versi terbaru").
- [ ] Banner update di layar utama membuka unduhan APK; tombol X menyembunyikannya.

## G. Pindah ke Mei rilis (setelah tag v1.0.0)

1. Di **Mei Dev**: Pengaturan → Data dan cadangan → Export → Simpan ke HP.
2. Unduh `mei-v1.0.0.apk` dari GitHub Releases dan pasang. Mei dan Mei Dev adalah dua aplikasi terpisah.
3. Di **Mei**: Pengaturan → Data dan cadangan → Import → pilih file tadi → Ganti semua.
4. Masukkan ulang API key di Pengaturan → Provider (key tidak ikut file cadangan).
5. Cek: riwayat lengkap, chat baru bisa dikirim, Pengaturan → Versi menunjukkan 1.0.0.
6. Mei Dev boleh dihapus, atau disimpan untuk mencoba build pengembangan berikutnya.

- [ ] Langkah 1–5 berhasil.
- [ ] Update berikutnya (misalnya v1.0.1) terpasang di atas v1.0.0 tanpa kehilangan data.
