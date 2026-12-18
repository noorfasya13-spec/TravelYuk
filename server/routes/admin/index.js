import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, one } from '../../db.js';
import { ah, bad, HttpError, secret, str } from '../../http.js';
import { nowWIB, todayWIB, addDays, addMinutes } from '../../time.js';
import { tripStatus, ensureDay, seatCounts } from '../../services/schedules.js';
import { expireUnpaid } from '../../services/bookings.js';
import { poolDb } from '../../db.js';
import { requireAdmin, originOf, ORIGIN_SQL } from './common.js';
import bookings from './bookings.js';
import schedules from './schedules.js';
import routesAdmin from './routes.js';
import parcels from './parcels.js';
import customers from './customers.js';

const r = Router();
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

r.post('/login', ah(async (req, res) => {
  const email = str(req.body?.email, { name: 'Email' }).toLowerCase();
  const password = String(req.body?.password || '');
  if (!password) throw bad('Kata sandi wajib diisi.');
  const now = nowWIB();
  const admin = await one('SELECT * FROM admins WHERE email = ?', [email]);
  if (admin?.locked_until && admin.locked_until > now) {
    throw new HttpError(423, `Akun terkunci karena ${MAX_FAILED} kali salah. Coba lagi setelah ${admin.locked_until.slice(11, 16)} WIB atau hubungi admin pusat.`);
  }
  const ok = admin ? await bcrypt.compare(password, admin.password_hash) : false;
  if (!ok) {
    if (admin) {
      const failed = admin.failed_logins + 1;
      await query('UPDATE admins SET failed_logins = ?, locked_until = ? WHERE id = ?', [
        failed >= MAX_FAILED ? 0 : failed,
        failed >= MAX_FAILED ? addMinutes(now, LOCK_MINUTES) : null,
        admin.id,
      ]);
    }
    throw new HttpError(401, 'Email atau kata sandi salah.');
  }
  await query('UPDATE admins SET failed_logins = 0, locked_until = NULL WHERE id = ?', [admin.id]);
  const token = jwt.sign({ sub: admin.id }, secret(), { expiresIn: req.body?.remember ? '30d' : '12h' });
  res.json({ token, admin: { id: admin.id, email: admin.email, name: admin.name, cityCode: admin.city_code } });
}));

r.use(requireAdmin);

r.get('/me', ah(async (req, res) => {
  const city = req.admin.city_code ? await one('SELECT name, terminal FROM cities WHERE code = ?', [req.admin.city_code]) : null;
  const cities = await query(`SELECT DISTINCT c.code, c.name FROM routes r JOIN cities c ON c.code = r.origin ORDER BY c.name`);
  res.json({ ...req.admin, cityCode: req.admin.city_code, cityName: city?.name || null, terminal: city?.terminal || null, origins: cities });
}));

