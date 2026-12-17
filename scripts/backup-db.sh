#!/usr/bin/env bash
# Backup database AsetLab ke backups/<db>-<timestamp>.dump (+ checksum).
# Jalankan sebagai user pemilik proyek: bash scripts/backup-db.sh
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "ERROR: .env tidak ditemukan." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

: "${DB_HOST:?DB_HOST belum diatur}"
: "${DB_PORT:?DB_PORT belum diatur}"
: "${DB_USER:?DB_USER belum diatur}"
: "${DB_PASSWORD:?DB_PASSWORD belum diatur}"
: "${DB_NAME:?DB_NAME belum diatur}"

mkdir -p backups
chmod 700 backups

TS="$(date +%Y%m%d-%H%M%S)"
OUT="backups/${DB_NAME}-${TS}.dump"

PGPASSWORD="$DB_PASSWORD" pg_dump \
  -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" \
  -Fc -f "$OUT" "$DB_NAME"

chmod 600 "$OUT"
sha256sum "$OUT" > "${OUT}.sha256"
chmod 600 "${OUT}.sha256"

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
if [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && [ "$RETENTION_DAYS" -gt 0 ]; then
  find backups -maxdepth 1 -type f \( -name "${DB_NAME}-*.dump" -o -name "${DB_NAME}-*.dump.sha256" \) \
    -mtime +"$RETENTION_DAYS" -delete
fi

echo "Backup selesai: $OUT"
echo "Checksum: ${OUT}.sha256"
