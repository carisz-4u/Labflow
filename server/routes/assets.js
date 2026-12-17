const express = require('express');
const db = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');
const v = require('../lib/validate');
const categories = require('../lib/categories');

const router = express.Router();
router.use(authenticate);

function resolveKategori(body, current) {
  const raw = body.kategori !== undefined && body.kategori !== null && body.kategori !== ''
    ? body.kategori
    : (current ? current.kategori : null);
  return categories.normalizeKategori(raw);
}


function ketersediaanInfo(a) {
  if (a.status_admin === 'Maintenance') return { key: 'maintenance', label: 'Maintenance' };
  const dipinjam = a.jumlah_total - a.jumlah_tersedia - a.jumlah_rusak;
  if (a.jumlah_tersedia <= 0) return { key: 'habis', label: 'Habis Dipinjam' };
  if (a.jumlah_tersedia <= dipinjam) return { key: 'sebagian', label: 'Dipinjam Sebagian' };
  return { key: 'tersedia', label: 'Tersedia' };
}


function kondisiInfo(a) {
  const jumlahBaik = a.jumlah_total - a.jumlah_rusak;
  return a.jumlah_rusak > jumlahBaik ? 'Rusak Sebagian' : 'Baik';
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Kode aset otomatis: <kategori>.<urutan>, mis. P1.13. */
async function nextKodeForKategori(tx, kategori) {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext(?))', ['asset-kode:' + kategori]);
  const rows = await tx.query('SELECT kode FROM assets WHERE kategori=?', [kategori]);
  const re = new RegExp('^' + escapeRegex(kategori) + '\\.(\\d+)$');
  let max = 0;
  for (const row of rows) {
    const match = String(row.kode || '').match(re);
    if (match) max = Math.max(max, parseInt(match[1], 10));
  }
  let next = max + 1;
  while (await tx.queryOne('SELECT id FROM assets WHERE kode=?', [kategori + '.' + next])) next += 1;
  return kategori + '.' + next;
}

async function lokasiTerdaftar(lokasi) {
  const row = await db.queryOne('SELECT id FROM locations WHERE lower(nama)=lower(?)', [lokasi]);
  return !!row;
}

