import { Router } from 'express';
import { query, one, tx, poolDb } from '../../db.js';
import { ah, bad, notFound, conflict, str, int } from '../../http.js';
import { nowWIB, todayWIB, addDays, addMinutes, isDate } from '../../time.js';
import { ensureDay, ensureRange, tripStatus, seatCounts, MAX_DAYS_AHEAD } from '../../services/schedules.js';
import { originOf, ORIGIN_SQL } from './common.js';

const r = Router();
const TURNAROUND_MIN = 60;

async function busState(date) {
  const now = nowWIB();
  const buses = await query(`SELECT b.*, c.name AS class_name, c.capacity FROM buses b JOIN bus_classes c ON c.code = b.class_code ORDER BY b.code`);
  const trips = await query(
    `SELECT s.bus_code, s.depart_at, s.arrive_at, cd.name AS destination_name
       FROM schedules s JOIN routes r ON r.id = s.route_id JOIN cities cd ON cd.code = r.destination
      WHERE s.cancelled = 0 AND s.bus_code IS NOT NULL AND s.arrive_at >= ? AND s.depart_at <= ?
      ORDER BY s.depart_at`,
    [`${date} 00:00:00`, `${date} 23:59:59`],
  );
  return buses.map((b) => {
    const mine = trips.filter((t) => t.bus_code === b.code);
    const active = mine.find((t) => addMinutes(t.depart_at, -90) <= now && now < t.arrive_at);
    const next = mine.find((t) => t.depart_at > now);
    let status = 'siap';
    if (b.in_service) status = 'bengkel';
    else if (active) status = 'bertugas';
    return {
      code: b.code,
      plate: b.plate,
      classCode: b.class_code,
      className: b.class_name,
      capacity: b.capacity,
      homeCity: b.home_city,
      status,
      note: b.in_service ? b.service_note : active ? `${active.depart_at.slice(11, 16)} → ${active.destination_name}` : next ? `Tugas ${next.depart_at.slice(11, 16)}` : 'Tidak ada tugas',
      trips: mine.length,
    };
  });
}

r.get('/schedules', ah(async (req, res) => {
  const date = isDate(String(req.query.date)) ? String(req.query.date) : todayWIB();
  const o = originOf(req);
  await ensureDay(poolDb, date);
  const now = nowWIB();
  const list = await query(
    `SELECT s.*, c.name AS class_name, c.capacity, co.name AS origin_name, cd.name AS destination_name, r.origin
       FROM schedules s JOIN routes r ON r.id = s.route_id JOIN bus_classes c ON c.code = s.class_code
       JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
      WHERE s.depart_at BETWEEN ? AND ? AND ${ORIGIN_SQL}
      ORDER BY s.cancelled, s.depart_at`,
    [`${date} 00:00:00`, `${date} 23:59:59`, o, o],
  );
  const counts = await seatCounts(poolDb, list.map((s) => s.id));
  const rows = list.map((s) => ({ ...s, filled: counts[s.id] || 0 }));
  const buses = (await busState(date)).filter((b) => !o || b.homeCity === o || rows.some((s) => s.bus_code === b.code));
  const live = rows.filter((s) => !s.cancelled);
  const cap = live.reduce((sum, s) => sum + s.capacity, 0);
  const filled = live.reduce((sum, s) => sum + Number(s.filled), 0);
  res.json({
    date,
    origin: o,
    summary: {
      departures: live.length,
      busesOnDuty: new Set(live.filter((s) => s.bus_code).map((s) => s.bus_code)).size,
      busesInService: buses.filter((b) => b.status === 'bengkel').length,
      soldPct: cap ? Math.round((filled / cap) * 100) : 0,
    },
    rows: rows.map((s) => ({
      id: s.id,
      routeId: s.route_id,
      departAt: s.depart_at,
      arriveAt: s.arrive_at,
      route: `${s.origin_name} → ${s.destination_name}`,
      classCode: s.class_code,
      className: s.class_name,
      bus: s.bus_code,
      drivers: [s.driver_main, s.driver_backup].filter(Boolean),
      driverMain: s.driver_main,
      driverBackup: s.driver_backup,
      filled: Number(s.filled),
      capacity: s.capacity,
      price: s.price,
      status: tripStatus(s, now),
    })),
    buses,
  });
}));

