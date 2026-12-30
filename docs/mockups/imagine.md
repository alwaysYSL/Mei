# Mockup Imagine (v1.11)

Halaman pembuatan gambar dan video dengan model Grok lewat kie.ai, terpisah dari chat. Sumber: [`src/imagine.html`](src/imagine.html) (`#1` dan `#2`).

## Yang sudah disepakati (30 Desember 2026)

1. Nama menu dan halaman: **Imagine**, di sidebar di bawah "Chat baru".
2. Model: Grok Imagine (text/image to image, text/image to video, perpanjang, upscale), Grok Imagine Image 2.0 (text to image, edit), dan **Grok Imagine Video 1.5**.
3. Tanpa moderasi tambahan dari Mei: `nsfw_checker` tidak dikirim (bawaannya `false`) dan `kie/nsfw-moderation` tidak dipakai, jadi tidak ada pengecekan atau biaya tambahan. Penolakan dari penyedia sendiri (`failCode 400`) tetap ditampilkan apa adanya dan tidak diulang otomatis.
4. Hasil otomatis disimpan ke `Pictures/Mei/Imagine/Image` dan `Pictures/Mei/Imagine/Video`, sehingga tampil di galeri.
5. **Bantu prompt**: model chat Mei mengubah deskripsi (bahasa apa saja) menjadi prompt Inggris yang disesuaikan dengan model, rasio, dan durasi yang aktif.
6. Proses berjalan di latar belakang dengan notifikasi saat selesai.
7. Perkiraan biaya tampil sebelum membuat, beserta sisa kredit.
8. Rilis sebagai v1.11.0; Komputer Mei pindah ke v1.12.

## Layar

![Imagine: menu, beranda, membuat](imagine-1.png)

1. **Sidebar:** baris Imagine dengan penanda jumlah yang sedang diproses.
2. **Imagine kosong:** sapaan, ide awal, composer dengan segmen Gambar/Video, tambah gambar referensi, rasio, perkiraan kredit di atas composer.
3. **Prompt dan gambar referensi:** gambar tampil sebagai `@image1`, `@image2` (format yang dipakai kie.ai di prompt). Tombol **Bantu** membuka Bantu prompt.
4. **Bantu prompt:** permintaan pengguna, prompt Inggris dari Mei, lalu Pakai, Ulangi, Salin, atau minta perubahan.

![Imagine: pengaturan, proses, hasil](imagine-2.png)

5. **Pengaturan video:** pilih model, rasio, durasi, resolusi, frame awal/akhir/loop (Video 1.5), audio (Video 1.5), dan total kredit. Pilihan menyesuaikan model; misalnya mode Normal/Fun/Spicy hanya untuk Grok Imagine.
6. **Galeri:** tugas yang sedang diproses (waktu berjalan), hasil gagal dengan alasannya, hasil per hari. Hasil text to image tampil berpasangan (`1/2`) karena satu tugas menghasilkan 2 gambar.
7. **Detail video:** pemutar, prompt, info model dan kredit, lokasi simpan. Aksi Perpanjang dan Upscale hanya untuk video Grok Imagine; menurut dokumentasi kie.ai, keduanya tidak menerima video Video 1.5.
8. **Detail gambar:** geser antar dua hasil. Animasikan memakai `task_id` gambar Grok (mode Spicy tetap tersedia), Edit memakai image to image.
9. **Pengaturan · Alat · Imagine:** sisa kredit, kunci API kie.ai, simpan otomatis, notifikasi, model untuk Bantu prompt.

## Perubahan setelah mockup

- Ikon Imagine di sidebar bukan kilau, melainkan Aperture.
- Pilihan Gambar/Video di composer hanya ikon, tanpa teks.

## Catatan

- Gambar hasil di mockup hanya gradien pengganti.
- `±` di perkiraan kredit berarti perkiraan; angka pasti dibaca dari `creditsConsumed` setelah tugas selesai.
