import { Router } from 'express';
import { query, one, tx, poolDb } from '../db.js';
import { ah, bad, notFound, conflict, str, normalizePhone, phoneDigits, email, bookingToken, checkBookingToken } from '../http.js';
import { nowWIB, todayWIB, addDays, addMinutes, isDate } from '../time.js';
import { ensureDay, ensureRange, tripStatus, seasonalPercent, applyPercent, seatCounts, MAX_DAYS_AHEAD } from '../services/schedules.js';
import { expireUnpaid, takenSeats, loadBooking, publicBooking, newBookingCode, policy } from '../services/bookings.js';
import { PAYMENT_METHODS, CUSTOMER_PAYMENT_GROUPS, paymentFee, paymentRef } from '../services/payments.js';
import { parcelFee, parcelStatus } from '../services/parcels.js';
import { seatList, isWindowSeat, MAX_SEATS_PER_BOOKING, SERVICE_FEE, PAY_WINDOW_MINUTES } from '../../shared/seats.js';

const r = Router();

async function seasons() {
  return query('SELECT * FROM seasonal_prices WHERE active = 1');
}

// ---------- beranda ----------
r.get('/home', ah(async (req, res) => {
  const [cities, classes, featured, fromLists, rates] = await Promise.all([
    query('SELECT code, name, terminal, island FROM cities ORDER BY name'),
    query(`SELECT c.*, rp.price FROM bus_classes c
             LEFT JOIN route_prices rp ON rp.class_code = c.code
              AND rp.route_id = (SELECT id FROM routes WHERE origin = 'PKU' AND destination = 'PDG')
            ORDER BY c.sort_order`),
    query(`SELECT r.id, r.origin, r.destination, r.duration_min, co.name AS origin_name, cd.name AS destination_name,
                  (SELECT MIN(depart_time) FROM schedule_templates t WHERE t.route_id = r.id AND t.active = 1) AS first_time,
                  (SELECT MIN(price) FROM route_prices p WHERE p.route_id = r.id) AS min_price
             FROM routes r JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
            WHERE r.featured IS NOT NULL AND r.status = 'aktif' ORDER BY r.featured`),
    query(`SELECT r.origin, co.name AS origin_name, r.destination, cd.name AS destination_name,
                  (SELECT MIN(price) FROM route_prices p WHERE p.route_id = r.id) AS min_price
             FROM routes r JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
            WHERE r.status = 'aktif' AND r.origin IN ('PKU', 'JKT', 'SBY')
            ORDER BY FIELD(r.origin, 'PKU', 'JKT', 'SBY'), min_price`),
    query('SELECT max_kg, reguler, ekspres FROM parcel_rates ORDER BY max_kg'),
  ]);
  const routeCities = await query(`SELECT DISTINCT origin AS code FROM routes WHERE status <> 'nonaktif'
                                   UNION SELECT DISTINCT destination FROM routes WHERE status <> 'nonaktif'`);
  const servedCodes = new Set(routeCities.map((x) => x.code));
  res.json({
    today: todayWIB(),
    cities: cities.filter((c) => servedCodes.has(c.code)),
    classes,
    featured,
    fromLists,
    parcelFrom: rates[0]?.reguler || null,
    demoPayments: process.env.DEMO_PAYMENTS !== 'false',
  });
}));

r.get('/destinations', ah(async (req, res) => {
  const from = String(req.query.from || '').toUpperCase();
  const rows = await query(
    `SELECT r.destination AS code, c.name FROM routes r JOIN cities c ON c.code = r.destination
      WHERE r.origin = ? AND r.status <> 'nonaktif' ORDER BY c.name`,
    [from],
  );
  res.json(rows);
}));

