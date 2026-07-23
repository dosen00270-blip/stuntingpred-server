# Panduan: Server Pusat StuntingPred (Gratis)

Arsitektur yang dipakai — **100% gratis, tanpa kartu kredit**:
- **Database**: [Supabase](https://supabase.com) (PostgreSQL gratis, 500MB, permanen)
- **Server API + Web App**: [Render](https://render.com) (Web Service gratis, 750 jam/bulan)

Kenapa dua layanan, bukan satu? Karena database gratis di Render sendiri
otomatis terhapus setelah 30-90 hari, sedangkan database gratis Supabase
**tidak pernah kedaluwarsa**. Jadi datanya kita taruh di Supabase, dan
program servernya (yang tidak menyimpan apa pun secara permanen) kita
jalankan di Render.

> ⚠️ Catatan penting soal "gratis":
> - Server di Render **tidur setelah 15 menit tanpa aktivitas** — permintaan
>   pertama setelah tidur akan lambat (±30-60 detik) sebelum server bangun lagi.
>   Ini normal, bukan error.
> - Database di Supabase **berhenti sementara (pause) jika tidak diakses 7 hari
>   berturut-turut**. Cukup buka dashboard Supabase sesekali, atau ikuti tips
>   "menjaga tetap aktif" di bagian bawah panduan ini.

---

## LANGKAH 1 — Buat database di Supabase

1. Buka https://supabase.com → **Start your project** → daftar (bisa pakai akun GitHub/Google, gratis, tanpa kartu kredit).
2. Klik **New Project**. Isi nama project (mis. `stuntingpred`), buat password database (simpan baik-baik, akan dipakai lagi), pilih region terdekat (mis. Singapore), lalu **Create new project**. Tunggu ±2 menit sampai project siap.
3. Di sidebar kiri, buka menu **SQL Editor** → **New query**.
4. Buka file **`schema.sql`** yang ada di paket ini, salin semua isinya, tempel ke SQL Editor, lalu klik **Run**. Ini akan membuat 4 tabel: `users`, `toddlers`, `measurements`, `qualitative`.
5. Buka menu **Project Settings** (ikon gerigi) → **Database** → bagian **Connection string** → pilih tab **URI**. Salin string yang terlihat seperti:
   ```
   postgresql://postgres:[YOUR-PASSWORD]@db.xxxxxxxxxxxx.supabase.co:5432/postgres
   ```
   Ganti `[YOUR-PASSWORD]` dengan password project yang dibuat di langkah 2. **Simpan string ini**, akan dipakai di Langkah 2.

---

## LANGKAH 2 — Deploy server ke Render

### Cara termudah: lewat GitHub
1. Buat akun gratis di https://github.com kalau belum punya.
2. Buat repository baru (mis. `stuntingpred-server`), lalu upload **semua isi folder `backend/`** dari paket ini ke repo tersebut (bisa lewat web GitHub: "Add file" → "Upload files", tarik semua file kecuali folder `node_modules` kalau ada).
3. Buka https://render.com → daftar gratis (tanpa kartu kredit) → **New** → **Web Service**.
4. Hubungkan akun GitHub Anda, pilih repo `stuntingpred-server` yang baru dibuat.
5. Isi pengaturan:
   - **Name**: bebas, mis. `stuntingpred-server`
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: **Free**
6. Sebelum klik deploy, buka bagian **Environment Variables**, tambahkan:
   - `DATABASE_URL` = (connection string dari Supabase di Langkah 1)
   - `JWT_SECRET` = bebas, ketik string acak apa saja (mis. `rahasia-stunting-2026-xyz`)
7. Klik **Create Web Service**. Tunggu proses build & deploy (~2-5 menit).
8. Setelah selesai, Render akan memberi alamat seperti:
   ```
   https://stuntingpred-server.onrender.com
   ```
   Buka alamat itu di browser — jika muncul halaman login StuntingPred, server sudah aktif! Ini juga **versi Web** aplikasinya, bisa langsung dipakai di laptop/komputer tanpa install apa pun.

---

## LANGKAH 3 — Sambungkan APK ke server pusat

Gunakan file **`StuntingPred-v1.2.1-SERVER.apk`** (bukan yang versi offline).

1. Install APK di HP (izinkan instalasi dari sumber tidak dikenal saat diminta).
2. Buka aplikasi. Di halaman login, di bagian bawah ada tombol **"⚙️ Atur alamat server"**.
3. Ketuk tombol itu, masukkan alamat Render dari Langkah 2, misalnya:
   ```
   https://stuntingpred-server.onrender.com
   ```
   (tanpa garis miring di akhir), lalu tekan OK.
4. Aplikasi akan reload dan mencoba konek. Kalau berhasil, status di bawah logo akan berubah jadi hijau.
5. Login pakai akun demo (lihat di bawah), lalu bisa langsung dipakai. Semua HP yang diarahkan ke alamat server yang sama akan **berbagi data yang sama** secara real-time.

Alamat server ini tersimpan di HP masing-masing — jadi cukup dilakukan sekali per HP, tidak perlu diulang tiap buka aplikasi.

---

## Akun demo (dibuat otomatis saat server pertama kali jalan)

| Peran     | NIK / Username        | Password      |
|-----------|------------------------|---------------|
| Admin     | superadmin              | admin123      |
| Kader     | kader001                 | kader123      |
| Peneliti  | 1901234567890001         | peneliti123   |

**Segera ganti password ini** lewat menu Profil setelah login pertama kali, terutama kalau server bisa diakses publik.

---

## Tips menjaga server & database tetap "bangun"

Karena keduanya gratis, ada mekanisme tidur otomatis saat tidak dipakai.
Cara mengatasinya (opsional, gratis juga):

1. Daftar di https://cron-job.org atau https://uptimerobot.com (gratis).
2. Buat monitor/cron job yang mengakses `https://ALAMAT-RENDER-ANDA.onrender.com/api/ping` setiap 10-14 menit.
3. Ini membuat server Render tidak sempat tidur, dan karena server sesekali
   mengakses database, Supabase juga tetap dianggap aktif.

Kalau ini terasa merepotkan, tidak masalah dibiarkan tidur — aplikasi tetap
akan berfungsi normal, hanya permintaan pertama setelah lama tidak dipakai
akan terasa lebih lambat beberapa detik.

---

## Apa isi paket ini?
- `server.js` — kode server (Node.js/Express + PostgreSQL), berisi semua endpoint API.
- `schema.sql` — struktur tabel database untuk dijalankan di Supabase.
- `public/index.html` — aplikasi web (front-end) yang otomatis disajikan oleh server yang sama.
- `render.yaml` — konfigurasi otomatis untuk Render (opsional, mempermudah deploy).
- `.env.example` — contoh variabel lingkungan untuk menjalankan server di komputer sendiri (opsional, untuk uji coba lokal).
