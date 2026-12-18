import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { dateTime, dayTime } from '../lib/format.js';
import { Badge, Field, useLoad, Spinner } from '../components/ui.jsx';
import { BookingShell } from '../components/site.jsx';

const FLOW = [
  ['diterima_agen', 'Diterima agen asal'],
  ['dalam_perjalanan', 'Dalam perjalanan'],
  ['siap_diambil', 'Siap diambil di agen tujuan'],
  ['selesai', 'Sudah diambil'],
];

export default function TrackParcel() {
  const [params, setParams] = useSearchParams();
  const resi = params.get('resi') || '';
  const [input, setInput] = useState(resi);
  const { data, error, loading } = useLoad(() => (resi ? api(`/parcels/${encodeURIComponent(resi)}`) : Promise.resolve(null)), [resi]);
  const idx = data ? FLOW.findIndex(([k]) => k === (data.status === 'terlambat' ? 'dalam_perjalanan' : data.status)) : -1;

  return (
    <BookingShell>
      <div className="check-layout">
        <form
          className="card pad check-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim()) setParams({ resi: input.trim().toUpperCase() });
          }}
        >
          <h1 className="display-l" style={{ fontSize: 36 }}>Lacak paket</h1>
          <p className="muted" style={{ marginTop: 6 }}>Masukkan nomor resi dari agen pengirim.</p>
          <div className="stack" style={{ marginTop: 18 }}>
            <Field label="Nomor resi" htmlFor="resi">
              <input id="resi" className="input mono" placeholder="TYP-55231" value={input} onChange={(e) => setInput(e.target.value.toUpperCase())} />
            </Field>
            <button type="submit" className="btn btn-dark btn-block">Lacak</button>
            {error && <div className="alert">{error.message}</div>}
          </div>
        </form>
        {loading && resi && <Spinner />}
        {data && (
          <section className="card-strong pad">
            <div className="row-between">
              <div>
                <div className="mono-caps muted">Resi</div>
                <div className="num h-m">{data.resi}</div>
              </div>
              <Badge status={data.status} />
            </div>
            <div className="booking-facts" style={{ marginTop: 16 }}>
              <div><span className="mono-caps muted">Rute</span><strong>{data.origin} → {data.destination}</strong></div>
              <div><span className="mono-caps muted">Penerima</span><strong>{data.receiver}</strong></div>
              <div><span className="mono-caps muted">Berat · layanan</span><strong>{String(data.weightKg).replace('.', ',')} kg · {data.service === 'ekspres' ? 'Ekspres' : 'Reguler'}</strong></div>
              <div><span className="mono-caps muted">Ambil di</span><strong>{data.pickupAt}</strong></div>
            </div>
            <ol className="timeline" style={{ marginTop: 18 }}>
              {FLOW.map(([k, label], i) => (
                <li key={k} className={i <= idx ? 'is-done' : ''}>
                  <span className="timeline-dot" />
                  <div>
                    <div className={i <= idx ? 'strong' : 'muted'}>{label}</div>
                    <div className="mono body-s muted">
                      {k === 'diterima_agen' && dateTime(data.createdAt)}
                      {k === 'dalam_perjalanan' && data.departAt && `Bus ${dayTime(data.departAt)}`}
                      {k === 'siap_diambil' && data.arriveAt && `Perkiraan ${dayTime(data.arriveAt)}`}
                      {k === 'selesai' && data.pickedUpAt && dateTime(data.pickedUpAt)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            {data.status === 'terlambat' && (
              <div className="note note-red" style={{ marginTop: 12 }}>
                <span className="note-icon">!</span>
                <span>Bus terlambat dari jadwal. Agen kami sedang menghubungi sopir dan akan mengabari penerima.</span>
              </div>
            )}
          </section>
        )}
      </div>
    </BookingShell>
  );
}
