import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, draft, rememberBooking } from '../lib/api.js';
import { clock } from '../lib/format.js';
import { SERVICE_FEE } from '../../shared/seats.js';
import { useLoad, Spinner, ErrorBox, Field, useCountdown } from '../components/ui.jsx';
import { BookingShell, TripSummary } from '../components/site.jsx';

const TITLES = ['Tn.', 'Ny.', 'Nn.'];
const TITLE_LABEL = { 'Tn.': 'Tuan', 'Ny.': 'Nyonya', 'Nn.': 'Nona' };

export default function Passengers() {
  const d = draft.get();
  const navigate = useNavigate();
  const ok = d?.scheduleId && d.seats?.length === d.pax;
  const { data: s, error: loadError, reload } = useLoad(() => (ok ? api(`/schedules/${d.scheduleId}`) : Promise.resolve(null)), [d?.scheduleId]);
  const left = useCountdown(ok ? Math.round((d.holdUntil - Date.now()) / 1000) : 0);

  const [contact, setContact] = useState(d?.contact || { name: '', email: '', phone: '' });
  const [pax, setPax] = useState(
    () => d?.passengers || (d?.seats || []).map((seat, i) => ({ seat, title: 'Tn.', name: '', nik: '', same: i === 0 })),
  );
  const [pickup, setPickup] = useState(d?.pickup || '');
  const [dropoff, setDropoff] = useState(d?.dropoff || '');
  const [note, setNote] = useState(d?.note || '');
  const [agree, setAgree] = useState(false);
  const [promo, setPromo] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (s) {
      setPickup((v) => v || `${s.origin.terminal}`);
      setDropoff((v) => v || `${s.destination.terminal}`);
    }
  }, [s]);

  useEffect(() => {
    if (ok) draft.set({ ...draft.get(), contact, passengers: pax, pickup, dropoff, note });
  }, [contact, pax, pickup, dropoff, note]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ok) return <Navigate to="/" replace />;

  const paxValue = (p) => (p.same ? { ...p, name: contact.name } : p);
  const setP = (i, patch) => setPax((cur) => cur.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  function validate() {
    const e = {};
    if (!contact.name.trim()) e.cname = 'Nama pemesan wajib diisi.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) e.cemail = 'Format email tidak valid.';
    if (!/^(\+?62|0)?8\d{7,12}$/.test(contact.phone.replace(/[\s-]/g, ''))) e.cphone = 'Nomor WhatsApp tidak valid. Contoh: 0812 7788 4521.';
    pax.forEach((p, i) => {
      const v = paxValue(p);
      if (!v.name.trim()) e[`name${i}`] = 'Nama sesuai KTP wajib diisi.';
      if (!/^\d{16}$/.test(v.nik.replace(/\s/g, ''))) e[`nik${i}`] = 'NIK harus 16 digit angka.';
    });
    if (!agree) e.agree = 'Setujui Syarat & Ketentuan untuk melanjutkan.';
    setErrors(e);
    return !Object.keys(e).length;
  }

  async function submit(ev) {
    ev.preventDefault();
    setSubmitError(null);
    if (!validate()) {
      document.querySelector('.is-error, .field-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setBusy(true);
    try {
      const res = await api('/bookings', {
        method: 'POST',
        body: {
          scheduleId: d.scheduleId,
          seats: d.seats,
          contact,
          passengers: pax.map((p) => {
            const v = paxValue(p);
            return { seat: v.seat, title: v.title, name: v.name.trim(), nik: v.nik.replace(/\s/g, '') };
          }),
          pickup,
          dropoff,
          note,
          agree,
          promoOptIn: promo,
        },
      });
      rememberBooking(res.code, res.token);
      const returnDate = d.returnDate;
      draft.clear();
      if (returnDate) sessionStorage.setItem('ty-return', JSON.stringify({ from: d.to, to: d.from, date: returnDate, pax: d.pax }));
      navigate(`/bayar/${res.code}?t=${res.token}`);
    } catch (err) {
      setSubmitError(err);
      if (err.status === 409) {
        draft.set({ ...draft.get(), seats: [] });
      }
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <BookingShell step={3}>
        <ErrorBox error={loadError} onRetry={reload} />
      </BookingShell>
    );
  }
  if (!s) {
    return (
      <BookingShell step={3}>
        <Spinner />
      </BookingShell>
    );
  }

  return (
    <BookingShell step={3}>
      <form className="two-col" onSubmit={submit} noValidate>
        <div>
          <h1 className="h-m" style={{ fontSize: 32 }}>Data penumpang</h1>
          <p className="muted" style={{ marginTop: 4 }}>
            Lengkapi data di bawah. Kursi {d.seats.join(', ')}
            {left > 0 ? <> — sisa waktu <span className="num">{clock(left).slice(5)}</span>.</> : '.'}
          </p>

          <section className="card form-section">
            <div className="form-section-head">
              <span className="form-num">01</span>
              <div>
                <h2 className="h-xs">Data pemesan</h2>
                <p className="body-s muted">Email atau nomor WA ini dipakai untuk membuka pesanan di Cek Pesanan.</p>
              </div>
            </div>
            <div className="grid-2">
              <Field label="Nama lengkap" error={errors.cname} htmlFor="cname">
                <input id="cname" className={`input${errors.cname ? ' is-error' : ''}`} autoComplete="name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
              </Field>
              <Field label="Email" error={errors.cemail} htmlFor="cemail">
                <input id="cemail" type="email" className={`input${errors.cemail ? ' is-error' : ''}`} autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
              </Field>
              <Field label="Nomor WhatsApp" error={errors.cphone} htmlFor="cphone">
                <input id="cphone" type="tel" className={`input${errors.cphone ? ' is-error' : ''}`} autoComplete="tel" placeholder="0812 7788 4521" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
              </Field>
            </div>
          </section>

          {pax.map((p, i) => {
            const v = paxValue(p);
            return (
              <section key={p.seat} className="card form-section">
                <div className="form-section-head">
                  <span className="form-num">{String(i + 2).padStart(2, '0')}</span>
                  <div>
                    <h2 className="h-xs">Penumpang {i + 1} · Kursi {p.seat}</h2>
                    <p className="body-s muted">Isi sesuai KTP. Petugas mencocokkan nama saat naik bus.</p>
                  </div>
                </div>
                {i === 0 && (
                  <label className="check" style={{ marginBottom: 14 }}>
                    <input type="checkbox" checked={p.same} onChange={(e) => setP(i, { same: e.target.checked, name: e.target.checked ? '' : contact.name })} />
                    Sama dengan pemesan
                  </label>
                )}
                <div className="field" style={{ marginBottom: 14 }}>
                  <span className="field-label">Sapaan</span>
                  <div className="row wrap" role="radiogroup" aria-label={`Sapaan penumpang ${i + 1}`}>
                    {TITLES.map((t) => (
                      <label key={t} className="radio-pill">
                        <input type="radio" name={`title${i}`} checked={p.title === t} onChange={() => setP(i, { title: t })} />
                        {TITLE_LABEL[t]}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid-2">
                  <Field label="Nama sesuai KTP" error={errors[`name${i}`]} htmlFor={`name${i}`}>
                    <input id={`name${i}`} className={`input${errors[`name${i}`] ? ' is-error' : ''}`} value={v.name} disabled={p.same} onChange={(e) => setP(i, { name: e.target.value })} />
                  </Field>
                  <Field label="Nomor KTP (NIK)" error={errors[`nik${i}`]} htmlFor={`nik${i}`}>
                    <input id={`nik${i}`} inputMode="numeric" maxLength={19} className={`input num${errors[`nik${i}`] ? ' is-error' : ''}`} value={p.nik} onChange={(e) => setP(i, { nik: e.target.value.replace(/[^\d\s]/g, '') })} />
                  </Field>
                </div>
              </section>
            );
          })}

          <section className="card form-section">
            <div className="form-section-head">
              <span className="form-num">{String(pax.length + 2).padStart(2, '0')}</span>
              <div>
                <h2 className="h-xs">Titik naik &amp; turun</h2>
                <p className="body-s muted">Datang 30 menit sebelum jam berangkat.</p>
              </div>
            </div>
            <div className="grid-2">
              <Field label="Titik naik" htmlFor="pickup">
                <input id="pickup" className="input" value={pickup} onChange={(e) => setPickup(e.target.value)} />
              </Field>
              <Field label="Titik turun" htmlFor="dropoff">
                <input id="dropoff" className="input" value={dropoff} onChange={(e) => setDropoff(e.target.value)} />
              </Field>
            </div>
            <div style={{ marginTop: 14 }}>
              <Field label="Catatan untuk petugas (opsional)" htmlFor="note">
                <input id="note" className="input" placeholder="Contoh: membawa kursi roda" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
          </section>

          <div className="stack" style={{ marginTop: 18 }}>
            <label className="check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>Saya setuju dengan Syarat &amp; Ketentuan serta Kebijakan Pembatalan Travel Yuk.</span>
            </label>
            {errors.agree && <span className="field-error">{errors.agree}</span>}
            <label className="check">
              <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} />
              <span>Kirim info promo rute ke WhatsApp saya.</span>
            </label>
          </div>
        </div>

        <TripSummary
          trip={s}
          seats={d.seats}
          pax={d.pax}
          unitPrice={s.price}
          serviceFee={SERVICE_FEE}
          action={
            <>
              {submitError && (
                <div className="alert" style={{ marginBottom: 12 }}>
                  {submitError.message}
                  {submitError.status === 409 && (
                    <>
                      {' '}
                      <button type="button" className="btn btn-link" onClick={() => navigate(`/kursi/${d.scheduleId}?pax=${d.pax}`)}>Pilih ulang kursi</button>
                    </>
                  )}
                </div>
              )}
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {busy ? <span className="spinner" /> : 'Lanjut ke pembayaran'}
              </button>
            </>
          }
          footnote="Periksa lagi nama dan NIK. Data tidak bisa diubah setelah pembayaran."
        />
      </form>
    </BookingShell>
  );
}
