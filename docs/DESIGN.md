# Mei — Sistem desain

Arah visual terpilih: **E · Netral Gelap**, dengan revisi hitam lembut (`#141414`), bukan hitam pekat. Mockup: [docs/mockups](mockups/README.md).

Versi 1.0 · 15 Desember 2026

---

## 1. Prinsip

- **Netral dan tenang.** Warna hanya dipakai untuk makna (peringatan, bahaya, terhubung). Aksen utama adalah warna teks itu sendiri (putih di mode gelap, hitam di mode terang).
- **Isi jawaban paling penting.** Pesan Mei tampil lebar penuh tanpa gelembung. Pesan pengguna berupa gelembung ringkas di kanan.
- **Gelap sebagai mode utama.** Mode terang tetap dibuat lengkap. Default tema mengikuti sistem.

---

## 2. Warna

### Mode gelap (utama)

| Token | Nilai | Dipakai untuk |
|---|---|---|
| `--bg` | `#141414` | Latar aplikasi |
| `--surface` | `#1E1E1E` | Composer, kartu, saran prompt, header tabel |
| `--surface-2` | `#262626` | Item aktif di sidebar, segmented control, header code block |
| `--sheet` | `#1A1A1A` | Bottom sheet dan sidebar |
| `--line` | `#2C2C2C` | Garis tepi dan pemisah |
| `--fg` | `#EDEDED` | Teks utama, sekaligus aksen (tombol kirim, badge Gratis, toggle aktif) |
| `--muted` | `#9A9A9A` | Teks sekunder, label, ikon aksi |
| `--on-accent` | `#141414` | Teks dan ikon di atas aksen |
| `--user-bg` | `#262626` | Gelembung pesan pengguna |
| `--code-bg` | `#1A1A1A` | Isi code block |
| `--warn` | `#F5B547` | Kuota habis, model akan berakhir |
| `--warn-bg` | `rgba(245,181,71,.07)` | Latar kotak peringatan |
| `--warn-line` | `rgba(245,181,71,.28)` | Garis kotak peringatan |
| `--danger` | `#E5484D` | Aksi berbahaya (hapus data), error |
| `--ok` | `#3FB950` | Status terhubung |
| `--scrim` | `rgba(0,0,0,.5)` | Latar di belakang sheet dan sidebar |

### Mode terang

| Token | Nilai |
|---|---|
| `--bg` | `#FAFAFA` |
| `--settings-bg` | `#F4F4F5` (layar pengaturan, agar kartu putih terlihat; mode gelap sama dengan `--bg`) |
| `--surface` | `#FFFFFF` |
| `--surface-2` | `#F0F0F0` |
| `--sheet` | `#FFFFFF` |
| `--line` | `#E5E5E5` |
| `--fg` | `#0A0A0A` |
| `--muted` | `#737373` |
| `--on-accent` | `#FFFFFF` |
| `--user-bg` | `#EDEDED` |
| `--code-bg` | `#FFFFFF` |
| `--warn` | `#B45309` |
| `--warn-bg` | `#FFF8EB` |
| `--warn-line` | `#F6DDB0` |
| `--danger` | `#D93036` |
| `--ok` | `#2DA44E` |
| `--scrim` | `rgba(0,0,0,.35)` |

### Warna aksen (v1.9)

Bawaannya **Netral**: semua yang "aktif" atau "terpilih" memakai `--fg` seperti sebelumnya. Di Pengaturan → Tampilan pengguna bisa memilih 7 warna palet atau warna sendiri (`src/core/theme/accent.ts`).

| Palet | Gelap | Terang |
|---|---|---|
| Biru | `#4C8DFF` | `#2563EB` |
| Ungu | `#A48BFF` | `#6D4AE8` |
| Merah muda | `#FF7AA8` | `#C92A65` |
| Oranye | `#FF8F40` | `#B4500B` |
| Kuning | `#F5C542` | `#8A5A00` |
| Hijau | `#4CD483` | `#15803D` |
| Toska | `#33C9C9` | `#0E7C7C` |

