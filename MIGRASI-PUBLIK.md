# Migrasi AsetLab ke PC Lab dan Publikasi

Panduan ini untuk **PC lab berbasis Linux (disarankan Ubuntu Server 22.04/24.04)**.
Semua perintah dijalankan sebagai user admin yang punya `sudo`, kecuali disebutkan lain.

> Jangan pernah mengirim `.env`, password database, atau `JWT_SECRET` lewat chat/email.
> Jangan membuka port `3000` atau `5432` ke publik. Aplikasi tetap bind ke `127.0.0.1`;
> akses publik lewat Cloudflare Tunnel atau Nginx HTTPS.

## 0. Arsitektur yang disarankan

```
Internet (HTTPS)
   |
   |-- Opsi A: Cloudflare Named Tunnel (tanpa buka port/router) --+
   |-- Opsi B: Nginx + domain + HTTPS (butuh IP publik) ---------+
   v
127.0.0.1:3000  Node.js/Express (systemd system, user: asetlab)
   |
   v
127.0.0.1:5432  PostgreSQL (hanya localhost)
```

Gunakan **salah satu** Opsi A atau Opsi B. Jangan keduanya untuk domain yang sama.

---

## 1. Di PC lama sebelum pindah

Pastikan semua perubahan project sudah ada di working tree. Project ini memiliki perubahan
yang belum tentu sudah di-commit, jadi **jangan mengandalkan `git clone` saja**.

### 1.1 Siapkan akses dan data

1. Buka aplikasi dan login sebagai admin.
2. Ganti password **semua akun demo** (`admin`, `dosen1`, `tendik1`, `mhs1`, `kelasA`)
   atau hapus akun demo yang tidak dipakai.
3. Saat benar-benar siap pindah, hentikan aplikasi dan tunnel lama agar tidak ada data
   baru yang masuk setelah backup:

```bash
cd /home/carisz/project/asetlab
systemctl --user stop asetlab-tunnel asetlab.service
```

4. Buat paket transfer:

```bash
bash scripts/make-transfer-bundle.sh
```

Hasilnya ada di `/home/carisz/project/asetlab-deploy/`:

| File | Isi |
|------|-----|
| `asetlab-code-*.tar.gz` | Kode project, **tanpa** `.env`, `node_modules`, `.git`, `backups` |
| `asetlab-db-*.dump` | Backup database format custom PostgreSQL |
| `asetlab-db-*.sql` | Backup SQL fallback untuk PostgreSQL yang lebih lama |
| `MIGRASI-PUBLIK.md` | Panduan ini |
| `*.sha256` | Checksum file |

5. Salin folder `asetlab-deploy` ke PC lab menggunakan flashdisk/SCP yang aman.
6. **Jangan membawa `.env` lama.** Di PC lab akan dibuat `.env` baru dengan password
   database dan `JWT_SECRET` baru.

File `.dump` dan `.sql` berisi data pengguna. Jangan dibagikan ke publik.

---

## 2. Siapkan PC lab

### 2.1 BIOS dan listrik

- Aktifkan opsi BIOS **Restore on AC Power Loss = Power On**.
- Gunakan UPS bila tersedia.
- Jangan biarkan PC sleep/hibernate; langkah OS ada di bagian 6.

### 2.2 Install sistem dan dependency

Contoh untuk Ubuntu Server 22.04/24.04:

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y curl ca-certificates gnupg lsb-release python3 ufw
```

#### Node.js 22 LTS

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

Node.js minimal versi 18; disarankan 22 LTS.

#### PostgreSQL 18

Backup dibuat dari PostgreSQL 18. Disarankan memasang PostgreSQL 18 agar restore `.dump`
langsung kompatibel:

```bash
sudo install -d /usr/share/postgresql-common/pgdg
sudo curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
  https://www.postgresql.org/media/keys/ACCC4CF8.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
  | sudo tee /etc/apt/sources.list.d/pgdg.list
