import { addMinutes, addDays, nowWIB, todayWIB, weekday } from '../time.js';

export const MAX_DAYS_AHEAD = 90;

// Buat jadwal untuk `day` dari schedule_templates, sekali saja per tanggal.
// `db` adalah objek dengan q(sql, params) — bisa pool biasa atau koneksi transaksi.
export async function ensureDay(db, day) {
  const today = todayWIB();
  if (day < addDays(today, -1) || day > addDays(today, MAX_DAYS_AHEAD)) return;
  const res = await db.q('INSERT IGNORE INTO schedule_days (day, generated_at) VALUES (?, ?)', [day, nowWIB()]);
  if (!res.affectedRows) return;
  const templates = await db.q(
    `SELECT t.*, r.duration_min, rp.price
       FROM schedule_templates t
       JOIN routes r ON r.id = t.route_id AND r.status <> 'nonaktif'
       JOIN route_prices rp ON rp.route_id = t.route_id AND rp.class_code = t.class_code
      WHERE t.active = 1`,
  );
  if (!templates.length) return;
  const now = nowWIB();
  const rows = templates.map((t) => {
    const depart = `${day} ${t.depart_time}`;
    return [t.route_id, t.class_code, t.bus_code, depart, addMinutes(depart, t.duration_min), t.price, t.driver_main, t.driver_backup, 0, now];
  });
  await db.q(
    `INSERT INTO schedules (route_id, class_code, bus_code, depart_at, arrive_at, price, driver_main, driver_backup, cancelled, created_at) VALUES ?`,
    [rows],
  );
}

export async function ensureRange(db, fromDay, toDay) {
  for (let d = fromDay; d <= toDay; d = addDays(d, 1)) {
    await ensureDay(db, d);
  }
}

// Status perjalanan diturunkan dari waktu, tidak disimpan.
export function tripStatus(s, now = nowWIB()) {
  if (s.cancelled) return 'batal';
  if (now >= s.arrive_at) return 'tiba';
  if (now >= s.depart_at) return 'berangkat';
  if (now >= addMinutes(s.depart_at, -90)) return 'check_in';
  if (!s.bus_code) return 'butuh_armada';
  return 'terjadwal';
}

// Penyesuaian harga musiman (persen) yang berlaku pada tanggal dan kelas tertentu.
export function seasonalPercent(seasons, day, classCode) {
  const wd = weekday(day);
  return seasons
    .filter((s) => s.active)
    .filter((s) => !s.class_code || s.class_code === classCode)
    .filter((s) => (s.weekday === null || s.weekday === undefined ? true : Number(s.weekday) === wd))
    .filter((s) => (!s.start_date || day >= s.start_date) && (!s.end_date || day <= s.end_date))
    .reduce((sum, s) => sum + Number(s.percent), 0);
}

export function applyPercent(price, percent) {
  if (!percent) return price;
  return Math.round((price * (100 + percent)) / 100 / 1000) * 1000;
}

// Kursi yang sedang dipakai: pesanan lunas, atau menunggu bayar yang batas waktunya belum lewat.
export const ACTIVE_BOOKING_SQL = `(b.status = 'lunas' OR (b.status = 'menunggu_bayar' AND b.pay_deadline > ?))`;

// Jumlah kursi terisi untuk sekumpulan jadwal sekaligus: { [scheduleId]: n }.
// mode 'active' = lunas + menunggu bayar yang masih berlaku; 'paid' = lunas saja.
// Sengaja satu query berkelompok (bukan subquery per baris) agar indeks schedule_id selalu dipakai.
export async function seatCounts(db, ids, mode = 'active') {
  const list = [...new Set(ids)].filter(Boolean);
  if (!list.length) return {};
  const cond = mode === 'paid' ? "b.status = 'lunas'" : ACTIVE_BOOKING_SQL;
  const params = mode === 'paid' ? [list] : [list, nowWIB()];
  const rows = await db.q(
    `SELECT b.schedule_id, COUNT(*) AS n FROM bookings b JOIN passengers p ON p.booking_code = b.code
      WHERE b.schedule_id IN (?) AND ${cond} GROUP BY b.schedule_id`,
    params,
  );
  return Object.fromEntries(rows.map((r) => [r.schedule_id, Number(r.n)]));
}