- Merah tidak ada di palet (dipakai untuk hapus dan error). Warna sendiri yang mirip merah mendapat catatan.
- Warna sendiri: bar Warna (hue OKLCH) dan Kepekatan, atau kode hex. Untuk setiap tema, kecerahan digeser di OKLCH sampai kontrasnya dengan latar minimal 4,5 : 1; teks di atas aksen hitam (`#141414`) atau putih, mana yang lebih kontras.
- Token: `--ac`, `--on-ac`, `--ac-soft` (latar tipis: sitasi, teks terpilih, garis bawah link), `--ac-bubble` (gelembung pengguna). Setiap bagian punya variabel sendiri (`--ac-send`, `--ac-mark`, `--ac-link`, `--ac-chart`, `--ac-card`, `--ac-ctrl`, `--ac-model`, `--ac-star`, `--ac-home`) yang kembali netral jika namanya ada di `data-ac-off` pada `<html>`.
- Bagian berwarna (bisa dimatikan satu per satu): tombol kirim, mic, dan Internet; tanda Mei (titik tengah saat hidup) dan kilau; link, sitasi, dan kursor stream; grafik kartu visual; tombol, centang, dan progres di kartu aksi; sakelar, segmen, chip, ubin pilihan, dan bilah; bintang, centang, dan badge model; gelembung pesan pengguna; ikon ubin layar utama; kursor ketik dan teks terpilih.
- Tetap: `--danger`, `--ok`, `--warn` dan kartu persetujuan kuning, teks isi, header, ikon baris pengaturan, warna jenis file, inisial provider, ikon situs, toast. Ikon aplikasi tidak berubah.

### Kontras

| Pasangan | Rasio | WCAG |
|---|---|---|
| `--fg` di atas `--bg` (gelap) | 15,7:1 | AAA |
| `--muted` di atas `--bg` (gelap) | 6,6:1 | AA |
| `--muted` di atas `--surface` (gelap) | 5,9:1 | AA |
| `--warn` di atas `--bg` (gelap) | 10,2:1 | AAA |
| `--danger` di atas `--bg` (gelap) | 4,7:1 | AA |
| `--fg` di atas `--bg` (terang) | 19,0:1 | AAA |
| `--muted` di atas `--bg` (terang) | 4,5:1 | AA, batas bawah. Jangan dipakai untuk teks di bawah 12 px |
| `--warn` di atas `--bg` (terang) | 4,8:1 | AA |
| `--danger` di atas `--surface` (terang) | 4,7:1 | AA |

Dihitung dengan rumus luminans relatif WCAG 2.x.

### Syntax highlighting

Tema Shiki: `github-dark-default` untuk mode gelap dan `github-light-default` untuk mode terang, dengan latar diganti `--code-bg`. Dipilih karena netral dan sudah tersedia di Shiki.

---

## 3. Tipografi

| Peran | Font | Ukuran / tinggi baris | Tebal |
|---|---|---|---|
| Sapaan layar utama | Plus Jakarta Sans | 28 / 1.15, tracking −0.02em | 600 |
| Judul layar (Pengaturan) | Plus Jakarta Sans | 18 | 700 |
| Heading di jawaban (H1–H2) | Plus Jakarta Sans | 18 / 1.3 | 700 |
| Heading di jawaban (H3–H6) | Plus Jakarta Sans | 16 / 1.3 | 700 |
| Isi pesan | Plus Jakarta Sans | 15 / 1.6 | 400 |
| Item daftar, baris pengaturan | Plus Jakarta Sans | 14.5 | 400–600 |
| Teks sekunder | Plus Jakarta Sans | 12–13.5 | 400 |
| Label bagian (HARI INI, DATA) | Plus Jakarta Sans | 11.5–12, kapital, tracking 0.02–0.08em | 500–600 |
| Badge (GRATIS, PIKIR) | Plus Jakarta Sans | 10.5, kapital | 600 |
| Kode | JetBrains Mono | 12.5 / 1.55 | 400 |

