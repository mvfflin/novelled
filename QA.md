# Pengujian editor, profil, dan moderasi

Empat tes otomatis lulus di Node.js 24.13.0 dengan build Astro, Chrome melalui Playwright, dan PostgreSQL sementara melalui PGlite. Tes memakai simulasi login Google dengan token bertanda tangan serta simulasi Gemini dan Redis. Pengujian layar kecil memakai ukuran jendela Chrome di komputer.

| Pemeriksaan | Hasil | Bukti |
| --- | --- | --- |
| Build dan tipe | PASS | `npm test` membangun aplikasi. `npm run check` melaporkan 0 galat dan 0 peringatan. Dua petunjuk terkait `execCommand` berasal dari demo lama di beranda. |
| Alur browser | PASS | [Tes Chrome](tests/browser.test.mjs) selesai tanpa pengecualian halaman. Satu HTTP 503 sengaja dipicu untuk menguji gangguan Gemini. Tidak ada galat konsol lain. |
| Akses dan penyimpanan | PASS | [Tes server](tests/stories.test.mjs) memeriksa sesi, peran, validasi, enkripsi, akses JSON, dan penghapusan. |

## Pemeriksaan layanan

- PostgreSQL Prisma menerima koneksi TLS. `npm run setup:db -- --check` menemukan kolom `accounts.next_submission_at`, `stories.summary`, dan `stories.payload` dalam skema `novelled`. Pengujian kiriman menggunakan database lokal terpisah.
- Dalam dua respons sukses melalui [Gemini Interactions API](https://ai.google.dev/gemini-api/docs/interactions), `gemini-helium` memilih topik Fasilitas untuk kisah rekaan tentang atap halte dan merangkumnya dalam satu kalimat. Kedua respons membutuhkan sekitar 9 dan 74 detik. Beberapa percobaan lain melewati batas waktu awal. Batas waktu server untuk Gemini kini 120 detik.
- Upstash Redis menjawab `PING`. Saat memulai lalu membatalkan login, server berhasil menyimpan data OAuth dengan batas waktu dan mengambilnya sekali lewat `GETDEL`.
- **Login dengan akun Google asli masih terhambat.** Google mengembalikan `redirect_uri_mismatch` untuk `http://localhost:4321/api/auth/callback/google`. Daftarkan alamat itu di [Google Cloud Console](https://console.cloud.google.com/auth/clients) sesuai [petunjuk Google](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred), lalu uji login kembali.

## Ukuran JavaScript awal

Chrome membuka tiap halaman sebagai tamu tanpa berinteraksi. Angka menunjukkan jumlah byte berkas JavaScript eksternal sebelum kompresi. Pengukuran ini tidak mencakup skrip dalam HTML atau waktu respons layanan daring.

| Halaman | Sebelum | Sesudah |
| --- | ---: | ---: |
| Editor | 218.844 | 4.639 |
| Profil | 1.665 | 643 |
| Beranda | 19.882 | 20.880 |

Ukuran JavaScript awal editor turun 98%. Editor memuat ProseMirror saat pengguna mulai berinteraksi atau saat memulihkan draf. Beranda memuat tambahan 998 byte untuk mendukung mode fokus. Profil dan moderasi meminta isi kisah lewat JSON ketika pengguna membuka judul.

## Hasil interaksi

| Kontrol | Hasil di Chrome |
| --- | --- |
| Beranda | PASS. Tombol utama dan menu ponsel membuka editor. Tautan kedua membuka contoh Meja Sunting. |
| Contoh beranda | PASS. Mode fokus, pratinjau ponsel dan desktop, pemilihan versi, pemulihan riwayat, serta simpan, ubah, dan batalkan daftar tunggu berjalan. |
| Menu dan tema | PASS. Menu membuka Profil dan Tanya Jawab. Tombol tutup dan Escape menutup menu. Tema berubah ke gelap dan kembali terang. |
| Judul dan isi | PASS. Enter memindahkan fokus dari judul ke isi. Tiga paragraf muncul di penghitung. Ctrl+S dan muat ulang mempertahankan teks. |
| Pemformatan | PASS. Urungkan dan ulangi mengubah teks. Tebal, miring, dan garis bawah aktif pada seleksi dan muncul di profil. |
| Mode fokus dan pratinjau | PASS. Editor masuk layar penuh. Saat fitur layar penuh browser dinonaktifkan, editor tetap memenuhi area pandang selebar 320 piksel. Escape mengembalikan panduan. Pratinjau mengunci isi sampai pengguna memilih Lanjut menulis. |
| Batas kiriman | PASS. Judul kosong, satu paragraf, dan 451 kata menghasilkan pesan perbaikan. Server menerima 450 kata dan menolak enam paragraf. |
| Masuk dengan Google melalui simulasi | PASS. Kembali menulis menutup dialog. Setelah masuk, editor memulihkan draf dan membuka konfirmasi. |
| Pengiriman | PASS. Batal kembali ke draf. Saat simulasi Gemini gagal, isi draf tetap ada. Percobaan berikutnya membuka profil dengan 10 poin dan peran Penulis. Editor berikutnya kosong. |
| Jeda tujuh hari | PASS. Setelah kiriman dihapus, tombol kirim tetap nonaktif dan waktu berikutnya tampil dalam WIB. Draf bisa ditulis, disimpan, dan dibuka kembali setelah waktu uji dimajukan tujuh hari. Tombol kirim aktif kembali. |
| Topik dan ringkasan | PASS. Profil, moderasi, dan halaman baca memuat ringkasan yang sama. Tes memeriksa lebar 320 piksel termasuk saat konfirmasi dan pesan kegagalan tampil. |
| Profil | PASS. Membuka judul memperlihatkan isi. Tautan baca membuka kisah. Keluar mengakhiri sesi. Masuk kembali memuat profil. |
| Moderasi | PASS. Tarik membuat tautan mengembalikan 404. Pulihkan mengembalikannya ke 200. Batal mempertahankan kisah. Hapus mengosongkan daftar dan mengembalikan 404. |
| Halaman berikutnya dan sebelumnya | PASS. Tiga belas kiriman dengan jarak simulasi tujuh hari terbagi menjadi 12 dan 1. Tautan bolak-balik bekerja di profil dan moderasi. Peran Moderator dan Penulis tampil bersamaan. |
| Tanya Jawab | PASS. Kedelapan pertanyaan bisa dibuka dan ditutup. Tes membandingkan teks editor, profil, dan moderasi dengan beranda. |
| Dokumen | PASS. Tautan Ketentuan dan Privasi membuka halaman tujuan. Pengalih tema dan tautan kembali berfungsi. |

## Pemeriksaan server

- PASS. Server menolak pendaftaran dan login lokal, callback tanpa cookie yang cocok, nonce yang salah, dan penggunaan ulang callback.
- PASS. Akun biasa tidak bisa mengakses moderasi meski mengirim parameter peran admin. Pencabutan akses berlaku pada permintaan berikutnya.
- PASS. Owner, admin, dan moderator bisa menarik dan memulihkan kisah. Setelah penghapusan, kolom yang memuat judul dan isi bernilai NULL.
- PASS. Pencarian judul, setiap paragraf, topik, dan ringkasan di kolom `summary` dan `payload` tidak menemukan teks aslinya. Halaman baca menampilkan kembali teks dan memperlakukan tag yang diketik sebagai teks biasa.
- PASS. HTML awal profil tidak memuat isi kisah. API JSON menolak tamu dan akun lain tanpa hak moderasi. Penulis dan pengelola masih bisa membuka kisah yang ditarik.
- PASS. Tanpa kunci enkripsi, server menolak kiriman sebelum memanggil Gemini dan jumlah baris tetap nol. Pemindaian 45 berkas hasil build tidak menemukan URL atau kata sandi database, rahasia klien Google, kunci Gemini, token Redis, maupun kunci enkripsi lokal.
- PASS. Permintaan model memuat judul dan paragraf tanpa identitas akun. Topik di luar daftar, ringkasan kosong, ringkasan lebih dari 200 karakter, dan tag HTML ditolak tanpa mencatat kiriman.
- PASS. Dua permintaan bersamaan dengan ID yang sama menghasilkan satu panggilan Gemini dan satu kiriman. Permintaan ulang menerima topik dan ringkasan yang sama. Dua kiriman terpisah tujuh hari menghasilkan 20 poin. Poin bertahan setelah penghapusan.
- PASS. Saat satu akun mengirim dua ID berbeda bersamaan, satu permintaan berhasil dan satu menerima HTTP 429. Jadwal berikutnya tepat 168 jam setelah kiriman. Akun lain bisa mengirim sendiri. Penarikan dan penghapusan tidak membuka jatah baru.

## Syarat wajib

| Aturan | Hasil dan bukti |
| --- | --- |
| R-02 | PASS. Pemeriksaan teks baru tidak menemukan tanda pisah panjang. |
| R-03 | PASS. Tidak ada luapan pada editor di lebar 320, 375, 640, 768, 1024, dan 1366 piksel. Enam tombol alat tetap satu baris. |
| R-17 | PASS. Poin dihitung dari jumlah kiriman akun dan nilai per kiriman. |
| R-18 | PASS. Halaman baru tidak berisi testimoni. |
| R-23 | PASS. Nama merek, font, dan navigasi berasal dari proyek. Profil menampilkan nama pena yang dibuat pada login pertama. |
| R-24 | PASS. Navigasi menuju halaman dan bagian yang tersedia. Tautan moderasi mengikuti peran. |
| R-25 | PASS. Rasio minimum pasangan warna teks, latar, tombol, dan status dari token tema adalah 4,69 banding 1 pada tema terang dan 6,87 banding 1 pada tema gelap. |
| R-26 | PASS. Tabel interaksi mencatat perubahan antarmuka, navigasi, dan data setelah tindakan. |
| R-27 | PASS. Editor menampilkan status draf. Formulir menampilkan proses dan galat. Daftar menyediakan kondisi kosong, akses ditolak, dan kegagalan pemuatan. |
| R-28 | PASS. Pertanyaan membahas batas naskah, nama pena, draf, jadwal, ringkasan Gemini, poin, pembaca, dan penarikan. |
| R-32 | PASS. Pengujian mencakup Enter, Escape, seleksi papan ketik, dan pintasan simpan. Kontrol memakai fokus terlihat dan dialog bawaan browser. |
| R-33 | PASS. Perubahan antarmuka berada langsung dalam berkas Astro, CSS, dan TypeScript. |
| R-34 | PASS. Kedua tema memakai token beranda dan diuji saat beralih halaman. |
| R-35 | PASS. Hasil build dan pengujian interaksi tercatat di atas. |
| R-36 | PASS. Konfirmasi menjelaskan bahwa Gemini menerima judul dan isi. Kebijakan privasi membedakan penyimpanan draf di tab, enkripsi naskah dan hasil AI, serta jadwal kiriman. |
| R-37 | PASS. Arah visual mengikuti lembar sunting dalam DESIGN.md dan permintaan editor artikel profesional. |
| R-38 | PASS. Daftar kosong sebelum ada data. Naskah uji hanya muncul dalam pengujian. |
| R-39 | PASS. Kontrol memakai tombol, tautan, label, nama aksesibel, dan dialog. Tema mengikuti preferensi gerak. Data hanya dapat dikirim setelah konfirmasi. |
| R-40 | PASS. Ikon memiliki dimensi. Font lokal memakai tata letak bersama. Tidak ada gambar utama atau skrip pihak ketiga baru. |

## Alasan pemilihan tampilan

| Aturan | Hasil dan alasan |
| --- | --- |
| R-01 | PASS. Warna polos menjaga kontras antara halaman dan lembar tulisan. |
| R-04 | PASS. Ikon urungkan, ulangi, dan fokus menghemat lebar bilah alat. Setiap tombol memiliki nama. |
| R-06 | PASS. Source Serif 4 menyatukan naskah dengan beranda. Atkinson Hyperlegible Next membedakan kontrol dari teks bacaan. |
| R-07 | PASS. Latar polos menjaga perhatian pada teks. |
| R-08 | PASS. Panah melengkung menandai arah riwayat suntingan. |
| R-09 | PASS. Kata Terbit dan Ditarik menyatakan ketersediaan tautan. |
| R-10 | PASS. Lembar dan bilah memakai latar buram tanpa efek kaca. |
| R-12 | PASS. Bayangan membedakan dialog dari halaman di belakangnya. |
| R-13 | PASS. Fokus memakai garis tegas tanpa cahaya dekoratif. |
| R-14 | PASS. Daftar judul bisa dibuka per baris agar pengelola dapat memeriksa satu naskah. |
| R-19 | PASS. Umpan balik terbatas pada interaksi. Pengetikan tanpa animasi. |
| R-22 | PASS. Lembar naskah berisi tulisan pengguna tanpa ilustrasi pengisi. |

## Karakter halaman

- PASS. Arah awal untuk penulis dan pengelola memakai ENERGY 1, RHYTHM 2, MOTION 1.
- PASS. Warna tenang, variasi antara lembar dan daftar, serta respons saat menekan kontrol sesuai ketiga pilihan tersebut.
- PASS. Fokus editor ada pada naskah, profil pada karya penulis, dan moderasi pada kiriman yang ditinjau.
- PASS. Jarak antarkolom memisahkan panduan dari tulisan. Pada ponsel, panduan berada di bawah naskah.
- PASS. Biru menandai tindakan utama, tautan, dan fokus.
- PASS. Tipografi judul dan tepi lembar berulang dari contoh beranda.
- PASS. Arah desain ditetapkan sebelum pembuatan halaman.

## Konsistensi dan mutu

| Aturan | Hasil dan bukti |
| --- | --- |
| C-1 | PASS. Keputusan tata letak dan tipografi mendukung penulisan dan pemeriksaan naskah. |
| C-2 | PASS. Tindakan utama diuji sampai perubahan server terlihat. |
| C-3 | PASS. Setiap bagian mengikuti tujuan halaman. |
| C-4 | PASS. Pengujian memeriksa kondisi kosong, isi panjang, perubahan tema, dan ukuran ponsel. |
| C-5 | PASS. Semua jumlah berasal dari konfigurasi atau data uji yang disimpan. |
| R-05 | PASS. Panduan berdampingan dengan naskah di desktop. Daftar menggantikan lembar pada moderasi. |
| R-11 | PASS. Radius proyek membedakan lembar, tombol, dan dialog. |
| R-15 | PASS. Kirim kisah, Tarik kisah, dan Hapus permanen memberi tahu tindakan yang akan terjadi. |
| R-16 | PASS. Teks antarmuka memakai bahasa Indonesia langsung dan menyebut konsekuensi penghapusan. |
| R-20 | PASS. Lembar, huruf, dan garis pemisah mengikuti meja sunting Novelled. |
| R-21 | PASS. Pengguna bisa memilih terang atau gelap dari navigasi. |
| R-29 | PASS. Biru menjadi aksen utama. Hijau dan merah menunjukkan status dengan label teks. |
| R-30 | PASS. Komponen beranda dan DESIGN.md menjadi acuan visual. |
| R-31 | PASS. Tabel alasan di atas menjelaskan warna, ruang, bentuk, tipografi, dan ikon. Komentar baru menjelaskan perlindungan kunci dan perilaku kiriman. |
