# AsetLab — Deployment & Operations

> Untuk migrasi ke PC lab, systemd system-level, backup harian, dan publikasi HTTPS via Cloudflare Tunnel/Nginx, lihat [MIGRASI-PUBLIK.md](MIGRASI-PUBLIK.md). Dokumen ini berisi catatan deployment awal di laptop pengembangan.

Dokumen ini menjelaskan cara menjalankan AsetLab di laptop sebagai host backend + database,
mengamankan PostgreSQL, dan mempublikasikannya via Cloudflare Quick Tunnel.

> Jangan pernah menempelkan isi `.env`, password, atau `JWT_SECRET` ke dokumen/issue/chat.

## 1. Arsitektur

```
Browser / HP
   │ HTTPS
   ▼
Cloudflare Quick Tunnel (cloudflared di laptop)
   │ http://127.0.0.1:3000
   ▼
Node.js + Express (systemd user: asetlab.service)
   │ TCP 127.0.0.1:5432 (scram-sha-256)
   ▼
PostgreSQL 18 (hanya listen localhost)
```

- Backend dan database tetap di laptop.
- Port 3000 hanya bind ke `127.0.0.1`.
- Port 5432 hanya bind ke `127.0.0.1` dan `::1`.
- Tidak ada port router yang perlu dibuka.

## 2. Prasyarat

- CachyOS/Arch Linux, Node.js >= 18 (teruji Node 26), npm.
- PostgreSQL 18 aktif.
- `cloudflared` (terpasang di `~/.local/bin/cloudflared`).
- `python3` untuk script hardening `pg_hba.conf`.
- Akun OS `carisz` dengan akses `sudo` (hanya untuk perubahan PostgreSQL).

## 3. Database PostgreSQL

### 3.1 Role aplikasi least-privilege

Role aplikasi **bukan** superuser dan tidak punya `CREATEDB`/`CREATEROLE`.
Contoh pembuatan (jalankan sebagai admin PostgreSQL):

```bash
sudo -u postgres psql
```

```sql
CREATE ROLE asetlab_app LOGIN PASSWORD '<password-kuat>';
ALTER DATABASE asetlab OWNER TO asetlab_app;

ALTER TABLE public.users       OWNER TO asetlab_app;
ALTER TABLE public.assets      OWNER TO asetlab_app;
ALTER TABLE public.loans       OWNER TO asetlab_app;
ALTER TABLE public.loan_items  OWNER TO asetlab_app;
ALTER SEQUENCE public.users_id_seq       OWNER TO asetlab_app;
ALTER SEQUENCE public.assets_id_seq      OWNER TO asetlab_app;
ALTER SEQUENCE public.loans_id_seq       OWNER TO asetlab_app;
ALTER SEQUENCE public.loan_items_id_seq  OWNER TO asetlab_app;
ALTER FUNCTION public.set_updated_at()   OWNER TO asetlab_app;

REVOKE ALL ON DATABASE asetlab FROM PUBLIC;
GRANT CONNECT ON DATABASE asetlab TO asetlab_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO asetlab_app;
```

Role ini adalah owner objek sehingga migrasi skema otomatis (`CREATE TABLE IF NOT EXISTS`,
trigger, function) tetap berjalan tanpa hak superuser.

### 3.2 Wajib: ubah autentikasi `trust` → `scram-sha-256`

Script sudah disiapkan: `scripts/harden-postgres-auth.sh`.

```bash
cd /home/carisz/project/asetlab
sudo bash scripts/harden-postgres-auth.sh
```

Script akan:
1. Backup `pg_hba.conf` ke `pg_hba.conf.bak-<timestamp>`.
2. Menambahkan `local all postgres peer` (admin lokal via `sudo -u postgres psql`).
3. Mengubah semua aturan `trust` menjadi `scram-sha-256`.
4. Reload PostgreSQL dan menampilkan aturan aktif.

Verifikasi:

```bash
sudo -u postgres psql -Atc "select type,user_name,address,auth_method from pg_hba_file_rules order by rule_number;"
```

Rollback (jika perlu):

```bash
sudo cp -a /var/lib/postgres/data/pg_hba.conf.bak-<timestamp> /var/lib/postgres/data/pg_hba.conf
sudo systemctl reload postgresql
```

Setelah perubahan:
- Admin: `sudo -u postgres psql` (peer).
- Aplikasi: role `asetlab_app` + password dari `.env` (scram).
- Backup admin: `sudo -u postgres pg_dump -Fc asetlab > /tmp/asetlab.dump`.

### 3.3 Skema kategori aset & kode peminjaman

Saat aplikasi versi baru pertama kali dijalankan, migrasi otomatis akan:

1. Menyimpan kategori langsung di `assets.kategori` sebagai kode `P1`/`P2`/`P3`/`BU`/`SPL`.
2. Mengubah data lama `Peralatan 1` → `P1`, `Peralatan 2` → `P2`, `Peralatan 3` → `P3`,
   `Bahan Umum` → `BU`, `Sarana Penunjang Lab` → `SPL`.
3. Menghapus tabel `categories`, kolom `assets.kategori_id`, `assets.nomor_urut`,
   foreign key, dan unique index lama jika ada.
4. Menyelaraskan sequence `SERIAL` agar pembuatan aset baru tidak gagal setelah migrasi.
5. Membuat tabel `locations` dan mengisinya dari lokasi unik yang sudah dipakai aset.
6. Menyelaraskan kode aset lama menjadi `<KATEGORI>.<URUTAN>` (`P1.1`, `P2.1`, dst.)
   satu kali, ditandai di tabel `schema_migrations`.

Kode aset baru dibuat otomatis oleh server memakai urutan berikutnya pada kategori yang
sama. Form aset hanya menerima lokasi yang sudah terdaftar; tambah lokasi baru lewat card
**Jenis Aset** di dashboard.

Setiap barang memiliki `assets.id` unik. Kode peminjaman memakai ID tersebut, mis.
`NSCmhsP1.3.181126` (`3` = `assets.id`). Peminjaman yang berisi dua barang atau lebih
tetap disimpan, tetapi kode uniknya tidak ditampilkan di antarmuka.

Data saat ini: `esp32` id 11 kategori `P3`, `Tang Crimping RJ45` id 10 kategori `P3`,
`NVIDIA Geforce RTX 5090 32GB` id 12 kategori `P1`. Kode pinjaman lama tidak diubah.

**Backup dulu sebelum upgrade:**

```bash
bash scripts/backup-db.sh
```

Verifikasi setelah aplikasi restart:

```bash
sudo -u postgres psql -d asetlab -c \
"select id, kategori, kode, nama from assets order by kategori, id;"
```

## 4. Konfigurasi environment

Salin contoh lalu isi:

```bash
cp .env.example .env
chmod 600 .env
```

Nilai penting:

| Key | Nilai |
|-----|-------|
| `HOST` | `127.0.0.1` |
| `PORT` | `3000` |
| `NODE_ENV` | `production` |
| `JWT_SECRET` | `openssl rand -hex 64` (minimal 32 karakter) |
| `DB_HOST` | `127.0.0.1` |
| `DB_PORT` | `5432` |
| `DB_USER` | `asetlab_app` (bukan `postgres`) |
| `DB_PASSWORD` | password role aplikasi |
| `DB_NAME` | `asetlab` |
| `SEED_DEMO` | `false` |
| `CORS_ORIGINS` | kosong (same-origin) |

`JWT_SECRET` yang diubah akan membatalkan semua sesi login lama.

## 5. Menjalankan aplikasi (systemd user)

Unit terpasang di `~/.config/systemd/user/asetlab.service`:

```ini
[Unit]
Description=AsetLab backend (Express + PostgreSQL)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=/home/carisz/project/asetlab
EnvironmentFile=/home/carisz/project/asetlab/.env
ExecStart=/usr/bin/node server/index.js
Restart=on-failure
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=15
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=read-only
LimitNOFILE=4096

[Install]
WantedBy=default.target
```

Perintah:

```bash
systemctl --user status asetlab.service
systemctl --user restart asetlab.service
systemctl --user stop asetlab.service
journalctl --user -u asetlab.service -f
```

Agar tetap berjalan setelah reboot tanpa login:

```bash
loginctl enable-linger carisz
```

(Status saat ini: `Linger=yes`, service `enabled`.)

## 6. Cloudflare Quick Tunnel

Unit terpasang di `~/.config/systemd/user/asetlab-tunnel.service`:

```ini
[Unit]
Description=AsetLab Cloudflare Quick Tunnel
After=network-online.target asetlab.service
Wants=network-online.target asetlab.service

[Service]
Type=simple
ExecStart=/home/carisz/.local/bin/cloudflared tunnel --url http://127.0.0.1:3000 --no-autoupdate
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
```

Perintah:

```bash
systemctl --user status asetlab-tunnel.service
systemctl --user restart asetlab-tunnel.service
journalctl --user -u asetlab-tunnel.service -f
```

Mendapatkan URL publik saat ini:

```bash
journalctl --user -u asetlab-tunnel.service --no-pager \
  | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
```

Catatan:
- Quick Tunnel memakai URL **sementara**. Setiap restart tunnel menghasilkan URL baru.
- URL lama akan mati setelah tunnel berhenti.
- Untuk URL stabil perlu **named tunnel + domain** (belum dikonfigurasi, butuh persetujuan).
- Jika hostname baru belum resolve di laptop: `resolvectl flush-caches`.

