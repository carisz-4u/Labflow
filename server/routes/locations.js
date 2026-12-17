const express = require('express');
const db = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');
const v = require('../lib/validate');

const router = express.Router();
router.use(authenticate, requireAdmin);

router.get('/', async (req, res) => {
  try {
    const rows = await db.query(`
      SELECT l.id, l.nama, COUNT(a.id)::int AS jumlah_aset
      FROM locations l
      LEFT JOIN assets a ON lower(a.lokasi) = lower(l.nama)
      GROUP BY l.id, l.nama
      ORDER BY l.nama
    `);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const nama = v.str(req.body && req.body.nama, 255);
    if (!nama) return res.status(400).json({ error: 'Nama lokasi wajib diisi (maks 255 karakter).' });

    const dup = await db.queryOne('SELECT id FROM locations WHERE lower(nama)=lower(?)', [nama]);
    if (dup) return res.status(409).json({ error: 'Lokasi "' + nama + '" sudah ada.' });

    const info = await db.execute('INSERT INTO locations (nama) VALUES (?)', [nama]);
    res.status(201).json({ id: info.insertId, nama, jumlah_aset: 0 });
  } catch (err) {
    if (err && err.code === '23505') {
      return res.status(409).json({ error: 'Lokasi tersebut sudah ada.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

module.exports = router;
