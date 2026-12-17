const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { authenticate, SECRET } = require('../middleware/auth');

const router = express.Router();
const DUMMY_HASH = bcrypt.hashSync('asetlab-invalid-login-placeholder', 10);

router.post('/login', async (req, res) => {
  try {
    const body = req.body || {};
    if (typeof body.username !== 'string' || typeof body.password !== 'string') {
      return res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
    }
    const username = body.username.trim();
    const password = body.password;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
    }
    if (username.length > 100 || password.length > 128) {
      return res.status(400).json({ error: 'Username atau kata sandi tidak valid.' });
    }

    const user = await db.queryOne('SELECT * FROM users WHERE username = ?', [username]);
    const hash = user ? user.password_hash : DUMMY_HASH;
    const match = await bcrypt.compare(password, hash);
    if (!user || !match) {
      return res.status(401).json({ error: 'Username atau kata sandi salah.' });
    }

    const payload = {
      id: user.id, username: user.username, nama: user.nama,
      role: user.role, kategori: user.kategori, identitas: user.identitas
    };
    const token = jwt.sign(payload, SECRET, { algorithm: 'HS256', expiresIn: '8h' });
    res.json({ token, user: payload });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
