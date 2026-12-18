// Membuat tabel dan mengisi data contoh.
//   npm run db:setup              -> buat tabel yang belum ada, isi data bila database masih kosong
//   npm run db:setup -- --reset   -> HAPUS semua tabel Travel Yuk lalu buat dan isi ulang
//   npm run db:seed               -> isi data saja (tabel harus sudah ada dan kosong)
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import {
  CITIES, CLASSES, ROUTES, PLATE_PREFIX, DRIVERS, PARCEL_RATES, SEASONS, CUSTOMERS,
  EXTRA_PASSENGERS, PARCEL_PARTIES, PAYMENT_METHODS,
} from './seed-data.js';
import { seatList } from '../shared/seats.js';
import { ensureRange } from '../server/services/schedules.js';
import { paymentRef, paymentFee } from '../server/services/payments.js';
import { nowWIB, todayWIB, addDays, addMinutes } from '../server/time.js';
import { SERVICE_FEE } from '../shared/seats.js';

const args = new Set(process.argv.slice(2));
const RESET = args.has('--reset');
const SEED_ONLY = args.has('--seed-only');

const TABLES_IN_DROP_ORDER = [
  'passengers', 'bookings', 'parcels', 'customers', 'schedules', 'schedule_days', 'schedule_templates',
  'price_history', 'route_prices', 'routes', 'buses', 'seasonal_prices', 'parcel_rates', 'admins',
  'bus_classes', 'cities',
];

// ---------- koneksi ----------
function connectionOptions(withDatabase) {
  const ssl = process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined;
  const base = { dateStrings: true, decimalNumbers: true, ssl };
  if (process.env.DATABASE_URL) {
    // Tanpa database: buang nama database dari URL agar bisa CREATE DATABASE dulu.
    const url = new URL(process.env.DATABASE_URL);
    if (!withDatabase) url.pathname = '/';
    return { uri: url.toString(), ...base };
  }
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: withDatabase ? process.env.DB_NAME || 'travel_yuk' : undefined,
    ...base,
  };
}

