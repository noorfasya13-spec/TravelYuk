import { createHmac, timingSafeEqual } from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const bad = (message, extra) => new HttpError(400, message, extra);
export const notFound = (message = 'Data tidak ditemukan.') => new HttpError(404, message);
export const conflict = (message, extra) => new HttpError(409, message, extra);

// Express 4 tidak menangkap error dari fungsi async; pembungkus ini meneruskannya ke handler error.
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16 || s.startsWith('ganti-dengan')) {
    if (process.env.VERCEL_ENV === 'production') throw new HttpError(500, 'JWT_SECRET belum diatur di server.');
    return 'travel-yuk-dev-secret-jangan-dipakai-di-produksi';
  }
  return s;
}

// Token akses pesanan untuk pelanggan (tanpa akun). Dibagikan lewat tautan e-tiket.
export function bookingToken(code) {
  return createHmac('sha256', secret()).update(`booking:${code}`).digest('base64url').slice(0, 24);
}

export function checkBookingToken(code, token) {
  if (!token || typeof token !== 'string') return false;
  const a = Buffer.from(bookingToken(code));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- validasi & format ----------
export function str(v, { max = 160, required = true, name = 'Kolom' } = {}) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw bad(`${name} wajib diisi.`);
  if (s.length > max) throw bad(`${name} terlalu panjang (maks. ${max} karakter).`);
  return s;
}

export function int(v, { min = -Infinity, max = Infinity, name = 'Angka' } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name} tidak valid.`);
  return n;
}

export function normalizePhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `62${d.slice(1)}`;
  if (d.startsWith('8')) d = `62${d}`;
  if (!/^628\d{7,12}$/.test(d)) throw bad('Nomor WhatsApp tidak valid. Contoh: 0812 7788 4521.');
  const rest = d.slice(2);
  return `+62 ${rest.slice(0, 3)} ${rest.slice(3, 7)} ${rest.slice(7)}`.trim();
}

export function phoneDigits(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `62${d.slice(1)}`;
  return d;
}

export function email(v, { required = true } = {}) {
  const s = str(v, { name: 'Email', required, max: 160 }).toLowerCase();
  if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw bad('Format email tidak valid.');
  return s;
}

export function maskNik(nik) {
  if (!nik) return '';
  return `${nik.slice(0, 4)} •••• •••• ${nik.slice(-4)}`;
}

export function maskPhone(p) {
  if (!p) return '';
  return p.replace(/(\d{4})(?=\s*$)/, (m) => m).replace(/(\+62 \d{3}) (\d{4})/, '$1 ••••');
}

export function page(req, size = 10) {
  const p = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  return { page: p, size, offset: (p - 1) * size };
}