router.get('/', async (req, res) => {
  try {
    const { q, kategori, ketersediaan } = req.query;
    let rows = await db.query('SELECT * FROM assets ORDER BY nama');

    if (q) {
      const s = String(q).toLowerCase();
      rows = rows.filter(a =>
        a.nama.toLowerCase().includes(s) ||
        a.lokasi.toLowerCase().includes(s) ||
        (a.kode && a.kode.toLowerCase().includes(s))
      );
    }
    if (kategori) {
      const kode = categories.normalizeKategori(kategori) || String(kategori);
      rows = rows.filter(a => a.kategori === kode);
    }
    if (ketersediaan) rows = rows.filter(a => ketersediaanInfo(a).key === ketersediaan);

    rows = rows.map(a => ({ ...a, kategori_nama: categories.kategoriLabel(a.kategori), kondisi_info: kondisiInfo(a) }));


    if (req.user.role !== 'admin') {
      rows = rows.map(a => ({
        id: a.id,
        kode: a.kode,
        nama: a.nama,
        kategori: a.kategori,
        kategori_nama: a.kategori_nama,
        lokasi: a.lokasi,
        jumlah_tersedia: a.jumlah_tersedia,
        jumlah_total: a.jumlah_total,
        jumlah_rusak: a.jumlah_rusak,
        status_admin: a.status_admin,
        kondisi_info: a.kondisi_info,
        spesifikasi: a.spesifikasi,
        foto: a.foto
      }));
    }
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.post('/', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const nama = v.str(body.nama, 255);
    const jumlah = v.int(body.jumlah_total, 0, 1000000);
    const lokasi = v.str(body.lokasi, 255);
    const spesifikasi = v.optionalStr(body.spesifikasi, 5000);
    const keterangan = v.optionalStr(body.keterangan, 2000);
    const foto = body.foto === undefined || body.foto === null ? '' : body.foto;

    if (!nama || !lokasi || jumlah === null) {
      return res.status(400).json({ error: 'Lengkapi data aset dengan benar.' });
    }
    if (spesifikasi === null || keterangan === null) {
      return res.status(400).json({ error: 'Spesifikasi atau keterangan terlalu panjang.' });
    }
    if (!v.isDataImage(foto)) {
      return res.status(400).json({ error: 'Format foto tidak valid.' });
    }

    const kategori = await resolveKategori(body, null);
    if (!kategori) {
      return res.status(400).json({ error: 'Kategori aset tidak valid.' });
    }
    if (!(await lokasiTerdaftar(lokasi))) {
      return res.status(400).json({ error: 'Lokasi belum terdaftar. Tambahkan lokasi terlebih dahulu melalui dashboard.' });
    }

    const statusAdmin = v.STATUS_ASET.includes(body.status_admin) ? body.status_admin : 'Tersedia';

    const created = await db.transaction(async (tx) => {
      const finalKode = await nextKodeForKategori(tx, kategori);
      const info = await tx.execute(
        `INSERT INTO assets (kode,nama,kategori,jumlah_total,jumlah_tersedia,lokasi,status_admin,spesifikasi,foto,keterangan)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [finalKode, nama, kategori, jumlah, jumlah, lokasi, statusAdmin, spesifikasi, foto, keterangan]
      );
      return { id: info.insertId, kode: finalKode };
    });
    res.status(201).json(created);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.put('/:id', requireAdmin, async (req, res) => {
  try {
    const id = v.int(req.params.id, 1, 2147483647);
    if (!id) return res.status(400).json({ error: 'ID aset tidak valid.' });
    const a = await db.queryOne('SELECT * FROM assets WHERE id=?', [id]);
    if (!a) return res.status(404).json({ error: 'Aset tidak ditemukan.' });

    const body = req.body || {};
    const nama = v.str(body.nama, 255);
    const newTotal = v.int(body.jumlah_total, 0, 1000000);
    const newRusak = body.jumlah_rusak === undefined || body.jumlah_rusak === ''
      ? a.jumlah_rusak
      : v.int(body.jumlah_rusak, 0, 1000000);
    const lokasi = v.str(body.lokasi, 255);
    const spesifikasi = body.spesifikasi !== undefined ? v.optionalStr(body.spesifikasi, 5000) : (a.spesifikasi || '');
    const keterangan = body.keterangan !== undefined ? v.optionalStr(body.keterangan, 2000) : (a.keterangan || '');
    const foto = body.foto !== undefined ? body.foto : a.foto;

    if (!nama || !lokasi || newTotal === null || newRusak === null) {
      return res.status(400).json({ error: 'Lengkapi data aset dengan benar.' });
    }
    if (spesifikasi === null || keterangan === null) {
      return res.status(400).json({ error: 'Spesifikasi atau keterangan terlalu panjang.' });
    }
    if (!v.isDataImage(foto)) {
      return res.status(400).json({ error: 'Format foto tidak valid.' });
    }

    const kategori = await resolveKategori(body, a);
    if (!kategori) {
      return res.status(400).json({ error: 'Kategori aset tidak valid.' });
    }
    if (!(await lokasiTerdaftar(lokasi))) {
      return res.status(400).json({ error: 'Lokasi belum terdaftar. Tambahkan lokasi terlebih dahulu melalui dashboard.' });
    }

    const statusAdmin = v.STATUS_ASET.includes(body.status_admin) ? body.status_admin : 'Tersedia';

    const dipinjam = a.jumlah_total - a.jumlah_tersedia - a.jumlah_rusak;
    const newTersedia = newTotal - dipinjam - newRusak;

    if (newTersedia < 0) {
      return res.status(400).json({
        error: 'Jumlah total tidak cukup untuk menampung unit yang sedang dipinjam (' + dipinjam + ') dan rusak (' + newRusak + ').'
      });
    }

    const finalKode = await db.transaction(async (tx) => {
      let kode = a.kode;
      if (kategori !== a.kategori) kode = await nextKodeForKategori(tx, kategori);
      await tx.execute(
        `UPDATE assets SET kode=?, nama=?, kategori=?, jumlah_total=?, jumlah_tersedia=?, jumlah_rusak=?, lokasi=?, status_admin=?, spesifikasi=?, foto=?, keterangan=?
         WHERE id=?`,
        [kode, nama, kategori, newTotal, newTersedia, newRusak, lokasi, statusAdmin, spesifikasi, foto || '', keterangan, id]
      );
      return kode;
    });
    res.json({ ok: true, kode: finalKode });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const id = v.int(req.params.id, 1, 2147483647);
    if (!id) return res.status(400).json({ error: 'ID aset tidak valid.' });
    const a = await db.queryOne('SELECT * FROM assets WHERE id=?', [id]);
    if (!a) return res.status(404).json({ error: 'Aset tidak ditemukan.' });

    const dipinjam = a.jumlah_total - a.jumlah_tersedia - a.jumlah_rusak;
    if (dipinjam > 0) {
      return res.status(400).json({ error: 'Tidak bisa menghapus, masih ada unit yang sedang dipinjam.' });
    }

    const refs = await db.queryOne('SELECT COUNT(*) c FROM loan_items WHERE asset_id=?', [id]);
    if (refs && Number(refs.c) > 0) {
      return res.status(409).json({ error: 'Aset memiliki riwayat peminjaman sehingga tidak dapat dihapus.' });
    }

    await db.execute('DELETE FROM assets WHERE id=?', [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

module.exports = router;
