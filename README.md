# ASETLAB — Manajemen Aset Internal Lab

Sistem manajemen aset laboratorium (komputer & peralatan lab) yang bisa digunakan di institusi sekolah atau pendidikan lainnya

- **Frontend**: HTML-CSS-JavaScript
- **Backend** : Node.js + Express
- **Database**: PostgreSQL

---

## 1. Yang perlu disiapkan

- **Node.js versi 18 ke atas**
- **PostgreSQL Server** (versi 12 ke atas)

  Database `asetlab` sebaiknya dibuat manual oleh administrator. Aplikasi **tidak** memerlukan role superuser; gunakan role aplikasi dengan hak minimum (lihat `DEPLOYMENT.md`).

---

> Untuk memindahkan project ke PC lab dan mengaktifkan akses publik, ikuti panduan lengkap di [MIGRASI-PUBLIK.md](MIGRASI-PUBLIK.md).

## 2. Langkah instalasi & menjalankan (dari nol)

```bash
# 1) Masuk ke folder proyek
cd asetlab

# 2) Salin contoh konfigurasi, lalu sesuaikan
cp .env.example .env
```

Buka file `.env` dengan text editor, lalu sesuaikan. Gunakan role aplikasi khusus, **jangan** `postgres`:

```
HOST=127.0.0.1
PORT=3000
NODE_ENV=production
JWT_SECRET=<openssl rand -hex 64>
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USER=asetlab_app
DB_PASSWORD=<password role aplikasi>
DB_NAME=asetlab
SEED_DEMO=false
```

Lanjutkan:

```bash
# 3) Instal dependency backend
npm install

# 4) Jalankan servernya
npm start
```

Kalau berhasil, akan muncul tulisan seperti ini:

```
[db] Koneksi PostgreSQL siap (database: asetlab).
===================================================
 Website berjalan di http://127.0.0.1:3000
===================================================
```

Buka browser ke **http://127.0.0.1:3000**. Akun dibuat oleh admin melalui menu
Manajemen Pengguna (setelah login pertama). Untuk pengembangan, `SEED_DEMO=true`
akan membuat akun contoh dengan password default — **wajib diganti sebelum publikasi**.

Kalau muncul pesan **"GAGAL TERHUBUNG KE DATABASE POSTGRESQL"**, itu tandanya PostgreSQL belum menyala atau pengaturan di `.env` belum sesuai — baca pesan errornya, biasanya sudah cukup jelas penyebabnya.

---

## 3. Fitur utama versi ini

- **Login multi-role**
- **Data Aset** — kode aset otomatis per kategori, lokasi wajib dipilih dari daftar.
- **Peminjaman** — tab History Peminjaman; history berstatus **Dikembalikan** otomatis dihapus setelah 2 minggu.
- **Pengembalian**
- **Dashboard admin** — ringkasan jenis aset dan satu kartu jumlah aset untuk setiap lokasi; tambah lokasi akan otomatis menambah kartu baru.
- **Tema gelap/terang** (default terang) dan layout responsif untuk ponsel.

### Format kode aset

Kode aset dibuat otomatis oleh server saat aset baru ditambahkan:

```
<KATEGORI>.<URUTAN>
```

Contoh: `P1.1`, `P1.2`, `P2.1`, `SPL.1`. Urutan dihitung dari kode dengan prefix
kategori yang sama, sehingga aset P1 berikutnya tidak bertabrakan dengan kategori lain.
Kode tidak diubah saat aset diedit, kecuali kategorinya diganti; dalam kasus itu server
membuat kode baru sesuai kategori yang dipilih.

Lokasi aset dikelola lewat tombol **Tambah Lokasi** di card **Jenis Aset** pada dashboard.
Form aset hanya menampilkan lokasi yang sudah terdaftar.

### Format kode unik peminjaman

```
<LOKASI><PEMINJAM><KATEGORI>.<ASSET_ID>.<DDMMYY>
```

Contoh: `NSCmhsP1.3.181126`