// ---------- pencarian ----------
r.get('/search', ah(async (req, res) => {
  const from = String(req.query.from || '').toUpperCase();
  const to = String(req.query.to || '').toUpperCase();
  const date = String(req.query.date || '');
  const pax = Math.min(MAX_SEATS_PER_BOOKING, Math.max(1, Number.parseInt(req.query.pax, 10) || 1));
  if (!isDate(date)) throw bad('Tanggal tidak valid.');
  const today = todayWIB();
  if (date < today) throw bad('Tanggal keberangkatan sudah lewat.');
  if (date > addDays(today, MAX_DAYS_AHEAD)) throw bad(`Pemesanan dibuka paling jauh ${MAX_DAYS_AHEAD} hari ke depan.`);

  const route = await one(
    `SELECT r.*, co.name AS origin_name, co.terminal AS origin_terminal, cd.name AS destination_name, cd.terminal AS destination_terminal
       FROM routes r JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
      WHERE r.origin = ? AND r.destination = ? AND r.status <> 'nonaktif'`,
    [from, to],
  );
  if (!route) throw notFound('Rute ini belum dilayani Travel Yuk.');

  const stripFrom = addDays(date, -3) < today ? today : addDays(date, -3);
  const stripTo = addDays(stripFrom, 6);
  await ensureRange(poolDb, stripFrom, stripTo);

  const now = nowWIB();
  const minDepart = addMinutes(now, 30);
  const rows = await query(
    `SELECT s.id, s.class_code, s.bus_code, s.depart_at, s.arrive_at, s.price, s.cancelled,
            c.name AS class_name, c.layout, c.capacity, c.recline, c.legroom, c.meals, c.facilities
       FROM schedules s JOIN bus_classes c ON c.code = s.class_code
      WHERE s.route_id = ? AND s.cancelled = 0 AND s.depart_at BETWEEN ? AND ?
      ORDER BY s.depart_at`,
    [route.id, `${stripFrom} 00:00:00`, `${stripTo} 23:59:59`],
  );
  const [seas, taken] = await Promise.all([seasons(), seatCounts(poolDb, rows.map((s) => s.id))]);
  const priced = rows.map((s) => {
    const day = s.depart_at.slice(0, 10);
    const pct = seasonalPercent(seas, day, s.class_code);
    return { ...s, day, pct, final: applyPercent(s.price, pct), left: s.capacity - (taken[s.id] || 0) };
  });

  const days = [];
  for (let d = stripFrom; d <= stripTo; d = addDays(d, 1)) {
    const avail = priced.filter((s) => s.day === d && s.depart_at > minDepart && s.left > 0);
    days.push({ date: d, minPrice: avail.length ? Math.min(...avail.map((s) => s.final)) : null });
  }

  const results = priced
    .filter((s) => s.day === date && s.depart_at > minDepart)
    .map((s) => ({
      id: s.id,
      departAt: s.depart_at,
      arriveAt: s.arrive_at,
      classCode: s.class_code,
      className: s.class_name,
      layout: s.layout,
      facilities: [s.facilities, s.legroom, s.meals].filter(Boolean).join(', '),
      price: s.final,
      basePrice: s.price,
      seasonalPercent: s.pct,
      seatsLeft: s.left,
      capacity: s.capacity,
      enoughSeats: s.left >= pax,
    }));

  res.json({
    route: {
      id: route.id,
      origin: { code: route.origin, name: route.origin_name, terminal: route.origin_terminal },
      destination: { code: route.destination, name: route.destination_name, terminal: route.destination_terminal },
      durationMin: route.duration_min,
      distanceKm: route.distance_km,
    },
    date,
    pax,
    days,
    results,
  });
}));

// ---------- detail jadwal & kursi ----------
r.get('/schedules/:id', ah(async (req, res) => {
  const s = await one(
    `SELECT s.*, r.origin, r.destination, r.duration_min, r.status AS route_status, co.name AS origin_name, co.terminal AS origin_terminal,
            cd.name AS destination_name, cd.terminal AS destination_terminal, c.name AS class_name, c.layout, c.capacity, c.facilities
       FROM schedules s JOIN routes r ON r.id = s.route_id
       JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
       JOIN bus_classes c ON c.code = s.class_code
      WHERE s.id = ?`,
    [Number(req.params.id) || 0],
  );
  if (!s) throw notFound('Jadwal tidak ditemukan.');
  const taken = await takenSeats(poolDb, s.id);
  const pct = seasonalPercent(await seasons(), s.depart_at.slice(0, 10), s.class_code);
  res.json({
    id: s.id,
    departAt: s.depart_at,
    arriveAt: s.arrive_at,
    classCode: s.class_code,
    className: s.class_name,
    layout: s.layout,
    capacity: s.capacity,
    facilities: s.facilities,
    price: applyPercent(s.price, pct),
    origin: { code: s.origin, name: s.origin_name, terminal: s.origin_terminal },
    destination: { code: s.destination, name: s.destination_name, terminal: s.destination_terminal },
    durationMin: s.duration_min,
    bookable: !s.cancelled && s.route_status !== 'nonaktif' && s.depart_at > addMinutes(nowWIB(), 30),
    status: tripStatus(s),
    taken,
  });
}));

