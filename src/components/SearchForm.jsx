import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { addDays, rupiah, todayWIB } from '../lib/format.js';

// Form pencarian tiket + cek tarif paket (tab "Kirim Paket").
export default function SearchForm({ cities, initial = {}, compact = false, defaultTab = 'penumpang', onTabChange }) {
  const navigate = useNavigate();
  const today = todayWIB();
  const [tab, setTab] = useState(defaultTab);
  const [trip, setTrip] = useState(initial.returnDate ? 'pp' : 'oneway');
  const [from, setFrom] = useState(initial.from || 'PKU');
  const [to, setTo] = useState(initial.to || 'PDG');
  const [date, setDate] = useState(initial.date || addDays(today, 1));
  const [returnDate, setReturnDate] = useState(initial.returnDate || addDays(today, 3));
  const [pax, setPax] = useState(String(initial.pax || 1));
  const [dests, setDests] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => setTab(defaultTab), [defaultTab]);

  useEffect(() => {
    let alive = true;
    api(`/destinations?from=${from}`)
      .then((rows) => {
        if (!alive) return;
        setDests(rows);
        if (rows.length && !rows.some((r) => r.code === to)) setTo(rows[0].code);
      })
      .catch(() => alive && setDests([]));
    return () => {
      alive = false;
    };
  }, [from]); // eslint-disable-line react-hooks/exhaustive-deps

  const origins = useMemo(() => cities || [], [cities]);

  function swap() {
    setFrom(to);
    setTo(from);
  }

  function submit(e) {
    e.preventDefault();
    setError('');
    if (from === to) return setError('Kota asal dan tujuan harus berbeda.');
    if (date < today) return setError('Tanggal berangkat sudah lewat.');
    if (trip === 'pp' && returnDate < date) return setError('Tanggal pulang harus setelah tanggal berangkat.');
    navigate(`/cari${qs({ from, to, date, pax, ret: trip === 'pp' ? returnDate : undefined })}`);
  }

  return (
    <div className={`search-card${compact ? ' is-compact' : ''}`}>
      {!compact && (
        <div className="row-between wrap search-card-top">
          <div className="search-tabs" role="tablist">
            {[
              ['penumpang', 'Penumpang'],
              ['paket', 'Kirim Paket'],
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                className={`search-tab${tab === k ? ' is-active' : ''}`}
                onClick={() => {
                  setTab(k);
                  onTabChange?.(k);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'penumpang' && (
            <div className="segmented" role="radiogroup" aria-label="Jenis perjalanan">
              <button type="button" className={trip === 'oneway' ? 'is-active' : ''} onClick={() => setTrip('oneway')}>
                Sekali jalan
              </button>
              <button type="button" className={trip === 'pp' ? 'is-active' : ''} onClick={() => setTrip('pp')}>
                Pulang-pergi
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'penumpang' ? (
        <form className={`search-fields${trip === 'pp' ? ' has-return' : ''}`} onSubmit={submit}>
          <label className="sf-box">
            <span className="mono-caps muted">Dari</span>
            <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Kota asal">
              {origins.map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </label>
          <button type="button" className="sf-swap" onClick={swap} aria-label="Tukar asal dan tujuan">⇄</button>
          <label className="sf-box">
            <span className="mono-caps muted">Ke</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Kota tujuan">
              {dests.length === 0 && <option value="">Belum ada rute</option>}
              {dests.map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="sf-box">
            <span className="mono-caps muted">Tanggal berangkat</span>
            <input type="date" value={date} min={today} max={addDays(today, 90)} onChange={(e) => setDate(e.target.value)} required />
          </label>
          {trip === 'pp' && (
            <label className="sf-box">
              <span className="mono-caps muted">Tanggal pulang</span>
              <input type="date" value={returnDate} min={date} max={addDays(today, 90)} onChange={(e) => setReturnDate(e.target.value)} required />
            </label>
          )}
          <label className="sf-box">
            <span className="mono-caps muted">Penumpang</span>
            <select value={pax} onChange={(e) => setPax(e.target.value)} aria-label="Jumlah penumpang">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n} orang</option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-primary sf-submit" disabled={!dests.length}>
            <span>Cari tiket</span>
            <span aria-hidden="true">→</span>
          </button>
          {error && <p className="field-error sf-error">{error}</p>}
        </form>
      ) : (
        <ParcelQuote cities={origins} />
      )}
    </div>
  );
}

function ParcelQuote({ cities }) {
  const [from, setFrom] = useState('PKU');
  const [to, setTo] = useState('PDG');
  const [weight, setWeight] = useState('3');
  const [dests, setDests] = useState([]);
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [resi, setResi] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api(`/destinations?from=${from}`).then((rows) => {
      setDests(rows);
      if (rows.length && !rows.some((r) => r.code === to)) setTo(rows[0].code);
    });
  }, [from]); // eslint-disable-line react-hooks/exhaustive-deps

  async function check(e) {
    e.preventDefault();
    setError('');
    setQuote(null);
    try {
      setQuote(await api(`/parcels/quote${qs({ from, to, weight: String(weight).replace(',', '.') })}`));
    } catch (err) {
      setError(err.message);
    }
  }

  async function trackIt(e) {
    e.preventDefault();
    if (!resi.trim()) return;
    navigate(`/lacak-paket?resi=${encodeURIComponent(resi.trim().toUpperCase())}`);
  }

  return (
    <div>
      <form className="search-fields parcel-fields" onSubmit={check}>
        <label className="sf-box">
          <span className="mono-caps muted">Dari agen</span>
          <select value={from} onChange={(e) => setFrom(e.target.value)}>
            {cities.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="sf-box">
          <span className="mono-caps muted">Ke</span>
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {dests.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="sf-box">
          <span className="mono-caps muted">Berat (kg)</span>
          <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} required />
        </label>
        <button type="submit" className="btn btn-primary sf-submit">
          <span>Cek tarif</span>
          <span aria-hidden="true">→</span>
        </button>
      </form>
      {error && <p className="field-error" style={{ marginTop: 10 }}>{error}</p>}
      {quote && (
        <div className="parcel-quote">
          <div>
            <span className="mono-caps muted">Reguler</span>
            <div className="num h-s">{rupiah(quote.reguler)}</div>
          </div>
          <div>
            <span className="mono-caps muted">Ekspres · diantar</span>
            <div className="num h-s">{rupiah(quote.ekspres)}</div>
          </div>
          <p className="body-s muted grow">Antar paket ke agen asal. Paket ikut bus hari itu dan bisa diambil di agen tujuan dengan kode resi.</p>
        </div>
      )}
      <form className="row parcel-track" onSubmit={trackIt}>
        <span className="mono-caps muted nowrap">Lacak resi</span>
        <input className="input" placeholder="Contoh: TYP-55231" value={resi} onChange={(e) => setResi(e.target.value)} aria-label="Nomor resi" />
        <button type="submit" className="btn btn-dark">Lacak</button>
      </form>
    </div>
  );
}
