import { query, one } from '../db.js';
import { nowWIB, addMinutes } from '../time.js';
import { ACTIVE_BOOKING_SQL, tripStatus } from './schedules.js';
import { PAYMENT_METHODS } from './payments.js';
import { isWindowSeat } from '../../shared/seats.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newBookingCode() {
  let c = 'TY-';
  for (let i = 0; i < 5; i += 1) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}

// Pesanan yang lewat batas bayar dianggap batal. Dijalankan sebelum membaca data pesanan.
export async function expireUnpaid(db = { q: query }) {
  const now = nowWIB();
  await db.q(
    `UPDATE bookings SET status = 'dibatalkan', cancelled_at = pay_deadline
      WHERE status = 'menunggu_bayar' AND pay_deadline <= ?`,
    [now],
  );
}

export async function takenSeats(db, scheduleId) {
  const rows = await db.q(
    `SELECT p.seat FROM passengers p JOIN bookings b ON b.code = p.booking_code
      WHERE b.schedule_id = ? AND ${ACTIVE_BOOKING_SQL}`,
    [scheduleId, nowWIB()],
  );
  return rows.map((r) => r.seat);
}

// Aturan ubah & batal (sama dengan teks di e-tiket dan Cek Pesanan).
export const RESCHEDULE_FREE_HOURS = 12;
export const REFUND_HOURS = 24;
export const REFUND_RATE = 0.85;

export function policy(b, now = nowWIB()) {
  const departed = now >= b.depart_at;
  const rescheduleUntil = addMinutes(b.depart_at, -RESCHEDULE_FREE_HOURS * 60);
  const refundUntil = addMinutes(b.depart_at, -REFUND_HOURS * 60);
  return {
    rescheduleUntil,
    refundUntil,
    canReschedule: b.status === 'lunas' && !departed && now <= rescheduleUntil && !b.checked_in_at,
    canCancel: (b.status === 'lunas' || b.status === 'menunggu_bayar') && !departed && !b.checked_in_at,
    refundAmount: b.status === 'lunas' && now <= refundUntil ? Math.round(b.ticket_total * REFUND_RATE) : 0,
  };
}

export async function loadBooking(code) {
  const b = await one(
    `SELECT b.*, s.depart_at, s.arrive_at, s.class_code, s.bus_code, s.cancelled AS schedule_cancelled, s.route_id,
            r.origin, r.destination, r.duration_min, co.name AS origin_name, co.terminal AS origin_terminal,
            cd.name AS destination_name, cd.terminal AS destination_terminal, c.name AS class_name, c.layout,
            bus.plate AS bus_plate
       FROM bookings b
       JOIN schedules s ON s.id = b.schedule_id
       JOIN routes r ON r.id = s.route_id
       JOIN cities co ON co.code = r.origin
       JOIN cities cd ON cd.code = r.destination
       JOIN bus_classes c ON c.code = s.class_code
       LEFT JOIN buses bus ON bus.code = s.bus_code
      WHERE b.code = ?`,
    [code],
  );
  if (!b) return null;
  b.passengers = await query('SELECT title, name, nik, seat FROM passengers WHERE booking_code = ? ORDER BY id', [code]);
  return b;
}

// Bentuk data pesanan yang dikirim ke pelanggan (tanpa NIK utuh).
export function publicBooking(b, { includeNik = false } = {}) {
  const now = nowWIB();
  const p = policy(b, now);
  return {
    code: b.code,
    status: b.status,
    createdAt: b.created_at,
    payDeadline: b.pay_deadline,
    paidAt: b.paid_at,
    checkedInAt: b.checked_in_at,
    cancelledAt: b.cancelled_at,
    refundAmount: b.refund_amount,
    contact: { name: b.contact_name, email: b.contact_email, phone: b.contact_phone },
    pickup: b.pickup,
    dropoff: b.dropoff,
    note: b.note,
    trip: {
      scheduleId: b.schedule_id,
      routeId: b.route_id,
      origin: { code: b.origin, name: b.origin_name, terminal: b.origin_terminal },
      destination: { code: b.destination, name: b.destination_name, terminal: b.destination_terminal },
      departAt: b.depart_at,
      arriveAt: b.arrive_at,
      durationMin: b.duration_min,
      classCode: b.class_code,
      className: b.class_name,
      layout: b.layout,
      bus: b.bus_code ? { code: b.bus_code, plate: b.bus_plate } : null,
      status: tripStatus({ ...b, cancelled: b.schedule_cancelled }, now),
    },
    passengers: b.passengers.map((x) => ({
      title: x.title,
      name: x.name,
      seat: x.seat,
      window: isWindowSeat(b.class_code, x.seat),
      nik: includeNik ? x.nik : `${x.nik.slice(0, 4)} •••• •••• ${x.nik.slice(-4)}`,
    })),
    price: {
      unit: b.unit_price,
      tickets: b.ticket_total,
      serviceFee: b.service_fee,
      paymentFee: b.payment_fee,
      total: b.total,
    },
    payment: b.payment_method
      ? { method: b.payment_method, label: PAYMENT_METHODS[b.payment_method]?.label || b.payment_method, group: PAYMENT_METHODS[b.payment_method]?.group, ref: b.payment_ref }
      : null,
    policy: p,
  };
}
