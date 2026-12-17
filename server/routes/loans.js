const express = require('express');
const db = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');
const v = require('../lib/validate');
const categories = require('../lib/categories');

const router = express.Router();
router.use(authenticate);

function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/** Kode lokasi barang: "Lab NetSec" -> "NSC", "Lab IoT" -> "IOT". */
function locationCode(lokasi) {
  const s = String(lokasi || '').toLowerCase();
  const map = [
    [/netsec|net\s*sec|jaringan|network|keamanan/, 'NSC'],
    [/iot/, 'IOT'],
    [/komputer/, 'KOM'],
    [/elektronika|elektro/, 'ELE'],
    [/biologi/, 'BIO'],
    [/gudang/, 'GUD']
  ];
  for (const [re, code] of map) if (re.test(s)) return code;

  const cleaned = String(lokasi || '')
    .replace(/\b(laboratorium|lab\.?|ruang|gedung)\b/gi, ' ')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .trim();
  const word = cleaned.split(/\s+/).filter(Boolean)[0];
  if (!word) return 'LAI';
  return word.slice(0, 3).toUpperCase();
}

/** Kode kategori barang: P1/P2/P3/BU/SPL. Data lama berupa nama tetap diterima. */
function kategoriCode(kategori) {
  return categories.normalizeKategori(kategori) || 'X';
}

