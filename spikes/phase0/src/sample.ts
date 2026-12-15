// Contoh jawaban panjang berformat kaya untuk menguji renderer saat streaming.
// Sengaja memuat kasus sulit: tabel lebar, code block, berbagai delimiter math,
// tanda $ untuk uang, HTML mentah, link, dan gambar.

export const SAMPLE = String.raw`# Arsitektur Candi Borobudur

Borobudur dibangun pada abad ke-8 dan ke-9 di masa **Wangsa Syailendra**. Strukturnya berbentuk *mandala* raksasa dengan ~~enam~~ sembilan teras bertumpuk.

---

## Struktur bangunan

1. **Kamadhatu** — dunia hasrat, di kaki candi.
2. **Rupadhatu** — dunia bentuk, empat teras persegi dengan relief.
3. **Arupadhatu** — dunia tanpa bentuk, tiga teras melingkar dengan stupa berlubang.
   - 72 stupa kecil
   - 1 stupa induk di puncak

> **Catatan:** relief di Kamadhatu sebagian besar tertutup batu tambahan dan hanya sebagian kecil yang dibuka untuk pengunjung.

## Perbandingan dengan candi lain

| Candi | Abad | Agama | Tinggi (m) | Lokasi | Ciri khas utama |
|---|---|---|---|---|---|
| Borobudur | 8–9 | Buddha Mahayana | 35 | Magelang, Jawa Tengah | Mandala bertingkat dengan 2.672 panel relief |
| Prambanan | 9 | Hindu Siwa | 47 | Sleman, DIY | Tiga candi utama untuk Trimurti |
| Mendut | 9 | Buddha | 26,4 | Magelang | Arca Buddha Wairocana setinggi 3 m |

![Borobudur dilihat dari barat laut](https://upload.wikimedia.org/wikipedia/commons/thumb/8/8c/Borobudur-Nothwest-view.jpg/960px-Borobudur-Nothwest-view.jpg)

## Menghitung kemiringan

Jika tinggi \(h = 35\) m dan setengah lebar alas \(b = 61{,}5\) m, sudut kemiringan rata-rata:

\[
\theta = \arctan\left(\frac{h}{b}\right) \approx 29{,}6^\circ
\]

Versi dengan dolar: $$\theta = \arctan\left(\frac{35}{61{,}5}\right)$$ dan inline $\theta \approx 29{,}6^\circ$.

Di mana:

$\theta$ = sudut kemiringan (derajat/radian)
$\Delta h$ = perbedaan ketinggian vertikal (m)
$\Delta x$ = jarak horizontal (m)

Kasus uang (seharusnya tidak dirender sebagai math): tiket wisatawan asing sekitar $25 dan paket VIP $50. Total $1.500,00. Sedangkan $5$ dan $2^n$ adalah rumus.

## Contoh kode

` + "```ts" + String.raw`
interface Stupa {
  level: "rupadhatu" | "arupadhatu";
  count: number;
}

const stupas: Stupa[] = [
  { level: "arupadhatu", count: 72 },
];

function total(list: Stupa[]): number {
  return list.reduce((sum, s) => sum + s.count, 0) + 1; // + stupa induk
}
` + "```" + String.raw`

Inline code dengan delimiter yang tidak boleh diubah: ` + "`\\(x\\)`" + String.raw`.

## Uji keamanan

Teks berikut harus tampil sebagai teks biasa, tidak dijalankan:

<script>alert("xss")</script>
<img src="x" onerror="alert('xss')">

[Link aman ke Wikipedia](https://id.wikipedia.org/wiki/Borobudur) dan [link javascript](javascript:alert(1)).

- [x] Checklist selesai
- [ ] Checklist belum
`;

export const RICH_PROMPT =
  "Jelaskan sejarah dan arsitektur Candi Borobudur secara lengkap. Gunakan heading, daftar bernomor, satu tabel perbandingan dengan candi lain (minimal 5 kolom), satu blockquote, satu rumus matematika untuk kemiringan bangunan, dan satu contoh kode TypeScript kecil yang memodelkan tingkatan candi.";