// ---------- pemesanan ----------
function canAccess(req, b) {
  const token = req.query.t || req.body?.token;
  if (checkBookingToken(b.code, token)) return true;
  const contact = String(req.query.contact || req.body?.contact || '').trim().toLowerCase();
  if (!contact) return false;
  if (contact.includes('@')) return contact === String(b.contact_email).toLowerCase();
  return phoneDigits(contact) === phoneDigits(b.contact_phone);
}

async function accessibleBooking(req) {
  const code = String(req.params.code || '').toUpperCase().trim();
  await expireUnpaid();
  const b = await loadBooking(code);
  if (!b || !canAccess(req, b)) throw notFound('Pesanan tidak ditemukan. Periksa kode booking dan email/nomor WhatsApp.');
  return b;
}

r.post('/bookings', ah(async (req, res) => {
  const body = req.body || {};
  const scheduleId = Number(body.scheduleId);
  const seats = Array.isArray(body.seats) ? body.seats.map((x) => String(x).toUpperCase()) : [];
  if (!seats.length) throw bad('Pilih minimal satu kursi.');
  if (seats.length > MAX_SEATS_PER_BOOKING) throw bad(`Maksimal ${MAX_SEATS_PER_BOOKING} kursi per pesanan.`);
  if (new Set(seats).size !== seats.length) throw bad('Ada kursi yang dipilih dua kali.');

  const contact = body.contact || {};
  const contactName = str(contact.name, { name: 'Nama pemesan', max: 120 });
  const contactEmail = email(contact.email);
  const contactPhone = normalizePhone(contact.phone);

  const pax = Array.isArray(body.passengers) ? body.passengers : [];
  if (pax.length !== seats.length) throw bad('Data penumpang harus diisi untuk setiap kursi.');
  const passengers = pax.map((p, i) => {
    const nik = String(p.nik || '').replace(/\D/g, '');
    if (nik.length !== 16) throw bad(`NIK penumpang ${i + 1} harus 16 digit angka.`);
    const title = ['Tn.', 'Ny.', 'Nn.'].includes(p.title) ? p.title : 'Tn.';
    const seat = String(p.seat || '').toUpperCase();
    if (!seats.includes(seat)) throw bad(`Kursi penumpang ${i + 1} tidak cocok dengan kursi yang dipilih.`);
    return { title, name: str(p.name, { name: `Nama penumpang ${i + 1}`, max: 120 }), nik, seat };
  });
  if (!body.agree) throw bad('Setujui Syarat & Ketentuan untuk melanjutkan.');

  const pickup = str(body.pickup, { required: false, max: 160 });
  const dropoff = str(body.dropoff, { required: false, max: 160 });
  const note = str(body.note, { required: false, max: 255 });

  const result = await tx(async (db) => {
    const now = nowWIB();
    // Kunci baris jadwal agar dua pemesanan bersamaan tidak mendapat kursi yang sama.
    const s = await db.one(
      `SELECT s.*, r.status AS route_status, r.origin, r.destination FROM schedules s JOIN routes r ON r.id = s.route_id
        WHERE s.id = ? FOR UPDATE`,
      [scheduleId],
    );
    if (!s) throw notFound('Jadwal tidak ditemukan.');
    if (s.cancelled || s.route_status === 'nonaktif') throw bad('Jadwal ini tidak lagi dijual.');
    if (s.depart_at <= addMinutes(now, 30)) throw bad('Penjualan tiket untuk jadwal ini sudah ditutup.');
    const valid = new Set(seatList(s.class_code));
    const invalid = seats.filter((x) => !valid.has(x));
    if (invalid.length) throw bad(`Kursi ${invalid.join(', ')} tidak ada di kelas ini.`);
    const taken = new Set(await takenSeats(db, s.id));
    const clash = seats.filter((x) => taken.has(x));
    if (clash.length) throw conflict(`Kursi ${clash.join(', ')} baru saja dipesan orang lain. Pilih kursi lain.`, { taken: [...taken] });

    const seas = await db.q('SELECT * FROM seasonal_prices WHERE active = 1');
    const unit = applyPercent(s.price, seasonalPercent(seas, s.depart_at.slice(0, 10), s.class_code));
    const ticketTotal = unit * seats.length;

    // Pelanggan dikenali dari nomor WhatsApp.
    let customer = await db.one('SELECT id FROM customers WHERE phone = ?', [contactPhone]);
    if (customer) {
      await db.q('UPDATE customers SET name = ?, email = ? WHERE id = ?', [contactName, contactEmail, customer.id]);
    } else {
      const ins = await db.q('INSERT INTO customers (name, phone, email, created_at) VALUES (?, ?, ?, ?)', [contactName, contactPhone, contactEmail, now]);
      customer = { id: ins.insertId };
    }

    let code;
    for (let i = 0; i < 6; i += 1) {
      code = newBookingCode();
      if (!(await db.one('SELECT code FROM bookings WHERE code = ?', [code]))) break;
    }
    await db.q(
      `INSERT INTO bookings (code, schedule_id, customer_id, contact_name, contact_email, contact_phone, pickup, dropoff, note,
         unit_price, ticket_total, service_fee, payment_fee, total, status, pay_deadline, promo_opt_in, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'menunggu_bayar', ?, ?, ?)`,
      [code, s.id, customer.id, contactName, contactEmail, contactPhone, pickup || null, dropoff || null, note || null,
        unit, ticketTotal, SERVICE_FEE, ticketTotal + SERVICE_FEE, addMinutes(now, PAY_WINDOW_MINUTES), body.promoOptIn ? 1 : 0, now],
    );
    await db.q('INSERT INTO passengers (booking_code, title, name, nik, seat) VALUES ?', [passengers.map((p) => [code, p.title, p.name, p.nik, p.seat])]);
    return code;
  });

  res.status(201).json({ code: result, token: bookingToken(result) });
}));