/** ID unik barang pada tabel assets. */
function idBarang(asset) {
  if (!asset) return 0;
  const n = Number(asset.id);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Kode jenis peminjam: mahasiswa -> mhs, dosen -> dsn, tendik -> tdk. */
function peminjamCode(kategori) {
  const s = String(kategori || '').toLowerCase();
  if (s.startsWith('dosen')) return 'dsn';
  if (s.startsWith('tendik')) return 'tdk';
  if (s.startsWith('mahasiswa') || s.startsWith('mhs')) return 'mhs';
  return 'usr';
}

/** Tanggal peminjaman pada kode: ddmmYY, mis. 2026-11-20 -> 201126. */
function tanggalCode(iso) {
  const [y, m, d] = String(iso || '').split('-');
  if (!y || !m || !d) return todayISO().split('-').reverse().join('').slice(0, 6);
  return d + m + y.slice(-2);
}

/**
 * Kode unik peminjaman: <lokasi><peminjam><kategori>.<asset_id>.<ddmmyy>
 * Contoh: NSCmhsP1.3.181126 (3 = assets.id)
 * Jika kombinasi tersebut sudah dipakai pada tanggal yang sama: ...-2, ...-3.
 */
async function generateLoanKode(tx, asset, kategoriPeminjam, tanggalPinjam) {
  const base = locationCode(asset && asset.lokasi) +
    peminjamCode(kategoriPeminjam) +
    kategoriCode(asset && asset.kategori) +
    '.' + idBarang(asset) +
    '.' + tanggalCode(tanggalPinjam);

  let kode = base;
  let urutan = 1;
  while (await tx.queryOne('SELECT id FROM loans WHERE kode=?', [kode])) {
    urutan += 1;
    kode = base + '-' + urutan;
  }
  return kode;
}

function statusLabel(loan) {
  if (loan.status === 'Dikembalikan') return 'Dikembalikan';
  if (loan.status === 'Menunggu Konfirmasi') return 'Menunggu Konfirmasi Admin';
  if (loan.tanggal_rencana_kembali < todayISO()) return 'Terlambat';
  return 'Dipinjam';
}

async function attach(loan) {
  loan.items = await db.query('SELECT * FROM loan_items WHERE loan_id=?', [loan.id]);
  loan.status_label = statusLabel(loan);
  return loan;
}

function fail(res, err, fallback) {
  if (err && err.code) {
    console.error(err);
    return res.status(400).json({ error: fallback });
  }
  return res.status(400).json({ error: err.message || fallback });
}

router.get('/', async (req, res) => {
  try {
    const purged = await db.purgeReturnedLoans();
    if (purged) console.log('[loans] Menghapus ' + purged + ' history peminjaman yang dikembalikan lebih dari 2 minggu lalu.');
    const { q, status } = req.query;
    let rows = await db.query('SELECT * FROM loans ORDER BY tanggal_pinjam DESC, id DESC');
    if (req.user.role !== 'admin') rows = rows.filter(l => l.diajukan_oleh === req.user.id);
    rows = await Promise.all(rows.map(attach));
    if (q && typeof q === 'string' && q.length <= 100) {
      const s = q.toLowerCase();
      rows = rows.filter(l => l.kode.toLowerCase().includes(s) || l.nama_peminjam.toLowerCase().includes(s));
    }
    if (status && typeof status === 'string') rows = rows.filter(l => l.status_label === status);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const id = v.int(req.params.id, 1, 2147483647);
    if (!id) return res.status(400).json({ error: 'ID peminjaman tidak valid.' });
    const loan = await db.queryOne('SELECT * FROM loans WHERE id=?', [id]);
    if (!loan) return res.status(404).json({ error: 'Data peminjaman tidak ditemukan.' });
    if (req.user.role !== 'admin' && loan.diajukan_oleh !== req.user.id) {
      return res.status(403).json({ error: 'Tidak memiliki akses ke data ini.' });
    }
    res.json(await attach(loan));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    let kategori_peminjam = typeof body.kategori_peminjam === 'string' ? body.kategori_peminjam.trim() : '';
    const nama_peminjam = typeof body.nama_peminjam === 'string' ? body.nama_peminjam.trim() : '';
    const identitas_peminjam = body.identitas_peminjam === undefined ? '' : String(body.identitas_peminjam).trim();
    const kontak = body.kontak === undefined ? '' : String(body.kontak).trim();
    const tanggal_pinjam = body.tanggal_pinjam;
    const tanggal_rencana_kembali = body.tanggal_rencana_kembali;
    const keperluan = typeof body.keperluan === 'string' ? body.keperluan.trim() : '';
    const items = body.items;

    if (req.user.role === 'user') {
      kategori_peminjam = req.user.kategori;
    }

    if (!nama_peminjam || !kategori_peminjam || !identitas_peminjam || !kontak ||
        !tanggal_pinjam || !tanggal_rencana_kembali || !keperluan) {
      return res.status(400).json({ error: 'Lengkapi seluruh data peminjam.' });
    }
    if (!v.KATEGORI_USER.includes(kategori_peminjam)) {
      return res.status(400).json({ error: 'Kategori peminjam tidak valid.' });
    }
    if (!/^[A-Za-zÀ-ÿ\s.,'-]+$/.test(nama_peminjam)) {
      return res.status(400).json({ error: 'Nama peminjam hanya boleh berisi huruf.' });
    }
    if (!/^\d+$/.test(identitas_peminjam)) {
      return res.status(400).json({ error: 'NIP/NIM hanya boleh berisi angka.' });
    }
    if (!/^\d+$/.test(kontak)) {
      return res.status(400).json({ error: 'Nomor HP/kontak hanya boleh berisi angka.' });
    }
    if (!v.isIsoDate(tanggal_pinjam) || !v.isIsoDate(tanggal_rencana_kembali)) {
      return res.status(400).json({ error: 'Tanggal tidak valid.' });
    }
    if (tanggal_rencana_kembali < tanggal_pinjam) {
      return res.status(400).json({ error: 'Rencana tanggal kembali tidak boleh sebelum tanggal pinjam.' });
    }
    if (!Array.isArray(items) || !items.length || items.length > 50) {
      return res.status(400).json({ error: 'Pilih minimal satu dan maksimal 50 barang untuk dipinjam.' });
    }

    const LIMITS = { nama: 25, identitas: 20, kontak: 16, keperluan: 150, barang: 20 };
    if (nama_peminjam.length > LIMITS.nama) {
      return res.status(400).json({ error: 'Nama peminjam maksimal ' + LIMITS.nama + ' karakter.' });
    }
    if (identitas_peminjam.length > LIMITS.identitas) {
      return res.status(400).json({ error: 'NIP/NIM maksimal ' + LIMITS.identitas + ' karakter.' });
    }
    if (kontak.length > LIMITS.kontak) {
      return res.status(400).json({ error: 'Nomor HP/kontak maksimal ' + LIMITS.kontak + ' karakter.' });
    }
    if (keperluan.length > LIMITS.keperluan) {
      return res.status(400).json({ error: 'Keperluan maksimal ' + LIMITS.keperluan + ' karakter.' });
    }

    const normalizedItems = [];
    for (const it of items) {
      const qty = v.int(it && it.jumlah, 1, 10000);
      if (!qty) return res.status(400).json({ error: 'Jumlah barang tidak valid.' });
      const assetId = it.asset_id === undefined || it.asset_id === null || it.asset_id === ''
        ? null
        : v.int(it.asset_id, 1, 2147483647);
      if (it.asset_id !== undefined && it.asset_id !== null && it.asset_id !== '' && !assetId) {
        return res.status(400).json({ error: 'Aset tidak valid.' });
      }
      if (!assetId) {
        const nama = typeof it.nama === 'string' ? it.nama.trim() : '';
        if (!nama) return res.status(400).json({ error: 'Nama barang tidak boleh kosong.' });
        if (nama.length > LIMITS.barang) {
          return res.status(400).json({ error: 'Nama barang tidak terdaftar maksimal ' + LIMITS.barang + ' karakter.' });
        }
        normalizedItems.push({ asset_id: null, nama, jumlah: qty });
      } else {
        normalizedItems.push({ asset_id: assetId, nama: null, jumlah: qty });
      }
    }

    const loanId = await db.transaction(async (tx) => {
      const totals = {};
      normalizedItems.forEach(it => {
        if (it.asset_id) totals[it.asset_id] = (totals[it.asset_id] || 0) + it.jumlah;
      });
      const assetMap = {};
      for (const assetId in totals) {
        const a = await tx.queryOne(
          'SELECT a.* FROM assets a WHERE a.id=?',
          [assetId]
        );
        if (!a) throw new Error('Salah satu aset tidak ditemukan.');
        if (a.status_admin === 'Maintenance') {
          throw new Error('"' + a.nama + '" sedang dalam status Maintenance dan tidak bisa dipinjam.');
        }
        if (totals[assetId] > a.jumlah_tersedia) {
          throw new Error('Jumlah "' + a.nama + '" melebihi stok tersedia (' + a.jumlah_tersedia + ').');
        }
        assetMap[assetId] = a;
      }

      const primaryItem = normalizedItems.find(it => it.asset_id);
      const primaryAsset = primaryItem ? assetMap[String(primaryItem.asset_id)] : null;
      const kode = await generateLoanKode(tx, primaryAsset, kategori_peminjam, tanggal_pinjam);

      const info = await tx.execute(
        `INSERT INTO loans (kode,tanggal_pinjam,tanggal_rencana_kembali,nama_peminjam,kategori_peminjam,identitas_peminjam,kontak,keperluan,status,diajukan_oleh)
         VALUES (?,?,?,?,?,?,?,?, 'Dipinjam', ?)`,
        [kode, tanggal_pinjam, tanggal_rencana_kembali, nama_peminjam, kategori_peminjam, identitas_peminjam, kontak, keperluan, req.user.id]
      );
      const newId = info.insertId;

      for (const it of normalizedItems) {
        if (it.asset_id) {
          const a = assetMap[String(it.asset_id)];
          await tx.execute('INSERT INTO loan_items (loan_id,asset_id,nama_snapshot,jumlah) VALUES (?,?,?,?)', [newId, it.asset_id, a.nama, it.jumlah]);
          await tx.execute('UPDATE assets SET jumlah_tersedia = jumlah_tersedia - ? WHERE id=?', [it.jumlah, it.asset_id]);
        } else {
          // barang tidak terdaftar: tidak ada asset_id, tidak memengaruhi stok
          await tx.execute('INSERT INTO loan_items (loan_id,asset_id,nama_snapshot,jumlah) VALUES (?,NULL,?,?)', [newId, it.nama, it.jumlah]);
        }
      }
      return newId;
    });

    const loan = await db.queryOne('SELECT * FROM loans WHERE id=?', [loanId]);
    res.status(201).json(await attach(loan));
  } catch (err) {
    fail(res, err, 'Gagal membuat peminjaman.');
  }
});


router.post('/:id/kembalikan', async (req, res) => {
  try {
    const id = v.int(req.params.id, 1, 2147483647);
    if (!id) return res.status(400).json({ error: 'ID peminjaman tidak valid.' });
    const body = req.body || {};
    const items = body.items;
    const catatan = body.catatan === undefined || body.catatan === null ? '' : v.optionalStr(body.catatan, 2000);
    const foto_pengembalian = body.foto_pengembalian === undefined || body.foto_pengembalian === null
      ? null
      : body.foto_pengembalian;

    const loan = await db.queryOne('SELECT * FROM loans WHERE id=?', [id]);
    if (!loan) return res.status(404).json({ error: 'Data peminjaman tidak ditemukan.' });
    if (req.user.role !== 'admin' && loan.diajukan_oleh !== req.user.id) {
      return res.status(403).json({ error: 'Tidak memiliki akses ke data ini.' });
    }
    if (loan.status !== 'Dipinjam') {
      return res.status(400).json({ error: 'Peminjaman ini tidak dalam status yang bisa dikembalikan.' });
    }
    if (!Array.isArray(items) || !items.length || items.length > 50) {
      return res.status(400).json({ error: 'Data kondisi pengembalian tidak lengkap.' });
    }
    if (catatan === null) return res.status(400).json({ error: 'Catatan pengembalian maksimal 2000 karakter.' });
    if (!v.isDataImage(foto_pengembalian)) {
      return res.status(400).json({ error: 'Format foto pengembalian tidak valid.' });
    }

    const loanItems = await db.query('SELECT id FROM loan_items WHERE loan_id=?', [id]);
    const expectedIds = new Set(loanItems.map((row) => row.id));
    const seenIds = new Set();
    for (const it of items) {
      const loanItemId = v.int(it && it.loan_item_id, 1, 2147483647);
      if (!loanItemId || !expectedIds.has(loanItemId) || seenIds.has(loanItemId)) {
        return res.status(400).json({ error: 'Item peminjaman tidak valid.' });
      }
      if (it.kondisi !== 'Baik' && it.kondisi !== 'Rusak') {
        return res.status(400).json({ error: 'Kondisi pengembalian tidak valid.' });
      }
      seenIds.add(loanItemId);
    }
    if (seenIds.size !== expectedIds.size) {
      return res.status(400).json({ error: 'Semua item peminjaman harus dicantumkan.' });
    }

    const isAdmin = req.user.role === 'admin';

    await db.transaction(async (tx) => {
      for (const it of items) {
        const li = await tx.queryOne('SELECT * FROM loan_items WHERE id=? AND loan_id=?', [it.loan_item_id, id]);
        if (!li) throw new Error('Item peminjaman tidak valid.');
        const kondisi = it.kondisi;
        await tx.execute('UPDATE loan_items SET kondisi_kembali=? WHERE id=?', [kondisi, li.id]);

        if (isAdmin && li.asset_id) {
          if (kondisi === 'Baik') {
            await tx.execute('UPDATE assets SET jumlah_tersedia = jumlah_tersedia + ? WHERE id=?', [li.jumlah, li.asset_id]);
          } else {
            await tx.execute('UPDATE assets SET jumlah_rusak = jumlah_rusak + ? WHERE id=?', [li.jumlah, li.asset_id]);
          }
        }
      }

      if (isAdmin) {
        await tx.execute(
          `UPDATE loans SET status='Dikembalikan', tanggal_kembali_aktual=?, tanggal_dikembalikan=CURRENT_TIMESTAMP, catatan_pengembalian=?, foto_pengembalian=?, diproses_oleh=? WHERE id=?`,
          [todayISO(), catatan, foto_pengembalian, req.user.id, id]
        );
      } else {
        await tx.execute(
          `UPDATE loans SET status='Menunggu Konfirmasi', tanggal_kembali_aktual=?, catatan_pengembalian=?, foto_pengembalian=? WHERE id=?`,
          [todayISO(), catatan, foto_pengembalian, id]
        );
      }
    });

    const updated = await db.queryOne('SELECT * FROM loans WHERE id=?', [id]);
    res.json(await attach(updated));
  } catch (err) {
    fail(res, err, 'Gagal memproses pengembalian.');
  }
});


router.post('/:id/konfirmasi', requireAdmin, async (req, res) => {
  try {
    const id = v.int(req.params.id, 1, 2147483647);
    if (!id) return res.status(400).json({ error: 'ID peminjaman tidak valid.' });
    const loan = await db.queryOne('SELECT * FROM loans WHERE id=?', [id]);
    if (!loan) return res.status(404).json({ error: 'Data peminjaman tidak ditemukan.' });
    if (loan.status !== 'Menunggu Konfirmasi') {
      return res.status(400).json({ error: 'Peminjaman ini tidak sedang menunggu konfirmasi.' });
    }

    await db.transaction(async (tx) => {
      const items = await tx.query('SELECT * FROM loan_items WHERE loan_id=?', [id]);
      for (const li of items) {
        if (!li.asset_id) continue;
        if (li.kondisi_kembali === 'Rusak') {
          await tx.execute('UPDATE assets SET jumlah_rusak = jumlah_rusak + ? WHERE id=?', [li.jumlah, li.asset_id]);
        } else {
          await tx.execute('UPDATE assets SET jumlah_tersedia = jumlah_tersedia + ? WHERE id=?', [li.jumlah, li.asset_id]);
        }
      }
      await tx.execute(`UPDATE loans SET status='Dikembalikan', tanggal_dikembalikan=CURRENT_TIMESTAMP, diproses_oleh=? WHERE id=?`, [req.user.id, id]);
    });

    const updated = await db.queryOne('SELECT * FROM loans WHERE id=?', [id]);
    res.json(await attach(updated));
  } catch (err) {
    fail(res, err, 'Gagal mengonfirmasi pengembalian.');
  }
});


router.post('/:id/tolak', requireAdmin, async (req, res) => {
  try {
    const id = v.int(req.params.id, 1, 2147483647);
    if (!id) return res.status(400).json({ error: 'ID peminjaman tidak valid.' });
    const loan = await db.queryOne('SELECT * FROM loans WHERE id=?', [id]);
    if (!loan) return res.status(404).json({ error: 'Data peminjaman tidak ditemukan.' });
    if (loan.status !== 'Menunggu Konfirmasi') {
      return res.status(400).json({ error: 'Peminjaman ini tidak sedang menunggu konfirmasi.' });
    }

    await db.transaction(async (tx) => {
      await tx.execute('UPDATE loan_items SET kondisi_kembali=NULL WHERE loan_id=?', [id]);
      await tx.execute(`UPDATE loans SET status='Dipinjam', tanggal_kembali_aktual=NULL, tanggal_dikembalikan=NULL, catatan_pengembalian='', foto_pengembalian=NULL WHERE id=?`, [id]);
    });

    const updated = await db.queryOne('SELECT * FROM loans WHERE id=?', [id]);
    res.json(await attach(updated));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

module.exports = router;
