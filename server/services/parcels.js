import { nowWIB, addMinutes } from '../time.js';

export const EXTRA_PER_KG = 4000;
export const EXPRESS_EXTRA_FACTOR = 1.6;

export function parcelFee(rates, kg, service) {
  const sorted = [...rates].sort((a, b) => a.max_kg - b.max_kg);
  const row = sorted.find((r) => kg <= r.max_kg);
  if (row) return service === 'ekspres' ? row.ekspres : row.reguler;
  const last = sorted[sorted.length - 1];
  const extra = Math.ceil(kg - last.max_kg) * EXTRA_PER_KG;
  return service === 'ekspres' ? last.ekspres + Math.round(extra * EXPRESS_EXTRA_FACTOR) : last.reguler + extra;
}

// "Terlambat" tidak disimpan: paket masih di jalan lebih dari 1 jam setelah bus dijadwalkan tiba.
export function parcelStatus(p, now = nowWIB()) {
  if (p.status === 'dalam_perjalanan' && p.arrive_at && addMinutes(p.arrive_at, 60) < now) return 'terlambat';
  return p.status;
}

export const PARCEL_FLOW = ['diterima_agen', 'dalam_perjalanan', 'siap_diambil', 'selesai'];