- Kedua font berlisensi SIL Open Font License dan **dibundel di dalam APK** (format `woff2`, hanya bobot yang dipakai), tanpa Google Fonts.
- Ukuran teks bisa diatur di pengaturan (90%, 100%, 115%). Semua ukuran di atas berskala dari nilai dasar `15px`.

---

## 4. Bentuk dan jarak

| Token | Nilai | Dipakai untuk |
|---|---|---|
| `--r-pill` | `999px` | Chip, badge, tombol, segmented control, tombol kirim |
| `--r-lg` | `30px` | Composer |
| `--r-md` | `18px` | Kartu, saran prompt, baris model, kotak peringatan |
| `--r-sm` | `12px` | Tabel, code block |
| `--r-bubble` | `24px 24px 6px 24px` | Gelembung pengguna (sudut kanan bawah lancip) |
| `--r-sheet` | `26px 26px 0 0` | Bottom sheet |

- Satuan jarak dasar 4 px. Padding horizontal layar 20 px, jarak antar pesan 18 px.
- Target sentuh minimal 40 × 40 px (ikon aksi di bawah jawaban 32 px, dengan area sentuh diperluas ke 40 px).
- Header 56 px. Composer menempel di bawah, di atas keyboard.

---

## 5. Komponen

| Komponen | Spesifikasi |
|---|---|
| Header | Ikon menu (kiri), pemilih model di tengah tanpa kotak (nama + badge + kuota + panah), ikon chat baru (kanan) |
| Pemilih model (v1.9) | Bottom sheet tinggi ±75% layar. Kolom cari bulat (selalu ke semua provider), lalu chip Favorit · Terakhir (5 model terakhir dipakai) · satu chip per provider. Dibuka di Favorit (atau Terakhir jika belum ada favorit). Baris: nama, "provider · alat · gambar · 128K · gratis", centang untuk yang terpilih. Di tab provider, model gratis di atas |
| Composer | `--surface`, sudut `--r-lg`. Tombol kirim lingkaran 40 px berwarna `--fg`. Saat streaming berubah menjadi tombol stop (kotak) |
| Pesan pengguna | Gelembung `--user-bg`, maksimal 82% lebar, rata kanan. Jika punya versi lain (hasil edit), navigasi `‹ 2/3 ›` tampil di bawahnya. Saat diedit, gelembung diberi garis tepi |
| Pesan Mei | Lebar penuh, tanpa gelembung. Di atasnya baris utama: tanda Mei dan "Berpikir {n} dtk" (atau "Mei" jika tanpa berpikir), panah di ujung kanan. Dibuka dengan animasi: nama model di atas, lalu teks berpikir. Selama Mei belum menulis, baris ini berisi kalimat berkilau yang berganti ("Menyeduh ide…", "Sebentar, Bos…", "Mencari 'kueri'…", "Membaca domain…") dan hitungan detik, dan tepi atas composer memancarkan garis kilau. Di bawah jawaban: salin, ulangi (tekan lama untuk memilih model lain), bagikan, info, tombol "Lanjutkan" untuk jawaban yang terpotong atau dihentikan, dan navigasi cabang `‹ 2/3 ›` di kanan |
| Composer (v1.2) | Kotak teks selebar penuh. Di bawahnya satu baris: tombol +, pil "Internet" (menyala: latar `--fg`), lalu tombol kirim di kanan. Peringatan kecil di atas composer jika internet menyala di model gratis |
| Langkah alat | Satu baris utama "Mencari dan membaca N sumber" dengan inisial situs dan panah di kanan (sejajar dengan baris Berpikir). Ketuk baris yang sama untuk membuka dan menutup daftar langkah dengan animasi; setiap pencarian bisa dibuka untuk melihat hasilnya |
| Sumber | Sitasi [n] berupa chip kecil di teks. Di bawah jawaban: satu baris berisi 2 chip domain dan "+N"; dibuka menjadi daftar bernomor (judul, domain, ikon buka) dengan tombol Tutup |
| Pratinjau HTML | Tombol "Pratinjau" (latar `--fg`) di header code block HTML. Layar penuh: tutup, judul, salin kode, muat ulang, bagikan; bingkai putih; tab Hasil · Kode · Konsol |
| Kartu dokumen | Ikon jenis (DOCX biru, PDF merah), nama, "Word · ±N halaman · N kata", chip hijau "Mengikuti format …" untuk revisi, daftar "Yang diubah" atau cuplikan isi, tombol Lihat · Simpan ke HP · bagikan · buka. Penampil: kertas putih yang menampilkan isi seperti file aslinya (tabel polos dengan baris judul biru, tanpa kontrol chat), Simpan ke HP · Buka di Word. Tombol simpan: "Menyimpan…" lalu "✓ Tersimpan" hijau selama 2 detik |
| Lampiran di composer | Tombol + di kiri kotak teks membuka sheet Galeri · Kamera · File. Lampiran tampil sebagai baris di atas kotak teks: gambar thumbnail 56 px, dokumen chip 190 px (ikon, nama, jenis · halaman · ukuran) dengan tombol ×. Peringatan kuning untuk PDF tanpa teks dan dokumen yang mungkin dipotong. Maks. 5 lampiran, 20 MB per file |
| Lampiran di pesan | Di atas gelembung pengguna: satu gambar tampil lebar (maks. 240 px), beberapa gambar dalam grid 2 kolom; ketuk untuk layar penuh. Dokumen tampil sebagai kartu yang membuka file di aplikasi bawaan |
| Model tanpa gambar | Dialog "Model ini tidak bisa membaca gambar" dengan Kirim tanpa gambar · Ganti model |
| Gambar di jawaban | Kartu lebar penuh tepat di posisi penanda, keterangan di bawahnya, lalu baris sumber "Wikimedia Commons · lisensi · pembuat" yang membuka halaman sumber. Selama dicari: kotak 4:3 berdenyut. Tidak ada hasil: tidak tampil apa pun |
| Kartu hasil HP (v1.3) | Di bawah baris alat, satu kartu per jenis (hasil terakhir). File: lencana jenis berwarna 36 × 42 px, nama, ukuran · tanggal, path mono, tombol Buka (latar `--fg`) · Lampirkan · bagikan · Path; file lain di balik "N file lainnya". Foto: grid 4 kolom thumbnail, 8 pertama lalu "N foto lainnya", ketuk membuka penampil HP. Agenda: per hari (label kapital kecil), jam · garis warna · judul · lokasi. Kontak: avatar inisial, nama, nomor, tombol bulat telepon · SMS · salin. Penyimpanan: angka besar yang bisa dikosongkan, bilah berwarna per kategori, baris kategori dengan ukuran · jumlah |
| Kartu persetujuan (v1.3) | `--warn-bg` dengan garis `--warn-line`, sudut 18 px: ikon aksi + judul, subjudul tujuan, 3 item pertama (centang per item jika lebih dari satu) lalu "+N lainnya", tombol Setujui N (latar `--fg`) · Setujui semua (jika ada yang tidak dicentang) · Tolak, dan sakelar kecil "Selalu izinkan di chat ini". Selama menunggu, baris Mei berbunyi "Menunggu persetujuanmu…". Setelah jalan: kartu `--surface` dengan "✓ hasil" hijau, rincian kecil, dan tombol Urungkan; ditolak atau tidak dijalankan: kartu redup dengan ikon × |
| Mic di composer (v1.4) | Kotak kosong: tombol kirim berlatar `--surface-2` dengan ikon mic. Ditahan: baris bawah berisi titik merah, waktu, gelombang 7 batang (scaleY dari level suara), dan "‹ Geser untuk batal"; mic 72 px di bawah jari dan pil gembok di atasnya. Terkunci: hapus · waktu · "Mendengarkan…" · Selesai · kirim. Teks yang didengar tampil di kotak (yang belum pasti lebih redup) |
| Chip ingatan (v1.4) | Pil `--surface` 32 px di bawah jawaban: ikon otak, "Diingat:", isi tebal (dipotong), tombol Urungkan `--surface-2`. Setelah diurungkan: redup dan dicoret |
| Pilihan cepat (v1.4) | Pil bergaris `--line` di akhir jawaban terakhir, satu per pilihan, diketuk = dikirim |
| Kartu persetujuan v1.4 | Ringkasan dalam kotak gelap (Dari/Ke/Isi/Ukuran), "Lihat N item"; perubahan isi file sebagai baris mono merah (−) dan hijau (+). Tolak membuka pil alasan. File yang ditulis tampil sebagai kartu file dengan "✓ Tersimpan di folder Mei", Buka · bagikan · Urungkan |
| Kartu rencana (v1.5) | Kartu persetujuan dengan baris per langkah: centang, nomor bulat, judul, ringkasan kecil, "Lihat N item"; tombol "Jalankan N langkah". Berjalan: kartu `--surface` dengan bilah progres 4 px (scaleX), nomor berubah menjadi putar/centang hijau/merah. Selesai: "✓ Rencana selesai · N langkah" dan "Urungkan semua"; berhenti: "⚠ Berhenti di langkah N", langkah sisanya redup "tidak dijalankan" |
| Ganti nama massal (v1.5) | Pola dalam chip mono; tiap item nama lama mono dicoret di atas nama baru; bentrok merah dan tidak bisa dicentang |
| Kontak (v1.5) | Bidang dua kolom (label redup, nilai); nilai lama dicoret di atas nilai baru hijau |
| Hasil cari isi (v1.5) | Kartu file dengan cuplikan di kotak `--surface-2`, kata yang cocok tebal berlatar kuning tipis |
| Notifikasi | "Mei sedang menjawab…" (senyap, tombol Hentikan) selama jawaban berjalan; "Mei selesai menjawab" berisi cuplikan jawaban jika Mei di latar belakang, ketuk untuk membuka chat-nya |
| Mode edit | Teks pesan lama dimuat ke composer dengan label "Mengedit pesan · Batal" di atasnya. Mengirim membuat cabang baru; jawaban lama tetap bisa dibuka. Tombol back membatalkan edit |
| Kursor stream | Balok 8 × 16 px warna `--fg` di akhir teks |
| Tabel | Garis `--line`, header `--surface`, bisa digeser horizontal |
| Code block | Header `--surface-2` berisi nama bahasa dan "Salin", isi `--code-bg` |
| Kotak peringatan | `--warn-bg` dengan garis `--warn-line`, ikon dan hitung mundur berwarna `--warn` |
| Sidebar | Lebar 320 px dari kiri di atas scrim. Logo Mei + tutup, Chat baru, Cari chat, Disematkan, riwayat per tanggal, baris profil di bawah dengan ikon pengaturan |
| Pengaturan (v1.9) | Gaya bersih: judul bagian kecil abu-abu (bukan kapital), kartu `--surface` tanpa garis tepi dengan sudut 20 px, baris dipisah garis tipis. Baris: ikon 20 px, judul, nilai singkat di bawahnya, kontrol di kanan; tanpa panah dan tanpa kalimat penjelasan di baris (paling banyak satu catatan di bawah kartu). Layar Pengaturan utama hanya navigasi (× di header, logo dan versi di bawah); layar turunan memakai ←. Variasi: ubin pilihan (tema, persona, penyedia pencarian; terpilih menjadi pil `--fg`), kisi status 2 kolom (Akses HP), kartu angka (Data, Ingatan, Sampah, Indeks isi), bilah kemajuan (kredit Tavily, Indeks foto), chip filter (provider di Model, kategori Ingatan), segmen selebar kartu (filter Model, status Pengingat). Isian: kartu label-di-atas-nilai (Provider). Aksi berbahaya: baris merah di kartu sendiri |
| Layar Model (v1.9) | Cari, chip provider dengan jumlah model ("Kenari · 95", provider terakhir diingat), segmen Semua · Favorit · Gratis · Tersembunyi. Ketuk = model default, bintang = favorit, tekan lama = sembunyikan atau tampilkan lagi |
| Sheet (v1.9) | Jarak tepi 20 px yang sama untuk judul dan isi; baris aksi selebar penuh (ikon + judul + keterangan) |
| Dialog (v1.9) | Tepat di tengah layar (di atas keyboard jika muncul), sudut 28 px, lebar maks. 380 px |
| Toggle | 44 × 26 px. Aktif: latar `--ac-ctrl` (Netral: `--fg`), kenop `--on-ac-ctrl` |
| Badge Gratis | Latar `--fg`, teks `--bg`. Badge lain (PIKIR, VISI): latar `--surface-2`, teks `--muted` |

