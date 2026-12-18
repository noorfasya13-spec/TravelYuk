# Travel Yuk

Sistem pemesanan tiket bus antarkota dan pengiriman paket, dibangun dari desain Figma "Desain Booking System".

- **Frontend:** React 18 + Vite + React Router (`src/`)
- **Backend:** Express 4 di Node.js 22 (`server/`), dijalankan sebagai Vercel Function (`api/index.js`)
- **Database:** MySQL 8 / MariaDB 10.4+ / TiDB (`db/schema.sql`)

## Fitur

**Pelanggan**

| Halaman | URL |
|---|---|
| Beranda: cari tiket (sekali jalan / pulang-pergi), cek tarif paket, lacak resi | `/` |
| Hasil pencarian: strip 7 hari, filter kelas/jam/fasilitas/harga, urutan | `/cari` |
| Pilih kursi (denah per kelas: 2–3, 2–2, 2–1, 1–1) | `/kursi/:id` |
| Data penumpang (validasi NIK 16 digit, nomor WA) | `/data-penumpang` |
| Pembayaran: VA, QRIS, e-wallet, minimarket, hitung mundur 60 menit | `/bayar/:kode` |
| E-tiket: QR per penumpang, unduh PDF, kirim ke WhatsApp, file kalender | `/tiket/:kode` |
| Cek pesanan: status, ubah jadwal gratis, batal + refund 85% | `/cek-pesanan` |
| Lacak paket | `/lacak-paket` |

**Admin** (`/admin`): Dashboard, Pemesanan (check-in, terima tunai, batal, ekspor CSV), Jadwal & Armada (tambah jadwal + cek bentrok armada, salin minggu lalu, status bengkel), Pengiriman Paket (terima paket, ubah status, peringatan terlambat, cetak manifest), Rute & Harga (harga per kelas, harga musiman, tarif paket, riwayat perubahan), Pelanggan (segmen, catatan petugas, ekspor).

### Aturan bisnis

- Pesanan belum bayar ditahan 60 menit, lalu batal otomatis dan kursinya dilepas.
- Kursi dikunci saat pesanan dibuat. Pemesanan bersamaan untuk kursi yang sama ditolak (transaksi + `SELECT … FOR UPDATE`).
- Ubah jadwal gratis sampai 12 jam sebelum berangkat (rute dan kelas sama).
- Batal paling lambat 24 jam sebelum berangkat mendapat refund 85% harga tiket.
- Biaya layanan Rp 5.000 per pesanan. Bayar di minimarket menambah Rp 2.500.
- Harga musiman (persen) dihitung saat pencarian dan dikunci saat pesanan dibuat.
- Jadwal harian dibuat otomatis dari pola (`schedule_templates`) saat tanggal itu pertama kali dibuka, jadi tidak perlu cron.
- Semua waktu memakai WIB.

### Pembayaran

Belum tersambung ke payment gateway. Dengan `DEMO_PAYMENTS=true`, halaman pembayaran menampilkan tombol **Simulasikan pembayaran berhasil (demo)** dan nomor VA dibuat dari nomor WA pemesan. Untuk produksi, sambungkan Midtrans atau Xendit di `server/routes/public.js` (endpoint `/bookings/:code/payment` dan webhook) lalu set `DEMO_PAYMENTS=false`.

## Menjalankan di komputer sendiri

Butuh Node.js 22 dan MySQL/MariaDB (XAMPP juga bisa).

```powershell
npm install
Copy-Item .env.example .env
```

Isi `.env` sesuai koneksi database Anda, lalu:

```powershell
npm run db:setup
```

```powershell
npm run dev
```

- Situs: http://localhost:5173
- API: http://localhost:3001/api/health
- Panel admin: http://localhost:5173/admin. Email dan kata sandi akun uji ada di `SEED_ADMIN_EMAIL` dan `SEED_ADMIN_PASSWORD` di `.env`.

Perintah lain:

| Perintah | Fungsi |
|---|---|
| `npm run db:setup -- --reset` | Hapus semua tabel Travel Yuk, buat ulang, isi data contoh |
| `npm run smoke` | Uji 45 skenario API terhadap server yang sedang jalan dan tandai yang lambat (> 1,5 detik). Membuat 1 pesanan, 1 jadwal, dan 1 paket uji |
| `npm run build` lalu `npm start` | Jalankan versi produksi di satu port (3001) |

