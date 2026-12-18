import { Router } from 'express';
import { query } from '../../db.js';
import { ah, bad, notFound, maskNik, page, bookingToken } from '../../http.js';
import { nowWIB, isDate } from '../../time.js';
import { expireUnpaid, loadBooking, publicBooking, policy } from '../../services/bookings.js';
import { originOf, ORIGIN_SQL, csv } from './common.js';
import { PAYMENT_METHODS } from '../../services/payments.js';

const r = Router();
const STATUSES = ['menunggu_bayar', 'lunas', 'dibatalkan'];

function filters(req) {
  const o = originOf(req);
  const where = [ORIGIN_SQL];
  const params = [o, o];
  if (req.query.date && isDate(String(req.query.date))) {
    where.push('s.depart_at BETWEEN ? AND ?');
    params.push(`${req.query.date} 00:00:00`, `${req.query.date} 23:59:59`);
  }
  if (req.query.route && Number(req.query.route)) {
    where.push('r.id = ?');
    params.push(Number(req.query.route));
  }
  if (req.query.payment && PAYMENT_METHODS[req.query.payment]) {
    where.push('b.payment_method = ?');
    params.push(req.query.payment);
  }
  const q = String(req.query.q || '').trim();
  if (q) {
    const digits = q.replace(/\D/g, '');
    where.push(`(b.code LIKE ? OR b.contact_name LIKE ? OR ${digits.length >= 6 ? "REPLACE(b.contact_phone, ' ', '') LIKE ?" : '0 = ?'}
                OR EXISTS (SELECT 1 FROM passengers px WHERE px.booking_code = b.code AND px.name LIKE ?))`);
    const like = `%${q}%`;
    params.push(like, like, digits.length >= 6 ? `%${digits.slice(-9)}%` : 1, like);
  }
  return { where, params };
}

const BASE_FROM = `FROM bookings b JOIN schedules s ON s.id = b.schedule_id JOIN routes r ON r.id = s.route_id`;

r.get('/', ah(async (req, res) => {
  await expireUnpaid();
  const { where, params } = filters(req);
  const counts = await query(`SELECT b.status, COUNT(*) AS n ${BASE_FROM} WHERE ${where.join(' AND ')} GROUP BY b.status`, params);
  const status = STATUSES.includes(req.query.status) ? req.query.status : null;
  const w = status ? [...where, 'b.status = ?'] : where;
  const p = status ? [...params, status] : params;
  const pg = page(req, 10);
  const [rows, [{ total }]] = await Promise.all([
    query(
      `SELECT b.code, b.status, b.total, b.contact_name, b.contact_phone, b.created_at, b.checked_in_at, s.depart_at, r.origin, r.destination
         ${BASE_FROM} WHERE ${w.join(' AND ')} ORDER BY b.created_at DESC LIMIT ? OFFSET ?`,
      [...p, pg.size, pg.offset],
    ),
    query(`SELECT COUNT(*) AS total ${BASE_FROM} WHERE ${w.join(' AND ')}`, p),
  ]);
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, Number(c.n)]));
  res.json({
    counts: { all: counts.reduce((s, c) => s + Number(c.n), 0), ...Object.fromEntries(STATUSES.map((s) => [s, byStatus[s] || 0])) },
    total: Number(total),
    page: pg.page,
    pageSize: pg.size,
    rows: rows.map((b) => ({
      code: b.code,
      status: b.status,
      total: b.total,
      name: b.contact_name,
      phone: b.contact_phone,
      route: `${b.origin} → ${b.destination}`,
      departAt: b.depart_at,
      checkedIn: Boolean(b.checked_in_at),
    })),
  });
}));

r.get('/export.csv', ah(async (req, res) => {
  await expireUnpaid();
  const { where, params } = filters(req);
  if (STATUSES.includes(req.query.status)) {
    where.push('b.status = ?');
    params.push(req.query.status);
  }
  const rows = await query(
    `SELECT b.code, b.status, b.contact_name, b.contact_phone, b.contact_email, r.origin, r.destination, s.depart_at, s.class_code,
            (SELECT GROUP_CONCAT(p.seat ORDER BY p.id SEPARATOR ' ') FROM passengers p WHERE p.booking_code = b.code) AS seats,
            b.total, b.payment_method, b.paid_at, b.created_at
       ${BASE_FROM} WHERE ${where.join(' AND ')} ORDER BY b.created_at DESC LIMIT 10000`,
    params,
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="pemesanan-${nowWIB().slice(0, 10)}.csv"`);
  res.send(csv(rows, [
    ['Kode', 'code'], ['Status', 'status'], ['Nama', 'contact_name'], ['WhatsApp', 'contact_phone'], ['Email', 'contact_email'],
    ['Asal', 'origin'], ['Tujuan', 'destination'], ['Berangkat', 'depart_at'], ['Kelas', 'class_code'], ['Kursi', 'seats'],
    ['Total', 'total'], ['Metode', 'payment_method'], ['Dibayar', 'paid_at'], ['Dibuat', 'created_at'],
  ]));
}));

async function detail(code) {
  const b = await loadBooking(String(code).toUpperCase());
  if (!b) throw notFound('Pesanan tidak ditemukan.');
  const data = publicBooking(b, { includeNik: true });
  data.passengers = data.passengers.map((p) => ({ ...p, nikMasked: maskNik(p.nik) }));
  data.ticketLink = `/pesanan/${b.code}?t=${bookingToken(b.code)}`;
  return data;
}

r.get('/:code', ah(async (req, res) => {
  await expireUnpaid();
  res.json(await detail(req.params.code));
}));

r.post('/:code/checkin', ah(async (req, res) => {
  const b = await loadBooking(String(req.params.code).toUpperCase());
  if (!b) throw notFound('Pesanan tidak ditemukan.');
  if (b.status !== 'lunas') throw bad('Hanya pesanan lunas yang bisa check-in.');
  if (b.checked_in_at) throw bad('Penumpang sudah check-in.');
  if (nowWIB() >= b.arrive_at) throw bad('Perjalanan ini sudah selesai.');
  await query('UPDATE bookings SET checked_in_at = ? WHERE code = ?', [nowWIB(), b.code]);
  res.json(await detail(b.code));
}));

// Pembayaran tunai di loket atau konfirmasi manual transfer.
r.post('/:code/confirm-payment', ah(async (req, res) => {
  await expireUnpaid();
  const b = await loadBooking(String(req.params.code).toUpperCase());
  if (!b) throw notFound('Pesanan tidak ditemukan.');
  if (b.status !== 'menunggu_bayar') throw bad('Pesanan ini tidak sedang menunggu pembayaran.');
  await query(`UPDATE bookings SET status = 'lunas', paid_at = ?, payment_method = COALESCE(payment_method, 'TUNAI') WHERE code = ?`, [nowWIB(), b.code]);
  res.json(await detail(b.code));
}));

r.post('/:code/cancel', ah(async (req, res) => {
  const b = await loadBooking(String(req.params.code).toUpperCase());
  if (!b) throw notFound('Pesanan tidak ditemukan.');
  const p = policy(b);
  if (!p.canCancel) throw bad('Pesanan ini tidak bisa dibatalkan.');
  await query(`UPDATE bookings SET status = 'dibatalkan', cancelled_at = ?, refund_amount = ? WHERE code = ?`, [nowWIB(), p.refundAmount, b.code]);
  res.json(await detail(b.code));
}));

export default r;