Kategori aset disimpan langsung di kolom `assets.kategori` sebagai kode
`P1`/`P2`/`P3`/`BU`/`SPL`. Satu baris `assets` mewakili satu jenis barang dan memiliki
`assets.id` unik.

- `NSC` — lokasi **Lab NetSec** (`NetSec`/jaringan → `NSC`, `IoT` → `IOT`, `Komputer` → `KOM`, `Elektronika` → `ELE`, `Biologi` → `BIO`, `Gudang` → `GUD`, lokasi lain → 3 huruf awal).
- `mhs` — kategori peminjam **Mahasiswa** (`dsn` Dosen, `tdk` Tendik, `usr` Umum).
- `P1` — kategori aset **Peralatan 1** (`P2`/`P3`, `BU` Bahan Umum, `SPL` Sarana Penunjang Lab, `X` lainnya).
- `3` — **`assets.id`** barang yang dipinjam, unik untuk setiap barang.
- `181126` — tanggal pinjam **18-11-2026** (dd-mm-yy).

Jika aset dan tanggal yang sama sudah punya kode, pinjaman berikutnya mendapat akhiran
`-2`, `-3`, dst. Barang tidak terdaftar memakai kategori `X` dan ID `0`; lokasi yang
tidak dikenali memakai `LAI`. Kode pinjaman lama (`PJM-*`, `NetSec-*`, `IoT-*`) tetap
dipertahankan. Kode unik hanya ditampilkan untuk peminjaman **satu barang**; peminjaman
dua barang atau lebih tidak menampilkan kode unik di antarmuka.

---

## 4. Struktur proyek

```
asetlab/
├── package.json
├── .env.example-----------------contoh konfigurasi koneksi PostgreSQL
├── scripts/
│   └── migrate-mysql-to-pg.js---migrasi data dari MySQL lama (opsional)
├── server/
│   ├── index.js-----------------titik masuk server Express
│   ├── db.js--------------------koneksi, migrasi, dan seed PostgreSQL
│   ├── lib/categories.js--------pemetaan kode & nama kategori aset
│   ├── middleware/auth.js
│   └── routes/
│       ├── auth.js, users.js, assets.js, locations.js, loans.js, dashboard.js
└── public/----------------------seluruh kode FRONTEND
    ├── index.html
    ├── css/style.css
    └── js/
```

---

## 5. Backup & pemindahan data


Cara termudah (memakai role aplikasi dari `.env`, tanpa sudo):

```bash
bash scripts/backup-db.sh
```

Atau sebagai administrator PostgreSQL (setelah `pg_hba` memakai `scram`/`peer`):

```bash
sudo -u postgres pg_dump -Fc asetlab > backup-asetlab.dump
```

Untuk memulihkan di komputer lain:

```bash
sudo -u postgres createdb asetlab
sudo -u postgres pg_restore -d asetlab backup-asetlab.dump
```

### Migrasi data dari versi MySQL lama

Isi `MYSQL_*` di `.env` dengan kredensial database MySQL lama, lalu jalankan:

```bash
npm install
npm run migrate:mysql
```

Script akan membuat schema PostgreSQL, mengosongkan tabel tujuan, menyalin data
(`users`, `assets`, `loans`, `loan_items`), lalu menyelaraskan sequence id.
**Jalankan saat database PostgreSQL tujuan masih kosong / boleh ditimpa.**

---

## 6. Menjalankan & menghentikan Cloudflare Tunnel

Akses publik memakai **Cloudflare Quick Tunnel**. Backend tetap berjalan lokal di
`127.0.0.1:3000`; PostgreSQL tidak diekspos ke internet.

### 6.1 Menjalankan

Jalankan backend terlebih dahulu, lalu tunnel:

```bash
systemctl --user start asetlab.service
systemctl --user start asetlab-tunnel.service
```

Cek status:

```bash
systemctl --user is-active asetlab.service asetlab-tunnel.service
```

