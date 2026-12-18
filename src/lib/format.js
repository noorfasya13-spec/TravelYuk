const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const DAYS_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export const rupiah = (n) => (n === null || n === undefined ? '—' : `Rp ${Math.round(n).toLocaleString('id-ID')}`);
export const num = (n) => (n === null || n === undefined ? '—' : Math.round(n).toLocaleString('id-ID'));
export const rb = (n) => (n ? `Rp ${Math.round(n / 1000).toLocaleString('id-ID')}rb` : '—');

export function rupiahShort(n) {
  if (n >= 1e9) return `Rp ${(n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
  if (n >= 1e6) return `Rp ${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  if (n >= 1e3) return `Rp ${Math.round(n / 1e3).toLocaleString('id-ID')} rb`;
  return rupiah(n);
}

// Tanggal dari API berbentuk 'YYYY-MM-DD' atau 'YYYY-MM-DD HH:mm:ss' (WIB).
function parts(s) {
  const [d, t = '00:00:00'] = String(s).split(' ');
  const [y, m, day] = d.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  return { y, m, day, wd, t };
}

export const time = (s) => (s ? String(s).slice(11, 16).replace(':', '.') : '—');
export const dayShort = (s) => { const p = parts(s); return `${DAYS[p.wd]}, ${p.day} ${MONTHS[p.m - 1]}`; };
export const dateShort = (s) => { const p = parts(s); return `${p.day} ${MONTHS[p.m - 1]} ${p.y}`; };
export const dateDay = (s) => { const p = parts(s); return `${DAYS[p.wd]}, ${p.day} ${MONTHS[p.m - 1]} ${p.y}`; };
export const dateLong = (s) => { const p = parts(s); return `${DAYS_LONG[p.wd]}, ${p.day} ${MONTHS_LONG[p.m - 1]} ${p.y}`; };
export const monthYear = (s) => { const p = parts(s); return `${MONTHS_LONG[p.m - 1]} ${p.y}`; };
export const weekdayShort = (s) => DAYS[parts(s).wd];
export const dayNum = (s) => parts(s).day;
export const dayTime = (s) => (s ? `${dayShort(s)} · ${time(s)}` : '—');
export const dateTime = (s) => (s ? `${dateDay(s)} · ${time(s)}` : '—');

export function duration(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!m) return `${h} jam`;
  return h ? `${h} jam ${m} mnt` : `${m} mnt`;
}
export const durationApprox = (min) => `±${Math.round(min / 60)} jam`;

export function addDays(dateStr, n) {
  const p = parts(dateStr);
  const d = new Date(Date.UTC(p.y, p.m - 1, p.day + n));
  return d.toISOString().slice(0, 10);
}

export function nextDay(departAt, arriveAt) {
  return departAt && arriveAt && arriveAt.slice(0, 10) > departAt.slice(0, 10);
}

// Sekarang dalam WIB, format sama dengan API.
export function nowWIB() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(new Date());
}
export const todayWIB = () => nowWIB().slice(0, 10);

// Selisih detik antara waktu WIB (string API) dan sekarang.
export function secondsUntil(wib) {
  const target = Date.parse(`${wib.replace(' ', 'T')}+07:00`);
  return Math.max(0, Math.floor((target - Date.now()) / 1000));
}

export function clock(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((x) => String(x).padStart(2, '0')).join(' : ');
}

export function splitDigits(s, size = 4) {
  return String(s || '').replace(/(.{4})/g, '$1 ').trim();
}

export function waLink(phone, text) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `62${d.slice(1)}`;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export const STATUS_LABEL = {
  lunas: 'Lunas',
  menunggu_bayar: 'Menunggu bayar',
  dibatalkan: 'Dibatalkan',
  selesai: 'Selesai',
  terjadwal: 'Terjadwal',
  check_in: 'Check-in',
  berangkat: 'Berangkat',
  tiba: 'Tiba',
  batal: 'Batal',
  butuh_armada: 'Butuh armada',
  diterima_agen: 'Diterima agen',
  dalam_perjalanan: 'Dalam perjalanan',
  siap_diambil: 'Siap diambil',
  terlambat: 'Terlambat',
  siap: 'Siap',
  bertugas: 'Bertugas',
  bengkel: 'Bengkel',
  aktif: 'Aktif',
  ditinjau: 'Ditinjau',
  nonaktif: 'Nonaktif',
  rutin: 'Rutin',
  baru: 'Baru',
};

export const STATUS_TONE = {
  lunas: 'green', selesai: 'green', terjadwal: 'green', siap_diambil: 'green', siap: 'green', aktif: 'green', rutin: 'green', tiba: 'green',
  menunggu_bayar: 'yellow', check_in: 'yellow', diterima_agen: 'yellow', bertugas: 'yellow', ditinjau: 'yellow', baru: 'yellow',
  dibatalkan: 'red', batal: 'red', butuh_armada: 'red', terlambat: 'red', bengkel: 'red', nonaktif: 'red',
  berangkat: 'dark', dalam_perjalanan: 'dark',
};
