const USERNAME_RE = /^[A-Za-z0-9._-]{3,32}$/;
const KODE_RE = /^[A-Za-z0-9._-]{1,50}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATA_IMAGE_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 2000000;

const ROLES = ['admin', 'user'];
const KATEGORI_USER = ['Dosen', 'Tendik', 'Mahasiswa'];
const STATUS_ASET = ['Tersedia', 'Maintenance'];

function str(value, max) {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s || s.length > max) return null;
  return s;
}

function optionalStr(value, max) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (s.length > max) return null;
  return s;
}

function int(value, min, max) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

function isIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function isDataImage(value) {
  if (value === undefined || value === null || value === '') return true;
  if (typeof value !== 'string' || value.length > MAX_IMAGE_CHARS) return false;
  return DATA_IMAGE_RE.test(value);
}

function isPassword(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128;
}

module.exports = {
  USERNAME_RE,
  KODE_RE,
  ROLES,
  KATEGORI_USER,
  STATUS_ASET,
  MAX_IMAGE_CHARS,
  str,
  optionalStr,
  int,
  isIsoDate,
  isDataImage,
  isPassword
};
