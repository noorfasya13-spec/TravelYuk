import { useEffect } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { api, bookingTokenFor, rememberBooking, qs } from '../lib/api.js';
import { dateDay, time, waLink } from '../lib/format.js';
import { Logo, useLoad, Spinner, ErrorBox, Badge } from '../components/ui.jsx';
import { BookingShell, SUPPORT_PHONE, SUPPORT_HOURS } from '../components/site.jsx';
import QrCode from '../components/QrCode.jsx';

function icsDate(wib) {
  // WIB -> UTC untuk file kalender
  const d = new Date(`${wib.replace(' ', 'T')}+07:00`);
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function downloadIcs(b) {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Travel Yuk//Tiket//ID',
    'BEGIN:VEVENT',
    `UID:${b.code}@travelyuk`,
    `DTSTAMP:${icsDate(b.createdAt)}`,
    `DTSTART:${icsDate(b.trip.departAt)}`,
    `DTEND:${icsDate(b.trip.arriveAt)}`,
    `SUMMARY:Bus ${b.trip.origin.name} → ${b.trip.destination.name} (${b.code})`,
    `LOCATION:${b.trip.origin.terminal}`,
    `DESCRIPTION:Kursi ${b.passengers.map((p) => p.seat).join(', ')} · ${b.trip.className}. Datang 30 menit sebelum berangkat dan bawa KTP asli.`,
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Bus berangkat 2 jam lagi',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `tiket-${b.code}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Ticket() {
  const { code } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t') || bookingTokenFor(code);
  const { data: b, error, reload } = useLoad(() => api(`/bookings/${code}?t=${encodeURIComponent(token || '')}`), [code, token]);
  useEffect(() => {
    if (b?.token) rememberBooking(b.code, b.token);
  }, [b]);

  if (error) {
    return (
      <BookingShell step={5}>
        <ErrorBox error={error} onRetry={reload} />
      </BookingShell>
    );
  }
  if (!b) {
    return (
      <BookingShell step={5}>
        <Spinner />
      </BookingShell>
    );
  }
  if (b.status === 'menunggu_bayar') return <Navigate to={`/bayar/${b.code}?t=${b.token}`} replace />;

  const link = `${window.location.origin}/tiket/${b.code}?t=${b.token}`;
  const ret = JSON.parse(sessionStorage.getItem('ty-return') || 'null');
  const lead = b.passengers[0];
  const cancelled = b.status === 'dibatalkan';

  return (
    <BookingShell step={cancelled ? null : 5}>
      <div className="ticket-page">
        {cancelled ? (
          <div className="note note-red no-print">
            <span className="note-icon">!</span>
            <span>
              <span className="strong">Pesanan ini sudah dibatalkan.</span> Tiket tidak berlaku untuk naik bus.
            </span>
          </div>
        ) : (
          <div className="note note-green no-print success-note">
            <span className="success-check">✓</span>
            <span>
              <span className="strong body-l">Pembayaran berhasil, tiket kamu sudah terbit</span>
              <br />
              <span className="muted">Simpan halaman ini, unduh PDF, atau kirim ke WhatsApp {b.contact.phone} dengan tombol di bawah.</span>
            </span>
          </div>
        )}

        {b.passengers.map((p) => (
          <article key={p.seat} className="eticket">
            <div className="eticket-main">
              <div className="eticket-head">
                <Logo dark />
                <span className="mono-caps">E-tiket bus antarkota</span>
              </div>
              <div className="eticket-route">
                <div>
                  <div className="route-code-xl">{b.trip.origin.code}</div>
                  <div className="body-s muted">{b.trip.origin.name}</div>
                </div>
                <div className="eticket-line">
                  <span className="mono-caps muted">± {Math.round(b.trip.durationMin / 60)} jam</span>
                  <span className="eticket-bar" />
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="route-code-xl">{b.trip.destination.code}</div>
                  <div className="body-s muted">{b.trip.destination.name}</div>
                </div>
              </div>
              <dl className="eticket-grid">
                <div><dt>Tanggal</dt><dd>{dateDay(b.trip.departAt)}</dd></div>
                <div><dt>Berangkat</dt><dd className="mono">{time(b.trip.departAt)} WIB</dd></div>
                <div><dt>Tiba (perkiraan)</dt><dd className="mono">{time(b.trip.arriveAt)} WIB</dd></div>
                <div><dt>Penumpang</dt><dd>{p.title} {p.name}</dd></div>
                <div><dt>Kelas</dt><dd>{b.trip.className} {b.trip.layout}</dd></div>
                <div><dt>Kursi</dt><dd className="mono">{p.seat}{p.window ? ' · Jendela' : ''}</dd></div>
                <div><dt>Titik naik</dt><dd>{b.pickup || b.trip.origin.terminal}</dd></div>
                <div><dt>Armada</dt><dd className="mono">{b.trip.bus ? `${b.trip.bus.code} · ${b.trip.bus.plate}` : 'Diumumkan H-1'}</dd></div>
                <div><dt>Bagasi</dt><dd>Kabin + 1 koper 20 kg</dd></div>
              </dl>
            </div>
            <div className="eticket-stub">
              <span className="mono-caps muted">Kode booking</span>
              <span className="num eticket-code">{b.code}</span>
              <QrCode value={`TRAVELYUK:${b.code}:${p.seat}`} label={`Kode QR tiket ${b.code} kursi ${p.seat}`} />
              <span className="body-s muted" style={{ textAlign: 'center' }}>Tunjukkan kode ini ke petugas saat naik bus</span>
              <Badge status={b.status} />
            </div>
          </article>
        ))}

        <div className="row wrap no-print ticket-actions">
          <span className="body-s muted grow">Simpan tiket ini. Kamu juga bisa membukanya lagi dari menu Cek Pesanan.</span>
          <button type="button" className="btn btn-dark" onClick={() => window.print()}>Unduh PDF</button>
          <a className="btn btn-outline" href={waLink(b.contact.phone, `E-tiket Travel Yuk ${b.code} (${b.trip.origin.name} → ${b.trip.destination.name}, ${dateDay(b.trip.departAt)} ${time(b.trip.departAt)}): ${link}`)} target="_blank" rel="noreferrer">
            Kirim ke WhatsApp
          </a>
          {!cancelled && (
            <button type="button" className="btn btn-ghost" onClick={() => downloadIcs(b)}>Tambah ke kalender</button>
          )}
        </div>

        {ret && !cancelled && (
          <div className="note no-print" style={{ marginTop: 16 }}>
            <span className="note-icon">↩</span>
            <span className="grow">Kamu memilih pulang-pergi. Lanjut pesan tiket pulang {lead ? `untuk ${lead.name}` : ''}?</span>
            <Link className="btn btn-dark btn-sm" to={`/cari${qs({ from: ret.from, to: ret.to, date: ret.date, pax: ret.pax })}`} onClick={() => sessionStorage.removeItem('ty-return')}>
              Pesan tiket pulang
            </Link>
          </div>
        )}

        <div className="info-cards no-print">
          <div className="card pad-s">
            <h2 className="h-xs">Sebelum berangkat</h2>
            <ul className="dash-list">
              <li>Datang 30 menit sebelum {time(b.trip.departAt)}.</li>
              <li>Bawa KTP asli sesuai nama di tiket.</li>
              <li>Bagasi maksimal 1 koper 20 kg.</li>
            </ul>
          </div>
          <div className="card pad-s">
            <h2 className="h-xs">Ubah atau batalkan</h2>
            <ul className="dash-list">
              <li>Ubah jadwal gratis sampai 12 jam sebelum berangkat.</li>
              <li>Refund 85% jika batal paling lambat 24 jam sebelumnya.</li>
            </ul>
            <Link className="btn btn-link" to={`/pesanan/${b.code}?t=${b.token}`}>Kelola pesanan</Link>
          </div>
          <div className="card pad-s">
            <h2 className="h-xs">Butuh bantuan?</h2>
            <ul className="dash-list">
              <li>WhatsApp {SUPPORT_PHONE}</li>
              <li>Setiap hari {SUPPORT_HOURS}</li>
            </ul>
          </div>
        </div>
      </div>
    </BookingShell>
  );
}