## 7. Memperbarui aplikasi

```bash
cd /home/carisz/project/asetlab
bash scripts/backup-db.sh
systemctl --user stop asetlab.service
git pull            # atau salin file baru
npm ci              # produksi; gunakan npm install jika perlu
npm audit --omit=dev
systemctl --user start asetlab.service
curl -fsS http://127.0.0.1:3000/ >/dev/null && echo OK
```

## 8. Backup & restore database

### Backup (role aplikasi)

```bash
cd /home/carisz/project/asetlab
bash scripts/backup-db.sh
```

Hasil: `backups/asetlab-<timestamp>.dump` + `.sha256`, mode 600.

### Restore (HATI-HATI — menimpa data)

Restore sebaiknya ke database uji dulu:

```bash
sudo -u postgres createdb asetlab_restore_test
sudo -u postgres pg_restore -d asetlab_restore_test backups/asetlab-<timestamp>.dump
sudo -u postgres psql -d asetlab_restore_test -c "select count(*) from users;"
sudo -u postgres dropdb asetlab_restore_test
```

Restore ke database produksi (buat backup dulu, hentikan aplikasi):

```bash
systemctl --user stop asetlab.service
sudo -u postgres pg_restore --clean --if-exists -d asetlab backups/asetlab-<timestamp>.dump
systemctl --user start asetlab.service
```

## 9. Troubleshooting

| Gejala | Pemeriksaan / solusi |
|--------|----------------------|
| App gagal start | `journalctl --user -u asetlab.service -n 100` |
| `JWT_SECRET wajib ...` | Isi `JWT_SECRET` >= 32 karakter di `.env`, restart service |
| DB auth gagal setelah hardening | Pastikan `DB_USER=asetlab_app` dan password benar; coba `bash scripts/backup-db.sh` |
| Admin DB | Gunakan `sudo -u postgres psql` (peer) |
| 502 dari URL publik | Pastikan `asetlab.service` aktif di `127.0.0.1:3000` |
| URL trycloudflare tidak resolve | Tunggu 1–2 menit, lalu `resolvectl flush-caches`; ambil URL terbaru dari journal |
| 429 saat login | Rate limit 10 percobaan gagal / 15 menit / IP+username; tunggu |
| CORS error | Frontend & API harus same-origin; isi `CORS_ORIGINS` hanya jika perlu |
| Data lama hilang setelah reset | Restore dari `backups/` |
| Port 3000 dipakai | Hentikan proses lain; jangan ubah bind ke `0.0.0.0` |

## 10. Checklist keamanan sebelum publikasi

- [ ] Ganti password **semua** akun demo (`admin`, `dosen1`, `tendik1`, `mhs1`, `kelasA`) via menu Manajemen Pengguna.
- [ ] Jalankan `sudo bash scripts/harden-postgres-auth.sh`; pastikan semua aturan `scram-sha-256` (kecuali `local all postgres peer`).
- [ ] Login aplikasi tetap berhasil setelah perubahan `pg_hba.conf`.
- [ ] `JWT_SECRET` acak >= 32 karakter (sudah dirotasi).
- [ ] `.env` mode `600`, tidak ter-commit.
- [ ] `npm audit --omit=dev` bersih.
- [ ] Backup database terbaru tersedia dan restore teruji.
- [ ] Port 3000/5432 hanya di localhost (`ss -ltnp`).
- [ ] URL publik HTTPS diuji dari jaringan berbeda.
- [ ] Tidak ada endpoint sensitif tanpa autentikasi; `/api/users` → 401 tanpa token.
- [ ] File `.env`, `server/`, `scripts/`, `backups/` → 404 di URL publik.
- [ ] Pantau log: `journalctl --user -u asetlab -f`.

## 11. Setelah laptop restart

Jika `Linger=yes` dan service `enabled`, keduanya otomatis berjalan:

```bash
systemctl --user is-active asetlab.service asetlab-tunnel.service
```

URL publik **berubah** setiap tunnel restart:

```bash
journalctl --user -u asetlab-tunnel.service --no-pager \
  | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
```

Jika tidak otomatis:

```bash
systemctl --user start asetlab.service asetlab-tunnel.service
```

## 12. Risiko residual yang diketahui

- Quick Tunnel: URL sementara, bukan SLA produksi; untuk jangka panjang gunakan named tunnel + domain.
- Sesi JWT disimpan di `sessionStorage`; logout hanya di sisi klien (tidak ada revoke token server-side).
- Akun demo masih memakai password default sampai diganti manual.
- `pg_hba.conf` masih `trust` sampai script hardening dijalankan.
- Backup belum dijadwalkan otomatis (jalankan `scripts/backup-db.sh` via cron/timer bila perlu).
