#!/usr/bin/env bash
# Membuat paket transfer ke PC lab: arsip kode tanpa rahasia + dump database terbaru.
# Pemakaian: bash scripts/make-transfer-bundle.sh [folder-output]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PARENT="$(dirname "$ROOT")"
BASE="$(basename "$ROOT")"
OUT="${1:-$PARENT/asetlab-deploy}"
TS="$(date +%Y%m%d-%H%M%S)"

mkdir -p "$OUT"
chmod 700 "$OUT"

echo "[1/3] Membuat backup database terbaru..."
bash "$ROOT/scripts/backup-db.sh"

LATEST="$(ls -1t "$ROOT"/backups/*.dump | head -n 1)"
CODE_OUT="$OUT/asetlab-code-$TS.tar.gz"
DB_OUT="$OUT/asetlab-db-$TS.dump"
SQL_OUT="$OUT/asetlab-db-$TS.sql"

cp "$LATEST" "$DB_OUT"
chmod 600 "$DB_OUT"

# Fallback SQL untuk server PostgreSQL yang lebih lama dari versi sumber.
(
  set -a
  # shellcheck disable=SC1091
  . "$ROOT/.env"
  set +a
  PGPASSWORD="$DB_PASSWORD" pg_dump \
    -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" \
    --no-owner --no-privileges -Fp "$DB_NAME" \
    | sed -e '/^\\restrict /d' -e '/^\\unrestrict /d' -e '/^SET transaction_timeout = /d' > "$SQL_OUT"
)
chmod 600 "$SQL_OUT"

echo "[2/3] Membuat arsip kode tanpa .env, backups, node_modules, atau .git..."
tar -czf "$CODE_OUT" -C "$PARENT" \
  --exclude='.env' \
  --exclude='node_modules' \
  --exclude='backups' \
  --exclude='.git' \
  --exclude='.vscode' \
  --exclude='dist' \
  --exclude='*.dump' \
  --exclude='*.sql' \
  --exclude='*.bak' \
  --exclude='*.log' \
  "$BASE"
chmod 600 "$CODE_OUT"

if tar -tzf "$CODE_OUT" | grep -E '(^|/)\.env$' >/dev/null; then
  rm -f "$CODE_OUT"
  echo "ERROR: arsip tidak aman karena memuat .env; arsip dihapus." >&2
  exit 1
fi

if [ -f "$ROOT/MIGRASI-PUBLIK.md" ]; then
  cp "$ROOT/MIGRASI-PUBLIK.md" "$OUT/MIGRASI-PUBLIK.md"
fi

(
  cd "$OUT"
  sha256sum "$(basename "$CODE_OUT")" > "$(basename "$CODE_OUT").sha256"
  sha256sum "$(basename "$DB_OUT")" > "$(basename "$DB_OUT").sha256"
  sha256sum "$(basename "$SQL_OUT")" > "$(basename "$SQL_OUT").sha256"
  chmod 600 ./*.sha256
)

echo "[3/3] Selesai."
echo "Folder transfer : $OUT"
echo "Kode            : $(basename "$CODE_OUT")"
echo "Database (dump) : $(basename "$DB_OUT")"
echo "Database (SQL)  : $(basename "$SQL_OUT")"
echo "Panduan         : $OUT/MIGRASI-PUBLIK.md"
echo
echo "Jangan bagikan file .dump ke publik karena berisi data pengguna."