r.get('/dashboard', ah(async (req, res) => {
  await expireUnpaid();
  const o = originOf(req);
  const today = todayWIB();
  const yesterday = addDays(today, -1);
  const now = nowWIB();
  await ensureDay(poolDb, today);

  const salesFor = (day) => one(
    `SELECT COALESCE(SUM(b.total), 0) AS revenue,
            COALESCE(SUM((SELECT COUNT(*) FROM passengers p WHERE p.booking_code = b.code)), 0) AS tickets
       FROM bookings b JOIN schedules s ON s.id = b.schedule_id JOIN routes r ON r.id = s.route_id
      WHERE b.status = 'lunas' AND b.paid_at BETWEEN ? AND ? AND ${ORIGIN_SQL}`,
    [`${day} 00:00:00`, `${day} 23:59:59`, o, o],
  );
  // Semua jadwal 14 hari terakhir sekali ambil; okupansi dan keberangkatan hari ini dihitung di sini.
  const schedulesP = query(
    `SELECT s.id, s.route_id, s.depart_at, s.arrive_at, s.bus_code, s.cancelled, s.class_code, c.name AS class_name, c.capacity,
            co.name AS origin_name, cd.name AS destination_name
       FROM schedules s JOIN routes r ON r.id = s.route_id JOIN bus_classes c ON c.code = s.class_code
       JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
      WHERE s.cancelled = 0 AND s.depart_at BETWEEN ? AND ? AND ${ORIGIN_SQL}
      ORDER BY s.depart_at`,
    [`${addDays(today, -13)} 00:00:00`, `${today} 23:59:59`, o, o],
  );

  const [salesToday, salesYesterday, parcelsToday, parcelsYesterday, recent, schedules] = await Promise.all([
    salesFor(today),
    salesFor(yesterday),
    one(`SELECT COUNT(*) AS n, SUM(p.status = 'diterima_agen') AS waiting FROM parcels p JOIN routes r ON r.id = p.route_id
          WHERE p.created_at BETWEEN ? AND ? AND ${ORIGIN_SQL}`, [`${today} 00:00:00`, `${today} 23:59:59`, o, o]),
    one(`SELECT COUNT(*) AS n FROM parcels p JOIN routes r ON r.id = p.route_id
          WHERE p.created_at BETWEEN ? AND ? AND ${ORIGIN_SQL}`, [`${yesterday} 00:00:00`, `${yesterday} 23:59:59`, o, o]),
    query(`SELECT b.code, b.status, b.total, b.contact_name, b.created_at, r.origin, r.destination,
                  (SELECT GROUP_CONCAT(p.seat ORDER BY p.id SEPARATOR ', ') FROM passengers p WHERE p.booking_code = b.code) AS seats
             FROM bookings b JOIN schedules s ON s.id = b.schedule_id JOIN routes r ON r.id = s.route_id
            WHERE ${ORIGIN_SQL} ORDER BY b.created_at DESC LIMIT 5`, [o, o]),
    schedulesP,
  ]);
  const todays = schedules.filter((s) => s.depart_at >= `${today} 00:00:00`);
  const [paid, active] = await Promise.all([
    seatCounts(poolDb, schedules.map((s) => s.id), 'paid'),
    seatCounts(poolDb, todays.map((s) => s.id), 'active'),
  ]);
  const sum = (list) => list.reduce((acc, s) => ({ cap: acc.cap + s.capacity, filled: acc.filled + (paid[s.id] || 0) }), { cap: 0, filled: 0 });
  const weekStart = `${addDays(today, -6)} 00:00:00`;
  const occNow = sum(schedules.filter((s) => s.depart_at >= weekStart));
  const occPrev = sum(schedules.filter((s) => s.depart_at < weekStart));
  const byRoute = {};
  for (const s of schedules.filter((x) => x.depart_at >= weekStart)) {
    const k = s.route_id;
    byRoute[k] = byRoute[k] || { id: k, origin_name: s.origin_name, destination_name: s.destination_name, cap: 0, filled: 0 };
    byRoute[k].cap += s.capacity;
    byRoute[k].filled += paid[s.id] || 0;
  }
  const perRoute = Object.values(byRoute);
  const departures = todays.map((s) => ({ ...s, filled: active[s.id] || 0 }));

  const pct = (x) => (x.cap ? Math.round((x.filled / x.cap) * 100) : 0);
  res.json({
    origin: o,
    date: today,
    stats: {
      revenue: Number(salesToday.revenue),
      revenueChangePct: salesYesterday.revenue ? Math.round(((salesToday.revenue - salesYesterday.revenue) / salesYesterday.revenue) * 100) : null,
      tickets: Number(salesToday.tickets),
      ticketsChange: Number(salesToday.tickets) - Number(salesYesterday.tickets),
      occupancy: pct(occNow),
      occupancyChange: pct(occNow) - pct(occPrev),
      parcels: Number(parcelsToday.n),
      parcelsChange: Number(parcelsToday.n) - Number(parcelsYesterday.n),
      parcelsWaiting: Number(parcelsToday.waiting || 0),
    },
    departures: departures.map((s) => ({
      id: s.id,
      departAt: s.depart_at,
      route: `${s.origin_name} → ${s.destination_name}`,
      className: s.class_name,
      bus: s.bus_code,
      filled: s.filled,
      capacity: s.capacity,
      status: tripStatus(s, now),
    })),
    recent: recent.map((b) => ({ code: b.code, status: b.status, total: b.total, name: b.contact_name, route: `${b.origin} → ${b.destination}`, seats: b.seats, createdAt: b.created_at })),
    perRoute: perRoute
      .map((x) => ({ id: x.id, route: `${x.origin_name} → ${x.destination_name}`, pct: pct(x) }))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 6),
  });
}));

r.use('/bookings', bookings);
r.use('/', schedules);
r.use('/', routesAdmin);
r.use('/parcels', parcels);
r.use('/customers', customers);

export default r;