### Tanda Mei

Lingkaran luar bergaris tebal dengan titik penuh di tengah, satu warna `--fg`. Dipakai di layar utama (44 px), header pesan dan chip (18 px), sidebar (28 px), dan ikon aplikasi (versi adaptif: tanda putih di atas `#141414`).

Tanda Mei beranimasi sesuai fase. Lihat bagian 9.

---

## 6. Microcopy

Suara Mei: tenang, sopan, langsung. Memakai "saya" untuk diri sendiri dan `{sapaan}` (default "Bos") untuk pengguna. Pesan error menyebut penyebab dan tindakannya dalam satu atau dua kalimat.

### Sapaan layar utama

| Waktu | Teks |
|---|---|
| 04.00–10.59 | Selamat pagi, {sapaan}. |
| 11.00–14.59 | Selamat siang, {sapaan}. |
| 15.00–17.59 | Selamat sore, {sapaan}. |
| 18.00–03.59 | Selamat malam, {sapaan}. |

Tanpa subjudul sejak v1.9 (kecuali saat ada kiriman dari aplikasi lain).

### Teks tetap

| Tempat | Teks |
|---|---|
| Placeholder composer | Tanya Mei… |
| Composer saat streaming | Mei sedang menjawab… |
| Blok reasoning | Berpikir · {n} dtk |
| Jawaban dihentikan | Dihentikan |
| Pesan diantrekan | Menunggu giliran · terkirim setelah pesan sebelumnya |
| Riwayat kosong | Belum ada percakapan. Mulai dari layar utama. |
| Pencarian tanpa hasil | Tidak ada chat yang cocok dengan "{kata}". |
| Konfirmasi hapus chat | Hapus "{judul}"? Percakapan ini tidak bisa dikembalikan. |
| Konfirmasi hapus semua data | Semua chat, provider, dan pengaturan akan dihapus dari perangkat ini. Ketik HAPUS untuk melanjutkan. |
| Pengingat export | Data terakhir di-export {n} hari lalu. Export sekarang? |
| Banner update | Versi {v} tersedia. Unduh |
| Penanda konteks dipangkas | Sebagian pesan lama tidak dikirim ke model agar muat. |

