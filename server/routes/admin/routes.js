import { Router } from 'express';
import { query, one, tx } from '../../db.js';
import { ah, bad, notFound, conflict, str, int } from '../../http.js';
import { nowWIB, isDate } from '../../time.js';
import { originOf, ORIGIN_SQL } from './common.js';

const r = Router();
const ROUTE_STATUSES = ['aktif', 'ditinjau', 'nonaktif'];

r.get('/routes', ah(async (req, res) => {
  const o = originOf(req);
  const [routes, prices] = await Promise.all([
    query(
      `SELECT r.*, co.name AS origin_name, cd.name AS destination_name,
              (SELECT COUNT(*) FROM schedule_templates t WHERE t.route_id = r.id AND t.active = 1) AS per_day
         FROM routes r JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
        WHERE ${ORIGIN_SQL} ORDER BY FIELD(r.status, 'aktif', 'ditinjau', 'nonaktif'), r.distance_km`,
      [o, o],
    ),
    query('SELECT route_id, class_code, price FROM route_prices'),
  ]);
  res.json(routes.map((x) => ({
    id: x.id,
    origin: x.origin,
    destination: x.destination,
    name: `${x.origin_name} → ${x.destination_name}`,
    distanceKm: x.distance_km,
    durationMin: x.duration_min,
    status: x.status,
    perDay: Number(x.per_day),
    prices: Object.fromEntries(prices.filter((p) => p.route_id === x.id).map((p) => [p.class_code, p.price])),
  })));
}));

r.get('/cities', ah(async (req, res) => {
  res.json(await query('SELECT code, name, terminal FROM cities ORDER BY name'));
}));

function readPrices(input) {
  const out = {};
  for (const code of ['EKO', 'EKS', 'SUP', 'SLP']) {
    const v = input?.[code];
    if (v === null || v === undefined || v === '') out[code] = null;
    else out[code] = int(v, { min: 10000, max: 10000000, name: `Harga ${code}` });
  }
  if (!Object.values(out).some(Boolean)) throw bad('Isi minimal satu harga kelas.');
  return out;
}

async function savePrices(db, routeId, prices, adminName) {
  const now = nowWIB();
  const current = await db.q('SELECT class_code, price FROM route_prices WHERE route_id = ?', [routeId]);
  const cur = Object.fromEntries(current.map((p) => [p.class_code, p.price]));
  for (const [code, price] of Object.entries(prices)) {
    const old = cur[code] ?? null;
    if (old === price) continue;
    if (price === null) {
      const [{ n }] = await db.q('SELECT COUNT(*) AS n FROM schedule_templates WHERE route_id = ? AND class_code = ? AND active = 1', [routeId, code]);
      if (Number(n) > 0) throw conflict(`Kelas ${code} masih punya ${n} jadwal harian di rute ini. Nonaktifkan jadwalnya dulu.`);
      await db.q('DELETE FROM route_prices WHERE route_id = ? AND class_code = ?', [routeId, code]);
    } else {
      await db.q('INSERT INTO route_prices (route_id, class_code, price) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE price = VALUES(price)', [routeId, code, price]);
      // Harga baru berlaku untuk jadwal yang belum berangkat; pesanan yang sudah dibuat menyimpan harganya sendiri.
      await db.q('UPDATE schedules SET price = ? WHERE route_id = ? AND class_code = ? AND depart_at > ?', [price, routeId, code, now]);
    }
    await db.q('INSERT INTO price_history (route_id, class_code, old_price, new_price, admin_name, changed_at) VALUES (?, ?, ?, ?, ?, ?)', [routeId, code, old, price, adminName, now]);
  }
}

r.post('/routes', ah(async (req, res) => {
  const b = req.body || {};
  const origin = String(b.origin || '').toUpperCase();
  const destination = String(b.destination || '').toUpperCase();
  if (origin === destination) throw bad('Kota asal dan tujuan harus berbeda.');
  const cities = await query('SELECT code FROM cities WHERE code IN (?, ?)', [origin, destination]);
  if (cities.length !== 2) throw bad('Kota asal atau tujuan tidak dikenal.');
  if (await one('SELECT id FROM routes WHERE origin = ? AND destination = ?', [origin, destination])) throw conflict('Rute ini sudah ada.');
  const km = int(b.distanceKm, { min: 1, max: 5000, name: 'Jarak' });
  const minutes = int(b.durationMin, { min: 30, max: 4320, name: 'Durasi' });
  const prices = readPrices(b.prices);
  const id = await tx(async (db) => {
    const ins = await db.q('INSERT INTO routes (origin, destination, distance_km, duration_min, status) VALUES (?, ?, ?, ?, ?)', [origin, destination, km, minutes, 'ditinjau']);
    await savePrices(db, ins.insertId, prices, req.admin.name);
    return ins.insertId;
  });
  res.status(201).json({ id });
}));

