const { Pool, types } = require('pg');
const bcrypt = require('bcryptjs');

const DB_HOST = process.env.DB_HOST || 'localhost';
const DB_PORT = process.env.DB_PORT || 5432;
const DB_USER = process.env.DB_USER || 'postgres';
const DB_PASSWORD = process.env.DB_PASSWORD || '';
const DB_NAME = process.env.DB_NAME || 'asetlab';
const DB_ADMIN_DB = process.env.DB_ADMIN_DB || 'postgres';
const DB_SSL = String(process.env.DB_SSL || '').toLowerCase() === 'true';
const SEED_DEMO = String(process.env.SEED_DEMO || '').toLowerCase() === 'true';

types.setTypeParser(1082, (v) => v);
types.setTypeParser(20, (v) => parseInt(v, 10));
types.setTypeParser(1700, (v) => parseFloat(v));

let pool;

function quoteIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error('Nama database tidak valid: ' + name);
  }
  return '"' + name + '"';
}

async function initPool() {
  const maintenance = new Pool({
    host: DB_HOST, port: DB_PORT, user: DB_USER, password: DB_PASSWORD,
    database: DB_ADMIN_DB, application_name: 'asetlab',
    ssl: DB_SSL ? { rejectUnauthorized: false } : false
  });
  const client = await maintenance.connect();
  try {
    const { rows } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
    if (!rows.length) {
      await client.query('CREATE DATABASE ' + quoteIdent(DB_NAME));
    }
  } finally {
    client.release();
    await maintenance.end();
  }

  pool = new Pool({
    host: DB_HOST, port: DB_PORT, user: DB_USER, password: DB_PASSWORD,
    database: DB_NAME, max: 10, application_name: 'asetlab',
    ssl: DB_SSL ? { rejectUnauthorized: false } : false
  });
  pool.on('error', (err) => console.error('[db] idle client error:', err.message));
}