### Pesan error

| Kode | Judul | Isi | Tombol |
|---|---|---|---|
| `auth` | API key ditolak | {provider} menolak API key yang tersimpan. Periksa atau ganti key-nya. | Buka provider |
| `credit` | Kredit habis | Saldo di {provider} tidak cukup untuk model ini. Model gratis tetap bisa dipakai. | Pilih model gratis |
| `model_not_found` | Model tidak tersedia | {model} tidak ditemukan di {provider}, mungkin sudah dihentikan. | Pilih model lain |
| `bad_param` | Permintaan ditolak | {pesan dari gateway} | Ulangi tanpa pengaturan khusus |
| `rate_limit` | Kuota model gratis habis | {model} hanya menerima {n} permintaan per menit. Pesan {sapaan} sudah saya antrekan dan akan terkirim otomatis. | Pakai {model gratis lain} · Model lain · Batal |
| `reasoning_exhausted` | Kehabisan token saat berpikir | Model memakai seluruh batas token untuk berpikir sebelum sempat menjawab. | Ulangi tanpa batas · Kurangi reasoning |
| `network` | Tidak bisa terhubung | Saya tidak bisa menghubungi {provider}. Gateway mungkin sedang bermasalah atau memblokir akses dari aplikasi. | Coba lagi · Uji koneksi |
| `offline` | Tidak ada internet | Pesan akan terkirim setelah koneksi kembali. | Batal |
| `interrupted` | Jawaban terputus | Koneksi terputus di tengah jawaban. Bagian yang sudah masuk saya simpan. | Lanjutkan · Ulangi |
| `timeout` | Tidak ada respons | {model} belum merespons setelah {n} detik. | Tunggu lagi · Batal |
| Key hilang | API key perlu dimasukkan ulang | Saya tidak bisa membaca API key {provider} dari penyimpanan aman. Riwayat chat tetap utuh. | Masukkan key |

