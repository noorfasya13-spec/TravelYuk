// Denah kursi per kelas. Dipakai bersama oleh server (validasi kursi) dan React (gambar denah).
// `cols` berurutan dari kiri ke kanan; null = lorong.

export const SEAT_LAYOUTS = {
  EKO: { rows: 9, cols: ['A', 'B', null, 'C', 'D', 'E'], label: '2–3' },
  EKS: { rows: 8, cols: ['A', 'B', null, 'C', 'D'], label: '2–2' },
  SUP: { rows: 7, cols: ['A', 'B', null, 'C'], label: '2–1' },
  SLP: { rows: 11, cols: ['A', null, 'B'], label: '1–1' },
};

export function seatList(classCode) {
  const layout = SEAT_LAYOUTS[classCode];
  if (!layout) return [];
  const seats = [];
  for (let r = 1; r <= layout.rows; r += 1) {
    for (const c of layout.cols) if (c) seats.push(`${r}${c}`);
  }
  return seats;
}

export function isWindowSeat(classCode, seat) {
  const layout = SEAT_LAYOUTS[classCode];
  if (!layout) return false;
  const letters = layout.cols.filter(Boolean);
  const letter = seat.replace(/^\d+/, '');
  return letter === letters[0] || letter === letters[letters.length - 1];
}

export function seatSide(classCode, seat) {
  const layout = SEAT_LAYOUTS[classCode];
  const letter = seat.replace(/^\d+/, '');
  const aisle = layout.cols.indexOf(null);
  return layout.cols.indexOf(letter) < aisle ? 'kiri' : 'kanan';
}

export const MAX_SEATS_PER_BOOKING = 6;
export const SERVICE_FEE = 5000;
export const MINIMARKET_FEE = 2500;
export const HOLD_MINUTES = 10;
export const PAY_WINDOW_MINUTES = 60;
