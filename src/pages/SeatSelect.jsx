import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, draft } from '../lib/api.js';
import { dayShort, time, clock } from '../lib/format.js';
import { isWindowSeat, seatSide, HOLD_MINUTES, SERVICE_FEE } from '../../shared/seats.js';
import { useLoad, Spinner, ErrorBox, useCountdown } from '../components/ui.jsx';
import { BookingShell, TripSummary } from '../components/site.jsx';
import SeatMap from '../components/SeatMap.jsx';

export default function SeatSelect() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const pax = Math.max(1, Math.min(6, Number(params.get('pax') || draft.get()?.pax || 1)));
  const { data: s, error, reload } = useLoad(() => api(`/schedules/${id}`), [id]);
  const saved = draft.get();
  const [seats, setSeats] = useState(() => (saved?.scheduleId === Number(id) ? saved.seats || [] : []));
  const [holdUntil] = useState(() => (saved?.scheduleId === Number(id) && saved.holdUntil > Date.now() ? saved.holdUntil : Date.now() + HOLD_MINUTES * 60000));
  const left = useCountdown(Math.round((holdUntil - Date.now()) / 1000));

  // Kursi yang sudah diambil orang lain sejak dipilih dilepas otomatis.
  useEffect(() => {
    if (s) setSeats((cur) => cur.filter((x) => !s.taken.includes(x)));
  }, [s]);

  useEffect(() => {
    draft.set({ ...(draft.get() || {}), scheduleId: Number(id), pax, seats, holdUntil });
  }, [seats, id, pax, holdUntil]);

  const trip = useMemo(() => (s ? { ...s, departAt: s.departAt, arriveAt: s.arriveAt } : null), [s]);

  function toggle(seat) {
    setSeats((cur) => {
      if (cur.includes(seat)) return cur.filter((x) => x !== seat);
      if (cur.length >= pax) return [...cur.slice(1), seat];
      return [...cur, seat];
    });
  }

  if (error) {
    return (
      <BookingShell step={2}>
        <ErrorBox error={error} onRetry={reload} />
      </BookingShell>
    );
  }
  if (!s) {
    return (
      <BookingShell step={2}>
        <Spinner />
      </BookingShell>
    );
  }

  const expired = left <= 0;
  const tip = seats.length
    ? seats.map((x) => `Kursi ${x} ${isWindowSeat(s.classCode, x) ? 'dekat jendela' : 'dekat lorong'} sisi ${seatSide(s.classCode, x)}`).join('. ')
    : null;

  return (
    <BookingShell step={2}>
      <div className="two-col">
        <div>
          <h1 className="h-m" style={{ fontSize: 32 }}>Pilih kursi</h1>
          <p className="muted" style={{ marginTop: 4 }}>
            {s.className} {s.layout} · {dayShort(s.departAt)} · {time(s.departAt)} · {s.origin.name} → {s.destination.name}
          </p>

          {!s.bookable && (
            <div className="alert" style={{ marginTop: 16 }}>
              Penjualan tiket untuk jadwal ini sudah ditutup.{' '}
              <button type="button" className="btn btn-link" onClick={() => navigate(-1)}>Pilih jadwal lain</button>
            </div>
          )}

          <div className="seat-area">
            <SeatMap classCode={s.classCode} taken={s.taken} selected={seats} onToggle={s.bookable && !expired ? toggle : undefined} />
            <div className="seat-side">
              <h2 className="h-xs">Keterangan</h2>
              <ul className="legend">
                <li><span className="seat" aria-hidden="true" /> Tersedia</li>
                <li><span className="seat is-taken" aria-hidden="true" /> Sudah dipesan</li>
                <li><span className="seat is-mine" aria-hidden="true" /> Pilihan kamu</li>
              </ul>
              <div className="card pad-s" style={{ marginTop: 16 }}>
                <h2 className="h-xs">Penumpang</h2>
                <div className="stack" style={{ gap: 8, marginTop: 10 }}>
                  {Array.from({ length: pax }, (_, i) => (
                    <div key={i} className={`pax-slot${seats[i] ? ' is-filled' : ''}`}>
                      <span>Penumpang {i + 1} · Dewasa</span>
                      <span className="num strong">{seats[i] || '—'}</span>
                    </div>
                  ))}
                </div>
              </div>
              {tip && (
                <div className="note" style={{ marginTop: 16 }}>
                  <span>
                    <span className="strong">{tip}.</span>
                    <br />
                    Baris 1–2 dekat pintu, cocok untuk penumpang lansia.
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <TripSummary
          trip={trip}
          seats={seats}
          pax={pax}
          unitPrice={s.price}
          serviceFee={SERVICE_FEE}
          action={
            <button type="button" className="btn btn-primary btn-block" disabled={seats.length !== pax || expired || !s.bookable} onClick={() => navigate('/data-penumpang')}>
              {seats.length === pax ? 'Lanjut ke data penumpang' : `Pilih ${pax - seats.length} kursi lagi`}
            </button>
          }
          footnote={
            expired ? (
              <span className="red">
                Waktu memilih habis. <button type="button" className="btn btn-link" onClick={() => { draft.set({ ...draft.get(), holdUntil: 0 }); window.location.reload(); }}>Mulai lagi</button>
              </span>
            ) : (
              <>Selesaikan dalam <span className="num strong">{clock(left).slice(5)}</span>. Kursi dikunci untukmu begitu data penumpang dikirim.</>
            )
          }
        />
      </div>
    </BookingShell>
  );
}