async function connect() {
  try {
    return await mysql.createConnection(connectionOptions(true));
  } catch (err) {
    if (err.code !== 'ER_BAD_DB_ERROR') throw err;
    const name = process.env.DATABASE_URL
      ? decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1))
      : process.env.DB_NAME || 'travel_yuk';
    if (!/^[A-Za-z0-9_]+$/.test(name)) throw err;
    const conn = await mysql.createConnection(connectionOptions(false));
    await conn.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4`);
    await conn.end();
    console.log(`Database "${name}" dibuat.`);
    return mysql.createConnection(connectionOptions(true));
  }
}

// ---------- util acak (deterministik agar data contoh selalu sama) ----------
let seed = 20261208;
function rand() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const usedCodes = new Set();
function bookingCode() {
  for (;;) {
    let c = 'TY-';
    for (let i = 0; i < 5; i += 1) c += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
    if (!usedCodes.has(c)) {
      usedCodes.add(c);
      return c;
    }
  }
}
const NIK_REGION = { PKU: '1471', PDG: '1371', BKT: '1375', MDN: '1271', JMB: '1571', PLM: '1671', JKT: '3171', BDG: '3273', YOG: '3471', SMG: '3374', SBY: '3578', MLG: '3573', DPS: '5171', DUM: '1473' };
function nik(city) {
  let s = NIK_REGION[city] || '1471';
  while (s.length < 16) s += String(randInt(0, 9));
  return s;
}
const minDate = (a, b) => (a < b ? a : b);

async function insertMany(conn, sql, rows, size = 800) {
  for (let i = 0; i < rows.length; i += size) {
    await conn.query(sql, [rows.slice(i, i + size)]);
  }
}

// ---------- skema ----------
async function applySchema(conn) {
  const raw = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  const statements = raw
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const sql of statements) await conn.query(sql);
  console.log(`Skema diterapkan (${statements.length} tabel).`);
}

// ---------- data ----------
async function seedAll(conn) {
  const now = nowWIB();
  const today = todayWIB();
  const db = { q: async (sql, params) => (await conn.query(sql, params))[0] };

  await insertMany(conn, 'INSERT INTO cities (code, name, terminal, island) VALUES ?', CITIES);
  await insertMany(conn, 'INSERT INTO bus_classes (code, name, layout, capacity, recline, legroom, meals, facilities, sort_order) VALUES ?', CLASSES);
  const capacity = Object.fromEntries(CLASSES.map((c) => [c[0], c[3]]));
  const cityOf = Object.fromEntries(CITIES.map((c) => [c[0], c]));

  // Rute, harga, armada, pola jadwal
  let busNo = 1;
  let driverIdx = 0;
  const busRows = [];
  const tplRows = [];
  const routeIds = {};
  for (const [origin, dest, km, minutes, status, featured, prices, templates] of ROUTES) {
    const res = await db.q('INSERT INTO routes (origin, destination, distance_km, duration_min, status, featured) VALUES (?, ?, ?, ?, ?, ?)', [origin, dest, km, minutes, status, featured]);
    const routeId = res.insertId;
    routeIds[`${origin}-${dest}`] = routeId;
    await db.q('INSERT INTO route_prices (route_id, class_code, price) VALUES ?', [Object.entries(prices).map(([k, v]) => [routeId, k, v])]);
    for (const [time, cls] of templates) {
      const code = `TY-${String(busNo).padStart(2, '0')}`;
      busNo += 1;
      const prefix = PLATE_PREFIX[origin] || 'BM';
      busRows.push([code, `${prefix} ${randInt(7001, 7899)} ${pick(['TU', 'TA', 'TB', 'UA', 'XY'])}`, cls, origin, 0, null]);
      // Satu jadwal malam ke Medan sengaja tanpa armada, agar status "Butuh armada" terlihat.
      const noBus = origin === 'PKU' && dest === 'MDN' && time === '22:00';
      tplRows.push([routeId, cls, `${time}:00`, noBus ? null : code, DRIVERS[driverIdx % DRIVERS.length], DRIVERS[(driverIdx + 1) % DRIVERS.length], 1]);
      driverIdx += 2;
    }
  }
  busRows.push([`TY-${String(busNo).padStart(2, '0')}`, 'BM 7314 TU', 'EKS', 'PKU', 1, `Servis berkala s.d. ${addDays(today, 2)}`]);
  busRows.push([`TY-${String(busNo + 1).padStart(2, '0')}`, 'BM 7266 TU', 'EKO', 'PKU', 1, `Ganti ban, ${addDays(today, 1)}`]);
  await insertMany(conn, 'INSERT INTO buses (code, plate, class_code, home_city, in_service, service_note) VALUES ?', busRows);
  await insertMany(conn, 'INSERT INTO schedule_templates (route_id, class_code, depart_time, bus_code, driver_main, driver_backup, active) VALUES ?', tplRows);

  await insertMany(conn, 'INSERT INTO parcel_rates (max_kg, reguler, ekspres) VALUES ?', PARCEL_RATES);
  await insertMany(conn, 'INSERT INTO seasonal_prices (name, start_date, end_date, weekday, class_code, percent, active) VALUES ?', SEASONS);

  // Jadwal: 14 hari ke belakang sampai 30 hari ke depan.
  await ensureRangeForSeed(db, addDays(today, -14), addDays(today, 30));
  const schedules = await db.q(
    `SELECT s.id, s.class_code, s.depart_at, s.arrive_at, s.price, r.origin, r.destination, s.route_id, TIME(s.depart_at) AS t
       FROM schedules s JOIN routes r ON r.id = s.route_id
      WHERE s.depart_at < ? ORDER BY s.depart_at`,
    [`${addDays(today, 4)} 00:00:00`],
  );
  console.log(`Jadwal dibuat; ${schedules.length} keberangkatan akan diisi pemesanan contoh.`);

  // Pelanggan
  const randTime = () => `${String(randInt(7, 21)).padStart(2, '0')}:${String(randInt(0, 59)).padStart(2, '0')}:00`;
  const customerRows = CUSTOMERS.map(([name, phone, email, note]) => [name, phone, email, note, `${addDays(today, -randInt(60, 900))} ${randTime()}`]);
  customerRows[0][4] = '2024-03-11 10:22:00';
  // Pelanggan tambahan dari kombinasi nama, agar jumlah trip per orang wajar.
  const usedPhones = new Set(customerRows.map((c) => c[1]));
  const FIRST = ['Ahmad', 'Budi', 'Citra', 'Dian', 'Eka', 'Farhan', 'Gita', 'Hana', 'Indra', 'Joko', 'Kiki', 'Lia', 'Maya', 'Nanda', 'Oki', 'Putra', 'Rani', 'Sinta', 'Tono', 'Umi', 'Vera', 'Wahyu', 'Yanti', 'Zaki', 'Arif', 'Bunga', 'Dodi', 'Evi', 'Fikri', 'Gilang'];
  const LAST = ['Saputra', 'Lestari', 'Siregar', 'Nasution', 'Harahap', 'Rahman', 'Wijaya', 'Pratama', 'Hidayat', 'Kurniawan', 'Putri', 'Santoso', 'Simanjuntak', 'Syahputra', 'Ramadhani', 'Utami', 'Firdaus', 'Gunawan', 'Permana', 'Anggraini'];
  for (let i = 0; i < 4000; i += 1) {
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    let phone;
    do phone = `+62 8${randInt(11, 59)} ${randInt(1000, 9999)} ${randInt(1000, 9999)}`; while (usedPhones.has(phone));
    usedPhones.add(phone);
    const email = `${name.toLowerCase().replace(' ', '.')}${randInt(1, 999)}@email.com`;
    customerRows.push([name, phone, email, null, `${addDays(today, -randInt(20, 1000))} ${randTime()}`]);
  }
  await insertMany(conn, 'INSERT INTO customers (name, phone, email, note, created_at) VALUES ?', customerRows);
  const customers = await db.q('SELECT id, name, phone, email FROM customers ORDER BY id');

  // Pemesanan
  const bookingRows = [];
  const paxRows = [];
  for (const s of schedules) {
    const seats = shuffle(seatList(s.class_code));
    const daysAhead = (new Date(s.depart_at.slice(0, 10)) - new Date(today)) / 86400000;
    let ratio;
    if (daysAhead < 0) ratio = 0.55 + rand() * 0.4;
    else if (daysAhead === 0) ratio = 0.45 + rand() * 0.45;
    else ratio = Math.max(0.05, 0.5 - daysAhead * 0.12 + rand() * 0.2);
    // Satu keberangkatan besok sengaja penuh, agar status "Penuh" terlihat.
    if (daysAhead === 1 && s.origin === 'PKU' && s.destination === 'PDG' && s.t === '22:00:00') ratio = 1;
    const target = Math.round(seats.length * ratio);
    let used = 0;
    while (used < target) {
      const n = Math.min(target - used, rand() < 0.65 ? 1 : rand() < 0.7 ? 2 : 3);
      const mySeats = seats.slice(used, used + n);
      used += n;
      const roll = rand();
      const cust = roll < 0.03 ? customers[Math.floor(rand() * 10)] : roll < 0.1 ? customers[Math.floor(rand() * CUSTOMERS.length)] : pick(customers);
      const code = bookingCode();
      const past = s.depart_at < now;
      let created = addMinutes(s.depart_at, -randInt(90, past ? 9 * 1440 : 4 * 1440));
      created = minDate(created, addMinutes(now, -randInt(15, 600)));
      let status = 'lunas';
      const r = rand();
      if (r < 0.06) status = 'dibatalkan';
      else if (!past && r < 0.13) status = 'menunggu_bayar';
      if (status === 'menunggu_bayar') created = addMinutes(now, -randInt(3, 40));
      const method = pick(PAYMENT_METHODS);
      const ticketTotal = s.price * n;
      const payFee = paymentFee(method);
      const total = ticketTotal + SERVICE_FEE + payFee;
      const paidAt = status === 'lunas' ? minDate(addMinutes(created, randInt(3, 45)), now) : null;
      const checkedIn = status === 'lunas' && addMinutes(s.depart_at, -30) < now ? addMinutes(s.depart_at, -randInt(20, 60)) : null;
      const cancelledAt = status === 'dibatalkan' ? minDate(addMinutes(created, randInt(60, 1440)), now) : null;
      bookingRows.push([
        code, s.id, cust.id, cust.name, cust.email, cust.phone, cityOf[s.origin][2], cityOf[s.destination][2], null,
        s.price, ticketTotal, SERVICE_FEE, payFee, total, status, method, paymentRef(method, code, cust.phone),
        addMinutes(created, 60), paidAt, checkedIn, cancelledAt, cancelledAt ? Math.round(ticketTotal * 0.85) : null, 0, created,
      ]);
      mySeats.forEach((seat, i) => {
        const name = i === 0 ? cust.name : pick(EXTRA_PASSENGERS);
        const title = /a$|i$|Putri|Sari|Dewi|Siti|Ayu|Wulan|Lusi|Rina|Fitri|Lina|Novi|Nadia|Mega|Yulia/.test(name.split(' ')[0]) ? 'Ny.' : 'Tn.';
        paxRows.push([code, title, name, nik(s.origin), seat]);
      });
    }
  }
  // Pesanan contoh yang muncul di desain: TY-8K2Q7 atas nama Dewi Lestari, kursi 3C, besok 08.30 Pekanbaru → Padang.
  await addDesignBooking(db, customers[0], bookingRows, paxRows, today, now);
  await insertMany(conn, `INSERT INTO bookings (code, schedule_id, customer_id, contact_name, contact_email, contact_phone, pickup, dropoff, note,
    unit_price, ticket_total, service_fee, payment_fee, total, status, payment_method, payment_ref, pay_deadline, paid_at, checked_in_at,
    cancelled_at, refund_amount, promo_opt_in, created_at) VALUES ?`, bookingRows);
  await insertMany(conn, 'INSERT INTO passengers (booking_code, title, name, nik, seat) VALUES ?', paxRows, 1500);
  console.log(`${bookingRows.length} pemesanan dan ${paxRows.length} penumpang contoh dibuat.`);

  // Paket
  const rates = PARCEL_RATES;
  const fee = (kg, svc) => {
    const row = rates.find((r) => kg <= r[0]);
    if (row) return svc === 'ekspres' ? row[2] : row[1];
    const last = rates[rates.length - 1];
    const extra = Math.ceil(kg - last[0]) * 4000;
    return svc === 'ekspres' ? last[2] + Math.round(extra * 1.6) : last[1] + extra;
  };
  const parcelScheds = await db.q(
    `SELECT s.id, s.route_id, s.depart_at, s.arrive_at, r.origin FROM schedules s JOIN routes r ON r.id = s.route_id
      WHERE s.depart_at BETWEEN ? AND ? AND r.origin = 'PKU' ORDER BY s.depart_at`,
    [`${addDays(today, -14)} 00:00:00`, `${today} 23:59:59`],
  );
  const parcelRows = [];
  let resiNo = 55000;
  for (const s of parcelScheds) {
    const count = randInt(0, 2);
    for (let i = 0; i < count; i += 1) {
      const [sender, receiver] = pick(PARCEL_PARTIES);
      const kg = Math.round((0.5 + rand() * (rand() < 0.8 ? 9 : 25)) * 10) / 10;
      const svc = rand() < 0.3 ? 'ekspres' : 'reguler';
      let status;
      let picked = null;
      if (now < s.depart_at) status = 'diterima_agen';
      else if (now < s.arrive_at) status = 'dalam_perjalanan';
      else if (addMinutes(s.arrive_at, 1440) < now || rand() < 0.4) {
        status = 'selesai';
        picked = minDate(addMinutes(s.arrive_at, randInt(30, 600)), now);
      } else status = 'siap_diambil';
      parcelRows.push([`TYP-${resiNo}`, sender, `+62 8${randInt(11, 59)} ${randInt(1000, 9999)} ${randInt(1000, 9999)}`, receiver,
        `+62 8${randInt(11, 59)} ${randInt(1000, 9999)} ${randInt(1000, 9999)}`, s.route_id, kg, svc, null, s.id, fee(kg, svc), status, picked,
        addMinutes(s.depart_at, -randInt(60, 600))]);
      resiNo += randInt(1, 3);
    }
  }
  // Satu paket kemarin yang belum sampai, agar peringatan "terlambat" terlihat di admin.
  const late = parcelScheds.filter((s) => s.arrive_at < addMinutes(now, -180) && s.arrive_at > addMinutes(now, -1800)).pop();
  if (late) {
    parcelRows.push([`TYP-${resiNo}`, 'Elektronik Jaya', '+62 812 7610 4433', 'Servis Prima', '+62 813 7012 8890', late.route_id, 9, 'reguler', 'Suku cadang', late.id, fee(9, 'reguler'), 'dalam_perjalanan', null, addMinutes(late.depart_at, -120)]);
  }
  await insertMany(conn, `INSERT INTO parcels (resi, sender_name, sender_phone, receiver_name, receiver_phone, route_id, weight_kg, service, description,
    schedule_id, fee, status, picked_up_at, created_at) VALUES ?`, parcelRows);
  console.log(`${parcelRows.length} paket contoh dibuat.`);

  await seedAdmin(conn, now);
}

async function ensureRangeForSeed(db, from, to) {
  // ensureDay hanya membuat jadwal mulai kemarin; untuk data contoh masa lalu kita buat langsung.
  const templates = await db.q(
    `SELECT t.*, r.duration_min, rp.price FROM schedule_templates t
       JOIN routes r ON r.id = t.route_id AND r.status <> 'nonaktif'
       JOIN route_prices rp ON rp.route_id = t.route_id AND rp.class_code = t.class_code`,
  );
  const now = nowWIB();
  const yesterday = addDays(todayWIB(), -1);
  const rows = [];
  for (let d = from; d < yesterday; d = addDays(d, 1)) {
    for (const t of templates) {
      const depart = `${d} ${t.depart_time}`;
      rows.push([t.route_id, t.class_code, t.bus_code, depart, addMinutes(depart, t.duration_min), t.price, t.driver_main, t.driver_backup, 0, now]);
    }
    await db.q('INSERT INTO schedule_days (day, generated_at) VALUES (?, ?)', [d, now]);
  }
  if (rows.length) {
    for (let i = 0; i < rows.length; i += 800) {
      await db.q('INSERT INTO schedules (route_id, class_code, bus_code, depart_at, arrive_at, price, driver_main, driver_backup, cancelled, created_at) VALUES ?', [rows.slice(i, i + 800)]);
    }
  }
  await ensureRange(db, yesterday, to);
}

async function addDesignBooking(db, cust, bookingRows, paxRows, today, now) {
  const tomorrow = addDays(today, 1);
  const s = await db.q(
    `SELECT s.id, s.price, s.depart_at FROM schedules s JOIN routes r ON r.id = s.route_id
      WHERE r.origin = 'PKU' AND r.destination = 'PDG' AND s.class_code = 'EKS' AND s.depart_at = ?`,
    [`${tomorrow} 08:30:00`],
  );
  if (!s.length) return;
  const sched = s[0];
  // Bebaskan kursi 3C bila terpakai pemesanan acak.
  for (const p of paxRows) {
    const b = bookingRows.find((x) => x[0] === p[0]);
    if (b && b[1] === sched.id && p[4] === '3C') p[4] = '8D';
  }
  const code = 'TY-8K2Q7';
  usedCodes.add(code);
  const created = addMinutes(now, -95);
  bookingRows.push([code, sched.id, cust.id, cust.name, cust.email, cust.phone, 'Terminal BRPS Pekanbaru · 08.30', 'Loket Padang, Jl. Khatib Sulaiman', null,
    sched.price, sched.price, SERVICE_FEE, 0, sched.price + SERVICE_FEE, 'lunas', 'BCA_VA', paymentRef('BCA_VA', code, cust.phone),
    addMinutes(created, 60), addMinutes(created, 6), null, null, null, 0, created]);
  paxRows.push([code, 'Ny.', cust.name, '1471020511900899', '3C']);
}

async function seedAdmin(conn, now) {
  const email = (process.env.SEED_ADMIN_EMAIL || 'operator.pku@travelyuk.id').toLowerCase();
  let password = process.env.SEED_ADMIN_PASSWORD;
  let generated = false;
  if (!password) {
    password = randomBytes(9).toString('base64url');
    generated = true;
  }
  const hash = await bcrypt.hash(password, 10);
  const [res] = await conn.query(
    'INSERT IGNORE INTO admins (email, password_hash, name, city_code, created_at) VALUES (?, ?, ?, ?, ?)',
    [email, hash, process.env.SEED_ADMIN_NAME || 'Operator Loket', process.env.SEED_ADMIN_CITY || 'PKU', now],
  );
  if (res.affectedRows) {
    console.log(`Akun operator dibuat: ${email}${generated ? ` (kata sandi acak: ${password} — simpan sekarang)` : ' (kata sandi dari SEED_ADMIN_PASSWORD)'}`);
  }
}

// ---------- main ----------
async function main() {
  const conn = await connect();
  try {
    if (RESET) {
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const t of TABLES_IN_DROP_ORDER) await conn.query(`DROP TABLE IF EXISTS \`${t}\``);
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      console.log('Semua tabel Travel Yuk dihapus.');
    }
    if (!SEED_ONLY) await applySchema(conn);
    const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM cities');
    if (n > 0) {
      console.log('Database sudah berisi data; pengisian dilewati. Pakai --reset untuk mengisi ulang.');
      return;
    }
    const t0 = Date.now();
    await seedAll(conn);
    console.log(`Selesai dalam ${((Date.now() - t0) / 1000).toFixed(1)} detik.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Gagal menyiapkan database:', err.message);
  process.exit(1);
});