// Cek bentrok armada: bus yang sama tidak boleh punya dua perjalanan yang tumpang tindih
// (termasuk waktu putar balik 60 menit).
async function busConflicts(busCode, slots, ignoreId = null) {
  if (!busCode) return [];
  const out = [];
  for (const { depart, arrive } of slots) {
    const rows = await query(
      `SELECT s.id, s.depart_at, s.arrive_at, co.name AS o, cd.name AS d FROM schedules s
         JOIN routes r ON r.id = s.route_id JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
        WHERE s.bus_code = ? AND s.cancelled = 0 AND (? IS NULL OR s.id <> ?)
          AND s.depart_at < ? AND s.arrive_at > ?`,
      [busCode, ignoreId, ignoreId, addMinutes(arrive, TURNAROUND_MIN), addMinutes(depart, -TURNAROUND_MIN)],
    );
    for (const x of rows) out.push({ id: x.id, departAt: x.depart_at, arriveAt: x.arrive_at, route: `${x.o} → ${x.d}` });
  }
  return out;
}

async function buildSlots(body) {
  const routeId = int(body.routeId, { min: 1, name: 'Rute' });
  const route = await one('SELECT * FROM routes WHERE id = ?', [routeId]);
  if (!route) throw bad('Rute tidak ditemukan.');
  const date = String(body.date || '');
  if (!isDate(date)) throw bad('Tanggal tidak valid.');
  const time = String(body.time || '');
  if (!/^([01]\d|2[0-3])[:.][0-5]\d$/.test(time)) throw bad('Jam berangkat tidak valid (contoh 08.30).');
  const hhmm = time.replace('.', ':');
  const until = body.repeatUntil && isDate(String(body.repeatUntil)) ? String(body.repeatUntil) : date;
  if (until < date) throw bad('Tanggal "ulangi sampai" harus setelah tanggal mulai.');
  if (until > addDays(todayWIB(), MAX_DAYS_AHEAD)) throw bad(`Jadwal paling jauh ${MAX_DAYS_AHEAD} hari ke depan.`);
  const slots = [];
  for (let d = date; d <= until; d = addDays(d, 1)) {
    const depart = `${d} ${hhmm}:00`;
    slots.push({ day: d, depart, arrive: addMinutes(depart, route.duration_min) });
  }
  if (slots.length > 62) throw bad('Maksimal 62 hari sekali buat.');
  return { route, slots };
}

r.post('/schedules/check', ah(async (req, res) => {
  const { slots } = await buildSlots(req.body || {});
  const busCode = req.body?.busCode || null;
  const conflicts = await busConflicts(busCode, slots);
  let info = null;
  if (busCode && !conflicts.length) {
    // Info tambahan: tugas bus itu di hari sebelumnya (seperti di desain).
    const prev = await one(
      `SELECT s.depart_at, s.arrive_at, cd.name AS d FROM schedules s JOIN routes r ON r.id = s.route_id JOIN cities cd ON cd.code = r.destination
        WHERE s.bus_code = ? AND s.cancelled = 0 AND s.arrive_at <= ? ORDER BY s.arrive_at DESC LIMIT 1`,
      [busCode, slots[0].depart],
    );
    if (prev) info = `${busCode} terakhir bertugas ${prev.depart_at.slice(0, 16)} ke ${prev.d}, tiba ${prev.arrive_at.slice(0, 16)}. Jadwal ini aman.`;
  }
  const bus = busCode ? await one('SELECT in_service, service_note FROM buses WHERE code = ?', [busCode]) : null;
  res.json({ conflicts, info, inService: bus?.in_service ? bus.service_note : null });
}));

