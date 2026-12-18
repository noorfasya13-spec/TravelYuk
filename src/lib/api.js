// Klien API kecil. Token admin disimpan di localStorage ("ingat perangkat") atau sessionStorage.
const ADMIN_KEY = 'ty-admin-token';

export function adminToken() {
  return localStorage.getItem(ADMIN_KEY) || sessionStorage.getItem(ADMIN_KEY);
}

export function setAdminToken(token, remember) {
  localStorage.removeItem(ADMIN_KEY);
  sessionStorage.removeItem(ADMIN_KEY);
  if (token) (remember ? localStorage : sessionStorage).setItem(ADMIN_KEY, token);
}

export class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function api(path, { method = 'GET', body, admin = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (admin) {
    const t = adminToken();
    if (t) headers.Authorization = `Bearer ${t}`;
  }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, 'Tidak bisa terhubung ke server. Periksa koneksi internet.');
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    if (admin && res.status === 401) {
      setAdminToken(null);
      if (!window.location.pathname.startsWith('/admin/masuk')) {
        window.location.assign(`/admin/masuk?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      }
    }
    throw new ApiError(res.status, data?.error || `Terjadi kesalahan (${res.status}).`, data);
  }
  return data;
}

export async function downloadCsv(path, filename) {
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${adminToken()}` } });
  if (!res.ok) throw new ApiError(res.status, 'Gagal mengunduh file.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const qs = (obj) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : '';
};

// Token akses pesanan pelanggan, agar halaman bayar/tiket bisa dibuka ulang di perangkat yang sama.
export function rememberBooking(code, token) {
  const all = JSON.parse(localStorage.getItem('ty-bookings') || '{}');
  all[code] = token;
  localStorage.setItem('ty-bookings', JSON.stringify(all));
}
export function bookingTokenFor(code) {
  return JSON.parse(localStorage.getItem('ty-bookings') || '{}')[code] || null;
}

// Draf pemesanan (jadwal, kursi, data penumpang) selama alur pesan.
const DRAFT_KEY = 'ty-draft';
export const draft = {
  get: () => JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'),
  set: (v) => sessionStorage.setItem(DRAFT_KEY, JSON.stringify(v)),
  clear: () => sessionStorage.removeItem(DRAFT_KEY),
};