### Layar utama (v1.9, opsi D)

Empat kartu saran diganti dengan isi dari data Mei sendiri, di atas composer:

- Maksimal 2 ubin "hari ini", hanya jika ada isinya, berurutan: pengingat hari ini ("2 pengingat · 16:00 Jemput adik", membuka Pengingat), acara kalender sisa hari ini (jika akses kalender menyala; ketuk = Mei membaca jadwal hari ini), PR milik Mei yang masih terbuka ("PR #9 lulus CI · Siap di-merge", membuka chat PR-nya), dan Sampah Mei ("Sampah 48 MB · 6 file").
- 2 chat terakhir (ikon GitHub untuk chat dengan workspace GitHub), dengan waktu relatif.
- Tidak ada request ke model sampai ubin diketuk. Status PR dicek ke GitHub dengan ETag (tidak memotong kuota bila tak berubah). Pengguna tanpa riwayat hanya melihat sapaan.

---

## 7. Implementasi

- Token di atas didefinisikan sebagai CSS custom properties di `src/styles/globals.css`, dengan `:root` untuk mode terang dan `[data-theme="dark"]` untuk mode gelap. Tailwind v4 membacanya lewat `@theme inline`.
- Token Streamdown (`--background`, `--foreground`, `--muted`, `--border`, dan lainnya) dipetakan ke token Mei, sehingga tabel dan code block bawaan Streamdown otomatis mengikuti tema.
- Warna status bar dan navigation bar Android mengikuti `--bg` lewat `@capacitor/status-bar`.