r.get('/bookings/:code', ah(async (req, res) => {
  const b = await accessibleBooking(req);
  res.json({ ...publicBooking(b), token: bookingToken(b.code), demoPayments: process.env.DEMO_PAYMENTS !== 'false' });
}));

r.post('/bookings/:code/payment', ah(async (req, res) => {
  const b = await accessibleBooking(req);
  const method = String(req.body?.method || '');
  if (!CUSTOMER_PAYMENT_GROUPS.includes(PAYMENT_METHODS[method]?.group)) throw bad('Metode pembayaran tidak dikenal.');
  if (b.status !== 'menunggu_bayar') throw bad('Pesanan ini tidak sedang menunggu pembayaran.');
  const fee = paymentFee(method);
  await query(
    `UPDATE bookings SET payment_method = ?, payment_ref = ?, payment_fee = ?, total = ticket_total + service_fee + ?
      WHERE code = ? AND status = 'menunggu_bayar'`,
    [method, paymentRef(method, b.code, b.contact_phone), fee, fee, b.code],
  );
  res.json(publicBooking(await loadBooking(b.code)));
}));

// Hanya untuk demo: menandai lunas tanpa payment gateway. Matikan dengan DEMO_PAYMENTS=false.
r.post('/bookings/:code/simulate-paid', ah(async (req, res) => {
  if (process.env.DEMO_PAYMENTS === 'false') throw notFound('Fitur tidak tersedia.');
  const b = await accessibleBooking(req);
  if (b.status !== 'menunggu_bayar') throw bad('Pesanan ini tidak sedang menunggu pembayaran.');
  if (!b.payment_method) throw bad('Pilih metode pembayaran terlebih dahulu.');
  await query(`UPDATE bookings SET status = 'lunas', paid_at = ? WHERE code = ? AND status = 'menunggu_bayar'`, [nowWIB(), b.code]);
  res.json(publicBooking(await loadBooking(b.code)));
}));

r.post('/bookings/:code/cancel', ah(async (req, res) => {
  const b = await accessibleBooking(req);
  const p = policy(b);
  if (!p.canCancel) throw bad('Pesanan ini tidak bisa dibatalkan lagi.');
  await query(
    `UPDATE bookings SET status = 'dibatalkan', cancelled_at = ?, refund_amount = ? WHERE code = ? AND status IN ('lunas', 'menunggu_bayar')`,
    [nowWIB(), p.refundAmount, b.code],
  );
  res.json(publicBooking(await loadBooking(b.code)));
}));

// Pilihan jadwal pengganti: rute & kelas sama, tanggal yang diminta.
r.get('/bookings/:code/reschedule-options', ah(async (req, res) => {
  const b = await accessibleBooking(req);
  const date = String(req.query.date || '');
  if (!isDate(date)) throw bad('Tanggal tidak valid.');
  await ensureDay(poolDb, date);
  const now = nowWIB();
  const rows = await query(
    `SELECT s.id, s.depart_at, s.arrive_at, c.capacity
       FROM schedules s JOIN bus_classes c ON c.code = s.class_code
      WHERE s.route_id = ? AND s.class_code = ? AND s.cancelled = 0 AND s.id <> ?
        AND s.depart_at BETWEEN ? AND ? AND s.depart_at > ?
      ORDER BY s.depart_at`,
    [b.route_id, b.class_code, b.schedule_id, `${date} 00:00:00`, `${date} 23:59:59`, addMinutes(now, 60)],
  );
  const taken = await seatCounts(poolDb, rows.map((s) => s.id));
  res.json(rows.map((s) => ({ id: s.id, departAt: s.depart_at, arriveAt: s.arrive_at, seatsLeft: s.capacity - (taken[s.id] || 0) })));
}));

