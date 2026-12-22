# Checklist uji perangkat: update dari dalam aplikasi

Rincian di docs/BLUEPRINT.md 15.V. Diuji di Mei Dev: pasang satu build dari branch `feat/update-dalam-aplikasi` (terakhir kali lewat browser), lalu perbarui ke build berikutnya dari dalam Mei.

## A. Update pertama (lewat dialog)

- [ ] Pasang Mei Dev build dari branch ini lewat browser seperti biasa.
- [ ] Setelah ada build yang lebih baru, buka Mei. Banner menampilkan "Mei Dev build N tersedia" dengan tombol **Perbarui**. Jika banner belum muncul: Pengaturan → Tentang Mei → Cek update sekarang.
- [ ] Ketuk Perbarui. Jika izin belum ada, banner menulis "Izinkan Mei memasang update" dan halaman Android "Instal aplikasi tidak dikenal" terbuka. Nyalakan untuk Mei Dev, lalu kembali.
- [ ] Unduhan berjalan sendiri dengan progres dalam persen.
- [ ] Dialog pemasang Android muncul. Ketuk Perbarui/Instal. Mei tertutup, lalu bisa dibuka lagi (tombol Buka di dialog).
- [ ] Pengaturan → Tentang Mei: nomor build sudah yang baru. Chat, pengaturan, dan API key tetap ada.

## B. Batal dan gagal

- [ ] Ketuk Perbarui, lalu Batal saat mengunduh: banner kembali ke Perbarui.
- [ ] Ketuk Perbarui, lalu di dialog Android ketuk Batal: banner menampilkan **Pasang**; ketuk lagi untuk memasang tanpa mengunduh ulang.
- [ ] Matikan data seluler dan Wi-Fi, lalu ketuk Perbarui: muncul pesan gagal dengan tombol "Coba lagi" dan "Unduh lewat browser".

## C. Saat Mei sedang menjawab

- [ ] Kirim pertanyaan panjang. Selama Mei menjawab dan update sudah siap, tombol Pasang tidak aktif dengan tulisan "Siap dipasang setelah Mei selesai menjawab." Setelah selesai, tombol aktif lagi.

## D. Unduh otomatis lewat Wi-Fi

- [ ] Pengaturan → Tentang Mei: ada "Unduh otomatis" (menyala) dan "Izin pasang update" (Diizinkan).
- [ ] Setelah ada build baru, biarkan HP tersambung Wi-Fi dan Mei tertutup. Dalam ±12 jam muncul notifikasi "Update siap dipasang". (Android bisa menunda jadwal; untuk mempercepat, buka lalu tutup Mei beberapa kali tidak membantu, jadi cukup tunggu.)
- [ ] Ketuk notifikasinya: Mei terbuka dan dialog pemasang langsung muncul tanpa mengunduh ulang.
- [ ] Matikan "Unduh otomatis": tidak ada notifikasi untuk build berikutnya; banner tetap muncul saat Mei dibuka.

## E. Android 12 ke atas (jika ada HP lain)

- [ ] Setelah satu update lewat Mei (bagian A), Tentang Mei menulis "Diizinkan · update tanpa dialog".
- [ ] Update berikutnya: Perbarui → Mei tertutup sebentar tanpa dialog → notifikasi "Mei Dev build N terpasang". Ketuk untuk membuka.
- [ ] Dengan Unduh otomatis dan Mei tertutup: update terpasang sendiri, lalu muncul notifikasi "terpasang".
