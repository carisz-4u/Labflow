#!/usr/bin/env bash
# Hardening autentikasi PostgreSQL AsetLab.
# Jalankan HANYA dengan sudo:  sudo bash scripts/harden-postgres-auth.sh
# Perubahan: trust -> scram-sha-256, admin lokal via peer (sudo -u postgres psql).
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "ERROR: jalankan dengan sudo." >&2
  exit 1
fi

HBA="${PG_HBA_FILE:-}"
if [ -z "$HBA" ]; then
  HBA="$(sudo -u postgres psql -Atc "show hba_file;" 2>/dev/null || true)"
fi
if [ -z "$HBA" ] || [ ! -f "$HBA" ]; then
  for candidate in /var/lib/postgres/data/pg_hba.conf /etc/postgresql/*/main/pg_hba.conf /var/lib/pgsql/data/pg_hba.conf; do
    if [ -f "$candidate" ]; then
      HBA="$candidate"
      break
    fi
  done
fi
if [ -z "$HBA" ] || [ ! -f "$HBA" ]; then
  echo "ERROR: pg_hba.conf tidak ditemukan. Set PG_HBA_FILE=/path/pg_hba.conf lalu jalankan ulang." >&2
  exit 1
fi
echo "pg_hba.conf: $HBA"

TS="$(date +%Y%m%d-%H%M%S)"
BACKUP="${HBA}.bak-${TS}"
cp -a "$HBA" "$BACKUP"
chmod 600 "$BACKUP"
echo "Backup pg_hba.conf: $BACKUP"
echo "Rollback: sudo cp -a '$BACKUP' '$HBA' && sudo systemctl reload postgresql"

python3 - "$HBA" <<'PY'
import sys

path = sys.argv[1]
with open(path, 'r', encoding='utf-8') as f:
    lines = f.read().splitlines()

def parts(line):
    s = line.strip()
    if not s or s.startswith('#'):
        return None
    return s.split()

has_pg_peer = any(
    (p := parts(l)) and len(p) >= 4 and p[0] == 'local' and p[1] == 'all'
    and p[2] == 'postgres' and p[3] == 'peer'
    for l in lines
)

if not has_pg_peer:
    for i, l in enumerate(lines):
        p = parts(l)
        if p and len(p) >= 3 and p[0] == 'local' and p[1] == 'all' and p[2] == 'all':
            lines.insert(i, 'local   all             postgres                                peer')
            break

out = []
changed = 0
for l in lines:
    p = parts(l)
    if p and p[0] in ('local', 'host') and 'trust' in p:
        idx = l.rfind('trust')
        l = l[:idx] + 'scram-sha-256' + l[idx + len('trust'):]
        changed += 1
    out.append(l)

with open(path, 'w', encoding='utf-8') as f:
    f.write('\n'.join(out) + '\n')

print(f"Baris trust -> scram-sha-256: {changed}")
PY

echo "--- Diff pg_hba.conf ---"
diff -u "$BACKUP" "$HBA" || true

echo "--- Reload PostgreSQL ---"
systemctl reload postgresql
sleep 1

echo "--- Aturan aktif ---"
sudo -u postgres psql -Atc "select type,database,user_name,address,auth_method from pg_hba_file_rules order by rule_number;"

echo
echo "Selesai. Uji admin: sudo -u postgres psql -c 'select current_user;'"
echo "Uji aplikasi: systemctl restart asetlab && curl -fsS http://127.0.0.1:3000/ >/dev/null && echo OK"
