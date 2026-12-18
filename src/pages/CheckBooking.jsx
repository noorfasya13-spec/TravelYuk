import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, bookingTokenFor, rememberBooking, qs } from '../lib/api.js';
import { rupiah, dayTime, dateTime, time, addDays, todayWIB, dayShort } from '../lib/format.js';
import { Badge, Field, Modal, Spinner, useToast } from '../components/ui.jsx';
import { BookingShell } from '../components/site.jsx';

export default function CheckBooking() {
  const { code: codeParam } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [code, setCode] = useState(codeParam || '');
  const [contact, setContact] = useState('');
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(null);

  async function lookup({ c = code, t, who = contact } = {}) {
    setError(null);
    setLoading(true);
    try {
      const b = await api(`/bookings/${encodeURIComponent(c.trim().toUpperCase())}${qs({ t, contact: t ? undefined : who })}`);
      rememberBooking(b.code, b.token);
      setBooking(b);
      if (!codeParam || codeParam !== b.code) navigate(`/pesanan/${b.code}?t=${b.token}`, { replace: true });
    } catch (err) {
      setBooking(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (codeParam) {
      const t = params.get('t') || bookingTokenFor(codeParam);
      if (t) lookup({ c: codeParam, t });
    }
  }, [codeParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e) => {
    e.preventDefault();
    if (!code.trim() || !contact.trim()) return setError(new Error('Isi kode booking dan email atau nomor WhatsApp.'));
    lookup();
  };

  return (
    <BookingShell>
      <div className="check-layout">
        <form className="card pad check-form" onSubmit={submit}>
          <h1 className="display-l" style={{ fontSize: 36 }}>Cek pesanan</h1>
          <p className="muted" style={{ marginTop: 6 }}>Lihat status, ubah jadwal, atau batalkan tiket.</p>
          <div className="stack" style={{ marginTop: 18 }}>
            <Field label="Kode booking" htmlFor="code">
              <input id="code" className="input mono" placeholder="TY-8K2Q7" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            </Field>
            <Field label="Email atau nomor WhatsApp" htmlFor="contact">
              <input id="contact" className="input" placeholder="+62 812 7788 4521" value={contact} onChange={(e) => setContact(e.target.value)} />
            </Field>
            <button type="submit" className="btn btn-dark btn-block" disabled={loading}>
              {loading ? <span className="spinner" /> : 'Cari pesanan'}
            </button>
            {error && <div className="alert">{error.message}</div>}
            <p className="body-s muted">Kode booking ada di e-tiket dan pesan WhatsApp dari Travel Yuk.</p>
          </div>
        </form>

        {loading && !booking && <Spinner />}
        {booking && <BookingCard b={booking} onChange={setBooking} openModal={setModal} />}
      </div>
      {modal === 'reschedule' && booking && <RescheduleModal b={booking} onClose={() => setModal(null)} onDone={(b) => { setBooking({ ...b, token: booking.token }); setModal(null); }} />}
      {modal === 'cancel' && booking && <CancelModal b={booking} onClose={() => setModal(null)} onDone={(b) => { setBooking({ ...b, token: booking.token }); setModal(null); }} />}
    </BookingShell>
  );
}

function BookingCard({ b, openModal }) {
  const p = b.policy;
  const timeline = [
    { label: 'Pesanan dibuat', at: b.createdAt, done: true },
    b.status === 'dibatalkan'
      ? { label: `Dibatalkan${b.refundAmount ? ` · refund ${rupiah(b.refundAmount)}` : ''}`, at: b.cancelledAt, done: true, red: true }
      : { label: b.paidAt ? `Pembayaran diterima${b.payment ? ` · ${b.payment.label}` : ''}` : 'Menunggu pembayaran', at: b.paidAt || b.payDeadline, done: Boolean(b.paidAt), sub: b.paidAt ? null : `Batas ${dayTime(b.payDeadline)}` },
  ];
  if (b.status !== 'dibatalkan') {
    const st = b.trip.status;
    timeline.push(
      { label: 'Check-in di loket', at: b.checkedInAt, sub: b.checkedInAt ? null : `${dayShort(b.trip.departAt)} · dibuka ${time(addMin(b.trip.departAt, -60))}`, done: Boolean(b.checkedInAt), current: b.paidAt && !b.checkedInAt && st !== 'berangkat' && st !== 'tiba' },
      { label: 'Bus berangkat', sub: dayTime(b.trip.departAt), done: st === 'berangkat' || st === 'tiba' },
      { label: `Tiba di ${b.trip.destination.name}`, sub: `${dayShort(b.trip.arriveAt)} · ±${time(b.trip.arriveAt)}`, done: st === 'tiba' },
    );
  }

  let warning = null;
  if (b.status === 'lunas' && b.trip.status !== 'tiba') {
    if (!p.canReschedule && p.canCancel && !p.refundAmount) {
      warning = `Batas ubah jadwal gratis sudah lewat (${dateTime(p.rescheduleUntil)}). Pembatalan sekarang tidak mendapat refund karena kurang dari 24 jam sebelum berangkat.`;
    } else if (p.canReschedule && !p.refundAmount) {
      warning = `Ubah jadwal gratis sampai ${dateTime(p.rescheduleUntil)}. Pembatalan sekarang tidak mendapat refund.`;
    } else if (p.canReschedule) {
      warning = `Ubah jadwal gratis sampai ${dateTime(p.rescheduleUntil)}. Batal sebelum ${dateTime(p.refundUntil)} mendapat refund 85%.`;
    }
  }

  return (
    <section className="card-strong pad booking-card">
      <div className="row-between">
        <div>
          <div className="mono-caps muted">Kode booking</div>
          <div className="num h-m">{b.code}</div>
        </div>
        <Badge status={b.status} />
      </div>
      <hr className="divider" style={{ margin: '16px 0' }} />
      <div className="booking-facts">
        <div><span className="mono-caps muted">Rute</span><strong>{b.trip.origin.name} → {b.trip.destination.name}</strong></div>
        <div><span className="mono-caps muted">Jadwal</span><strong>{dayTime(b.trip.departAt)}</strong></div>
        <div><span className="mono-caps muted">Kursi</span><strong className="mono">{b.passengers.map((x) => x.seat).join(', ')} · {b.trip.className}</strong></div>
        <div><span className="mono-caps muted">Total</span><strong className="mono">{rupiah(b.price.total)}</strong></div>
      </div>
      <hr className="divider-dashed" style={{ margin: '16px 0' }} />
      <h2 className="h-xs">Status perjalanan</h2>
      <ol className="timeline">
        {timeline.map((t) => (
          <li key={t.label} className={`${t.done ? 'is-done' : ''}${t.current ? ' is-current' : ''}${t.red ? ' is-red' : ''}`}>
            <span className="timeline-dot" />
            <div>
              <div className={t.done || t.current ? 'strong' : 'muted'}>{t.label}</div>
              <div className="mono body-s muted">{t.sub || (t.at ? dateTime(t.at) : '')}</div>
            </div>
          </li>
        ))}
      </ol>
      {warning && (
        <div className="note" style={{ marginTop: 12 }}>
          <span className="note-icon">!</span>
          <span>{warning}</span>
        </div>
      )}
      <div className="row wrap" style={{ marginTop: 16 }}>
        {b.status === 'lunas' && <Link className="btn btn-dark" to={`/tiket/${b.code}?t=${b.token}`}>Lihat e-tiket</Link>}
        {b.status === 'menunggu_bayar' && <Link className="btn btn-primary" to={`/bayar/${b.code}?t=${b.token}`}>Lanjutkan pembayaran</Link>}
        {b.status === 'lunas' && (
          <button type="button" className="btn btn-outline" disabled={!p.canReschedule} title={p.canReschedule ? '' : 'Batas ubah jadwal gratis sudah lewat'} onClick={() => openModal('reschedule')}>
            Ubah jadwal
          </button>
        )}
        {p.canCancel && (
          <button type="button" className="btn btn-ghost" onClick={() => openModal('cancel')}>
            Batalkan pesanan
          </button>
        )}
      </div>
    </section>
  );
}

function addMin(wib, m) {
  const d = new Date(`${wib.replace(' ', 'T')}Z`);
  d.setUTCMinutes(d.getUTCMinutes() + m);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function RescheduleModal({ b, onClose, onDone }) {
  const [date, setDate] = useState(() => (b.trip.departAt.slice(0, 10) > todayWIB() ? addDays(b.trip.departAt.slice(0, 10), 1) : todayWIB()));
  const [options, setOptions] = useState(null);
  const [pick, setPick] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    setOptions(null);
    setPick(null);
    api(`/bookings/${b.code}/reschedule-options${qs({ date, t: b.token })}`).then(setOptions).catch(setError);
  }, [date, b.code, b.token]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await api(`/bookings/${b.code}/reschedule`, { method: 'POST', body: { scheduleId: pick, token: b.token } });
      toast('Jadwal berhasil diubah. E-tiket baru sudah berlaku.');
      onDone(res);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      eyebrow="Ubah jadwal · gratis"
      title={`${b.trip.origin.name} → ${b.trip.destination.name}`}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={!pick || busy} onClick={confirm}>
            {busy ? <span className="spinner" /> : 'Simpan jadwal baru'}
          </button>
        </>
      }
    >
      <p className="body-s muted">Kelas tetap {b.trip.className}. Nomor kursi dipertahankan bila masih kosong; jika tidak, diganti kursi kosong terdekat jendela.</p>
      <div style={{ marginTop: 14 }}>
        <Field label="Tanggal baru" htmlFor="rdate">
          <input id="rdate" type="date" className="input" value={date} min={todayWIB()} max={addDays(todayWIB(), 90)} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <div className="stack" style={{ gap: 8, marginTop: 14 }}>
        {!options && !error && <Spinner />}
        {options?.length === 0 && <p className="muted body-s">Tidak ada jadwal {b.trip.className} di tanggal ini.</p>}
        {options?.map((o) => (
          <label key={o.id} className={`pay-option${pick === o.id ? ' is-active' : ''}`}>
            <input type="radio" name="resched" checked={pick === o.id} disabled={o.seatsLeft < b.passengers.length} onChange={() => setPick(o.id)} />
            <span className="num strong">{time(o.departAt)}</span>
            <span className="grow muted body-s">tiba {time(o.arriveAt)}</span>
            <span className="body-s">{o.seatsLeft} kursi</span>
          </label>
        ))}
      </div>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}

function CancelModal({ b, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const toast = useToast();
  const refund = b.policy.refundAmount;
  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await api(`/bookings/${b.code}/cancel`, { method: 'POST', body: { token: b.token } });
      toast('Pesanan dibatalkan.');
      onDone(res);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      eyebrow={b.code}
      title="Batalkan pesanan?"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Kembali</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={confirm}>
            {busy ? <span className="spinner" /> : 'Ya, batalkan'}
          </button>
        </>
      }
    >
      <p>
        Kursi {b.passengers.map((p) => p.seat).join(', ')} akan dilepas dan tidak bisa dikembalikan.
      </p>
      <div className={`note ${refund ? 'note-green' : ''}`} style={{ marginTop: 12 }}>
        {b.status === 'menunggu_bayar'
          ? 'Pesanan belum dibayar, jadi tidak ada dana yang dikembalikan.'
          : refund
            ? `Refund ${rupiah(refund)} (85% harga tiket) diproses ke metode bayar asal dalam 3–7 hari kerja.`
            : 'Pembatalan kurang dari 24 jam sebelum berangkat tidak mendapat refund.'}
      </div>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}