sudo apt update
sudo apt install -y postgresql-18 postgresql-client-18
psql --version
```

Jika PC lab memakai distro lain, pastikan versi PostgreSQL minimal sama dengan sumber (18).
Jika terpaksa memakai PostgreSQL 16/17, gunakan file `asetlab-db-*.sql` pada langkah restore.

### 2.3 Waktu dan user aplikasi

```bash
sudo timedatectl set-timezone Asia/Jakarta
sudo timedatectl set-ntp true
sudo useradd --system --create-home --home-dir /opt/asetlab --shell /usr/sbin/nologin asetlab
```

---

## 3. Salin project dan restore database

Asumsikan folder transfer sudah disalin ke `/tmp/asetlab-deploy` di PC lab.

### 3.1 Cek checksum dan ekstrak kode

```bash
cd /tmp/asetlab-deploy
sha256sum -c *.sha256
```

Pastikan semua status **OK**.

```bash
sudo tar -xzf asetlab-code-*.tar.gz -C /opt/asetlab --strip-components=1
sudo chown -R asetlab:asetlab /opt/asetlab
```

### 3.2 Siapkan database dan role aplikasi

Generate password database yang kuat:

```bash
openssl rand -hex 24
```

Simpan hasilnya; nilai ini akan dipakai di `.env` sebagai `DB_PASSWORD`.

```bash
sudo systemctl enable --now postgresql
sudo -u postgres psql
```

Di prompt PostgreSQL, jalankan (ganti `<PASSWORD_DB_KUAT>`):

```sql
CREATE ROLE asetlab_app LOGIN PASSWORD '<PASSWORD_DB_KUAT>';
CREATE DATABASE asetlab OWNER asetlab_app;
\q
```

### 3.3 Restore data

Salin dump ke lokasi sementara yang aman:

```bash
sudo cp /tmp/asetlab-deploy/asetlab-db-*.dump /tmp/asetlab.dump
sudo cp /tmp/asetlab-deploy/asetlab-db-*.sql /tmp/asetlab.sql
sudo chown root:root /tmp/asetlab.dump /tmp/asetlab.sql
sudo chmod 600 /tmp/asetlab.dump /tmp/asetlab.sql
```

**Cara utama (PostgreSQL 18):**

```bash
sudo -u postgres pg_restore --clean --if-exists -d asetlab /tmp/asetlab.dump
```

**Fallback jika memakai PostgreSQL 16/17:**

```bash
psql -h 127.0.0.1 -U asetlab_app -d asetlab -W -f /tmp/asetlab.sql
```

Lalu selaraskan hak akses:

```bash
sudo -u postgres psql -d asetlab <<'SQL'
ALTER DATABASE asetlab OWNER TO asetlab_app;
REVOKE ALL ON DATABASE asetlab FROM PUBLIC;
GRANT CONNECT ON DATABASE asetlab TO asetlab_app;
GRANT USAGE, CREATE ON SCHEMA public TO asetlab_app;
SQL
```

Uji koneksi role aplikasi:

```bash
psql -h 127.0.0.1 -U asetlab_app -d asetlab -W -c "select count(*) from users;"
```

Setelah berhasil, hapus file sementara:

```bash
sudo rm -f /tmp/asetlab.dump /tmp/asetlab.sql
```

### 3.4 Kunci autentikasi PostgreSQL

Script sudah menyesuaikan lokasi `pg_hba.conf` Ubuntu/Arch/Debian:

```bash
sudo bash /opt/asetlab/scripts/harden-postgres-auth.sh
```

Pastikan pesan akhir menunjukkan aturan `scram-sha-256` (kecuali `local all postgres peer`)
dan tidak ada error.

---

## 4. Konfigurasi `.env` dan jalankan aplikasi

### 4.1 Buat `.env` baru

Generate JWT secret:

```bash
openssl rand -hex 64
```

Salin contoh dan edit:

```bash
sudo cp /opt/asetlab/.env.example /opt/asetlab/.env
sudo nano /opt/asetlab/.env
```

Isi nilai penting:

```env
HOST=127.0.0.1
PORT=3000
NODE_ENV=production