r.post('/bookings/:code/reschedule', ah(async (req, res) => {
  const b = await accessibleBooking(req);
  if (!policy(b).canReschedule) throw bad('Batas ubah jadwal gratis sudah lewat.');
  const newId = Number(req.body?.scheduleId);
  await tx(async (db) => {
    const s = await db.one('SELECT * FROM schedules WHERE id = ? FOR UPDATE', [newId]);
    if (!s || s.cancelled || s.route_id !== b.route_id || s.class_code !== b.class_code) throw bad('Jadwal pengganti tidak valid.');
    if (s.depart_at <= addMinutes(nowWIB(), 60)) throw bad('Jadwal pengganti terlalu dekat dengan waktu berangkat.');
    const taken = new Set(await takenSeats(db, s.id));
    const free = seatList(s.class_code).filter((x) => !taken.has(x));
    if (free.length < b.passengers.length) throw conflict('Kursi di jadwal itu tidak cukup.');
    // Pertahankan nomor kursi lama bila masih kosong; sisanya diganti kursi kosong (jendela lebih dulu).
    const freeSorted = [...free].sort((x, y) => Number(isWindowSeat(s.class_code, y)) - Number(isWindowSeat(s.class_code, x)));
    const assigned = [];
    for (const p of b.passengers) {
      const seat = !taken.has(p.seat) && !assigned.includes(p.seat) ? p.seat : freeSorted.find((x) => !assigned.includes(x) && !b.passengers.some((q) => q.seat === x));
      assigned.push(seat);
    }
    await db.q('UPDATE bookings SET schedule_id = ?, checked_in_at = NULL WHERE code = ?', [s.id, b.code]);
    const ids = await db.q('SELECT id FROM passengers WHERE booking_code = ? ORDER BY id', [b.code]);
    for (let i = 0; i < ids.length; i += 1) await db.q('UPDATE passengers SET seat = ? WHERE id = ?', [assigned[i], ids[i].id]);
  });
  res.json(publicBooking(await loadBooking(b.code)));
}));

// ---------- paket ----------
r.get('/parcels/quote', ah(async (req, res) => {
  const from = String(req.query.from || '').toUpperCase();
  const to = String(req.query.to || '').toUpperCase();
  const kg = Number(req.query.weight);
  if (!(kg > 0 && kg <= 100)) throw bad('Berat paket 0,1–100 kg.');
  const route = await one(`SELECT id FROM routes WHERE origin = ? AND destination = ? AND status <> 'nonaktif'`, [from, to]);
  if (!route) throw notFound('Pengiriman paket untuk rute ini belum tersedia.');
  const rates = await query('SELECT * FROM parcel_rates ORDER BY max_kg');
  res.json({ reguler: parcelFee(rates, kg, 'reguler'), ekspres: parcelFee(rates, kg, 'ekspres'), rates });
}));

r.get('/parcels/:resi', ah(async (req, res) => {
  const p = await one(
    `SELECT p.*, s.depart_at, s.arrive_at, s.bus_code, co.name AS origin_name, cd.name AS destination_name, cd.terminal AS destination_terminal
       FROM parcels p JOIN routes r ON r.id = p.route_id JOIN cities co ON co.code = r.origin JOIN cities cd ON cd.code = r.destination
       LEFT JOIN schedules s ON s.id = p.schedule_id WHERE p.resi = ?`,
    [String(req.params.resi || '').toUpperCase().trim()],
  );
  if (!p) throw notFound('Nomor resi tidak ditemukan.');
  res.json({
    resi: p.resi,
    status: parcelStatus(p),
    origin: p.origin_name,
    destination: p.destination_name,
    pickupAt: p.destination_terminal,
    receiver: p.receiver_name,
    weightKg: p.weight_kg,
    service: p.service,
    departAt: p.depart_at,
    arriveAt: p.arrive_at,
    createdAt: p.created_at,
    pickedUpAt: p.picked_up_at,
  });
}));

export default r;
