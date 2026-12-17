require('dotenv').config();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('[fatal] JWT_SECRET wajib diatur di .env dan minimal 32 karakter.');
  process.exit(1);
}

const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const db = require('./db');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const assetRoutes = require('./routes/assets');
const locationRoutes = require('./routes/locations');
const loanRoutes = require('./routes/loans');
const dashboardRoutes = require('./routes/dashboard');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const isProd = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 'loopback');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: null
    }
  },
  crossOriginEmbedderPolicy: false,
  frameguard: { action: 'deny' },
  hsts: isProd ? { maxAge: 15552000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'no-referrer' }
}));

const allowedOrigins = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (allowedOrigins.length) {
  app.use(cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600
  }));
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip || '0.0.0.0') + ':' + String((req.body && req.body.username) || '').toLowerCase(),
  handler: (req, res) => res.status(429).json({ error: 'Terlalu banyak percobaan login. Coba lagi nanti.' })
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip || '0.0.0.0')
});

app.use('/api/auth/login', loginLimiter);
app.use('/api', apiLimiter);
app.use(express.json({ limit: '5mb', strict: true }));

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.use('/api', (req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`);
  });
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use(express.static(path.join(__dirname, '..', 'public'), {
  dotfiles: 'ignore',
  index: 'index.html',
  setHeaders(res, filePath) {
    if (/\.(css|js|png|jpe?g|webp|gif|svg|woff2?)$/i.test(filePath)) {
      res.setHeader('Cache-Control', isProd ? 'public, max-age=3600' : 'no-cache');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Ukuran permintaan terlalu besar.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Format JSON tidak valid.' });
  }
  console.error('[error]', err.message);
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

db.ready()
  .then(() => {
    const purgeReturned = () => {
      db.purgeReturnedLoans()
        .then((n) => { if (n) console.log('[loans] Menghapus ' + n + ' history peminjaman yang dikembalikan lebih dari 2 minggu lalu.'); })
        .catch((err) => console.error('[loans] Gagal membersihkan history peminjaman:', err.message));
    };
    purgeReturned();
    const purgeTimer = setInterval(purgeReturned, 60 * 60 * 1000);
    purgeTimer.unref();

    const server = app.listen(PORT, HOST, () => {
      console.log('===================================================');
      console.log(' Website berjalan di http://' + HOST + ':' + PORT);
      console.log(' Autentikasi dan akses publik siap digunakan.');
      console.log('===================================================');
    });

    server.on('error', (err) => {
      console.error('[fatal] Gagal menjalankan server: ' + err.message);
      process.exit(1);
    });

    const shutdown = (signal) => {
      console.log(`[server] ${signal} diterima, menutup koneksi...`);
      clearInterval(purgeTimer);
      server.close(async () => {
        try { await db.close(); } catch (e) { /* ignore */ }
        process.exit(0);
      });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  })
  .catch((err) => {
    console.error('===================================================');
    console.error(' GAGAL TERHUBUNG KE DATABASE POSTGRESQL');
    console.error('===================================================');
    console.error(' Pesan error: ' + err.message);
    console.error('');
    console.error(' Periksa hal berikut:');
    console.error(' 1. Apakah PostgreSQL server sudah menyala di komputer/servermu?');
    console.error(' 2. Apakah pengaturan di file .env (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME) sudah benar?');
    console.error(' 3. Kalau belum ada file .env, salin dari .env.example lalu sesuaikan.');
    console.error('===================================================');
    process.exit(1);
  });
