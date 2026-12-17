# AsetLab — Security Audit & Readiness Report

Tanggal: 2026-11-17
Lokasi: `/home/carisz/project/asetlab`
Auditor: opencode (DevOps/Security/Full-Stack)

## 1. Status kesiapan

**BELUM SIAP PUBLIK PENUH** — dua item wajib belum diselesaikan oleh pemilik sistem:

1. **Password default akun demo masih aktif.** Pemilik memilih mengganti manual via UI.
2. **`pg_hba.conf` masih `trust`.** Script sudah siap; perlu dijalankan dengan `sudo`.

Setelah keduanya selesai dan diverifikasi, aplikasi dapat dinyatakan siap publik dengan
catatan risiko residual di bagian 7.

## 2. Temuan audit & status

| ID | Risiko | Temuan | Status |
|----|--------|--------|--------|
| C1 | Critical | 5 akun demo dengan password default | **Terbuka** (menunggu penggantian manual) |
| C2 | Critical | Aplikasi memakai superuser `postgres` | Selesai — role `asetlab_app` least-privilege |
| C3 | Critical | Seeder membuat ulang akun default saat DB kosong | Selesai — `SEED_DEMO=false` default |
| H1 | High | `pg_hba.conf` memakai `trust` | **Terbuka** — script `scripts/harden-postgres-auth.sh` |
| H2 | High | Tanpa rate limit login | Selesai — 10 gagal/15 menit per IP+username |
| H3 | High | CORS terbuka | Selesai — same-origin; allowlist opsional |
| H4 | High | Listen di semua interface | Selesai — bind `127.0.0.1` |
| H5 | High | Tanpa security headers | Selesai — helmet + CSP + HSTS (prod) + no-referrer |
| H6 | High | Fallback JWT secret hardcoded | Selesai — startup gagal jika secret lemah/absen |
| H7 | High | JWT secret 39 char, sesi 12 jam | Selesai — 128 hex char, sesi 8 jam, HS256 eksplisit |
| M1 | Medium | Body limit 10mb + foto tanpa validasi | Selesai — 5mb, validasi data-image |
| M2 | Medium | Validasi role/panjang input minim | Selesai — whitelist role/kategori, batas panjang |
| M3 | Medium | Admin terakhir bisa diturunkan | Selesai — guard |
| M4 | Medium | Login `bcrypt.compareSync` blocking | Selesai — async compare + dummy hash |
| M5 | Medium | Password pengguna tampil (`type=text`) | Selesai — `type=password` |
| M6 | Medium | `.env` world-readable | Selesai — mode 600 |
| M7 | Medium | Dependency rentan (critical/high/moderate) | Selesai — `npm audit` 0 vulnerabilities |
| L1 | Low | Render HTML tidak escape pada beberapa field | Selesai — escaping + validasi |
| L2 | Low | Hapus aset/user dengan riwayat → 500 | Selesai — respons 409 jelas |
| L3 | Low | Tanpa graceful shutdown / logging request | Selesai |
| L4 | Info | Tanpa systemd/backup | Selesai — user service + script backup |

## 3. Perubahan utama

- `server/index.js`: helmet/CSP, CORS tertutup, rate limit, body limit, no-store API,
  request log, error handler aman, bind `127.0.0.1`, graceful shutdown, validasi JWT secret.
- `server/middleware/auth.js`: verifikasi HS256, tanpa fallback secret.
- `server/routes/auth.js`: validasi input, async bcrypt, token 8 jam.
- `server/routes/users.js`: whitelist role/kategori, password policy, guard admin terakhir,
  cek referensi sebelum hapus.
- `server/routes/assets.js`: validasi field/foto/kode, cek riwayat sebelum hapus.
- `server/routes/loans.js`: validasi tanggal/kategori/item, pengembalian harus lengkap,
  sanitasi error DB.
- `server/lib/validate.js`: helper validasi bersama.
- `server/db.js`: `SEED_DEMO` gate, pool error handler, `close()`, `application_name`.
- `public/js/app.js`: password input aman, escaping, sanitasi `src` gambar.
- `package.json`/lock: helmet, express-rate-limit, override `qs`; audit bersih.
- `.gitignore`: backups/dump/env variants; `.env.example` dibuat ulang.
- `README.md`, `DEPLOYMENT.md`, `scripts/backup-db.sh`, `scripts/harden-postgres-auth.sh`.

## 4. Pengujian yang berhasil

- **API lokal:** 24/24 lulus (auth, RBAC, IDOR, validasi, CORS, CSP, rate limit, error JSON).
- **Fitur (DB uji terpisah):** 33/33 lulus (aset, user, peminjaman, pengembalian,
  konfirmasi/tolak, stok, password change, hapus aset/user).
- **Database:** role `asetlab_app` bukan superuser, `CREATEDB`/`CREATEROLE` ditolak,
  DML berhasil, owner objek = `asetlab_app`.
- **Backup/restore:** dump + checksum dibuat; restore ke DB uji menghasilkan 5 user,
  12 aset, 7 loan, 9 loan_item.
- **Publik via HTTPS:** 24/24 lulus; header keamanan ada; `.env`/`server`/`scripts`/`backups`
  → 404; `/api/users` tanpa token → 401; PostgreSQL hanya localhost.
- **Proses:** `asetlab.service` dan `asetlab-tunnel.service` aktif + enabled; linger=yes.

## 5. Pengujian yang belum/tidak bisa dilakukan

- Uji dari perangkat/jaringan fisik berbeda (hanya diuji lewat edge Cloudflare dari mesin ini).
- Login setelah `pg_hba` scram (menunggu script sudo dijalankan).
- Penggantian password demo (menunggu tindakan pemilik via UI).

## 6. URL publik saat ini (Quick Tunnel)

```
https://testimony-interesting-joyce-owner.trycloudflare.com
```

URL **sementara** dan berubah setiap tunnel restart. Ambil URL terbaru:

```bash
journalctl --user -u asetlab-tunnel.service --no-pager \
  | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
```

## 7. Risiko residual

- URL Quick Tunnel sementara; tidak ada SLA.
- JWT tanpa revoke server-side; logout hanya client-side.
- Akun demo default sampai diganti.
- `pg_hba` trust sampai script dijalankan.
- Backup belum terjadwal otomatis.
- CSP masih mengizinkan `'unsafe-inline'` karena UI lama memakai handler `onclick` inline.

## 8. Backup

Lokasi: `backups/` (mode 700, file mode 600), termasuk dump pra-perubahan,
backup kode pra-hardening, dan dump terbaru + checksum.
