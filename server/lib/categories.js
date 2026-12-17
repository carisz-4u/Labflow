const DEFAULT_CATEGORIES = [
  { kode: 'P1', nama: 'Peralatan 1' },
  { kode: 'P2', nama: 'Peralatan 2' },
  { kode: 'P3', nama: 'Peralatan 3' },
  { kode: 'BU', nama: 'Bahan Umum' },
  { kode: 'SPL', nama: 'Sarana Penunjang Lab' }
];

const KODE_BY_KODE = new Map(DEFAULT_CATEGORIES.map(c => [c.kode.toLowerCase(), c.kode]));
const KODE_BY_NAMA = new Map(DEFAULT_CATEGORIES.map(c => [c.nama.toLowerCase(), c.kode]));
const NAMA_BY_KODE = new Map(DEFAULT_CATEGORIES.map(c => [c.kode, c.nama]));

/** Terima kode (P1/BU/SPL) atau nama lama (Peralatan 1/Bahan Umum), hasilnya kode resmi. */
function normalizeKategori(value) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  if (KODE_BY_KODE.has(s.toLowerCase())) return KODE_BY_KODE.get(s.toLowerCase());
  if (KODE_BY_NAMA.has(s.toLowerCase())) return KODE_BY_NAMA.get(s.toLowerCase());
  const m = s.match(/^peralatan\s*(\d+)$/i);
  if (m) {
    const kode = 'P' + parseInt(m[1], 10);
    return KODE_BY_KODE.get(kode.toLowerCase()) || null;
  }
  return null;
}

function kategoriNama(value) {
  const kode = normalizeKategori(value);
  return kode ? NAMA_BY_KODE.get(kode) : '';
}

function kategoriLabel(value) {
  const kode = normalizeKategori(value);
  if (kode) return NAMA_BY_KODE.get(kode);
  const s = String(value ?? '').trim();
  return s || '-';
}

module.exports = {
  DEFAULT_CATEGORIES,
  normalizeKategori,
  kategoriNama,
  kategoriLabel
};
