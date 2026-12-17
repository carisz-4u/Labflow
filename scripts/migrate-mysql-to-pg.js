require('dotenv').config();
const mysql = require('mysql2/promise');
const db = require('../server/db');
const { normalizeKategori } = require('../server/lib/categories');

const MYSQL_HOST = process.env.MYSQL_HOST || 'localhost';
const MYSQL_PORT = process.env.MYSQL_PORT || 3306;
const MYSQL_USER = process.env.MYSQL_USER || 'root';
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD || '';
const MYSQL_DB = process.env.MYSQL_DB || 'asetlab';

const TABLES = [
  {
    name: 'users',
    columns: ['id', 'username', 'password_hash', 'nama', 'role', 'kategori', 'identitas', 'created_at']
  },
  {
    name: 'assets',
    columns: ['id', 'kode', 'nama', 'kategori', 'jumlah_total', 'jumlah_tersedia', 'jumlah_rusak', 'lokasi', 'status_admin', 'spesifikasi', 'foto', 'keterangan', 'created_at', 'updated_at']
  },
  {
    name: 'loans',
    columns: ['id', 'kode', 'tanggal_pinjam', 'tanggal_rencana_kembali', 'tanggal_kembali_aktual', 'nama_peminjam', 'kategori_peminjam', 'identitas_peminjam', 'kontak', 'keperluan', 'status', 'catatan_pengembalian', 'foto_pengembalian', 'diajukan_oleh', 'diproses_oleh', 'created_at']
  },
  {
    name: 'loan_items',
    columns: ['id', 'loan_id', 'asset_id', 'nama_snapshot', 'jumlah', 'kondisi_kembali']
  }
];

async function main() {
  const source = await mysql.createConnection({
    host: MYSQL_HOST,
    port: MYSQL_PORT,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD,
    database: MYSQL_DB,
    dateStrings: true
  });

  await db.ready();
  console.log('[migrasi] Mengosongkan tabel tujuan di PostgreSQL...');
  await db.query('TRUNCATE TABLE loan_items, loans, assets, users RESTART IDENTITY CASCADE');

  for (const table of TABLES) {
    const [colRows] = await source.query(
      'SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = ? AND table_name = ?',
      [MYSQL_DB, table.name]
    );
    const existing = new Set(colRows.map((r) => r.COLUMN_NAME));
    const columns = table.columns.filter((c) => existing.has(c));

    if (!columns.length) {
      console.log('[migrasi] Lewati tabel ' + table.name + ' (tidak ditemukan di MySQL).');
      continue;
    }

    const [rows] = await source.query(
      'SELECT ' + columns.join(', ') + ' FROM ' + table.name + ' ORDER BY id'
    );

    for (const row of rows) {
      const insertColumns = columns.slice();
      const values = columns.map((c) => row[c]);

      if (table.name === 'assets') {
        const kategoriIndex = insertColumns.indexOf('kategori');
        const kategori = normalizeKategori(row.kategori) || String(row.kategori || '').trim();
        if (kategoriIndex >= 0) {
          values[kategoriIndex] = kategori;
        } else {
          insertColumns.push('kategori');
          values.push(kategori);
        }
      }

      const placeholders = insertColumns.map((_, i) => '$' + (i + 1)).join(', ');
      await db.execute(
        'INSERT INTO ' + table.name + ' (' + insertColumns.join(', ') + ') VALUES (' + placeholders + ')',
        values
      );
    }

    await db.query(
      "SELECT setval(pg_get_serial_sequence('" + table.name + "', 'id'), " +
      'COALESCE((SELECT MAX(id) FROM ' + table.name + '), 1), ' +
      '(SELECT COUNT(*) FROM ' + table.name + ') > 0)'
    );

    console.log('[migrasi] ' + table.name + ': ' + rows.length + ' baris disalin.');
  }
  await source.end();
  console.log('[migrasi] Selesai. Data MySQL sudah dipindahkan ke PostgreSQL.');
}

main().catch((err) => {
  console.error('[migrasi] Gagal: ' + err.message);
  process.exit(1);
});
