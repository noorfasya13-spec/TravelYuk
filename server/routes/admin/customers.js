import { Router } from 'express';
import { query, one } from '../../db.js';
import { ah, notFound, str, page } from '../../http.js';
import { nowWIB, todayWIB, addDays } from '../../time.js';
import { csv } from './common.js';

const r = Router();
const RUTIN_MIN_TRIPS = 5;

// Ringkasan per pelanggan dari pesanan lunas. Pesanan diagregasi dulu per pelanggan lalu
// di-join; LEFT JOIN langsung + GROUP BY membuat MariaDB memilih rencana yang sangat lambat.
// Hasilnya dibungkus sebagai tabel turunan `t`, jadi filter dan urutan cukup memakai kolom biasa.
const STATS_FROM = `
  FROM (
    SELECT cu.id, cu.name, cu.phone, cu.email, cu.created_at,
           COALESCE(x.trips, 0) AS trips, COALESCE(x.spent, 0) AS spent, x.last_trip
      FROM customers cu
      LEFT JOIN (SELECT b.customer_id, COUNT(*) AS trips, SUM(b.total) AS spent, MAX(s.depart_at) AS last_trip
                   FROM bookings b JOIN schedules s ON s.id = b.schedule_id
                  WHERE b.status = 'lunas' GROUP BY b.customer_id) x ON x.customer_id = cu.id
  ) t`;
const STATS_SQL = `SELECT t.* ${STATS_FROM}`;

function where(req) {
  const w = [];
  const params = [];
  const q = String(req.query.q || '').trim();
  if (q) {
    const digits = q.replace(/\D/g, '');
    w.push(`(t.name LIKE ? OR t.email LIKE ? OR ${digits.length >= 6 ? "REPLACE(t.phone, ' ', '') LIKE ?" : '0 = ?'})`);
    params.push(`%${q}%`, `%${q}%`, digits.length >= 6 ? `%${digits.slice(-9)}%` : 1);
  }
  if (req.query.city && /^[A-Z]{3}$/.test(req.query.city)) {
    w.push('EXISTS (SELECT 1 FROM bookings bx JOIN schedules sx ON sx.id = bx.schedule_id JOIN routes rx ON rx.id = sx.route_id WHERE bx.customer_id = t.id AND rx.origin = ?)');
    params.push(req.query.city);
  }
  const today = todayWIB();
  switch (req.query.segment) {
    case 'rutin': w.push(`t.trips >= ${RUTIN_MIN_TRIPS}`); break;
    case 'aktif': w.push('t.last_trip >= ?'); params.push(`${addDays(today, -30)} 00:00:00`); break;
    case 'baru': w.push('t.trips <= 1'); break;
    case 'pasif': w.push('(t.last_trip IS NULL OR t.last_trip < ?)'); params.push(`${addDays(today, -90)} 00:00:00`); break;
    default: break;
  }
  return { sql: w.length ? `WHERE ${w.join(' AND ')}` : '', params };
}

const SORTS = {
  terakhir: 't.last_trip IS NULL, t.last_trip DESC',
  trip: 't.trips DESC',
  transaksi: 't.spent DESC',
  nama: 't.name',
};

async function favoriteRoutes(ids) {
  if (!ids.length) return {};
  const rows = await query(
    `SELECT b.customer_id, r.origin, r.destination, COUNT(*) AS n FROM bookings b
       JOIN schedules s ON s.id = b.schedule_id JOIN routes r ON r.id = s.route_id
      WHERE b.status = 'lunas' AND b.customer_id IN (?) GROUP BY b.customer_id, r.origin, r.destination`,
    [ids],
  );
  const fav = {};
  for (const x of rows) if (!fav[x.customer_id] || x.n > fav[x.customer_id].n) fav[x.customer_id] = x;
  return Object.fromEntries(Object.entries(fav).map(([k, v]) => [k, `${v.origin} → ${v.destination}`]));
}