async function createSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(100) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      nama VARCHAR(255) NOT NULL,
      role VARCHAR(20) NOT NULL,
      kategori VARCHAR(50) NULL,
      identitas VARCHAR(100) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS locations (
      id SERIAL PRIMARY KEY,
      nama VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS uq_locations_nama_lower ON locations (lower(nama))');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(100) PRIMARY KEY,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS assets (
      id SERIAL PRIMARY KEY,
      kode VARCHAR(50) UNIQUE NOT NULL,
      nama VARCHAR(255) NOT NULL,
      kategori VARCHAR(100) NOT NULL,
      jumlah_total INT NOT NULL DEFAULT 0,
      jumlah_tersedia INT NOT NULL DEFAULT 0,
      jumlah_rusak INT NOT NULL DEFAULT 0,
      lokasi VARCHAR(255) NOT NULL,
      status_admin VARCHAR(20) NOT NULL DEFAULT 'Tersedia',
      spesifikasi TEXT NULL,
      foto TEXT NULL,
      keterangan TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS loans (
      id SERIAL PRIMARY KEY,
      kode VARCHAR(50) UNIQUE NOT NULL,
      tanggal_pinjam DATE NOT NULL,
      tanggal_rencana_kembali DATE NOT NULL,
      tanggal_kembali_aktual DATE NULL,
      tanggal_dikembalikan TIMESTAMP NULL,
      nama_peminjam VARCHAR(255) NOT NULL,
      kategori_peminjam VARCHAR(50) NOT NULL,
      identitas_peminjam VARCHAR(100) NOT NULL,
      kontak VARCHAR(50) NOT NULL,
      keperluan TEXT NOT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'Dipinjam',
      catatan_pengembalian TEXT NULL,
      foto_pengembalian TEXT NULL,
      diajukan_oleh INT NOT NULL,
      diproses_oleh INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (diajukan_oleh) REFERENCES users(id),
      FOREIGN KEY (diproses_oleh) REFERENCES users(id)
    )
  `);

  await pool.query('ALTER TABLE loans ADD COLUMN IF NOT EXISTS tanggal_dikembalikan TIMESTAMP NULL');
  await pool.query("CREATE INDEX IF NOT EXISTS idx_loans_returned_purge ON loans(tanggal_dikembalikan) WHERE status = 'Dikembalikan'");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS loan_items (
      id SERIAL PRIMARY KEY,
      loan_id INT NOT NULL,
      asset_id INT NULL,
      nama_snapshot VARCHAR(255) NOT NULL,
      jumlah INT NOT NULL,
      kondisi_kembali VARCHAR(20) NULL,
      FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE CASCADE,
      FOREIGN KEY (asset_id) REFERENCES assets(id)
    )
  `);

  await pool.query('ALTER TABLE assets ADD COLUMN IF NOT EXISTS kategori VARCHAR(100)');
  await pool.query(`
    UPDATE assets
    SET kategori = CASE lower(trim(kategori))
      WHEN 'peralatan 1' THEN 'P1'
      WHEN 'peralatan 2' THEN 'P2'
      WHEN 'peralatan 3' THEN 'P3'
      WHEN 'bahan umum' THEN 'BU'
      WHEN 'sarana penunjang lab' THEN 'SPL'
      ELSE upper(trim(kategori))
    END
    WHERE lower(trim(kategori)) IN ('peralatan 1','peralatan 2','peralatan 3','bahan umum','sarana penunjang lab')
       OR upper(trim(kategori)) IN ('P1','P2','P3','BU','SPL')
  `);
  await pool.query('ALTER TABLE assets DROP CONSTRAINT IF EXISTS fk_assets_kategori');
  await pool.query('DROP INDEX IF EXISTS uq_assets_kategori_id_nomor');
  await pool.query('DROP INDEX IF EXISTS uq_assets_kategori_nomor');
  await pool.query('ALTER TABLE assets DROP COLUMN IF EXISTS kategori_id');
  await pool.query('ALTER TABLE assets DROP COLUMN IF EXISTS nomor_urut');
  await pool.query('DROP TABLE IF EXISTS categories');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_loan_items_loan ON loan_items(loan_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_loans_diajukan ON loans(diajukan_oleh)');

  for (const table of ['users', 'assets', 'loans', 'loan_items', 'locations']) {
    await pool.query(`
      SELECT setval(
        pg_get_serial_sequence($1, 'id'),
        GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${table}), 1),
        (SELECT COUNT(*) FROM ${table}) > 0
      )
    `, [table]);
  }

  await pool.query(`
    CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = CURRENT_TIMESTAMP;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  await pool.query('DROP TRIGGER IF EXISTS trg_assets_updated_at ON assets');
  await pool.query(`
    CREATE TRIGGER trg_assets_updated_at
    BEFORE UPDATE ON assets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);
}

function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => '$' + (++i));
}

function run(client, sql, params, wantInsertId) {
  const isInsert = /^\s*insert\s/i.test(sql);
  const needsReturning = wantInsertId && isInsert && !/\breturning\b/i.test(sql);
  const finalSql = needsReturning ? sql.replace(/;\s*$/, '') + ' RETURNING id' : sql;
  return client.query(toPg(finalSql), params || []).then((result) => ({
    insertId: needsReturning && result.rows[0] ? result.rows[0].id : undefined,
    rowCount: result.rowCount,
    rows: result.rows
  }));
}

