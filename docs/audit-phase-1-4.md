# Audit Phase 1–4

16 Desember 2026. Tinjauan kode seluruh aplikasi sebelum Phase 5, dari tiga sisi: lapisan API dan chat, UI dan gesture, serta renderer, keamanan, dan CI. Semua temuan di bawah sudah diperbaiki di PR #3, kecuali yang ditandai "dibiarkan".

## Chat dan streaming

| Masalah | Perbaikan |
|---|---|
| Stop yang ditekan sebelum request dimulai diabaikan; jawaban tetap mengalir sampai selesai | `streamChat` langsung berhenti jika sinyal sudah dibatalkan |
| Stop tidak berbuat apa-apa selama persiapan request, saat masuk antrean, atau saat mengulang tanpa parameter | Satu "job" per percakapan dibuat sebelum await pertama, dengan `AbortController` yang diperiksa setelah setiap langkah |
| Ketuk ganda "Coba lagi" bisa memulai dua stream untuk satu pesan | Job diklaim secara sinkron; ketukan kedua ditolak |
| Kesalahan tak terduga saat persiapan meninggalkan pesan "streaming" selamanya, composer terkunci, layar tidak pernah mati | Seluruh proses dibungkus try/finally; pesan selalu berakhir dengan status final dan job selalu dilepas |
| Parameter yang ditolak salah ditebak (contoh: error OpenAI menyebut `max_completion_tokens` sebagai pengganti, lalu parameter itu yang dibuang) | Hanya parameter yang benar-benar dikirim yang dipertimbangkan, mengutamakan yang disebut setelah "unsupported parameter" |
| Kuota habis versi OpenAI (`429 insufficient_quota`) diantrekan seperti rate limit | Kredit dicek sebelum 429 |
| Stop saat body error 429 dibaca berujung diantrekan dan dikirim ulang | Dicek setelah body dibaca; tetap "Dihentikan" |
| Komentar keep-alive SSE tidak menunda timeout stream diam (90 detik) | Timeout direset setiap ada byte masuk |
| Gateway yang mengirim SSE dengan `content-type` keliru dibaca utuh dulu, sehingga jawaban panjang kena timeout | Chunk pertama diperiksa; jika SSE, dibaca bertahap |
| `GET /models` tanpa batas waktu; uji koneksi bisa macet selamanya | Batas 30 detik |
| Respons `/models` yang formatnya tak dikenal menandai semua model "tidak tersedia" | Sinkronisasi dibatalkan dengan pesan error |
| Tanpa `max_tokens`, riwayat bisa memenuhi 90% konteks sehingga jawaban tidak muat | Disisakan ruang jawaban `min(4096, 25% konteks)` |
| Menghapus chat yang sedang streaming atau diantrekan tetap memakai kuota | Stream dihentikan sebelum dihapus |

## UI dan gesture

| Masalah | Perbaikan |
|---|---|
| Sheet aksi dan dialog dari sidebar muncul di bawah sidebar | Urutan lapisan: sidebar < sheet/dialog < toast < gambar penuh |
| Sidebar bisa terbuka di belakang gambar layar penuh atau saat sheet terbuka | Gesture sidebar mati selama ada modal |
| Pindah dari chat A ke chat B membawa draf, posisi gulir, dan animasi dari A | Satu instance layar per percakapan |
| Draf hilang saat pindah layar (misalnya ke tambah provider) | Draf disimpan per percakapan selama aplikasi terbuka |
| Auto-scroll menarik tampilan kembali ke bawah saat pengguna menggulir ke atas selama streaming | Menggeser ke atas langsung melepas auto-scroll; tidak ada lompatan selama jari menyentuh |
| Bagian bawah terpotong setelah kode di-highlight, rumus dirender, gambar dimuat, atau keyboard muncul | ResizeObserver mengikuti perubahan tinggi |
| Tekan lama pesan terpicu saat menggeser sidebar; tarikan sidebar berlanjut setelah tekan lama di daftar chat | Tekan lama batal jika jari bergeser, dan membatalkan tarikan yang sedang berjalan |
| Satu elemen yang meluber bisa mematikan gesture sidebar di seluruh layar chat | Wadah gulir utama dikecualikan dari deteksi elemen horizontal |
| Simpan atau hapus provider menumpuk riwayat (tombol back kembali ke layar yang sama) | Kembali ke layar sebelumnya |
| Tombol back tidak berbuat apa-apa dalam kasus riwayat tertentu | Posisi riwayat dibaca dari React Router, bukan `history.length` |
| Kirim sesaat setelah aplikasi dibuka salah dialihkan ke "tambah provider" | Tombol kirim menunggu jumlah provider termuat |
| Uji koneksi yang error membuat semua tombol nonaktif | try/finally |

## Renderer, keamanan, dan CI

| Masalah | Perbaikan |
|---|---|
| Gambar dari URL mana pun dimuat otomatis: jalur kebocoran data lewat prompt injection | Hanya Wikimedia yang otomatis; lainnya ketuk untuk memuat |
| CSP di `index.html` memblokir React Fast Refresh, sehingga `npm run dev` blank | CSP disisipkan hanya saat build |
| Token GitHub tersimpan di `.git/config` selama build, terbaca oleh skrip dependensi | `persist-credentials: false` |
| Keystore rilis disisipkan ke teks skrip; file tidak dihapus jika build gagal | Lewat env, dihapus di langkah `if: always()` |
| Push tag `v*` ikut menimpa rilis `dev` | Workflow dev hanya untuk push branch |
| versionCode rilis dari nomor run, bisa turun jika workflow dibuat ulang | Dari nomor versi: `MAJOR*1000000 + MINOR*1000 + PATCH` |
| Jalankan ulang tag yang gagal sebagian selalu gagal; jalan manual tidak menghasilkan APK | `--clobber`; artifact untuk jalan manual |
| Link anchor (catatan kaki) mati; domain tidak ditampilkan untuk link bertulisan tebal | Anchor menggulir; teks link dibaca utuh |
| Gambar di dalam link membuka gambar dan browser sekaligus; `<figure>` di dalam `<p>` | Klik dihentikan; elemen `span` |
| `$` mata uang di fence empat backtick atau inline code dua backtick ikut diubah; `\[…\]` satu baris jadi rumus inline | Pemindai fence per baris; `\[…\]` berdiri sendiri jadi blok |
| Gagal memuat Shiki sekali mematikan highlight selama sesi | Cache promise dibersihkan saat gagal |
| `@capacitor/network` tidak dipakai tetapi menambah izin | Dihapus |
| Dokumen tidak sesuai kode (status `queued`, urutan pemilih model, deteksi offline, cleartext) | Blueprint diperbarui |

## Dibiarkan

- Kode berindentasi 4 spasi tidak dilindungi pra-pemrosesan math. Model hampir selalu memakai fenced block, dan membedakannya dari list bersarang rawan salah.
- `pb-safe` di composer saat keyboard terbuka, dan `touch-action` untuk gesture: perlu dicek di perangkat.

## Diuji

- 67 unit test (sebelumnya 55), typecheck, dan lint tanpa peringatan.
- Browser 390×844: kirim, stop saat request belum dijawab, draf per chat, chat lama tidak beranimasi saat dibuka, 429 → antrean → kirim ulang, gesture sidebar di teks dan di code block, sheet di atas sidebar, sheet ditarik ke bawah.
