import { useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { api, bookingTokenFor, rememberBooking } from '../lib/api.js';
import { clock, dateDay, time, secondsUntil, splitDigits } from '../lib/format.js';
import { useLoad, Spinner, ErrorBox, useCountdown, useToast } from '../components/ui.jsx';
import { BookingShell, TripSummary } from '../components/site.jsx';

const GROUPS = [
  { key: 'va', title: 'Virtual account', hint: 'Konfirmasi otomatis', methods: [['BCA_VA', 'BCA', 'BCA Virtual Account', 'Dicek otomatis dalam 1 menit'], ['BRI_VA', 'BRI', 'BRIVA'], ['MANDIRI_VA', 'MDR', 'Mandiri Virtual Account'], ['BNI_VA', 'BNI', 'BNI Virtual Account']] },
  { key: 'qris', title: 'QRIS', hint: 'Semua e-wallet & m-banking', methods: [['QRIS', 'QRIS', 'Scan kode QR', 'Berlaku 15 menit']] },
  { key: 'ewallet', title: 'E-wallet', hint: 'Diarahkan ke aplikasi', methods: [['GOPAY', 'GOPAY', 'GoPay'], ['OVO', 'OVO', 'OVO'], ['DANA', 'DANA', 'DANA']] },
  { key: 'minimarket', title: 'Bayar di minimarket', hint: 'Biaya tambahan Rp 2.500', methods: [['ALFAMART', 'ALFA', 'Alfamart / Alfamidi'], ['INDOMARET', 'INDO', 'Indomaret']] },
];

const BANK_APP = { BCA_VA: 'BCA mobile', BRI_VA: 'BRImo', MANDIRI_VA: "Livin' by Mandiri", BNI_VA: 'BNI Mobile Banking' };

function howTo(b) {
  const m = b.payment.method;
  const name = `TRAVEL YUK – ${b.contact.name.toUpperCase()}`;
  if (b.payment.group === 'va') {
    return [
      `Buka ${BANK_APP[m]}, pilih menu transfer ke Virtual Account.`,
      'Masukkan nomor virtual account di atas.',
      `Pastikan nama tagihan "${name}" dan total sesuai, lalu konfirmasi.`,
    ];
  }
  if (b.payment.group === 'minimarket') {
    return ['Datang ke kasir dan sebutkan pembayaran "Travel Yuk".', 'Tunjukkan kode bayar di atas.', 'Simpan struk sebagai bukti pembayaran.'];
  }
  if (b.payment.group === 'qris') {
    return ['Buka aplikasi e-wallet atau m-banking yang mendukung QRIS.', 'Scan kode QR yang muncul.', 'Periksa nama merchant "Travel Yuk", lalu bayar.'];
  }
  return [`Buka aplikasi ${b.payment.label} di ponselmu.`, `Cari tagihan dengan referensi ${b.payment.ref}.`, 'Konfirmasi pembayaran dengan PIN.'];
}

export default function Payment() {
  const { code } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t') || bookingTokenFor(code);
  const toast = useToast();
  const { data: b, error, reload, setData } = useLoad(() => api(`/bookings/${code}?t=${encodeURIComponent(token || '')}`), [code, token]);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  const left = useCountdown(b ? secondsUntil(b.payDeadline) : 0);

  useEffect(() => {
    if (b?.token) rememberBooking(b.code, b.token);
  }, [b]);

  // Status pembayaran dicek ulang otomatis tiap 20 detik.
  useEffect(() => {
    if (!b || b.status !== 'menunggu_bayar') return undefined;
    const id = setInterval(reload, 20000);
    return () => clearInterval(id);
  }, [b?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) {
    return (
      <BookingShell step={4}>
        <ErrorBox error={error} onRetry={reload} />
        <p style={{ marginTop: 16 }}>
          <Link className="btn btn-outline" to="/cek-pesanan">Buka Cek Pesanan</Link>
        </p>
      </BookingShell>
    );
  }
  if (!b) {
    return (
      <BookingShell step={4}>
        <Spinner />
      </BookingShell>
    );
  }
  if (b.status === 'lunas') return <Navigate to={`/tiket/${b.code}?t=${b.token}`} replace />;

  const expired = b.status === 'dibatalkan' || left <= 0;

  async function choose(method) {
    setActionError(null);
    setBusy(method);
    try {
      setData({ ...(await api(`/bookings/${code}/payment`, { method: 'POST', body: { method, token } })), token: b.token, demoPayments: b.demoPayments });
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
    }
  }

  async function simulate() {
    setBusy('sim');
    setActionError(null);
    try {
      await api(`/bookings/${code}/simulate-paid`, { method: 'POST', body: { token } });
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
    }
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Nomor disalin.');
    } catch {
      toast('Salin manual: ' + text);
    }
  }

  const trip = { ...b.trip, origin: b.trip.origin, destination: b.trip.destination };

  return (
    <BookingShell step={4}>
      <div className="two-col">
        <div>
          <h1 className="h-m" style={{ fontSize: 32 }}>Pembayaran</h1>
          <p className="muted" style={{ marginTop: 4 }}>
            Kode booking <span className="mono strong" style={{ color: 'var(--ink)' }}>{b.code}</span> · e-tiket terbit setelah pembayaran terkonfirmasi.
          </p>

          {expired ? (
            <div className="card pad" style={{ marginTop: 20 }}>
              <h2 className="h-s">Batas waktu pembayaran habis</h2>
              <p className="muted" style={{ marginTop: 6 }}>Pesanan ini dibatalkan otomatis dan kursinya dilepas. Silakan pesan ulang.</p>
              <Link className="btn btn-primary" style={{ marginTop: 16 }} to={`/cari?from=${b.trip.origin.code}&to=${b.trip.destination.code}&date=${b.trip.departAt.slice(0, 10)}&pax=${b.passengers.length}`}>
                Cari jadwal lagi
              </Link>
            </div>
          ) : (
            <>
              <div className="pay-timer">
                <div>
                  <div className="body-s">Selesaikan pembayaran dalam</div>
                  <div className="body-s pay-timer-sub">Batas bayar {dateDay(b.payDeadline)} · {time(b.payDeadline)} WIB</div>
                </div>
                <div className="num pay-clock" aria-live="off">{clock(left)}</div>
              </div>

              {actionError && <div className="alert" style={{ marginTop: 12 }}>{actionError.message}</div>}

              {GROUPS.map((g) => (
                <section key={g.key} className="card pay-group">
                  <div className="row-between">
                    <h2 className="h-xs">{g.title}</h2>
                    <span className="body-s muted">{g.hint}</span>
                  </div>
                  <div className="stack" style={{ gap: 8, marginTop: 12 }}>
                    {g.methods.map(([m, short, label, sub]) => {
                      const active = b.payment?.method === m;
                      return (
                        <div key={m}>
                          <label className={`pay-option${active ? ' is-active' : ''}`}>
                            <input type="radio" name="method" checked={active} onChange={() => choose(m)} disabled={busy !== null} />
                            <span className="pay-logo mono">{short}</span>
                            <span className="grow">
                              <span className="strong">{label}</span>
                              {sub && <span className="cell-sub">{sub}</span>}
                            </span>
                            {busy === m && <span className="spinner" />}
                          </label>
                          {active && (
                            <div className="pay-detail">
                              {b.payment.group === 'qris' ? (
                                <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
                                  <div className="qris-placeholder mono-caps">QRIS</div>
                                  <p className="body-s muted">
                                    Kode QR asli muncul di sini setelah payment gateway (mis. Midtrans/Xendit) tersambung. Di mode demo, pakai tombol simulasi di ringkasan.
                                  </p>
                                </div>
                              ) : (
                                <div className="row-between">
                                  <div>
                                    <div className="mono-caps muted">
                                      {b.payment.group === 'va' ? `Nomor virtual account ${short}` : b.payment.group === 'minimarket' ? 'Kode bayar' : 'Nomor referensi'}
                                    </div>
                                    <div className="num pay-number">{b.payment.group === 'va' ? splitDigits(b.payment.ref) : b.payment.ref}</div>
                                  </div>
                                  <button type="button" className="btn btn-outline btn-sm" onClick={() => copy(b.payment.ref)}>Salin</button>
                                </div>
                              )}
                              <h3 className="h-xs" style={{ marginTop: 14 }}>Cara bayar</h3>
                              <ol className="howto">
                                {howTo(b).map((t, i) => (
                                  <li key={t}>
                                    <span className="mono red">{String(i + 1).padStart(2, '0')}</span>
                                    {t}
                                  </li>
                                ))}
                              </ol>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>

        <TripSummary
          trip={trip}
          seats={b.passengers.map((p) => p.seat)}
          pax={b.passengers.length}
          unitPrice={b.price.unit}
          serviceFee={b.price.serviceFee}
          paymentFee={b.price.paymentFee}
          action={
            !expired && (
              <div className="stack" style={{ gap: 8 }}>
                <button type="button" className="btn btn-primary btn-block" onClick={reload} disabled={!b.payment}>
                  Cek status pembayaran
                </button>
                {b.demoPayments && (
                  <button type="button" className="btn btn-outline btn-block" onClick={simulate} disabled={!b.payment || busy !== null}>
                    {busy === 'sim' ? <span className="spinner" /> : 'Simulasikan pembayaran berhasil (demo)'}
                  </button>
                )}
              </div>
            )
          }
          footnote="Pembayaran aman. Kami tidak pernah meminta kode OTP atau PIN."
        />
      </div>
    </BookingShell>
  );
}
