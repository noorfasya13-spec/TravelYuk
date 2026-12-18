import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, adminToken, setAdminToken } from '../lib/api.js';
import { dateDay, todayWIB } from '../lib/format.js';
import { Logo, Spinner } from '../components/ui.jsx';

const MENU = [
  ['/admin', 'Dashboard', true],
  ['/admin/pemesanan', 'Pemesanan'],
  ['/admin/jadwal', 'Jadwal & Armada'],
  ['/admin/paket', 'Pengiriman Paket'],
  ['/admin/rute', 'Rute & Harga'],
  ['/admin/pelanggan', 'Pelanggan'],
];

const AdminCtx = createContext(null);
export const useAdmin = () => useContext(AdminCtx);

export default function AdminLayout() {
  const [me, setMe] = useState(null);
  const [error, setError] = useState(null);
  const [origin, setOrigin] = useState(() => sessionStorage.getItem('ty-admin-origin') || '');
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!adminToken()) return;
    api('/admin/me', { admin: true })
      .then((m) => {
        setMe(m);
        setOrigin((o) => o || m.cityCode || 'ALL');
      })
      .catch(setError);
  }, []);

  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    if (origin) sessionStorage.setItem('ty-admin-origin', origin);
  }, [origin]);

  if (!adminToken()) return <Navigate to={`/admin/masuk?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (error) return <div className="container" style={{ padding: 40 }}><div className="alert">{error.message}</div></div>;
  if (!me) return <Spinner />;

  const logout = () => {
    setAdminToken(null);
    sessionStorage.removeItem('ty-admin-origin');
    navigate('/admin/masuk');
  };

  return (
    <AdminCtx.Provider value={{ me, origin, setOrigin }}>
      <div className={`admin${menuOpen ? ' menu-open' : ''}`}>
        <aside className="admin-side">
          <div className="admin-side-top">
            <Logo dark admin size={19} />
            <button type="button" className="admin-burger" onClick={() => setMenuOpen((v) => !v)} aria-label="Menu" aria-expanded={menuOpen}>☰</button>
          </div>
          <nav className="admin-nav" aria-label="Menu admin">
            <div className="mono-caps admin-nav-head">Menu utama</div>
            {MENU.map(([to, label, end], i) => (
              <NavLink key={to} to={to} end={end} className="admin-nav-item">
                <span className="mono admin-nav-num">{String(i + 1).padStart(2, '0')}</span>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="admin-user">
            <span className="admin-avatar">{me.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
            <div className="grow">
              <div className="strong">{me.name}</div>
              <div className="body-s admin-user-sub">{me.cityName ? `Agen ${me.cityName}` : 'Admin pusat'}</div>
            </div>
            <button type="button" className="admin-logout" onClick={logout} title="Keluar">Keluar</button>
          </div>
        </aside>
        <div className="admin-main">
          <Outlet />
        </div>
      </div>
    </AdminCtx.Provider>
  );
}

// Topbar dipakai tiap halaman: breadcrumb, judul, kotak cari kontekstual, pilihan kota asal, tanggal.
export function Topbar({ crumb, title, search, onSearch, showOrigin = true, children }) {
  const { me, origin, setOrigin } = useAdmin();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (onSearch) onSearch(q.trim());
    else navigate(`/admin/pemesanan?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <header className="admin-top">
      <div>
        <div className="mono-caps muted">Admin / {crumb || title}</div>
        <h1 className="admin-title">{title}</h1>
      </div>
      <div className="row wrap admin-top-right">
        {children}
        {showOrigin && (
          <label className="admin-origin">
            <span className="mono-caps muted">Asal</span>
            <select value={origin} onChange={(e) => setOrigin(e.target.value)} aria-label="Kota asal">
              <option value="ALL">Semua kota</option>
              {me.origins.map((o) => (
                <option key={o.code} value={o.code}>{o.name}</option>
              ))}
            </select>
          </label>
        )}
        <form onSubmit={submit} className="admin-search" role="search">
          <span aria-hidden="true">⌕</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={search || 'Cari kode booking atau nama'} aria-label={search || 'Cari kode booking atau nama'} />
        </form>
        <span className="admin-date mono">{dateDay(todayWIB())}</span>
      </div>
    </header>
  );
}

export function StatCard({ label, value, sub, tone }) {
  return (
    <div className="card stat">
      <div className="mono-caps muted">{label}</div>
      <div className="stat-value num">{value}</div>
      {sub && <div className={`body-s ${tone === 'red' ? 'red' : tone === 'green' ? 'text-green' : 'muted'}`}>{sub}</div>}
    </div>
  );
}

export function Fill({ filled, capacity }) {
  const pct = capacity ? Math.min(100, Math.round((filled / capacity) * 100)) : 0;
  return (
    <span className="fill">
      <span className="fill-bar">
        <span style={{ width: `${pct}%`, background: pct >= 85 ? 'var(--red)' : 'var(--ink)' }} />
      </span>
      <span className="num">{filled}/{capacity}</span>
    </span>
  );
}