Ambil URL HTTPS publik (URL **berubah** setiap tunnel restart):

```bash
journalctl --user -u asetlab-tunnel.service --no-pager \
  | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
```

Uji dari laptop:

```bash
curl -I http://127.0.0.1:3000/
```

### 6.2 Menghentikan

Hentikan akses publik saja (backend tetap jalan):

```bash
systemctl --user stop asetlab-tunnel.service
```

Hentikan publik + backend:

```bash
systemctl --user stop asetlab-tunnel.service asetlab.service
```

Verifikasi:

```bash
systemctl --user is-active asetlab-tunnel.service asetlab.service
# harus: inactive / inactive
curl -sS http://127.0.0.1:3000/ || echo "backend mati"
```

URL publik lama langsung mati setelah tunnel dihentikan. PostgreSQL tidak perlu dihentikan.

### 6.3 Menjalankan manual (tanpa systemd)

```bash
~/.local/bin/cloudflared tunnel --url http://127.0.0.1:3000 --no-autoupdate
```

Tekan `Ctrl+C` untuk menghentikan. URL muncul di output terminal.

### 6.4 Autostart setelah reboot

Saat ini kedua service sudah `enabled` dan `Linger=yes`, jadi otomatis berjalan setelah
laptop menyala. Untuk mematikan autostart:

```bash
systemctl --user disable asetlab-tunnel.service asetlab.service
loginctl disable-linger carisz   # opsional: matikan semua user service saat boot
```

Mengaktifkan kembali:

```bash
systemctl --user enable asetlab-tunnel.service asetlab.service
loginctl enable-linger carisz
```

### 6.5 Catatan

- Quick Tunnel memakai URL **sementara**; setiap restart menghasilkan URL baru.
- URL stabil memerlukan **named tunnel + domain** (belum dikonfigurasi).
- Jangan bagikan URL sebelum password akun demo diganti.
- Jika hostname baru belum resolve: `resolvectl flush-caches`.
- Panduan lengkap: `DEPLOYMENT.md`.

---

## 7. Troubleshooting

**"GAGAL TERHUBUNG KE DATABASE POSTGRESQL" / ECONNREFUSED**
Pastikan PostgreSQL menyala.
Di linux `sudo service postgresql start` (atau `sudo systemctl start postgresql`).
Di windows cek service PostgreSQL di Services / pgAdmin.

kemudian jalankan lagi `npm start`

**Access denied for user... / password authentication failed**
Username/password di `.env` tidak sesuai dengan PostgreSQL mu. Cek ulang `DB_USER` dan `DB_PASSWORD`.

**database "asetlab" does not exist / permission denied to create database**
User PostgreSQL di `.env` belum punya izin `CREATEDB`. Buat database manual:
`createdb -U postgres asetlab`, atau beri izin ke user tersebut.

**Port 3000 sudah dipakai aplikasi lain**
Ubah `PORT=3000` di `.env` menjadi port lain, misalnya `PORT=4000`.

**Mau mulai dari data bersih**
Hapus database-nya lewat PostgreSQL (`DROP DATABASE asetlab;`), lalu jalankan `npm start` lagi

**Upload foto aset gagal / gambar tidak muncul**
Ukuran gambar terlalu besar coba pakai file gambar dengan ukuran lebih kecil
(di bawah 5MB) dan format umum seperti JPG/PNG.

---

## 8. Yang perlu diperhatikan

- **Ganti semua password akun** lewat menu Manajemen Pengguna sebelum publikasi.
- **Buat file `.env`** dengan `JWT_SECRET` acak (minimal 32 karakter, disarankan 64 byte hex).
- **Jangan** memakai role PostgreSQL superuser untuk aplikasi.
- Panduan lengkap keamanan, backup, systemd, dan Cloudflare Tunnel: lihat `DEPLOYMENT.md`.

## 9. Lisensi

Proyek ini menggunakan [MIT License](LICENSE) — bebas dipakai, dimodifikasi, dan didistribusikan ulang.