---

## 8. Gerak dan gesture

Mengikuti pola Android (Material 3): gerak pendek, berarah, dan bisa disela jari.

### Kurva dan durasi

| Token | Nilai | Dipakai untuk |
|---|---|---|
| `--ease-enter` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | Elemen masuk (sheet, sidebar, layar, pesan baru) |
| `--ease-exit` | `cubic-bezier(0.3, 0, 0.8, 0.15)` | Elemen keluar |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Perubahan di tempat (toggle, panah, lipat reasoning) |
| `--dur-enter` | 320 ms | |
| `--dur-exit` | 200 ms | |

Jika Android meminta gerakan dikurangi (`prefers-reduced-motion`), semua durasi menjadi 1 ms, ripple dan getaran mati.

### Animasi

| Elemen | Animasi |
|---|---|
| Layar pengaturan | Maju masuk dari kanan, kembali masuk dari kiri (28 px + fade). Layar utama ↔ chat tanpa animasi |
| Pesan baru | Naik 8 px + fade, 260 ms |
| Sheet | Naik dari bawah, latar menggelap mengikuti posisi |
| Dialog | Membesar dari 94% + fade |
| Toast | Naik masuk, turun keluar |
| Tombol | Ripple dari titik sentuh; tombol utama mengecil ke 92% saat ditekan |
| Tombol kirim | Mengecil ke 90% saat composer kosong |
| Blok reasoning | Membuka/menutup dengan tinggi beranimasi, panah berputar |
| Kursor stream | Kotak berkedip pelan |
| Tanda Mei | Titik tengah berdenyut selama menjawab |

### Gesture

