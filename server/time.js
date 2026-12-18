// Semua waktu aplikasi memakai WIB (Asia/Jakarta) dalam bentuk string 'YYYY-MM-DD HH:mm:ss',
// sama dengan cara MySQL menyimpan DATETIME. Server Vercel berjalan di UTC, jadi
// "sekarang" selalu dihitung di sini, bukan memakai NOW() dari database.

const wibFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function nowWIB() {
  return wibFormat.format(new Date()).replace('T', ' ');
}

export function todayWIB() {
  return nowWIB().slice(0, 10);
}

function toUtcDate(str) {
  const s = str.length === 10 ? `${str} 00:00:00` : str;
  return new Date(`${s.replace(' ', 'T')}Z`);
}

function fromUtcDate(d) {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

export function addMinutes(str, minutes) {
  const d = toUtcDate(str);
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return fromUtcDate(d);
}

export function addDays(dateStr, days) {
  const d = toUtcDate(dateStr.slice(0, 10));
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtcDate(d).slice(0, 10);
}

export function minutesBetween(a, b) {
  return Math.round((toUtcDate(b) - toUtcDate(a)) / 60000);
}

export function weekday(dateStr) {
  return toUtcDate(dateStr.slice(0, 10)).getUTCDay();
}

export function isDate(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str) && !Number.isNaN(toUtcDate(str).getTime());
}
