import { useState } from 'react';
import { api, qs } from '../lib/api.js';
import { num, rupiah, dateShort, dateTime, durationApprox } from '../lib/format.js';
import { Badge, useLoad, Spinner, ErrorBox, Modal, Field, useToast } from '../components/ui.jsx';
import { Topbar, useAdmin } from './AdminLayout.jsx';

const CLASSES = [['EKO', 'Ekonomi'], ['EKS', 'Eksekutif'], ['SUP', 'Super Eks.'], ['SLP', 'Sleeper']];
const WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export default function RoutesPrices() {
  const { origin } = useAdmin();
  const toast = useToast();
  const [tab, setTab] = useState('tiket');
  const routes = useLoad(() => api(`/admin/routes${qs({ origin })}`, { admin: true }), [origin]);
  const seasons = useLoad(() => api('/admin/seasons', { admin: true }), []);
  const rates = useLoad(() => api('/admin/parcel-rates', { admin: true }), []);
  const [modal, setModal] = useState(null);
  const done = (msg, which) => {
    setModal(null);
    toast(msg);
    which.forEach((w) => w.reload());
  };

  return (
    <>
      <Topbar crumb="Rute & Harga" title="Rute & harga" showOrigin search="Cari kode booking atau nama" />
      <div className="admin-body">
        <div className="row-between wrap">
          <div className="tabs grow" role="tablist">
            {[['tiket', 'Tiket penumpang'], ['paket', 'Tarif paket'], ['musiman', 'Harga musiman']].map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)}>{label}</button>
            ))}
          </div>
          <div className="row">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setModal({ type: 'history' })}>Riwayat perubahan</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal({ type: 'route' })}>+ Tambah rute</button>
          </div>
        </div>
        <div className="note" style={{ marginTop: 16 }}>
          <span className="note-icon">i</span>
          <span>Perubahan harga hanya berlaku untuk pemesanan baru. Tiket yang sudah dibayar tidak ikut berubah.</span>
        </div>

        {tab === 'tiket' && (
          <>
            {routes.error && <ErrorBox error={routes.error} onRetry={routes.reload} />}
            {!routes.data && !routes.error && <Spinner />}
            {routes.data && (
              <div className="table-wrap" style={{ marginTop: 16 }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Rute</th>
                      {CLASSES.map(([, n]) => <th key={n}>{n}</th>)}
                      <th>Per hari</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {routes.data.map((r) => (
                      <tr key={r.id}>
                        <td><span className="strong">{r.name}</span><span className="cell-sub">{num(r.distanceKm)} km · {durationApprox(r.durationMin)}</span></td>
                        {CLASSES.map(([c]) => <td key={c} className="num">{r.prices[c] ? num(r.prices[c]) : <span className="muted">—</span>}</td>)}
                        <td className="num">{r.perDay}×</td>
                        <td><Badge status={r.status} /></td>
                        <td><button type="button" className="btn btn-link" onClick={() => setModal({ type: 'route', route: r })}>Ubah</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {(tab === 'tiket' || tab === 'musiman' || tab === 'paket') && (
          <div className={tab === 'tiket' ? 'price-side' : ''} style={{ marginTop: 16 }}>
            {(tab === 'tiket' || tab === 'musiman') && (
              <section className="card pad-s">
                <div className="row-between">
                  <h2 className="h-xs">Harga musiman</h2>
                  <button type="button" className="btn btn-link body-s" onClick={() => setModal({ type: 'season' })}>+ Atur periode</button>
                </div>
                {seasons.data?.map((s) => (
                  <button key={s.id} type="button" className="season" onClick={() => setModal({ type: 'season', season: s })}>
                    <div>
                      <div className="strong">{s.name}</div>
                      <div className="mono body-s muted">
                        {s.weekday !== null ? `Setiap ${WEEKDAYS[s.weekday]}` : `${dateShort(s.start_date)} – ${dateShort(s.end_date)}`}
                        {' · '}
                        {s.class_code ? `kelas ${CLASSES.find((c) => c[0] === s.class_code)?.[1]}` : 'semua kelas'}
                      </div>
                    </div>
                    <div className="row">
                      <span className={`num h-xs ${s.percent > 0 ? 'red' : 'text-green'}`}>{s.percent > 0 ? '+' : '−'}{Math.abs(s.percent)}%</span>
                      <Badge status={s.active ? 'aktif' : 'baru'}>{s.active ? 'Aktif' : 'Draf'}</Badge>
                    </div>
                  </button>
                ))}
              </section>
            )}
            {(tab === 'tiket' || tab === 'paket') && (
              <section className="card pad-s">
                <div className="row-between">
                  <h2 className="h-xs">Tarif paket · semua rute</h2>
                  <button type="button" className="btn btn-link body-s" onClick={() => setModal({ type: 'rates' })}>Ubah tarif</button>
                </div>
                <table className="table" style={{ marginTop: 8 }}>
                  <thead><tr><th>Berat</th><th style={{ textAlign: 'right' }}>Reguler</th><th style={{ textAlign: 'right' }}>Ekspres</th></tr></thead>
                  <tbody>
                    {rates.data?.map((r, i, arr) => (
                      <tr key={r.maxKg}>
                        <td>{i === 0 ? `Sampai ${r.maxKg} kg` : `${arr[i - 1].maxKg} – ${r.maxKg} kg`}</td>
                        <td className="num" style={{ textAlign: 'right' }}>{rupiah(r.reguler)}</td>
                        <td className="num" style={{ textAlign: 'right' }}>{rupiah(r.ekspres)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="body-s muted" style={{ marginTop: 8 }}>Ekspres diantar sampai alamat penerima. Paket di atas batas berat terakhir dihitung Rp 4.000 per kg tambahan.</p>
              </section>
            )}
          </div>
        )}
      </div>

      {modal?.type === 'route' && <RouteModal route={modal.route} onClose={() => setModal(null)} onSaved={(m) => done(m, [routes])} />}
      {modal?.type === 'season' && <SeasonModal season={modal.season} onClose={() => setModal(null)} onSaved={(m) => done(m, [seasons])} />}
      {modal?.type === 'rates' && rates.data && <RatesModal rates={rates.data} onClose={() => setModal(null)} onSaved={(m) => done(m, [rates])} />}
      {modal?.type === 'history' && <HistoryModal origin={origin} onClose={() => setModal(null)} />}
    </>
  );
}

function RouteModal({ route, onClose, onSaved }) {
  const cities = useLoad(() => api('/admin/cities', { admin: true }), []);
  const [f, setF] = useState(() => ({
    origin: route?.origin || 'PKU',
    destination: route?.destination || '',
    distanceKm: route?.distanceKm || '',
    durationMin: route?.durationMin || '',
    status: route?.status || 'ditinjau',
    prices: Object.fromEntries(CLASSES.map(([c]) => [c, route?.prices[c] ? String(route.prices[c]) : ''])),
  }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));

  async function save() {
    setBusy(true);
    setError(null);
    const prices = Object.fromEntries(Object.entries(f.prices).map(([k, v]) => [k, v ? Number(v) : null]));
    try {
      if (route) {
        await api(`/admin/routes/${route.id}`, { method: 'PATCH', admin: true, body: { status: f.status, distanceKm: Number(f.distanceKm), durationMin: Number(f.durationMin), prices } });
        onSaved(`${route.name} diperbarui.`);
      } else {
        await api('/admin/routes', { method: 'POST', admin: true, body: { origin: f.origin, destination: f.destination, distanceKm: Number(f.distanceKm), durationMin: Number(f.durationMin), prices } });
        onSaved('Rute baru ditambahkan dengan status Ditinjau.');
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      eyebrow={route ? 'Ubah rute' : 'Rute baru'}
      title={route ? route.name : 'Tambah rute'}
      onClose={onClose}
      width={520}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? <span className="spinner" /> : 'Simpan'}</button>
        </>
      }
    >
      <div className="grid-2">
        {!route && (
          <>
            <Field label="Asal" htmlFor="r-o">
              <select id="r-o" className="select" value={f.origin} onChange={(e) => set({ origin: e.target.value })}>
                {cities.data?.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Tujuan" htmlFor="r-d">
              <select id="r-d" className="select" value={f.destination} onChange={(e) => set({ destination: e.target.value })}>
                <option value="">Pilih kota</option>
                {cities.data?.filter((c) => c.code !== f.origin).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label="Jarak (km)" htmlFor="r-km"><input id="r-km" className="input num" inputMode="numeric" value={f.distanceKm} onChange={(e) => set({ distanceKm: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Durasi (menit)" htmlFor="r-min" hint={f.durationMin ? durationApprox(Number(f.durationMin)) : ''}>
          <input id="r-min" className="input num" inputMode="numeric" value={f.durationMin} onChange={(e) => set({ durationMin: e.target.value.replace(/\D/g, '') })} />
        </Field>
        {CLASSES.map(([c, n]) => (
          <Field key={c} label={`Harga ${n}`} htmlFor={`r-${c}`} hint="Kosongkan bila kelas tidak tersedia">
            <input id={`r-${c}`} className="input num" inputMode="numeric" value={f.prices[c]} onChange={(e) => set({ prices: { ...f.prices, [c]: e.target.value.replace(/\D/g, '') } })} />
          </Field>
        ))}
        {route && (
          <Field label="Status" htmlFor="r-s">
            <select id="r-s" className="select" value={f.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="aktif">Aktif · dijual</option>
              <option value="ditinjau">Ditinjau · tetap dijual</option>
              <option value="nonaktif">Nonaktif · tidak dijual</option>
            </select>
          </Field>
        )}
      </div>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}

function SeasonModal({ season, onClose, onSaved }) {
  const [f, setF] = useState(() => ({
    name: season?.name || '',
    mode: season && season.weekday !== null ? 'weekly' : 'range',
    startDate: season?.start_date || '',
    endDate: season?.end_date || '',
    weekday: season?.weekday ?? 2,
    classCode: season?.class_code || '',
    percent: season ? String(season.percent) : '',
    active: season ? Boolean(season.active) : true,
  }));
  const [error, setError] = useState(null);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));

  async function save() {
    setError(null);
    const body = {
      name: f.name,
      percent: Number(f.percent),
      classCode: f.classCode || null,
      active: f.active,
      startDate: f.mode === 'range' ? f.startDate : null,
      endDate: f.mode === 'range' ? f.endDate : null,
      weekday: f.mode === 'weekly' ? Number(f.weekday) : null,
    };
    try {
      if (season) await api(`/admin/seasons/${season.id}`, { method: 'PUT', admin: true, body });
      else await api('/admin/seasons', { method: 'POST', admin: true, body });
      onSaved('Harga musiman disimpan.');
    } catch (err) {
      setError(err);
    }
  }
  async function remove() {
    try {
      await api(`/admin/seasons/${season.id}`, { method: 'DELETE', admin: true });
      onSaved('Periode dihapus.');
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Modal
      eyebrow="Harga musiman"
      title={season ? season.name : 'Atur periode'}
      onClose={onClose}
      width={480}
      footer={
        <>
          {season && <button type="button" className="btn btn-ghost" style={{ marginRight: 'auto', color: 'var(--red-ink)' }} onClick={remove}>Hapus</button>}
          <button type="button" className="btn btn-outline" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={save}>Simpan</button>
        </>
      }
    >
      <div className="stack">
        <Field label="Nama periode" htmlFor="s-n"><input id="s-n" className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <div className="segmented" style={{ alignSelf: 'flex-start' }}>
          <button type="button" className={f.mode === 'range' ? 'is-active' : ''} onClick={() => set({ mode: 'range' })}>Rentang tanggal</button>
          <button type="button" className={f.mode === 'weekly' ? 'is-active' : ''} onClick={() => set({ mode: 'weekly' })}>Setiap minggu</button>
        </div>
        {f.mode === 'range' ? (
          <div className="grid-2">
            <Field label="Mulai" htmlFor="s-a"><input id="s-a" type="date" className="input" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} /></Field>
            <Field label="Selesai" htmlFor="s-b"><input id="s-b" type="date" className="input" value={f.endDate} onChange={(e) => set({ endDate: e.target.value })} /></Field>
          </div>
        ) : (
          <Field label="Hari" htmlFor="s-w">
            <select id="s-w" className="select" value={f.weekday} onChange={(e) => set({ weekday: e.target.value })}>
              {WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}
            </select>
          </Field>
        )}
        <div className="grid-2">
          <Field label="Kelas" htmlFor="s-c">
            <select id="s-c" className="select" value={f.classCode} onChange={(e) => set({ classCode: e.target.value })}>
              <option value="">Semua kelas</option>
              {CLASSES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
          </Field>
          <Field label="Perubahan harga (%)" htmlFor="s-p" hint="Contoh 20 untuk naik, -10 untuk diskon">
            <input id="s-p" className="input num" value={f.percent} onChange={(e) => set({ percent: e.target.value.replace(/[^\d-]/g, '') })} />
          </Field>
        </div>
        <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /> Aktifkan sekarang</label>
      </div>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}

function RatesModal({ rates, onClose, onSaved }) {
  const [rows, setRows] = useState(rates.map((r) => ({ maxKg: String(r.maxKg), reguler: String(r.reguler), ekspres: String(r.ekspres) })));
  const [error, setError] = useState(null);
  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  async function save() {
    setError(null);
    try {
      await api('/admin/parcel-rates', { method: 'PUT', admin: true, body: rows.map((r) => ({ maxKg: Number(r.maxKg), reguler: Number(r.reguler), ekspres: Number(r.ekspres) })) });
      onSaved('Tarif paket diperbarui.');
    } catch (err) {
      setError(err);
    }
  }
  return (
    <Modal
      eyebrow="Tarif paket"
      title="Ubah tarif"
      onClose={onClose}
      width={520}
      footer={
        <>
          <button type="button" className="btn btn-outline" style={{ marginRight: 'auto' }} onClick={() => setRows([...rows, { maxKg: '', reguler: '', ekspres: '' }])}>+ Baris</button>
          <button type="button" className="btn btn-outline" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={save}>Simpan</button>
        </>
      }
    >
      <table className="table">
        <thead><tr><th>Sampai (kg)</th><th>Reguler</th><th>Ekspres</th><th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {['maxKg', 'reguler', 'ekspres'].map((k) => (
                <td key={k}><input className="input num" style={{ height: 36 }} inputMode="numeric" value={r[k]} onChange={(e) => setRow(i, { [k]: e.target.value.replace(/\D/g, '') })} aria-label={k} /></td>
              ))}
              <td><button type="button" className="icon-btn" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Hapus baris">✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}

function HistoryModal({ origin, onClose }) {
  const { data, error } = useLoad(() => api(`/admin/price-history${qs({ origin })}`, { admin: true }), [origin]);
  return (
    <Modal eyebrow="Rute & harga" title="Riwayat perubahan harga" onClose={onClose} width={620}>
      {error && <ErrorBox error={error} />}
      {!data && !error && <Spinner />}
      {data?.length === 0 && <p className="muted">Belum ada perubahan harga.</p>}
      {data?.length > 0 && (
        <table className="table">
          <thead><tr><th>Waktu</th><th>Rute · kelas</th><th>Harga</th><th>Oleh</th></tr></thead>
          <tbody>
            {data.map((h) => (
              <tr key={h.id}>
                <td className="num body-s">{dateTime(h.at)}</td>
                <td>{h.route}<span className="cell-sub">{h.classCode}</span></td>
                <td className="num body-s">{h.oldPrice ? num(h.oldPrice) : '—'} → {h.newPrice ? num(h.newPrice) : 'dihapus'}</td>
                <td className="body-s">{h.by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
