import { Router } from 'express';
import { query, one, tx } from '../../db.js';
import { ah, bad, notFound, str, normalizePhone, page } from '../../http.js';
import { nowWIB, todayWIB, addMinutes } from '../../time.js';
import { parcelFee, parcelStatus, PARCEL_FLOW } from '../../services/parcels.js';
import { originOf, ORIGIN_SQL } from './common.js';

const r = Router();

const SELECT = `SELECT p.*, s.depart_at, s.arrive_at, s.bus_code, s.driver_main, r.origin, r.destination, cd.name AS destination_name
                  FROM parcels p JOIN routes r ON r.id = p.route_id JOIN cities cd ON cd.code = r.destination
                  LEFT JOIN schedules s ON s.id = p.schedule_id`;

function shape(p, now) {
  return {
    resi: p.resi,
    sender: { name: p.sender_name, phone: p.sender_phone },
    receiver: { name: p.receiver_name, phone: p.receiver_phone, city: p.destination_name },
    route: `${p.origin} → ${p.destination}`,
    routeId: p.route_id,
    weightKg: p.weight_kg,
    service: p.service,
    description: p.description,
    fee: p.fee,
    scheduleId: p.schedule_id,
    bus: p.bus_code,
    driver: p.driver_main,
    departAt: p.depart_at,
    arriveAt: p.arrive_at,
    status: parcelStatus(p, now),
    createdAt: p.created_at,
    pickedUpAt: p.picked_up_at,
  };
}

r.get('/', ah(async (req, res) => {
  const o = originOf(req);
  const now = nowWIB();
  const today = todayWIB();
  // Paket yang belum selesai selalu tampil; yang sudah selesai hanya 7 hari terakhir.
  const base = `${ORIGIN_SQL} AND (p.status <> 'selesai' OR p.created_at >= ?)`;
  const all = (await query(`${SELECT} WHERE ${base} ORDER BY p.created_at DESC`, [o, o, `${today} 00:00:00`])).map((p) => shape(p, now));
  const counts = { all: all.length };
  for (const s of [...PARCEL_FLOW, 'terlambat']) counts[s] = all.filter((p) => p.status === s).length;
  const filter = String(req.query.status || '');
  const q = String(req.query.q || '').trim().toLowerCase();
  let rows = filter && counts[filter] !== undefined ? all.filter((p) => p.status === filter || (filter === 'dalam_perjalanan' && p.status === 'terlambat')) : all;
  if (q) rows = rows.filter((p) => [p.resi, p.sender.name, p.receiver.name].some((x) => String(x).toLowerCase().includes(q)));
  const pg = page(req, 15);
  const todayStats = await one(
    `SELECT COUNT(*) AS n FROM parcels p JOIN routes r ON r.id = p.route_id WHERE ${ORIGIN_SQL} AND p.created_at >= ?`,
    [o, o, `${today} 00:00:00`],
  );
  const yesterday = await one(
    `SELECT COUNT(*) AS n FROM parcels p JOIN routes r ON r.id = p.route_id WHERE ${ORIGIN_SQL} AND p.created_at BETWEEN ? AND ?`,
    [o, o, `${addMinutes(`${today} 00:00:00`, -1440)}`, `${today} 00:00:00`],
  );
  const inTransit = all.filter((p) => p.status === 'dalam_perjalanan' || p.status === 'terlambat');
  const ready = all.filter((p) => p.status === 'siap_diambil');
  res.json({
    counts,
    stats: {
      today: Number(todayStats.n),
      todayChange: Number(todayStats.n) - Number(yesterday.n),
      inTransit: inTransit.length,
      busesInTransit: new Set(inTransit.map((p) => p.bus).filter(Boolean)).size,
      ready: ready.length,
      readyCities: new Set(ready.map((p) => p.receiver.city)).size,
      late: counts.terlambat,
    },
    late: all.filter((p) => p.status === 'terlambat'),
    total: rows.length,
    page: pg.page,
    pageSize: pg.size,
    rows: rows.slice(pg.offset, pg.offset + pg.size),
  });
}));

