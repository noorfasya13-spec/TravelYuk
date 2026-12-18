// Uji cepat semua endpoint terhadap server yang sedang berjalan.
//   npm run smoke                       -> menguji http://localhost:3001
//   SMOKE_URL=https://xxx.vercel.app npm run smoke
// Membuat data uji (1 pesanan, 1 jadwal, 1 paket) di database yang dituju.
const BASE = (process.env.SMOKE_URL || `http://localhost:${process.env.API_PORT || 3001}`).replace(/\/$/, '');
let token = null;
let passed = 0;
const failures = [];

async function call(method, path, body, { expect = [200, 201], auth = false, raw = false } = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = raw ? text : text ? JSON.parse(text) : null;
  const ok = [].concat(expect).includes(res.status);
  if (!ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
  return data;
}

async function step(name, fn) {
  const t0 = Date.now();
  try {
    const out = await fn();
    passed += 1;
    const ms = Date.now() - t0;
    console.log(`  ok   ${name}${out ? ` — ${out}` : ''}${ms > 1500 ? `  [LAMBAT ${ms} ms]` : ''}`);
  } catch (err) {
    failures.push(name);
    console.log(`  GAGAL ${name}: ${err.message}`);
  }
}

const tomorrow = (n = 1) => {
  const d = new Date(Date.now() + 7 * 3600e3 + n * 86400e3);
  return d.toISOString().slice(0, 10);
};

async function main() {
  console.log(`Menguji ${BASE}\n`);
  let home;
  let search;
  let schedule;
  let booking;
  await step('health', async () => (await call('GET', '/health')).db);
  await step('beranda', async () => {
    home = await call('GET', '/home');
    return `${home.cities.length} kota, ${home.featured.length} rute populer`;
  });
  await step('cari PKU → PDG', async () => {
    search = await call('GET', `/search?from=PKU&to=PDG&date=${tomorrow(2)}&pax=1`);
    if (!search.results.length) throw new Error('tidak ada jadwal');
    return `${search.results.length} jadwal, ${search.days.length} hari di strip`;
  });
  await step('rute tidak dilayani -> 404', async () => { await call('GET', `/search?from=DPS&to=PKU&date=${tomorrow()}`, null, { expect: 404 }); });
  await step('detail jadwal & kursi', async () => {
    const pick = search.results.find((r) => r.seatsLeft >= 2);
    schedule = await call('GET', `/schedules/${pick.id}`);
    return `${schedule.className}, ${schedule.taken.length} kursi terisi`;
  });
  const { seatList } = await import('../shared/seats.js');
  const free = () => seatList(schedule.classCode).filter((s) => !schedule.taken.includes(s));
  const contact = { name: 'Uji Coba', email: 'uji@example.com', phone: '0812 0000 1111' };
  await step('validasi NIK salah -> 400', async () => {
    const seat = free()[0];
    await call('POST', '/bookings', { scheduleId: schedule.id, seats: [seat], contact, agree: true, passengers: [{ seat, title: 'Tn.', name: 'Uji Coba', nik: '123' }] }, { expect: 400 });
  });
  await step('buat pesanan 2 kursi', async () => {
    const seats = free().slice(0, 2);
    booking = await call('POST', '/bookings', {
      scheduleId: schedule.id, seats, contact, agree: true,
      passengers: seats.map((seat, i) => ({ seat, title: 'Tn.', name: `Penumpang ${i + 1}`, nik: `147101010190000${i}` })),
    });
    booking.seats = seats;
    return booking.code;
  });
  await step('kursi yang sama ditolak -> 409', async () => {
    const seat = booking.seats[0];
    await call('POST', '/bookings', { scheduleId: schedule.id, seats: [seat], contact, agree: true, passengers: [{ seat, title: 'Tn.', name: 'X', nik: '1471010101900009' }] }, { expect: 409 });
  });
  await step('baca pesanan tanpa token -> 404', async () => { await call('GET', `/bookings/${booking.code}`, null, { expect: 404 }); });
  await step('baca pesanan dengan nomor WA', async () => (await call('GET', `/bookings/${booking.code}?contact=${encodeURIComponent('+62 812-0000-1111')}`)).status);
  await step('pilih metode BCA VA', async () => (await call('POST', `/bookings/${booking.code}/payment`, { method: 'BCA_VA', token: booking.token })).payment.ref);
  await step('pilih Alfamart menambah biaya', async () => {
    const b = await call('POST', `/bookings/${booking.code}/payment`, { method: 'ALFAMART', token: booking.token });
    if (b.price.paymentFee !== 2500) throw new Error('biaya minimarket tidak terpasang');
    return `total ${b.price.total}`;
  });
  await step('simulasi lunas', async () => (await call('POST', `/bookings/${booking.code}/simulate-paid`, { token: booking.token })).status);
  await step('opsi ubah jadwal', async () => `${(await call('GET', `/bookings/${booking.code}/reschedule-options?date=${tomorrow(3)}&t=${booking.token}`)).length} jadwal`);
  await step('ubah jadwal', async () => {
    const opts = await call('GET', `/bookings/${booking.code}/reschedule-options?date=${tomorrow(3)}&t=${booking.token}`);
    const b = await call('POST', `/bookings/${booking.code}/reschedule`, { scheduleId: opts[0].id, token: booking.token });
    return `${b.trip.departAt} kursi ${b.passengers.map((p) => p.seat).join(',')}`;
  });
  await step('tarif paket', async () => {
    const q = await call('GET', '/parcels/quote?from=PKU&to=PDG&weight=4.2');
    return `reguler ${q.reguler}, ekspres ${q.ekspres}`;
  });

  console.log('\nAdmin');
  await step('login salah -> 401', async () => { await call('POST', '/admin/login', { email: 'x@y.z', password: 'salah' }, { expect: 401 }); });
  await step('login operator', async () => {
    const out = await call('POST', '/admin/login', { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD });
    token = out.token;
    return out.admin.name;
  });
  await step('tanpa token -> 401', async () => { await call('GET', '/admin/dashboard', null, { expect: 401 }); });
  await step('me', async () => (await call('GET', '/admin/me', null, { auth: true })).cityName);
  await step('dashboard', async () => {
    const d = await call('GET', '/admin/dashboard', null, { auth: true });
    return `pendapatan ${d.stats.revenue}, ${d.departures.length} keberangkatan, okupansi ${d.stats.occupancy}%`;
  });
  await step('daftar pemesanan + cari', async () => {
    const d = await call('GET', `/admin/bookings?q=${booking.code}&origin=ALL`, null, { auth: true });
    if (d.rows[0]?.code !== booking.code) throw new Error('pesanan uji tidak ketemu');
    const all = await call('GET', '/admin/bookings?status=lunas&page=2', null, { auth: true });
    return `${all.counts.all} total, halaman 2 berisi ${all.rows.length}`;
  });
  await step('filter pemesanan (status, tanggal, rute, HP, semua kota)', async () => {
    for (const status of ['', 'menunggu_bayar', 'lunas', 'dibatalkan']) {
      await call('GET', `/admin/bookings?status=${status}&date=${tomorrow(0)}&route=1`, null, { auth: true });
    }
    const byPhone = await call('GET', `/admin/bookings?q=${encodeURIComponent('0812 7788 4521')}&origin=ALL`, null, { auth: true });
    if (!byPhone.total) throw new Error('cari nomor HP tidak menemukan pesanan');
    const all = await call('GET', '/admin/dashboard?origin=ALL', null, { auth: true });
    return `cari HP: ${byPhone.total} pesanan; dashboard semua kota ${all.departures.length} keberangkatan`;
  });
  await step('detail pemesanan', async () => (await call('GET', `/admin/bookings/${booking.code}`, null, { auth: true })).passengers[0].nikMasked);
  await step('check-in', async () => (await call('POST', `/admin/bookings/${booking.code}/checkin`, null, { auth: true })).checkedInAt);
  await step('ekspor CSV pemesanan', async () => `${(await call('GET', '/admin/bookings/export.csv?status=lunas', null, { auth: true, raw: true })).split('\n').length} baris`);
  let sched;
  await step('jadwal hari ini', async () => {
    sched = await call('GET', '/admin/schedules', null, { auth: true });
    return `${sched.summary.departures} keberangkatan, ${sched.buses.length} armada`;
  });
  let options;
  await step('opsi form jadwal', async () => {
    options = await call('GET', '/admin/options', null, { auth: true });
    return `${options.routes.length} rute, ${options.buses.length} bus`;
  });
  await step('cek bentrok armada', async () => {
    const busy = sched.rows.find((s) => s.bus);
    const res = await call('POST', '/admin/schedules/check', { routeId: busy.routeId, date: busy.departAt.slice(0, 10), time: busy.departAt.slice(11, 16), busCode: busy.bus }, { auth: true });
    if (!res.conflicts.length) throw new Error('bentrok tidak terdeteksi');
    return `${res.conflicts.length} bentrok`;
  });
  await step('tambah jadwal', async () => {
    const route = options.routes.find((x) => x.origin === 'PKU' && x.destination === 'PDG');
    const res = await call('POST', '/admin/schedules', { routeId: route.id, date: tomorrow(5), time: '05.15', classCode: 'EKO', driverMain: 'Uji' }, { auth: true });
    return `${res.created} dibuat`;
  });
  await step('armada', async () => `${(await call('GET', '/admin/buses', null, { auth: true })).filter((b) => b.status === 'bengkel').length} di bengkel`);
  await step('rute & harga', async () => `${(await call('GET', '/admin/routes', null, { auth: true })).length} rute`);
  await step('harga musiman', async () => `${(await call('GET', '/admin/seasons', null, { auth: true })).length} periode`);
  await step('riwayat harga', async () => `${(await call('GET', '/admin/price-history', null, { auth: true })).length} catatan`);
  await step('tarif paket admin', async () => `${(await call('GET', '/admin/parcel-rates', null, { auth: true })).length} baris`);
  let parcels;
  await step('daftar paket', async () => {
    parcels = await call('GET', '/admin/parcels', null, { auth: true });
    return `${parcels.counts.all} paket, ${parcels.stats.late} terlambat`;
  });
  let resi;
  await step('terima paket baru', async () => {
    const route = options.routes.find((x) => x.origin === 'PKU' && x.destination === 'PDG');
    const trips = await call('GET', `/admin/parcels/trips?routeId=${route.id}`, null, { auth: true });
    const res = await call('POST', '/admin/parcels', { routeId: route.id, senderName: 'Uji Kirim', senderPhone: '081200002222', receiverName: 'Uji Terima', receiverPhone: '081200003333', weightKg: 3.5, service: 'reguler', scheduleId: trips[0]?.id }, { auth: true });
    resi = res.resi;
    return `${res.resi} Rp ${res.fee}`;
  });
  await step('filter paket & jadwal lain', async () => {
    for (const status of ['diterima_agen', 'dalam_perjalanan', 'siap_diambil', 'selesai']) {
      await call('GET', `/admin/parcels?status=${status}&q=a&origin=ALL`, null, { auth: true });
    }
    const s = await call('GET', `/admin/schedules?date=${tomorrow(7)}&origin=ALL`, null, { auth: true });
    return `jadwal +7 hari semua kota: ${s.summary.departures}`;
  });
  await step('ubah status paket', async () => (await call('PATCH', `/admin/parcels/${resi}`, { status: 'dalam_perjalanan' }, { auth: true })).status);
  await step('lacak resi (publik)', async () => (await call('GET', `/parcels/${resi}`)).status);
  let customers;
  await step('pelanggan', async () => {
    customers = await call('GET', '/admin/customers?segment=rutin&sort=trip', null, { auth: true });
    for (const segment of ['', 'aktif', 'baru', 'pasif']) {
      for (const sort of ['terakhir', 'trip', 'transaksi', 'nama']) {
        await call('GET', `/admin/customers?segment=${segment}&sort=${sort}&q=a`, null, { auth: true });
      }
    }
    return `${customers.summary.total} total, ${customers.total} rutin; 16 kombinasi segmen × urutan ok`;
  });
  await step('detail pelanggan', async () => {
    const c = await call('GET', `/admin/customers/${customers.rows[0].id}`, null, { auth: true });
    return `${c.name}: ${c.trips} trip, kursi favorit ${c.favoriteSeat}`;
  });
  await step('catatan pelanggan', async () => { await call('PATCH', `/admin/customers/${customers.rows[0].id}`, { note: 'Catatan uji' }, { auth: true }); });
  await step('ekspor CSV pelanggan', async () => `${(await call('GET', '/admin/customers/export.csv', null, { auth: true, raw: true })).split('\n').length} baris`);
  await step('batalkan pesanan uji', async () => {
    const b = await call('POST', `/bookings/${booking.code}/cancel`, { token: booking.token }, { expect: [200, 400] });
    return b.status || 'sudah check-in, tidak bisa dibatalkan (sesuai aturan)';
  });

  console.log(`\n${passed} lolos, ${failures.length} gagal`);
  if (failures.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
