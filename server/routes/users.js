const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');
const v = require('../lib/validate');

const router = express.Router();
router.use(authenticate, requireAdmin);

function normalizeUserInput(body) {
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const nama = typeof body.nama === 'string' ? body.nama.trim() : '';
  const role = typeof body.role === 'string' ? body.role.trim() : '';
  const kategori = typeof body.kategori === 'string' ? body.kategori.trim() : '';
  const identitas = body.identitas === undefined || body.identitas === null ? '-' : String(body.identitas).trim() || '-';

  if (!v.USERNAME_RE.test(username)) return { error: 'Username 3-32 karakter, hanya huruf, angka, titik, garis bawah, atau strip.' };
  if (!nama || nama.length > 255) return { error: 'Nama lengkap wajib diisi (maksimal 255 karakter).' };
  if (!v.ROLES.includes(role)) return { error: 'Role tidak valid.' };
  if (role === 'user' && !v.KATEGORI_USER.includes(kategori)) return { error: 'Kategori pengguna tidak valid.' };
  if (identitas.length > 100) return { error: 'NIP/NIM maksimal 100 karakter.' };

  return { username, nama, role, kategori: role === 'admin' ? null : kategori, identitas };
}

router.get('/', async (req, res) => {
  try {
    const rows = await db.query('SELECT id,username,nama,role,kategori,identitas FROM users ORDER BY username');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    const input = normalizeUserInput(body);
    if (input.error) return res.status(400).json({ error: input.error });
    if (!v.isPassword(body.password)) {
      return res.status(400).json({ error: 'Kata sandi minimal 8 dan maksimal 128 karakter.' });
    }

    const exists = await db.queryOne('SELECT id FROM users WHERE username=?', [input.username]);
    if (exists) return res.status(409).json({ error: 'Username sudah digunakan.' });

    const hash = await bcrypt.hash(body.password, 12);
    const info = await db.execute(
      'INSERT INTO users (username,password_hash,nama,role,kategori,identitas) VALUES (?,?,?,?,?,?)',
      [input.username, hash, input.nama, input.role, input.kategori, input.identitas]
    );
    res.status(201).json({ id: info.insertId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const id = v.int(req.params.id, 1, 2147483647);
    if (!id) return res.status(400).json({ error: 'ID pengguna tidak valid.' });

    const user = await db.queryOne('SELECT * FROM users WHERE id=?', [id]);
    if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    const body = req.body || {};
    const input = normalizeUserInput(body);
    if (input.error) return res.status(400).json({ error: input.error });
    if (body.password !== undefined && body.password !== '' && !v.isPassword(body.password)) {
      return res.status(400).json({ error: 'Kata sandi minimal 8 dan maksimal 128 karakter.' });
    }

    if (user.role === 'admin' && input.role !== 'admin') {
      const [{ c: adminCount }] = await db.query("SELECT COUNT(*) c FROM users WHERE role='admin'");
      if (adminCount <= 1) {
        return res.status(400).json({ error: 'Minimal harus ada satu akun admin.' });
      }
    }

    const dup = await db.queryOne('SELECT id FROM users WHERE username=? AND id<>?', [input.username, id]);
    if (dup) return res.status(409).json({ error: 'Username sudah digunakan.' });

    const passHash = body.password ? await bcrypt.hash(body.password, 12) : user.password_hash;
    await db.execute(
      'UPDATE users SET username=?, password_hash=?, nama=?, role=?, kategori=?, identitas=? WHERE id=?',
      [input.username, passHash, input.nama, input.role, input.kategori, input.identitas, id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const id = v.int(req.params.id, 1, 2147483647);
    if (!id) return res.status(400).json({ error: 'ID pengguna tidak valid.' });
    if (id === req.user.id) return res.status(400).json({ error: 'Tidak bisa menghapus akun yang sedang digunakan.' });

    const target = await db.queryOne('SELECT role FROM users WHERE id=?', [id]);
    if (!target) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    const [{ c: adminCount }] = await db.query("SELECT COUNT(*) c FROM users WHERE role='admin'");
    if (target.role === 'admin' && adminCount <= 1) {
      return res.status(400).json({ error: 'Minimal harus ada satu akun admin.' });
    }

    const refs = await db.queryOne(
      'SELECT (SELECT COUNT(*) FROM loans WHERE diajukan_oleh=? OR diproses_oleh=?) AS total',
      [id, id]
    );
    if (refs && Number(refs.total) > 0) {
      return res.status(409).json({ error: 'Pengguna masih memiliki riwayat peminjaman sehingga tidak dapat dihapus.' });
    }

    await db.execute('DELETE FROM users WHERE id=?', [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

module.exports = router;
