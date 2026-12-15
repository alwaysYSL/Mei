# Mei — Opsi arah visual (Phase 1)

Tiga arah visual untuk dipilih. Isi layar, alur, dan microcopy sama di ketiganya. Yang berbeda hanya tampilan.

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

## Perbandingan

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
- Sumber mockup: [`src/mockup.html`](src/mockup.html). Buka dengan `#a`, `#b`, atau `#c` di akhir URL.