JWT_SECRET=<hasil openssl rand -hex 64>

CORS_ORIGINS=

DB_HOST=127.0.0.1
DB_PORT=5432
DB_USER=asetlab_app
DB_PASSWORD=<password role asetlab_app>
DB_NAME=asetlab
DB_ADMIN_DB=postgres
DB_SSL=false

SEED_DEMO=false
BACKUP_RETENTION_DAYS=30
```

Amankan file:

```bash
sudo chown asetlab:asetlab /opt/asetlab/.env
sudo chmod 600 /opt/asetlab/.env
```

### 4.2 Install dependency produksi

```bash
sudo -u asetlab -H bash -c 'cd /opt/asetlab && npm ci --omit=dev'
```

### 4.3 Pasang systemd service

Unit system-level sudah disiapkan di folder `deploy/systemd/`:

```bash
sudo cp /opt/asetlab/deploy/systemd/asetlab.service /etc/systemd/system/
sudo cp /opt/asetlab/deploy/systemd/asetlab-backup.service /etc/systemd/system/
sudo cp /opt/asetlab/deploy/systemd/asetlab-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now asetlab.service
sudo systemctl enable --now asetlab-backup.timer
```

Cek aplikasi:

```bash
systemctl status asetlab.service --no-pager
curl -fsS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:3000/
journalctl -u asetlab.service -n 50 --no-pager
```

Saat pertama kali start, aplikasi otomatis menjalankan migrasi skema yang diperlukan.

Uji backup harian:

```bash
sudo systemctl start asetlab-backup.service
sudo systemctl status asetlab-backup.service --no-pager
sudo ls -lh /opt/asetlab/backups/
```

---

## 5. Aktifkan akses publik

Pilih **salah satu** opsi berikut dan sesuaikan domain.

### Opsi A — Cloudflare Named Tunnel (disarankan jika PC di balik NAT/firewall kampus)

Syarat: punya domain/subdomain yang DNS-nya bisa diatur di Cloudflare.

Install `cloudflared`:

```bash
sudo mkdir -p --mode=0755 /usr/share/keyrings
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg \
  | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
  | sudo tee /etc/apt/sources.list.d/cloudflared.list
sudo apt update && sudo apt install -y cloudflared
```

Login dan buat tunnel (sebagai user admin, bukan root):

```bash
cloudflared tunnel login
cloudflared tunnel create asetlab
cloudflared tunnel route dns asetlab asetlab.domain.ac.id
```

Perintah `create` menampilkan UUID dan membuat file kredensial di
`~/.cloudflared/<UUID>.json`.

```bash
sudo mkdir -p /etc/cloudflared
sudo cp ~/.cloudflared/<UUID>.json /etc/cloudflared/
sudo cp /opt/asetlab/deploy/cloudflared/config.yml.example /etc/cloudflared/config.yml
sudo nano /etc/cloudflared/config.yml
```

Ganti di config:

- `GANTI_TUNNEL_UUID` dengan UUID tunnel.
- `asetlab.example.ac.id` dengan domain/subdomain Anda.
- Pastikan `credentials-file` menunjuk ke `/etc/cloudflared/<UUID>.json`.

Amankan dan jalankan service:

```bash
sudo chown -R root:root /etc/cloudflared
sudo chmod 600 /etc/cloudflared/config.yml /etc/cloudflared/<UUID>.json
sudo cloudflared --config /etc/cloudflared/config.yml service install
sudo systemctl enable --now cloudflared
sudo systemctl status cloudflared --no-pager
```

Uji dari HP/jaringan seluler:

```bash
curl -I https://asetlab.domain.ac.id
```

Tidak perlu membuka port 80/443/3000 di router atau firewall kampus.

### Opsi B — Nginx + domain + HTTPS (jika punya IP publik / port forwarding)

Syarat: domain mengarah ke IP publik PC lab dan port 80/443 bisa diakses dari internet.

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo cp /opt/asetlab/deploy/nginx/asetlab.conf.example /etc/nginx/sites-available/asetlab.conf
sudo sed -i 's/asetlab.example.ac.id/asetlab.domain.ac.id/g' /etc/nginx/sites-available/asetlab.conf
sudo ln -sf /etc/nginx/sites-available/asetlab.conf /etc/nginx/sites-enabled/asetlab.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d asetlab.domain.ac.id --redirect
sudo certbot renew --dry-run
```