function todayISO(offsetDays) {
  const d = new Date();
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

async function seedIfEmpty() {
  const row = await queryOne('SELECT COUNT(*) c FROM users');
  if (row.c > 0) return;
  if (!SEED_DEMO) {
    console.log('[seed] Database kosong. Seed data demo dilewati karena SEED_DEMO bukan true.');
    console.log('[seed] Set SEED_DEMO=true hanya untuk pengembangan, lalu buat/ganti akun sebelum publikasi.');
    return;
  }

  console.log('[seed] Database kosong terdeteksi, mengisi data awal (akun demo, aset, contoh transaksi)...');

  const hash = (pw) => bcrypt.hashSync(pw, 10);
  const u1 = await execute('INSERT INTO users (username,password_hash,nama,role,kategori,identitas) VALUES (?,?,?,?,?,?)', ['admin', hash('admin123'), 'Administrator Lab', 'admin', null, '-']);
  const u2 = await execute('INSERT INTO users (username,password_hash,nama,role,kategori,identitas) VALUES (?,?,?,?,?,?)', ['dosen1', hash('dosen123'), 'Dr. Budi Santoso, M.Kom', 'user', 'Dosen', '198203102010121001']);
  const u3 = await execute('INSERT INTO users (username,password_hash,nama,role,kategori,identitas) VALUES (?,?,?,?,?,?)', ['tendik1', hash('tendik123'), 'Siti Aminah, A.Md', 'user', 'Tendik', '199001152015032002']);
  const u4 = await execute('INSERT INTO users (username,password_hash,nama,role,kategori,identitas) VALUES (?,?,?,?,?,?)', ['mhs1', hash('mhs123'), 'Andi Wijaya', 'user', 'Mahasiswa', '2110511034']);
  await execute('INSERT INTO users (username,password_hash,nama,role,kategori,identitas) VALUES (?,?,?,?,?,?)', ['kelasA', hash('kelasA123'), 'Akun Bersama Kelas A', 'user', 'Mahasiswa', '-']);

  const assetsSeed = [
    ['Laptop Dell Latitude 5420', 'P1', 10, 'Lab Komputer 1'],
    ['PC Desktop Rakitan Core i5', 'P1', 15, 'Lab Komputer 2'],
    ['Proyektor Epson EB-X05', 'P2', 4, 'Gudang Aset'],
    ['Multimeter Digital Sanwa CD800a', 'P2', 8, 'Lab Elektronika'],
    ['Osiloskop Tektronix TBS1052B', 'P2', 3, 'Lab Elektronika'],
    ['Solder Station Quick 861DW', 'P3', 6, 'Lab Elektronika'],
    ['Mikroskop Digital USB 1000x', 'P3', 5, 'Lab Biologi'],
    ['Router Mikrotik RB750Gr3', 'SPL', 6, 'Lab Jaringan'],
    ['Kabel LAN Cat6 (roll 305m)', 'BU', 12, 'Gudang Aset'],
    ['Tang Crimping RJ45', 'P3', 7, 'Lab Jaringan']
  ];
  const assetIds = {};
  const kategoriSeq = {};
  for (let i = 0; i < assetsSeed.length; i++) {
    const [nama, kategori, jumlah, lokasi] = assetsSeed[i];
    kategoriSeq[kategori] = (kategoriSeq[kategori] || 0) + 1;
    const kode = kategori + '.' + kategoriSeq[kategori];
    const info = await execute(
      'INSERT INTO assets (kode,nama,kategori,jumlah_total,jumlah_tersedia,lokasi) VALUES (?,?,?,?,?,?)',
      [kode, nama, kategori, jumlah, jumlah, lokasi]
    );
    assetIds[nama] = info.insertId;
  }

  async function seedLoan(kode, tglPinjamOffset, tglRencanaOffset, nama, kategori, identitas, kontak, keperluan, diajukanOleh, items, tglKembaliOffset, diprosesOleh) {
    const tanggal_pinjam = todayISO(tglPinjamOffset);
    const tanggal_rencana_kembali = todayISO(tglRencanaOffset);
    const status = tglKembaliOffset !== undefined ? 'Dikembalikan' : 'Dipinjam';
    const tanggal_kembali_aktual = tglKembaliOffset !== undefined ? todayISO(tglKembaliOffset) : null;
    const tanggal_dikembalikan = tglKembaliOffset !== undefined ? tanggal_kembali_aktual : null;
    const loanInfo = await execute(
      `INSERT INTO loans (kode,tanggal_pinjam,tanggal_rencana_kembali,tanggal_kembali_aktual,tanggal_dikembalikan,nama_peminjam,kategori_peminjam,identitas_peminjam,kontak,keperluan,status,diajukan_oleh,diproses_oleh)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [kode, tanggal_pinjam, tanggal_rencana_kembali, tanggal_kembali_aktual, tanggal_dikembalikan, nama, kategori, identitas, kontak, keperluan, status, diajukanOleh, diprosesOleh || null]
    );
    for (const [namaBarang, jumlah] of items) {
      const assetId = assetIds[namaBarang];
      const kondisi = tglKembaliOffset !== undefined ? 'Baik' : null;
      await execute('INSERT INTO loan_items (loan_id,asset_id,nama_snapshot,jumlah,kondisi_kembali) VALUES (?,?,?,?,?)', [loanInfo.insertId, assetId, namaBarang, jumlah, kondisi]);
      if (tglKembaliOffset === undefined) {
        await execute('UPDATE assets SET jumlah_tersedia = jumlah_tersedia - ? WHERE id=?', [jumlah, assetId]);
      }
    }
  }

  await seedLoan('PJM-0001', -3, 2, 'Andi Wijaya', 'Mahasiswa', '2110511034', '081200000003', 'Praktikum Jaringan Komputer', u4.insertId, [['Multimeter Digital Sanwa CD800a', 1], ['Kabel LAN Cat6 (roll 305m)', 2]]);
  await seedLoan('PJM-0002', -10, -3, 'Siti Aminah, A.Md', 'Tendik', '199001152015032002', '081200000002', 'Perbaikan Jaringan Gedung B', u3.insertId, [['Tang Crimping RJ45', 1], ['Router Mikrotik RB750Gr3', 1]]);
  await seedLoan('PJM-0003', -14, -10, 'Dr. Budi Santoso, M.Kom', 'Dosen', '198203102010121001', '081200000001', 'Kuliah Tamu Sistem Tertanam', u2.insertId, [['Proyektor Epson EB-X05', 1]], -9, u1.insertId);

  console.log('[seed] Selesai. Akun demo dibuat; ganti seluruh password default sebelum publikasi.');
}

/** Daftar lokasi mengikuti lokasi yang sudah dipakai aset. Lokasi baru ditambah lewat dashboard. */
async function seedLocations() {
  await pool.query(`
    INSERT INTO locations (nama)
    SELECT DISTINCT trim(lokasi)
    FROM assets
    WHERE lokasi IS NOT NULL AND trim(lokasi) <> ''
    ON CONFLICT DO NOTHING
  `);
}

/**
 * Migrasi satu kali kode aset lama ke format <kategori>.<urutan>.
 * Memakai prefix sementara agar pertukaran kode tidak melanggar UNIQUE.
 */
async function migrateAssetCodes() {
  const marker = 'asset_codes_category_sequence_v1';
  const done = await queryOne('SELECT name FROM schema_migrations WHERE name=?', [marker]);
  if (done) return;

  await transaction(async (tx) => {
    const assets = await tx.query('SELECT id, kategori FROM assets ORDER BY kategori, id');
    if (assets.length) {
      await tx.execute("UPDATE assets SET kode = '__migrating__' || id");
      const counters = {};
      for (const asset of assets) {
        const kategori = String(asset.kategori || 'X').trim() || 'X';
        counters[kategori] = (counters[kategori] || 0) + 1;
        await tx.execute('UPDATE assets SET kode=? WHERE id=?', [kategori + '.' + counters[kategori], asset.id]);
      }
    }
    await tx.query('INSERT INTO schema_migrations (name) VALUES (?) ON CONFLICT DO NOTHING', [marker]);
  });
}

async function query(sql, params) {
  const result = await pool.query(toPg(sql), params || []);
  return result.rows;
}

async function queryOne(sql, params) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

async function execute(sql, params) {
  return run(pool, sql, params, true);
}

async function backfillReturnedTimestamps() {
  await pool.query(`
    UPDATE loans
    SET tanggal_dikembalikan = COALESCE(tanggal_kembali_aktual::timestamp, created_at)
    WHERE status = 'Dikembalikan' AND tanggal_dikembalikan IS NULL
  `);
}

async function purgeReturnedLoans() {
  const result = await pool.query(`
    DELETE FROM loans
    WHERE status = 'Dikembalikan'
      AND COALESCE(tanggal_dikembalikan, tanggal_kembali_aktual::timestamp, created_at) <= NOW() - INTERVAL '14 days'
  `);
  return result.rowCount;
}

async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const txDb = {
      query: async (sql, params) => { const result = await client.query(toPg(sql), params || []); return result.rows; },
      queryOne: async (sql, params) => { const result = await client.query(toPg(sql), params || []); return result.rows[0] || null; },
      execute: async (sql, params) => run(client, sql, params, true)
    };
    const result = await fn(txDb);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function close() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

let readyPromise = null;

function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await initPool();
      await createSchema();
      await seedIfEmpty();
      await migrateAssetCodes();
      await seedLocations();
      await backfillReturnedTimestamps();
      console.log('[db] Koneksi PostgreSQL siap (database: ' + DB_NAME + ').');
    })();
  }
  return readyPromise;
}

module.exports = { query, queryOne, execute, transaction, ready, close, purgeReturnedLoans };