| Gesture | Tempat | Hasil |
|---|---|---|
| Geser ke kanan | Di mana saja di layar utama atau chat | Layar bergeser ke kanan mengikuti jari (hanya transform, tanpa sudut bulat atau bayangan agar ringan), meredup, dan memperlihatkan sidebar di belakangnya (sidebar ikut bergeser sedikit). Lepas lewat 35% lebar atau dengan ayunan cepat untuk membuka |
| Geser ke kiri | Sidebar atau layar yang meredup | Layar kembali menutupi sidebar |
| Tarik ke bawah | Sheet (handle, judul, atau isi yang sudah di paling atas) | Sheet tertutup jika lewat 25% tinggi atau ditarik cepat; jika tidak, kembali ke posisi |
| Tekan lama | Chat di sidebar | Sheet aksi (ganti nama, sematkan, hapus) + getaran |
| Tekan lama | Pesan pengguna | Sheet aksi (salin, edit) + getaran |
| Tekan lama | Tombol ulangi di bawah jawaban | Pemilih model "Ulangi dengan model" + getaran |
| Tombol back | Di mana saja | Menutup overlay teratas, lalu kembali, lalu (di layar utama) tekan dua kali untuk keluar |

Gesture sidebar tidak aktif jika sentuhan dimulai di elemen yang bisa digeser horizontal (tabel, code block, rumus panjang), di input, atau saat ada sheet/dialog terbuka. Arah dikunci setelah 8 px: gerak vertikal tetap menggulir chat.

### Getaran

Ringan saat kirim, stop, toggle, memilih model, dan sidebar terbuka lewat geser. Sedang saat tekan lama.

---

## 9. Identitas: tanda Mei yang hidup

Tanda Mei (cincin dan titik) adalah identitas aplikasi. Bentuknya tidak berubah; gerakannya menunjukkan apa yang sedang dikerjakan Mei. Pratinjau semua fase ada di Mei Dev: Pengaturan → Alat pengembang → Pratinjau ikon Mei.

| Fase | Kapan | Gerakan |
|---|---|---|
| Intro | Aplikasi dibuka | Cincin 44 px tergambar di tengah layar (650 ms) dan titiknya muncul dengan sedikit pantulan. Lalu cincin lepas menjadi tali yang meluncur sepanjang kurva dan melilit titik Mei di layar sambutan (780 ms), sementara titik tengah mengecil dan latar memudar. Selama intro tanda di layar sambutan hanya berupa titik; cincinnya muncul tepat saat tali selesai. Di layar lain cincin ditarik habis lalu memudar. Posisi target dibaca sekali setelah tata letak stabil (maks. 600 ms) |
| Idle | Layar sambutan | Titik bernapas pelan (skala 1 → 0,86, 4 detik) |
| Mendengar | Pengguna mengetik di layar sambutan | Cincin menebal 35%, gelombang memancar keluar seperti sonar (1,8 detik), titik bernapas lebih cepat |
| Berpikir | Model berpikir, belum ada teks | Cincin menjadi lingkaran cair yang berubah bentuk (3 detik bolak-balik) dan berputar pelan (6 detik), titik berdenyut pelan (2,4 detik) |
| Menjawab | Teks mengalir | Titik berdenyut (0,9 detik), cincin berdenyut redup-terang (1,8 detik) |
| Menunggu | Antrean kuota | Titik kecil berekor mengorbit cincin (3 detik), cincin meredup |
| Error | Jawaban gagal | Goyang sekali (420 ms), cincin sempat merah lalu kembali |
| Diam | Pesan lama, sidebar | Tanpa gerakan |

Dipakai di intro (44 px), layar sambutan (44 px), sidebar (28 px), dan label "Mei" di atas setiap jawaban (18 px). Header chat tidak memakai tanda Mei; fase berpikir dan menjawab sudah terlihat di label jawaban. Di bawah 20 px garis cincin ditebalkan agar tetap terbaca.

**Splash:** splash sistem Android hanya warna latar polos (`#141414` gelap, `#FAFAFA` terang), tanpa gambar. Splash bawaan yang bisa beranimasi baru ada di Android 12+, jadi animasi identitas dibuat di dalam aplikasi agar sama di semua versi.

Semua animasi mati jika Android meminta gerakan dikurangi; intro dilewati.

Aturan performa: yang beranimasi hanya transform, opacity, dan garis SVG kecil (stroke-dashoffset, bentuk path). Tidak ada filter (blur, drop-shadow, hue-rotate), tidak ada pewarnaan ulang latar layar penuh per frame, dan tidak ada pembacaan posisi elemen di setiap frame. Animasi memakai CSS atau Web Animations API, bukan loop JavaScript.