r.patch('/routes/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  const route = await one('SELECT * FROM routes WHERE id = ?', [id]);
  if (!route) throw notFound('Rute tidak ditemukan.');
  const b = req.body || {};
  await tx(async (db) => {
    if (b.status !== undefined) {
      if (!ROUTE_STATUSES.includes(b.status)) throw bad('Status rute tidak valid.');
      await db.q('UPDATE routes SET status = ? WHERE id = ?', [b.status, id]);
    }
    if (b.distanceKm !== undefined) await db.q('UPDATE routes SET distance_km = ? WHERE id = ?', [int(b.distanceKm, { min: 1, max: 5000, name: 'Jarak' }), id]);
    if (b.durationMin !== undefined) await db.q('UPDATE routes SET duration_min = ? WHERE id = ?', [int(b.durationMin, { min: 30, max: 4320, name: 'Durasi' }), id]);
    if (b.prices) await savePrices(db, id, readPrices(b.prices), req.admin.name);
  });
  res.json({ ok: true });
}));

r.get('/price-history', ah(async (req, res) => {
  const o = originOf(req);
  const rows = await query(
    `SELECT h.*, co.name AS origin_name, cd.name AS destination_name FROM price_history h
       JOIN routes r ON r.id = h.route_id JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
      WHERE ${ORIGIN_SQL} ORDER BY h.changed_at DESC, h.id DESC LIMIT 50`,
    [o, o],
  );
  res.json(rows.map((h) => ({ id: h.id, route: `${h.origin_name} → ${h.destination_name}`, classCode: h.class_code, oldPrice: h.old_price, newPrice: h.new_price, by: h.admin_name, at: h.changed_at })));
}));

// ---------- harga musiman ----------
r.get('/seasons', ah(async (req, res) => {
  res.json(await query('SELECT * FROM seasonal_prices ORDER BY active DESC, start_date IS NULL, start_date'));
}));

function readSeason(b) {
  const name = str(b.name, { name: 'Nama periode', max: 80 });
  const percent = int(b.percent, { min: -90, max: 200, name: 'Persentase' });
  const start = b.startDate ? String(b.startDate) : null;
  const end = b.endDate ? String(b.endDate) : null;
  if ((start && !isDate(start)) || (end && !isDate(end))) throw bad('Tanggal periode tidak valid.');
  if (start && end && end < start) throw bad('Tanggal selesai harus setelah tanggal mulai.');
  const weekday = b.weekday === null || b.weekday === undefined || b.weekday === '' ? null : int(b.weekday, { min: 0, max: 6, name: 'Hari' });
  if (!start && !end && weekday === null) throw bad('Isi rentang tanggal atau pilih hari mingguan.');
  const classCode = ['EKO', 'EKS', 'SUP', 'SLP'].includes(b.classCode) ? b.classCode : null;
  return [name, start, end, weekday, classCode, percent, b.active ? 1 : 0];
}

r.post('/seasons', ah(async (req, res) => {
  const v = readSeason(req.body || {});
  const ins = await query('INSERT INTO seasonal_prices (name, start_date, end_date, weekday, class_code, percent, active) VALUES (?, ?, ?, ?, ?, ?, ?)', v);
  res.status(201).json({ id: ins.insertId });
}));

r.put('/seasons/:id', ah(async (req, res) => {
  const v = readSeason(req.body || {});
  const upd = await query('UPDATE seasonal_prices SET name = ?, start_date = ?, end_date = ?, weekday = ?, class_code = ?, percent = ?, active = ? WHERE id = ?', [...v, Number(req.params.id)]);
  if (!upd.affectedRows) throw notFound('Periode tidak ditemukan.');
  res.json({ ok: true });
}));

r.delete('/seasons/:id', ah(async (req, res) => {
  await query('DELETE FROM seasonal_prices WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ---------- tarif paket ----------
r.get('/parcel-rates', ah(async (req, res) => {
  res.json(await query('SELECT max_kg AS maxKg, reguler, ekspres FROM parcel_rates ORDER BY max_kg'));
}));

r.put('/parcel-rates', ah(async (req, res) => {
  const rows = Array.isArray(req.body) ? req.body : [];
  if (!rows.length) throw bad('Isi minimal satu baris tarif.');
  const clean = rows.map((x) => [
    int(x.maxKg, { min: 1, max: 100, name: 'Batas berat' }),
    int(x.reguler, { min: 1000, max: 5000000, name: 'Tarif reguler' }),
    int(x.ekspres, { min: 1000, max: 5000000, name: 'Tarif ekspres' }),
  ]);
  if (new Set(clean.map((x) => x[0])).size !== clean.length) throw bad('Batas berat tidak boleh sama.');
  await tx(async (db) => {
    await db.q('DELETE FROM parcel_rates');
    await db.q('INSERT INTO parcel_rates (max_kg, reguler, ekspres) VALUES ?', [clean]);
  });
  res.json({ ok: true });
}));

export default r;