// Jadwal yang bisa dipakai mengangkut paket untuk rute tertentu (hari ini dan besok).
r.get('/trips', ah(async (req, res) => {
  const routeId = Number(req.query.routeId);
  const now = nowWIB();
  const rows = await query(
    `SELECT s.id, s.depart_at, s.bus_code, c.name AS class_name FROM schedules s JOIN bus_classes c ON c.code = s.class_code
      WHERE s.route_id = ? AND s.cancelled = 0 AND s.depart_at > ? AND s.depart_at < ? ORDER BY s.depart_at LIMIT 12`,
    [routeId, now, addMinutes(now, 2 * 1440)],
  );
  res.json(rows.map((s) => ({ id: s.id, departAt: s.depart_at, bus: s.bus_code, className: s.class_name })));
}));

r.post('/', ah(async (req, res) => {
  const b = req.body || {};
  const routeId = Number(b.routeId);
  const route = await one(`SELECT * FROM routes WHERE id = ? AND status <> 'nonaktif'`, [routeId]);
  if (!route) throw bad('Rute tidak valid.');
  const kg = Math.round(Number(b.weightKg) * 10) / 10;
  if (!(kg > 0 && kg <= 100)) throw bad('Berat paket 0,1–100 kg.');
  const service = b.service === 'ekspres' ? 'ekspres' : 'reguler';
  const rates = await query('SELECT * FROM parcel_rates ORDER BY max_kg');
  const fee = parcelFee(rates, kg, service);
  let scheduleId = null;
  if (b.scheduleId) {
    const s = await one('SELECT id, route_id FROM schedules WHERE id = ? AND cancelled = 0', [Number(b.scheduleId)]);
    if (!s || s.route_id !== routeId) throw bad('Jadwal bus tidak cocok dengan rute.');
    scheduleId = s.id;
  }
  const values = [
    str(b.senderName, { name: 'Nama pengirim', max: 120 }), normalizePhone(b.senderPhone),
    str(b.receiverName, { name: 'Nama penerima', max: 120 }), normalizePhone(b.receiverPhone),
    routeId, kg, service, str(b.description, { required: false, max: 160 }) || null, scheduleId, fee,
  ];
  const resi = await tx(async (db) => {
    const last = await db.one(`SELECT resi FROM parcels ORDER BY CAST(SUBSTRING(resi, 5) AS UNSIGNED) DESC LIMIT 1 FOR UPDATE`);
    const next = `TYP-${(last ? Number(last.resi.slice(4)) : 55000) + 1}`;
    await db.q(
      `INSERT INTO parcels (resi, sender_name, sender_phone, receiver_name, receiver_phone, route_id, weight_kg, service, description, schedule_id, fee, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'diterima_agen', ?)`,
      [next, ...values, nowWIB()],
    );
    return next;
  });
  res.status(201).json({ resi, fee });
}));

r.patch('/:resi', ah(async (req, res) => {
  const p = await one(`${SELECT} WHERE p.resi = ?`, [req.params.resi]);
  if (!p) throw notFound('Paket tidak ditemukan.');
  const b = req.body || {};
  const sets = [];
  const params = [];
  if (b.scheduleId !== undefined) {
    const s = b.scheduleId ? await one('SELECT id, route_id FROM schedules WHERE id = ?', [Number(b.scheduleId)]) : null;
    if (b.scheduleId && (!s || s.route_id !== p.route_id)) throw bad('Jadwal bus tidak cocok dengan rute.');
    sets.push('schedule_id = ?');
    params.push(s ? s.id : null);
  }
  if (b.status !== undefined) {
    if (!PARCEL_FLOW.includes(b.status)) throw bad('Status paket tidak valid.');
    if (b.status === 'dalam_perjalanan' && !(p.schedule_id || b.scheduleId)) throw bad('Pilih bus yang membawa paket ini dulu.');
    sets.push('status = ?');
    params.push(b.status);
    sets.push('picked_up_at = ?');
    params.push(b.status === 'selesai' ? nowWIB() : null);
  }
  if (!sets.length) throw bad('Tidak ada perubahan.');
  await query(`UPDATE parcels SET ${sets.join(', ')} WHERE resi = ?`, [...params, p.resi]);
  res.json(shape(await one(`${SELECT} WHERE p.resi = ?`, [p.resi]), nowWIB()));
}));

export default r;
