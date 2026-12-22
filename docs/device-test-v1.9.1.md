# Checklist uji perangkat v1.9.1

Untuk dicentang di HP dengan build Mei Dev dari branch `fix/v1.9.1-cache`. Rincian perubahan di docs/BLUEPRINT.md 15.U.

Hasil: semua poin lulus di HP, 22 Desember 2026 (Mei Dev build 57).

Persiapan:
- Model DeepSeek V4.1 Flash lewat Kenari (tarif dan pola cache yang dievaluasi). Model lain boleh, tetapi angka cache tergantung provider.
- Pakai chat baru. Chat yang dibuat sebelum update belum punya catatan kiriman, jadi pesan pertama sesudah update di chat lama tetap tidak kena cache satu kali.
- Kirim pesan lanjutan dalam ±5 menit; cache provider bisa kedaluwarsa jika terlalu lama.
- Angka dibaca di Info jawaban (tekan ikon ⓘ di bawah jawaban). Bandingkan dengan CSV pemakaian Kenari jika perlu: `cached_prompt_tokens` baris pertama pesan baru seharusnya mendekati `prompt_tokens` baris terakhir pesan sebelumnya.

## A. Cache antar-pesan (perbaikan utama)

- [x] Pesan 1: "Baca README.md dan package.json di repo alwaysYSL/projek-animasi, lalu ringkas isinya." Tunggu sampai selesai.
- [x] Pesan 2: "Dari file tadi, perintah apa untuk render video?"
  - Mei menjawab tanpa membaca ulang kedua file (blok Aktivitas kosong atau hanya file baru).
  - Info pesan 2: Dari cache ≥ 90%, Tanpa cache kira-kira sebesar jawaban pertama ditambah pesan baru (ratusan sampai beberapa ribu token, bukan belasan ribu).
  - Sebelum perbaikan: permintaan pertama pesan 2 hanya ±7% dari cache.
- [x] Pesan 3 di chat yang sama: Dari cache tetap tinggi.

## A2. Jeda panjang dan ganti model

- [x] Di chat bagian A, tunggu lebih dari 60 menit, lalu kirim: "Masih ingat isi package.json tadi?" Info: Token masuk permintaan pertama kecil (beberapa ribu, bukan puluhan ribu), karena hasil alat lama tidak dikirim ulang. Mei boleh membaca ulang file.
- [x] Di chat lain yang sudah memakai alat GitHub, ganti model ke provider lain yang mendukung alat, lalu kirim pesan lanjutan. Tidak ada error 400; jawaban jalan seperti biasa.

## A3. Ulangi dan cabang jawaban

- [x] Di chat bagian A, ketuk Ulangi pada jawaban pesan 2, lalu kembali ke versi 1 lewat ‹ 1/2 › dan kirim pesan lanjutan. Dari cache tetap tinggi.

## B. Internet per pesan

Pastikan "Cari otomatis" mati (Pengaturan → Internet) dan kunci pencarian tersimpan.

- [x] Pesan 1 dengan Internet menyala: "Harga emas Antam hari ini berapa?" Jawaban punya sumber.
- [x] Pesan 2 dengan Internet mati: "Ringkas jadi satu kalimat." Tidak ada pencarian baru; Dari cache tinggi.
- [x] Pesan 3 dengan Internet mati: "Cek berita terbaru soal itu." Mei bilang tidak bisa mengecek sekarang dan menyarankan tombol Internet. Tidak ada langkah "Mencari" di blok Aktivitas.

## C. Gambar di tengah chat

Catatan: hanya 2 pesan bergambar terakhir yang gambarnya dikirim. Pesan bergambar ketiga membuat cache putus sekali; itu memang perilakunya.

- [x] Pesan 1 tanpa gambar, lalu pesan 2 dengan satu screenshot: "Ini apa?" Dari cache pesan 2 tetap tinggi; Tanpa cache kira-kira sebesar gambar dan teks baru.
- [x] Minta "Buat halaman HTML yang menampilkan lampiran:1" lalu Pratinjau: gambar tampil.

## D. Ingatan yang dihapus tidak terbawa