r.post('/schedules', ah(async (req, res) => {
  const body = req.body || {};
  const { route, slots } = await buildSlots(body);
  const classCode = String(body.classCode || '');
  const price = await one('SELECT price FROM route_prices WHERE route_id = ? AND class_code = ?', [route.id, classCode]);
  if (!price) throw bad('Kelas ini tidak tersedia di rute tersebut. Atur harganya dulu di Rute & Harga.');
  const busCode = body.busCode || null;
  if (busCode) {
    const bus = await one('SELECT * FROM buses WHERE code = ?', [busCode]);
    if (!bus) throw bad('Armada tidak ditemukan.');
    if (bus.class_code !== classCode) throw bad(`Armada ${busCode} adalah kelas ${bus.class_code}, tidak cocok.`);
  }
  const conflicts = await busConflicts(busCode, slots);
  if (conflicts.length) throw conflict(`Armada ${busCode} sudah bertugas di waktu yang bertabrakan.`, { conflicts });
  const unitPrice = body.price ? int(body.price, { min: 10000, max: 10000000, name: 'Harga' }) : price.price;
  const driverMain = str(body.driverMain, { required: false, max: 80 }) || null;
  const driverBackup = str(body.driverBackup, { required: false, max: 80 }) || null;
  // Pastikan jadwal pola sudah dibuat untuk tanggal-tanggal itu agar tidak dibuat ulang nanti.
  await ensureRange(poolDb, slots[0].day, slots[slots.length - 1].day);
  const now = nowWIB();
  const created = await tx(async (db) => {
    let n = 0;
    for (const s of slots) {
      const dup = await db.one('SELECT id FROM schedules WHERE route_id = ? AND class_code = ? AND depart_at = ? AND cancelled = 0', [route.id, classCode, s.depart]);
      if (dup) continue;
      await db.q(
        `INSERT INTO schedules (route_id, class_code, bus_code, depart_at, arrive_at, price, driver_main, driver_backup, cancelled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [route.id, classCode, busCode, s.depart, s.arrive, unitPrice, driverMain, driverBackup, now],
      );
      n += 1;
    }
    return n;
  });
  res.status(201).json({ created, skipped: slots.length - created });
}));

r.patch('/schedules/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  const s = await one('SELECT * FROM schedules WHERE id = ?', [id]);
  if (!s) throw notFound('Jadwal tidak ditemukan.');
  const body = req.body || {};
  const now = nowWIB();
  if (s.depart_at <= now && !body.cancelled) throw bad('Jadwal yang sudah berangkat tidak bisa diubah.');
  const updates = {};
  if ('busCode' in body) {
    const busCode = body.busCode || null;
    if (busCode) {
      const bus = await one('SELECT * FROM buses WHERE code = ?', [busCode]);
      if (!bus) throw bad('Armada tidak ditemukan.');
      if (bus.class_code !== s.class_code) throw bad(`Armada ${busCode} adalah kelas ${bus.class_code}, tidak cocok.`);
      const c = await busConflicts(busCode, [{ depart: s.depart_at, arrive: s.arrive_at }], id);
      if (c.length) throw conflict(`Armada ${busCode} sudah bertugas di waktu yang bertabrakan.`, { conflicts: c });
    }
    updates.bus_code = busCode;
  }
  if ('price' in body) updates.price = int(body.price, { min: 10000, max: 10000000, name: 'Harga' });
  if ('driverMain' in body) updates.driver_main = str(body.driverMain, { required: false, max: 80 }) || null;
  if ('driverBackup' in body) updates.driver_backup = str(body.driverBackup, { required: false, max: 80 }) || null;
  if ('cancelled' in body) {
    if (body.cancelled) {
      const [{ n }] = await query(
        `SELECT COUNT(*) AS n FROM bookings b WHERE b.schedule_id = ? AND (b.status = 'lunas' OR (b.status = 'menunggu_bayar' AND b.pay_deadline > ?))`,
        [id, now],
      );
      if (Number(n) > 0) throw conflict(`Masih ada ${n} pesanan aktif. Pindahkan atau batalkan pesanan itu dulu.`);
    }
    updates.cancelled = body.cancelled ? 1 : 0;
  }
  const keys = Object.keys(updates);
  if (!keys.length) throw bad('Tidak ada perubahan.');
  await query(`UPDATE schedules SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => updates[k]), id]);
  res.json({ ok: true });
}));

// Salin jadwal tambahan (di luar pola harian) dari 7 hari sebelumnya ke minggu yang dipilih.
r.post('/schedules/copy-week', ah(async (req, res) => {
  const start = String(req.body?.date || '');
  if (!isDate(start)) throw bad('Tanggal tidak valid.');
  const o = originOf(req);
  await ensureRange(poolDb, addDays(start, -7), addDays(start, 6));
  const source = await query(
    `SELECT s.* FROM schedules s JOIN routes r ON r.id = s.route_id
      WHERE s.cancelled = 0 AND s.depart_at BETWEEN ? AND ? AND ${ORIGIN_SQL}`,
    [`${addDays(start, -7)} 00:00:00`, `${addDays(start, -1)} 23:59:59`, o, o],
  );
  const now = nowWIB();
  let created = 0;
  for (const s of source) {
    const depart = addMinutes(s.depart_at, 7 * 1440);
    if (depart <= now) continue;
    const arrive = addMinutes(s.arrive_at, 7 * 1440);
    const dup = await one('SELECT id FROM schedules WHERE route_id = ? AND class_code = ? AND depart_at = ? AND cancelled = 0', [s.route_id, s.class_code, depart]);
    if (dup) continue;
    const busOk = s.bus_code && !(await busConflicts(s.bus_code, [{ depart, arrive }])).length;
    await query(
      `INSERT INTO schedules (route_id, class_code, bus_code, depart_at, arrive_at, price, driver_main, driver_backup, cancelled, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [s.route_id, s.class_code, busOk ? s.bus_code : null, depart, arrive, s.price, s.driver_main, s.driver_backup, now],
    );
    created += 1;
  }
  res.json({ created });
}));

r.get('/buses', ah(async (req, res) => {
  const date = isDate(String(req.query.date)) ? String(req.query.date) : todayWIB();
  res.json(await busState(date));
}));

r.patch('/buses/:code', ah(async (req, res) => {
  const bus = await one('SELECT * FROM buses WHERE code = ?', [req.params.code]);
  if (!bus) throw notFound('Armada tidak ditemukan.');
  const inService = req.body?.inService ? 1 : 0;
  const note = inService ? str(req.body?.note, { name: 'Keterangan servis', max: 120 }) : null;
  await query('UPDATE buses SET in_service = ?, service_note = ? WHERE code = ?', [inService, note, bus.code]);
  res.json({ ok: true });
}));

r.get('/options', ah(async (req, res) => {
  const [routes, classes, buses, drivers] = await Promise.all([
    query(`SELECT r.id, r.origin, r.destination, r.status, co.name AS origin_name, cd.name AS destination_name
             FROM routes r JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination ORDER BY co.name, cd.name`),
    query('SELECT code, name, capacity FROM bus_classes ORDER BY sort_order'),
    query('SELECT code, plate, class_code, home_city, in_service FROM buses ORDER BY code'),
    query(`SELECT DISTINCT d FROM (SELECT driver_main AS d FROM schedule_templates UNION SELECT driver_backup FROM schedule_templates) x WHERE d IS NOT NULL ORDER BY d`),
  ]);
  const prices = await query('SELECT route_id, class_code, price FROM route_prices');
  res.json({
    routes: routes.map((x) => ({ ...x, prices: Object.fromEntries(prices.filter((p) => p.route_id === x.id).map((p) => [p.class_code, p.price])) })),
    classes,
    buses,
    drivers: drivers.map((x) => x.d),
  });
}));

export default r;