Pastikan firewall hanya membuka SSH dan web:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Port `3000` dan `5432` tetap **tidak** boleh dibuka ke publik.

### Cek port lokal

```bash
ss -ltnp | grep -E ':(3000|5432)\b'
```

`3000` harus di `127.0.0.1:3000`; PostgreSQL hanya di localhost/loopback.

---

## 6. Agar PC lab aktif terus

```bash
sudo systemctl enable postgresql asetlab.service asetlab-backup.timer
sudo systemctl enable cloudflared        # jika memakai Opsi A
# atau: sudo systemctl enable nginx       # jika memakai Opsi B
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
```

Lalu:

- Pasang BIOS **Restore on AC Power Loss = Power On**.
- Gunakan UPS bila memungkinkan.
- Reboot PC lab sekali untuk memastikan semua service naik otomatis:

```bash
sudo reboot
```

Setelah masuk lagi:

```bash
systemctl is-active postgresql asetlab.service asetlab-backup.timer cloudflared
# jika Nginx: systemctl is-active nginx
curl -fsS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:3000/
```

Semua harus `active`.

Cek backup dan log:

```bash
systemctl list-timers --all | grep asetlab
journalctl -u asetlab.service -f
```

---

## 7. Checklist setelah pindah

- [ ] Semua password akun demo sudah diganti atau akun demo tidak dipakai.
- [ ] `.env` baru dibuat di PC lab, mode `600`, milik `asetlab`.
- [ ] `.env` tidak ada di arsip kode (`tar -tzf asetlab-code-*.tar.gz | grep '\.env$'` kosong).
- [ ] `SEED_DEMO=false`, `NODE_ENV=production`, `HOST=127.0.0.1`.
- [ ] PostgreSQL hanya listen localhost dan autentikasi `scram-sha-256`.
- [ ] Aplikasi berjalan sebagai service system-level dan `Restart=always`.
- [ ] Port `3000`/`5432` tidak terbuka ke publik.
- [ ] HTTPS publik berhasil diuji dari HP/jaringan seluler.
- [ ] Backup harian aktif dan restore pernah diuji.
- [ ] `npm audit --omit=dev` tidak menunjukkan kerentanan kritis.
- [ ] Aplikasi dan tunnel di PC lama sudah dimatikan agar tidak ada dua instance/data ganda.

---

## 8. Troubleshooting singkat

| Gejala | Pemeriksaan |
|--------|-------------|
| `asetlab.service` gagal start | `journalctl -u asetlab.service -n 100 --no-pager` |
| DB auth gagal | Cek `DB_USER`, `DB_PASSWORD`, `pg_hba.conf`; uji `psql -h 127.0.0.1 -U asetlab_app -d asetlab -W` |
| Restore `.dump` gagal | Pastikan PostgreSQL 18; jika lebih lama gunakan `asetlab-db-*.sql` |
| 502/connection refused | Pastikan `asetlab.service` aktif dan `curl http://127.0.0.1:3000/` 200 |
| Domain Cloudflare belum resolve | Tunggu DNS, cek `cloudflared` status, coba `dig asetlab.domain.ac.id` |
| HTTPS Nginx gagal | `sudo nginx -t`, `sudo journalctl -u nginx`, cek port 80/443 terbuka ke publik |
| PC restart tidak aktif | Cek BIOS auto power, `systemctl is-enabled ...`, timer backup, UPS |
| Backup tidak jalan | `systemctl status asetlab-backup.service`, `journalctl -u asetlab-backup.service` |