r.get('/', ah(async (req, res) => {
  const w = where(req);
  const sort = SORTS[req.query.sort] || SORTS.terakhir;
  const pg = page(req, 10);
  const base = `${STATS_SQL} ${w.sql}`;
  const [rows, [{ total }], summary] = await Promise.all([
    query(`${base} ORDER BY ${sort}, t.id LIMIT ? OFFSET ?`, [...w.params, pg.size, pg.offset]),
    query(`SELECT COUNT(*) AS total FROM (${base}) c`, w.params),
    one(
      `SELECT COUNT(*) AS total,
              SUM(t.created_at >= ?) AS new_week,
              SUM(t.last_trip >= ?) AS active30,
              SUM(t.trips >= ${RUTIN_MIN_TRIPS}) AS rutin,
              AVG(t.trips) AS avg_trips
         ${STATS_FROM}`,
      [`${addDays(todayWIB(), -7)} 00:00:00`, `${addDays(todayWIB(), -30)} 00:00:00`],
    ),
  ]);
  const fav = await favoriteRoutes(rows.map((x) => x.id));
  res.json({
    summary: {
      total: Number(summary.total),
      newThisWeek: Number(summary.new_week || 0),
      active30: Number(summary.active30 || 0),
      active30Pct: summary.total ? Math.round((summary.active30 / summary.total) * 100) : 0,
      rutin: Number(summary.rutin || 0),
      avgTrips: Number(Number(summary.avg_trips || 0).toFixed(1)),
    },
    total: Number(total),
    page: pg.page,
    pageSize: pg.size,
    rows: rows.map((x) => ({
      id: x.id, name: x.name, phone: x.phone, trips: Number(x.trips), spent: Number(x.spent), lastTrip: x.last_trip, favoriteRoute: fav[x.id] || null,
    })),
  });
}));

r.get('/export.csv', ah(async (req, res) => {
  const w = where(req);
  const rows = await query(`${STATS_SQL} ${w.sql} ORDER BY t.name LIMIT 20000`, w.params);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="pelanggan-${nowWIB().slice(0, 10)}.csv"`);
  res.send(csv(rows, [['Nama', 'name'], ['WhatsApp', 'phone'], ['Email', 'email'], ['Trip', 'trips'], ['Total transaksi', 'spent'], ['Terakhir naik', 'last_trip'], ['Pelanggan sejak', 'created_at']]));
}));

r.get('/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  const c = await one(`${STATS_SQL} WHERE t.id = ?`, [id]);
  if (!c) throw notFound('Pelanggan tidak ditemukan.');
  const extra = await one('SELECT note FROM customers WHERE id = ?', [id]);
  const history = await query(
    `SELECT b.code, b.status, b.total, s.depart_at, s.class_code, cl.name AS class_name, co.name AS origin_name, cd.name AS destination_name,
            (SELECT GROUP_CONCAT(p.seat ORDER BY p.id SEPARATOR ', ') FROM passengers p WHERE p.booking_code = b.code) AS seats
       FROM bookings b JOIN schedules s ON s.id = b.schedule_id JOIN routes r ON r.id = s.route_id
       JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination JOIN bus_classes cl ON cl.code = s.class_code
      WHERE b.customer_id = ? ORDER BY s.depart_at DESC LIMIT 20`,
    [id],
  );
  const seat = await one(
    `SELECT p.seat, COUNT(*) AS n FROM passengers p JOIN bookings b ON b.code = p.booking_code
      WHERE b.customer_id = ? AND b.status = 'lunas' AND p.name = ? GROUP BY p.seat ORDER BY n DESC LIMIT 1`,
    [id, c.name],
  );
  const now = nowWIB();
  res.json({
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    since: c.created_at,
    note: extra.note,
    trips: Number(c.trips),
    spent: Number(c.spent),
    favoriteSeat: seat?.seat || null,
    segment: Number(c.trips) >= RUTIN_MIN_TRIPS ? 'rutin' : Number(c.trips) <= 1 ? 'baru' : 'aktif',
    history: history.map((b) => ({
      code: b.code,
      route: `${b.origin_name} → ${b.destination_name}`,
      departAt: b.depart_at,
      className: b.class_name,
      seats: b.seats,
      total: b.total,
      status: b.status === 'lunas' && b.depart_at < now ? 'selesai' : b.status,
    })),
  });
}));

r.patch('/:id', ah(async (req, res) => {
  const note = str(req.body?.note, { required: false, max: 1000, name: 'Catatan' });
  const upd = await query('UPDATE customers SET note = ? WHERE id = ?', [note || null, Number(req.params.id)]);
  if (!upd.affectedRows) throw notFound('Pelanggan tidak ditemukan.');
  res.json({ ok: true });
}));

export default r;