- [x] Di chat lain: "Ingat bahwa saya suka kopi tanpa gula." Pastikan muncul di Pengaturan → Ingatan Mei.
- [x] Chat baru, pesan 1: "Halo." (blok konteks memuat ingatan itu).
- [x] Hapus ingatan itu di Pengaturan → Ingatan Mei.
- [x] Pesan 2 di chat yang sama: "Apa yang kamu ingat tentang minuman saya?" Mei tidak menyebut kopi tanpa gula. Dari cache pesan ini boleh rendah (blok lama sengaja tidak dikirim lagi).
- [x] Ulangi dengan jawaban yang terpotong: buat ingatan baru di chat lain, kirim pesan panjang dengan Maks token 300 di chat baru, hapus ingatannya, lalu ketuk Lanjutkan. Lanjutannya tidak menyebut ingatan yang sudah dihapus.

## E. Lama berpikir dan token berpikir

- [x] Tugas GitHub dengan beberapa langkah (misalnya bagian A). Label "Berpikir N dtk" di blok Aktivitas terus bertambah di putaran berikutnya, tidak berhenti di putaran pertama.
- [x] Info jawaban: Berpikir lebih dari 1 detik untuk jawaban panjang. Token berpikir tampil jika provider melaporkannya (Kenari belum tentu); jika tidak ada, barisnya memang tidak muncul.
- [x] Baris Tanpa cache = Token masuk − Dari cache.

## F. Bug Lanjutkan pada jawaban terpotong

- [x] Ketuk nama model di atas chat → Pengaturan chat ini → Maks token 300.
- [x] Internet menyala: "Cari harga emas Antam hari ini, lalu jelaskan panjang faktor-faktor yang memengaruhinya."
- [x] Jawaban terpotong; ketuk Lanjutkan di bawah jawaban.
  - Blok Aktivitas (langkah Mencari) dan ikon sumber tetap ada setelah lanjutan selesai; nomor sitasi [1] masih bisa diketuk.
  - Sebelum perbaikan: keduanya hilang setelah Lanjutkan.
- [x] Kembalikan Maks token ke kosong.

## G. Lanjutkan setelah batas putaran

- [x] Pengaturan → Chat → batas putaran 2.
- [x] "Baca semua file .md di folder shorts-mangga lalu ringkas satu per satu." Berhenti dengan "Pekerjaannya mungkin belum selesai."
- [x] Ketuk Lanjutkan: Mei meneruskan tanpa mengulang file yang sudah dibaca. Info: Dari cache tetap tinggi.
- [x] Kembalikan batas putaran ke nilai semula.

## H. Baca beberapa file sekaligus

- [x] "Baca naskah_tts.md, visual_direction.md, dan timing.mjs di shorts-mangga, lalu bandingkan." Ketiga file dibaca dalam satu putaran; Info: Permintaan ke model sekitar 2 (satu putaran baca, satu jawaban), bukan 4.

## H2. Chat yang sangat panjang

- [x] Di chat dengan puluhan pesan panjang (misalnya minta "tulis ulang README dengan gaya berbeda" berkali-kali), perhatikan Dari cache tiap pesan. Sesekali ada pesan yang rendah (riwayat dipangkas sekaligus), tetapi pesan-pesan di antaranya kembali tinggi. Dulu, setelah riwayat penuh, setiap pesan rendah.

## I. Data

- [x] Coba lagi: matikan data seluler saat Mei sedang memakai alat, nyalakan lagi, ketuk Coba lagi, lalu kirim pesan lanjutan. Tidak ada error, dan Mei tidak menyebut hasil dari percobaan yang gagal.

- [x] Hapus chat yang dipakai di atas: tidak ada error.
- [x] Buat cadangan, lalu impor dengan "ganti semua": chat kembali, tidak ada error. Pesan pertama sesudah impor boleh tidak kena cache.
- [x] Impor cadangan yang sama dengan mode gabung: tidak ada error, dan pesan lanjutan di chat yang diimpor berjalan normal.
- [x] Update dari v1.9.0 (tanpa uninstall): riwayat lama tetap ada.
