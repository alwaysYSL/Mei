# Mei — Opsi arah visual (Phase 1)

> **Terpilih: E · Netral Gelap**, dengan hitam lembut `#141414` (bukan hitam pekat). Token warna, tipografi, komponen, dan microcopy ada di [docs/DESIGN.md](../DESIGN.md).

Mockup fitur: [Imagine (v1.11)](imagine.md).

## Arah E · layar lanjutan

Sidebar dan pengaturan, dalam mode gelap dan terang.

![Arah E, layar lanjutan](arah-e-lanjut.png)

---

Di bawah ini semua opsi yang dipertimbangkan. Enam arah visual: tiga berkarakter (A–C) dan tiga netral (D–F). Isi layar, alur, dan microcopy sama di semuanya. Yang berbeda hanya tampilan.

Setiap arah menampilkan empat layar:

1. **Layar utama:** sapaan Mei, saran prompt, composer.
2. **Chat sedang streaming:** jawaban sebelumnya dengan aksi dan navigasi cabang (`‹ 2/2 ›`), blok "Berpikir" yang terlipat, tabel, code block, kursor stream, dan tombol stop.
3. **Pilih model:** bottom sheet berisi bagian Gratis dan Favorit, badge kemampuan, sisa kuota, dan peringatan model yang akan berakhir.
4. **Kuota habis:** suara Mei saat kena rate limit, hitung mundur, pesan berikutnya diantrekan.

## A · Tenang

Terang, hangat seperti kertas. Sapaan dan heading memakai serif (Newsreader), sisanya Inter. Satu aksen hijau tua. Paling nyaman untuk membaca jawaban panjang.

![Arah A](arah-a.png)

## B · Instrumen

Gelap, garis tipis, kisi samar di latar, label monospace (JetBrains Mono), aksen cyan, dan kuning untuk peringatan. Tanda Mei berupa cincin bertingkat. Penghormatan untuk JARVIS, tetapi tetap tenang dan mudah dibaca, tidak sampai menjadi HUD penuh.

![Arah B](arah-b.png)

## C · Hangat

Gelap dengan nuansa ungu tua dan aksen koral. Seluruhnya memakai Plus Jakarta Sans (font buatan Indonesia). Sudut sangat bulat, tanda Mei berupa bentuk bergradasi lembut. Paling personal dan "ramah".

![Arah C](arah-c.png)

## Variasi netral

Tiga variasi yang lebih netral, terinspirasi dari ChatGPT, Grok, dan Claude, tetapi tidak meniru tampilan mereka. Semuanya memakai Plus Jakarta Sans. Sapaan diletakkan di tengah layar, dan nama model di header tampil tanpa kotak. Tiap variasi punya satu layar tambahan (paling kanan) yang menunjukkan chat dalam mode kebalikannya.

### D · Netral Terang

Putih bersih dengan hitam sebagai satu-satunya aksen, tanpa warna lain. Terinspirasi ChatGPT. Layar kebalikan: mode gelap abu-abu tua.

![Arah D](arah-d.png)

### E · Netral Gelap

Hitam lembut (`#141414`, direvisi dari hitam pekat) dengan aksen putih dan sudut lebih bulat. Terinspirasi Grok. Layar kebalikan: mode terang.

![Arah E](arah-e.png)

### F · Netral Hangat

Krem lembut. Aksen terakota hanya muncul di tanda Mei, badge Gratis, dan tombol kirim. Terinspirasi Claude. Layar kebalikan: mode gelap hangat.

![Arah F](arah-f.png)

## Perbandingan

| | D · Netral Terang | E · Netral Gelap | F · Netral Hangat |
|---|---|---|---|
| Kesan | Bersih, seperti alat kerja | Tegas, modern | Tenang, sedikit personal |
| Mode utama | Terang | Gelap | Terang |
| Identitas Mei | Lemah, karena tanpa warna | Lemah, karena tanpa warna | Sedang, lewat aksen terakota |
| Risiko | Terasa generik, sulit dibedakan dari aplikasi lain | Hitam pekat melelahkan untuk bacaan panjang di tempat terang | Paling mirip produk yang menginspirasinya |

| | A · Tenang | B · Instrumen | C · Hangat |
|---|---|---|---|
| Kesan | Asisten pribadi yang kalem dan rapi | Asisten teknis yang sigap, paling dekat dengan JARVIS | Teman yang hangat |
| Mode utama | Terang | Gelap | Gelap |
| Keterbacaan jawaban panjang | Paling baik | Baik | Baik |
| Risiko | Bisa terasa biasa | Label monospace bisa terasa kaku jika berlebihan | Aksen koral di gelembung user bisa terlalu mencolok di chat panjang |

Apa pun pilihannya, mode terang dan gelap tetap dibuat. Arah yang dipilih menentukan karakter utamanya.

## Catatan

- Ini mockup statis untuk memilih arah, bukan desain final. Detail seperti sidebar, settings, dan state error lain dibuat setelah arah dipilih.
- Microcopy ("Selamat malam, Bos.", pesan kuota) adalah draf suara Mei dan bisa diubah.
- Di aplikasi, font dibundel di dalam APK agar berjalan offline. Mockup memuatnya dari Google Fonts.
- Sumber mockup: [`src/mockup.html`](src/mockup.html). Buka dengan `#a` sampai `#f`, atau `#e-lanjut`, di akhir URL.
