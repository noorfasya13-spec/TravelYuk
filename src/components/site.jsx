import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Logo } from './ui.jsx';
import { rupiah, dateDay, time, durationApprox } from '../lib/format.js';

export const SUPPORT_PHONE = '0822-8590-9258';
export const SUPPORT_HOURS = '06.00–22.00 WIB';

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Link to="/" aria-label="Travel Yuk — beranda">
          <Logo />
        </Link>
        <nav className={`site-nav${open ? ' is-open' : ''}`} aria-label="Menu utama">
          <a href="/#rute" onClick={() => setOpen(false)}>Rute</a>
          <a href="/#layanan" onClick={() => setOpen(false)}>Layanan</a>
          <a href="/#harga" onClick={() => setOpen(false)}>Daftar Harga</a>
          <a href="/#bantuan" onClick={() => setOpen(false)}>Bantuan</a>
          <NavLink to="/cek-pesanan" onClick={() => setOpen(false)}>Cek Pesanan</NavLink>
        </nav>
        <div className="site-header-right">
          <a className="mono site-phone" href={`tel:${SUPPORT_PHONE.replace(/-/g, '')}`}>{SUPPORT_PHONE}</a>
          <span className="site-header-sep" />
          <Link to="/admin/masuk" className="strong">Masuk</Link>
          <button type="button" className="site-burger" aria-label="Buka menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <span />
            <span />
          </button>
        </div>
      </div>
    </header>
  );
}

export function SimpleFooter() {
  return (
    <footer className="simple-footer">
      <div className="container row-between wrap">
        <span>© {new Date().getFullYear()} Travel Yuk</span>
        <span className="mono">Bantuan {SUPPORT_HOURS} · {SUPPORT_PHONE}</span>
      </div>
    </footer>
  );
}

const STEPS = ['Pilih jadwal', 'Pilih kursi', 'Data penumpang', 'Pembayaran', 'E-tiket'];
export function Steps({ current }) {
  return (
    <div className="steps-bar">
      <div className="container">
        <ol className="steps" aria-label="Langkah pemesanan">
          {STEPS.map((s, i) => {
            const n = i + 1;
            const cls = n < current ? 'is-done' : n === current ? 'is-current' : '';
            return (
              <li key={s} className="row" style={{ gap: 14, listStyle: 'none' }}>
                {i > 0 && <span className="step-line" />}
                <span className={`step ${cls}`} aria-current={n === current ? 'step' : undefined}>
                  <span className="step-num">{n}</span>
                  {s}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export function BookingShell({ step, children }) {
  return (
    <div className="page">
      <SiteHeader />
      {step && <Steps current={step} />}
      <main className="page-main">
        <div className="container">{children}</div>
      </main>
      <SimpleFooter />
    </div>
  );
}

// Kartu "Ringkasan perjalanan" di kanan halaman pemesanan.
export function TripSummary({ trip, seats, pax, unitPrice, serviceFee, paymentFee = 0, action, footnote }) {
  if (!trip) return null;
  const tickets = unitPrice * pax;
  return (
    <aside className="card-strong summary">
      <div className="mono-caps muted">Ringkasan perjalanan</div>
      <h2 className="h-s" style={{ marginTop: 6 }}>
        {trip.origin.name} → {trip.destination.name}
      </h2>
      <dl className="kv summary-kv">
        <dt>Tanggal</dt>
        <dd>{dateDay(trip.departAt)}</dd>
        <dt>Berangkat</dt>
        <dd>{time(trip.departAt)} WIB · {shortTerminal(trip.origin.terminal)}</dd>
        <dt>Tiba (perkiraan)</dt>
        <dd>{time(trip.arriveAt)} WIB · {shortTerminal(trip.destination.terminal)}</dd>
        <dt>Kelas</dt>
        <dd>{trip.className} {trip.layout}</dd>
        <dt>Kursi</dt>
        <dd>{seats?.length ? seats.join(', ') : '—'}</dd>
        <dt>Penumpang</dt>
        <dd>{pax} dewasa</dd>
      </dl>
      <hr className="divider-dashed" style={{ margin: '14px 0' }} />
      <dl className="kv summary-kv">
        <dt>Tiket × {pax}</dt>
        <dd className="num">{rupiah(tickets)}</dd>
        <dt>Biaya layanan</dt>
        <dd className="num">{rupiah(serviceFee)}</dd>
        {paymentFee > 0 && (
          <>
            <dt>Biaya minimarket</dt>
            <dd className="num">{rupiah(paymentFee)}</dd>
          </>
        )}
      </dl>
      <div className="row-between" style={{ marginTop: 12 }}>
        <span className="strong">Total bayar</span>
        <span className="num summary-total">{rupiah(tickets + serviceFee + paymentFee)}</span>
      </div>
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
      {footnote && <p className="body-s muted" style={{ marginTop: 12 }}>{footnote}</p>}
    </aside>
  );
}

export function shortTerminal(t) {
  if (!t) return '';
  return t.replace(/ (Pekanbaru|Padang)$/, '').split(',')[0];
}

export function RouteLine({ origin, destination, durationMin }) {
  return (
    <div className="route-line">
      <div>
        <div className="route-code">{origin.code}</div>
        <div className="body-s muted">{origin.name}</div>
      </div>
      <div className="route-line-mid">
        <span className="mono-caps muted">{durationApprox(durationMin)}</span>
        <span className="route-line-bar" />
      </div>
      <div style={{ textAlign: 'right' }}>
        <div className="route-code">{destination.code}</div>
        <div className="body-s muted">{destination.name}</div>
      </div>
    </div>
  );
}