## Deploy ke Vercel

Vercel tidak menyediakan MySQL, jadi siapkan database MySQL yang bisa diakses dari internet lebih dulu. Pilihan dengan paket gratis: **TiDB Cloud Serverless** (kompatibel MySQL), **Aiven for MySQL**, atau **Railway**.

1. **Buat database** dan catat connection string-nya, misalnya
   `mysql://user:pass@gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/travel_yuk`.
2. **Isi skema dan data contoh dari komputer Anda.** Di `.env`, isi `DATABASE_URL` dengan connection string tadi dan `DB_SSL=true` (wajib untuk TiDB/Aiven). Nama database di ujung URL (misalnya `/travel_yuk`) dibuat otomatis bila belum ada. Lalu:
   ```powershell
   npm run db:setup
   ```
3. **Push proyek ke GitHub**, lalu di vercel.com pilih **Add New → Project** dan impor repositorinya. Framework terdeteksi sebagai Vite; pengaturan build sudah ada di `vercel.json`.
4. **Isi Environment Variables** di Vercel (Settings → Environment Variables):

   | Nama | Nilai |
   |---|---|
   | `DATABASE_URL` | connection string database |
   | `DB_SSL` | `true` |
   | `JWT_SECRET` | string acak panjang, misalnya hasil `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `DEMO_PAYMENTS` | `true` untuk presentasi, `false` bila sudah pakai gateway |

5. **Deploy.** Setelah selesai, buka `https://<proyek>.vercel.app/api/health`. Hasilnya harus `{"ok":true,"db":"connected"}`.
6. (Opsional) Uji semua endpoint dari komputer Anda:
   ```powershell
   $env:SMOKE_URL="https://<proyek>.vercel.app"; npm run smoke
   ```

**Region:** pilih region fungsi Vercel yang dekat dengan database (Settings → Functions → Region, misalnya `sin1` Singapura untuk database di `ap-southeast-1`). Jarak yang jauh membuat setiap request lambat.

**Koneksi:** pool MySQL disimpan di `globalThis` dan dibatasi 5 koneksi per instance (`DB_POOL_SIZE`). Untuk trafik tinggi, pakai database yang menyediakan connection pooler.

## Struktur

```
api/index.js            Vercel Function: mengekspor aplikasi Express
server/app.js           Aplikasi Express (dipakai Vercel dan server lokal)
server/dev.js           Server lokal (port 3001)
server/routes/          Endpoint publik dan admin
server/services/        Aturan jadwal, pemesanan, pembayaran, paket
shared/seats.js         Denah kursi + konstanta (dipakai server dan React)
db/schema.sql           Skema database
scripts/db-setup.js     Membuat tabel + data contoh
scripts/smoke-test.js   Uji endpoint
src/pages/              Halaman pelanggan
src/admin/              Panel admin
src/styles/             Token desain dari Figma + gaya halaman
public/images/          Foto hero dan foto paket
```

## Gambar

Foto hero dan foto paket ada di `public/images/hero.webp` dan `public/images/paket.webp`. Untuk menggantinya, timpa file dengan nama yang sama. Bila file hilang, halaman tetap jalan dengan latar gradasi gelap.

## Perbaikan terhadap desain

Beberapa ketidakcocokan di Figma diselaraskan di kode:

- Kode Pekanbaru dipakai `PKU` di semua tempat (hero sebelumnya `PBR`).
- Durasi Pekanbaru–Padang ±7 jam di semua tempat (peta sebelumnya ±8 jam).
- Harga jadwal selalu diambil dari Rute & Harga, jadi tidak ada lagi selisih seperti Medan Super Eksekutif Rp 330.000 vs Rp 625.000.
- Filter di hasil pencarian benar-benar menyaring daftar jadwal.
- Tombol "Ubah jadwal" dan "Batalkan" mengikuti aturan waktu dan nonaktif bila sudah lewat batas.
- Teks kecil berwarna merah memakai `#B92E24` agar kontrasnya memenuhi WCAG AA di atas latar krem.
- Tampilan disesuaikan untuk layar ponsel.
