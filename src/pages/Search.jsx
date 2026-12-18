import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs, draft } from '../lib/api.js';
import { rupiah, rb, time, dayShort, dateDay, duration, nextDay } from '../lib/format.js';
import { CLASS_INFO, CLASS_ORDER } from '../lib/classes.js';
import { useLoad, Spinner, ErrorBox } from '../components/ui.jsx';
import { BookingShell, shortTerminal } from '../components/site.jsx';
import SearchForm from '../components/SearchForm.jsx';

const TIME_SLOTS = [
  ['pagi', 'Pagi 05–11', 5, 11],
  ['siang', 'Siang 11–17', 11, 17],
  ['malam', 'Malam 17–24', 17, 24],
];

export default function Search() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const from = params.get('from') || 'PKU';
  const to = params.get('to') || 'PDG';
  const date = params.get('date');
  const pax = Number(params.get('pax') || 1);
  const ret = params.get('ret');
  const [editing, setEditing] = useState(false);
  const [classes, setClasses] = useState(() => new Set(params.get('kelas') ? [params.get('kelas')] : []));
  const [slots, setSlots] = useState(new Set());
  const [facilities, setFacilities] = useState(new Set());
  const [maxPrice, setMaxPrice] = useState(null);
  const [sort, setSort] = useState('pagi');

  const home = useLoad(() => api('/home'), []);
  const { data, error, loading, reload } = useLoad(() => api(`/search${qs({ from, to, date, pax })}`), [from, to, date, pax]);

  useEffect(() => setEditing(false), [from, to, date, pax]);

  const priceBounds = useMemo(() => {
    const prices = (data?.results || []).map((r) => r.price);
    return prices.length ? [Math.min(...prices), Math.max(...prices)] : [0, 0];
  }, [data]);
  useEffect(() => setMaxPrice(null), [data]);

  const results = useMemo(() => {
    let rows = data?.results || [];
    if (classes.size) rows = rows.filter((r) => classes.has(r.classCode));
    if (slots.size) {
      rows = rows.filter((r) => {
        const h = Number(r.departAt.slice(11, 13));
        return TIME_SLOTS.some(([k, , a, b]) => slots.has(k) && h >= a && h < b);
      });
    }
    if (facilities.has('toilet')) rows = rows.filter((r) => CLASS_INFO[r.classCode].toilet);
    if (facilities.has('meal')) rows = rows.filter((r) => CLASS_INFO[r.classCode].meal);
    if (facilities.has('usb')) rows = rows.filter((r) => CLASS_INFO[r.classCode].usb);
    if (maxPrice) rows = rows.filter((r) => r.price <= maxPrice);
    const sorted = [...rows];
    if (sort === 'murah') sorted.sort((a, b) => a.price - b.price || a.departAt.localeCompare(b.departAt));
    else if (sort === 'kursi') sorted.sort((a, b) => b.seatsLeft - a.seatsLeft);
    else sorted.sort((a, b) => a.departAt.localeCompare(b.departAt));
    return sorted;
  }, [data, classes, slots, facilities, maxPrice, sort]);

  const countBy = (pred) => (data?.results || []).filter(pred).length;
  const toggle = (set, setter, k) => {
    const next = new Set(set);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setter(next);
  };
  const resetFilters = () => {
    setClasses(new Set());
    setSlots(new Set());
    setFacilities(new Set());
    setMaxPrice(null);
  };

  function choose(r) {
    draft.set({ scheduleId: r.id, pax, from, to, date, returnDate: ret, seats: [] });
    navigate(`/kursi/${r.id}?pax=${pax}`);
  }

  const setDate = (d) => {
    const next = new URLSearchParams(params);
    next.set('date', d);
    setParams(next);
  };

  return (
    <BookingShell step={1}>
      <div className="row-between wrap" style={{ marginTop: 8 }}>
        <div>
          <h1 className="h-m" style={{ fontSize: 32 }}>
            {data ? `${data.route.origin.name} → ${data.route.destination.name}` : 'Mencari jadwal…'}
          </h1>
          {date && (
            <p className="muted" style={{ marginTop: 4 }}>
              {dateDay(date)} · {pax} penumpang · {ret ? `Pulang ${dayShort(ret)}` : 'Sekali jalan'}
            </p>
          )}
        </div>
        <button type="button" className="btn btn-outline" onClick={() => setEditing((v) => !v)}>
          {editing ? 'Tutup' : 'Ubah pencarian'}
        </button>
      </div>

      {editing && (
        <div style={{ marginTop: 16 }}>
          <SearchForm cities={home.data?.cities} initial={{ from, to, date, pax, returnDate: ret }} />
        </div>
      )}

      {data && (
        <div className="date-strip" role="tablist" aria-label="Pilih tanggal">
          {data.days.map((d) => (
            <button key={d.date} type="button" role="tab" aria-selected={d.date === date} className={`date-chip${d.date === date ? ' is-active' : ''}`} onClick={() => setDate(d.date)}>
              <span>{dayShort(d.date)}</span>
              <span className="num">{d.minPrice ? rb(d.minPrice) : 'Habis'}</span>
            </button>
          ))}
        </div>
      )}

      {error && (
        <div style={{ marginTop: 24 }}>
          <ErrorBox error={error} onRetry={error.status >= 500 || !error.status ? reload : undefined} />
        </div>
      )}

      {data && (
        <div className="search-layout">
          <aside className="card filters" aria-label="Filter">
            <div className="row-between">
              <h2 className="h-xs">Filter</h2>
              <button type="button" className="btn-link btn" onClick={resetFilters}>
                Reset
              </button>
            </div>
            <fieldset className="filter-group">
              <legend className="strong">Kelas</legend>
              {CLASS_ORDER.map((c) => {
                const name = { EKO: 'Ekonomi', EKS: 'Eksekutif', SUP: 'Super Eksekutif', SLP: 'Sleeper' }[c];
                const n = countBy((r) => r.classCode === c);
                return (
                  <label key={c} className="filter-check">
                    <input type="checkbox" checked={classes.has(c)} onChange={() => toggle(classes, setClasses, c)} disabled={!n} />
                    <span className="grow">{name}</span>
                    <span className="muted">{n}</span>
                  </label>
                );
              })}
            </fieldset>
            <fieldset className="filter-group">
              <legend className="strong">Jam berangkat</legend>
              <div className="row wrap" style={{ gap: 6 }}>
                {TIME_SLOTS.map(([k, label]) => (
                  <button key={k} type="button" className={`chip${slots.has(k) ? ' is-active' : ''}`} aria-pressed={slots.has(k)} onClick={() => toggle(slots, setSlots, k)}>
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="filter-group">
              <legend className="strong">Fasilitas</legend>
              {[
                ['toilet', 'Toilet'],
                ['meal', 'Makan'],
                ['usb', 'Stopkontak USB'],
              ].map(([k, label]) => (
                <label key={k} className="filter-check">
                  <input type="checkbox" checked={facilities.has(k)} onChange={() => toggle(facilities, setFacilities, k)} />
                  <span className="grow">{label}</span>
                  <span className="muted">{countBy((r) => CLASS_INFO[r.classCode][k])}</span>
                </label>
              ))}
            </fieldset>
            {priceBounds[1] > priceBounds[0] && (
              <fieldset className="filter-group">
                <legend className="strong">Harga maksimal</legend>
                <input
                  type="range"
                  className="range"
                  min={priceBounds[0]}
                  max={priceBounds[1]}
                  step={5000}
                  value={maxPrice || priceBounds[1]}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  aria-label="Harga maksimal"
                />
                <div className="row-between num body-s">
                  <span>{rupiah(priceBounds[0])}</span>
                  <span>{rupiah(maxPrice || priceBounds[1])}</span>
                </div>
              </fieldset>
            )}
          </aside>

          <section>
            <div className="row-between wrap" style={{ marginBottom: 12 }}>
              <h2 className="h-s">{results.length} jadwal ditemukan</h2>
              <div className="row body-s">
                <span className="muted">Urutkan:</span>
                {[
                  ['pagi', 'Paling pagi'],
                  ['murah', 'Termurah'],
                  ['kursi', 'Kursi terbanyak'],
                ].map(([k, label]) => (
                  <button key={k} type="button" className={`chip${sort === k ? ' is-dark' : ''}`} onClick={() => setSort(k)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {results.length === 0 && (
              <div className="card empty">
                {data.results.length ? 'Tidak ada jadwal yang cocok dengan filter. ' : 'Tidak ada keberangkatan tersisa di tanggal ini. '}
                {data.results.length ? (
                  <button type="button" className="btn btn-link" onClick={resetFilters}>Hapus filter</button>
                ) : (
                  'Coba tanggal lain di atas.'
                )}
              </div>
            )}

            <div className="stack">
              {results.map((r) => {
                const full = r.seatsLeft <= 0;
                const few = !full && r.seatsLeft <= 6;
                return (
                  <article key={r.id} className={`result${full ? ' is-full' : ''}`}>
                    <div className="result-times">
                      <div>
                        <div className="result-time num">{time(r.departAt)}</div>
                        <div className="body-s muted">{shortTerminal(data.route.origin.terminal)}</div>
                      </div>
                      <div className="result-dur">
                        <span className="mono-caps muted">{duration(data.route.durationMin)}</span>
                        <span className="result-dur-bar" />
                      </div>
                      <div>
                        <div className="result-time num">
                          {time(r.arriveAt)}
                          {nextDay(r.departAt, r.arriveAt) && <sup className="red">+1</sup>}
                        </div>
                        <div className="body-s muted">{shortTerminal(data.route.destination.terminal)}</div>
                      </div>
                    </div>
                    <div className="result-class">
                      <div className="strong">{r.className}</div>
                      <div className="body-s muted">{CLASS_INFO[r.classCode]?.short}</div>
                      <div style={{ marginTop: 6 }}>
                        {full ? (
                          <span className="badge badge-red">Penuh</span>
                        ) : few ? (
                          <span className="badge badge-yellow">Sisa {r.seatsLeft} kursi</span>
                        ) : (
                          <span className="mono-caps" style={{ color: 'var(--green)' }}>Sisa {r.seatsLeft} kursi</span>
                        )}
                      </div>
                    </div>
                    <div className="result-price">
                      <div>
                        <span className="num h-s">{rupiah(r.price)}</span>
                        <span className="body-s muted"> / kursi</span>
                      </div>
                      {r.seasonalPercent !== 0 && (
                        <div className="body-s muted">
                          {r.seasonalPercent > 0 ? `Tarif musiman +${r.seasonalPercent}%` : `Promo ${r.seasonalPercent}%`}
                        </div>
                      )}
                      {full ? (
                        <a className="btn btn-outline btn-sm" href={`https://wa.me/6282285909258?text=${encodeURIComponent(`Halo Travel Yuk, kabari saya jika ada kursi kosong ${data.route.origin.name} → ${data.route.destination.name} ${dateDay(r.departAt)} ${time(r.departAt)}.`)}`} target="_blank" rel="noreferrer">
                          Kabari saya
                        </a>
                      ) : (
                        <button type="button" className="btn btn-dark btn-sm" disabled={!r.enoughSeats} onClick={() => choose(r)} title={r.enoughSeats ? '' : `Kursi tersisa kurang dari ${pax}`}>
                          Pilih jadwal
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="note" style={{ marginTop: 16 }}>
              <span className="note-icon">i</span>
              <span>Harga sudah termasuk bagasi kabin + 1 koper 20 kg. Ubah jadwal gratis sampai 12 jam sebelum berangkat.</span>
            </div>
          </section>
        </div>
      )}
      {loading && !data && <Spinner label="Mencari jadwal…" />}
    </BookingShell>
  );
}
