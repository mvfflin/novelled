# Novelled.

Gunakan Node.js 24 dan jalankan perintah dari direktori proyek. Di PowerShell yang memblokir skrip `npm.ps1`, pakai `npm.cmd`.

## Menjalankan situs

1. Pasang dependensi dengan `npm ci`.
2. Untuk instalasi lokal baru tanpa `.env`, jalankan `npm run setup:key` sekali. Perintah ini membuat kunci acak 32 bita di `.env` dan menolak menimpa berkas lama. Jika database sudah berisi kisah, gunakan kunci aslinya.
3. Isi variabel server di bawah. Jalankan `npm run setup:db` untuk membuat atau memperbarui skema `novelled` di PostgreSQL. Jalankan perintah ini juga pada instalasi lama untuk menghitung jadwal kiriman dari riwayat setiap akun. Periksa hasilnya dengan `npm run setup:db -- --check`.
4. Di [Google Auth Platform](https://console.cloud.google.com/auth/clients), buka klien OAuth bertipe aplikasi web. Tambahkan `http://localhost:4321/api/auth/callback/google` ke **Authorized redirect URIs**. Untuk produksi, tambahkan alamat HTTPS situs yang diakhiri `/api/auth/callback/google`. Alamat harus [cocok persis](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred).
5. Jalankan `npm run dev` untuk memulai Astro di latar belakang. Gunakan `npm run astro -- dev status`, `npm run astro -- dev logs`, atau `npm run astro -- dev stop` untuk mengelola server.
6. Buka `/editor` atau `/profile`. Satu-satunya cara masuk adalah melalui Google. Server memakai klaim `sub` untuk mengenali akun yang sama dan membuat nama pena pada login pertama. Draf tetap di tab penulis selama proses masuk.

## Peran dan poin

Setelah pengguna masuk dengan Google, operator server bisa mengubah peran akun dari terminal. Periksa nama pena di profil sebelum memberikan akses.

```sh
npm run role -- NAMA_PENA owner
```

Ganti `owner` dengan `admin` atau `moderator` untuk memberi akses yang sama ke `/moderation`. Gunakan `member` untuk mencabut akses. Server memeriksa peran pada setiap permintaan. Akun pertama mengikuti aturan yang sama dengan akun lainnya.

Setiap kiriman bernilai 10 poin. Peran Penulis muncul sejak kiriman pertama dan terpisah dari peran pengelola. Menarik kisah menutup tautan pembaca sampai pengelola memulihkannya. Menghapus kisah mengosongkan judul, isi, topik, dan ringkasan secara permanen. Catatan kiriman tetap ada untuk menghitung poin dan mencegah pengiriman ulang dengan ID yang sama.

## Batas mingguan dan ringkasan

Setiap akun dapat mengirim satu kisah per 168 jam sejak kiriman terakhir berhasil. PostgreSQL memperbarui `next_submission_at` dan menyimpan kiriman dalam satu pernyataan. Penarikan dan penghapusan tidak mengubah jadwal. Editor dan profil menampilkan waktu berikutnya dalam WIB. API mengembalikan HTTP 429, `Retry-After`, dan `nextSubmissionAt` jika penulis perlu menunggu.

Saat penulis mengonfirmasi kiriman yang memenuhi syarat, server mengirim teks judul dan paragraf ke [Gemini Interactions API](https://ai.google.dev/gemini-api/docs/interactions) dengan `store: false`. Server memeriksa [JSON terstruktur](https://ai.google.dev/gemini-api/docs/structured-output) untuk satu topik dari daftar di [gemini.ts](src/lib/server/gemini.ts) serta satu ringkasan maksimal 200 karakter. Jika permintaan gagal atau hasilnya tidak valid, server mengembalikan HTTP 503. Penulis dapat mencoba lagi dengan draf yang sama. Waktu tunggu tujuh hari baru dimulai saat penyimpanan berhasil. Kisah lama tetap terbaca tanpa dikirim ulang ke Gemini.

## Penyimpanan dan produksi

Jalankan `npm run build` lalu `npm start` pada server Node. Gunakan HTTPS untuk situs publik. Atur variabel di lingkungan server atau di `.env` yang dikecualikan dari Git. Hindari awalan `PUBLIC_` untuk semua rahasia.

| Variabel | Kegunaan |
| --- | --- |
| `NOVELLED_KEY` | 64 digit heksadesimal dari 32 bita acak. Cadangkan terpisah dari PostgreSQL. Kehilangan kunci membuat kisah lama tidak terbaca. |
| `NOVELLED_ORIGIN` | Alamat asal situs publik lengkap, misalnya `https://contoh.id`, tanpa garis miring di akhir. Atur saat memakai domain sendiri atau proksi. Secara lokal aplikasi mengikuti alamat asal Astro di localhost. |
| `DATABASE_URL` | URL PostgreSQL Prisma. Aplikasi memverifikasi sertifikat TLS dan memakai hingga lima koneksi per proses. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Kredensial aplikasi web Google untuk alur kode otorisasi dengan PKCE. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Kunci server Gemini dan nama model `gemini-helium`. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Alamat HTTPS dan token REST Upstash Redis. Gunakan URL biasa tanpa pemformatan Markdown. |

PostgreSQL menyimpan judul, jumlah kata, topik, dan ringkasan dalam kolom `summary`. Paragraf tersimpan dalam `payload`. Kedua kolom dienkripsi dengan AES-256-GCM. Setiap kolom memakai IV acak dan terikat ke ID kiriman dan penulis. Profil dan moderasi mengambil isi melalui JSON saat pengguna membuka judul. Halaman publik merender isi di server selama kisah masih terbit.

Redis menyimpan data sekali pakai untuk login selama sepuluh menit dan sesi masuk hingga tujuh hari. Server memeriksa peran melalui PostgreSQL. Draf tab memakai `sessionStorage` tanpa enkripsi database. Database SQLite lama tidak dibaca dan tidak dihapus.

## Pemeriksaan

`npm run check` memeriksa tipe Astro. `npm test` membangun aplikasi lalu menguji API dan browser dengan PGlite, kunci sementara, serta simulasi login Google, Gemini, dan Redis. Pengujian browser memakai Chrome lokal melalui Playwright. Atur `BROWSER_CHANNEL=msedge` untuk memakai Edge.

Lihat [laporan pengujian](QA.md) untuk cakupan alur, tampilan, dan hak akses.
