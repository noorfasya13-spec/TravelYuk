import { useEffect, useState } from 'react';
import { api, qs } from '../lib/api.js';
import { rupiah, time, dayTime, dateTime, waLink, STATUS_LABEL } from '../lib/format.js';
import { Badge, useLoad, Spinner, ErrorBox, Modal, Field, Pagination, useToast } from '../components/ui.jsx';
import { Topbar, StatCard, useAdmin } from './AdminLayout.jsx';

const TABS = [
  ['', 'Semua', 'all'],
  ['diterima_agen', 'Diterima agen', 'diterima_agen'],
  ['dalam_perjalanan', 'Dalam perjalanan', 'dalam_perjalanan'],
  ['siap_diambil', 'Siap diambil', 'siap_diambil'],
  ['selesai', 'Selesai', 'selesai'],
];
const NEXT = { diterima_agen: 'dalam_perjalanan', dalam_perjalanan: 'siap_diambil', terlambat: 'siap_diambil', siap_diambil: 'selesai' };
const NEXT_LABEL = { dalam_perjalanan: 'Muat ke bus', siap_diambil: 'Tandai tiba di agen', selesai: 'Sudah diambil penerima' };

export default function Parcels() {
  const { origin } = useAdmin();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const { data, error, reload } = useLoad(() => api(`/admin/parcels${qs({ origin, status, q, page })}`, { admin: true }), [origin, status, q, page]);
  useEffect(() => setPage(1), [origin, status, q]);

  const late = data?.late?.[0];
  const counts = data ? { ...data.counts, dalam_perjalanan: data.counts.dalam_perjalanan + data.counts.terlambat } : null;

  return (
    <>
      <Topbar title="Pengiriman paket" crumb="Pengiriman paket" search="Cari resi, pengirim, atau penerima" onSearch={setQ} />
      <div className="admin-body">
        {error && <ErrorBox error={error} onRetry={reload} />}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="stats">
              <StatCard label="Paket hari ini" value={data.stats.today} sub={`${data.stats.todayChange >= 0 ? '+' : ''}${data.stats.todayChange} dari kemarin`} tone={data.stats.todayChange >= 0 ? 'green' : 'red'} />
              <StatCard label="Dalam perjalanan" value={data.stats.inTransit} sub={`Di ${data.stats.busesInTransit} bus berbeda`} />
              <StatCard label="Siap diambil" value={data.stats.ready} sub={`Di ${data.stats.readyCities} agen tujuan`} />
              <StatCard label="Terlambat" value={data.stats.late} sub={late ? `Resi ${late.resi} · cek sopir` : 'Tidak ada'} tone={data.stats.late ? 'red' : 'green'} />
            </div>

            {late && (
              <div className="note row-between" style={{ marginTop: 16, alignItems: 'center' }}>
                <span>
                  <span className="note-icon">! </span>
                  {late.resi} seharusnya tiba di {late.receiver.city} pukul {time(late.arriveAt)}
                  {late.bus ? `. Hubungi sopir ${late.bus}${late.driver ? ` (${late.driver})` : ''}` : ''} lalu kabari penerima.
                </span>
                <a className="btn btn-dark btn-sm" href={waLink(late.receiver.phone, `Halo ${late.receiver.name}, paket Travel Yuk resi ${late.resi} sedikit terlambat. Kami kabari lagi begitu tiba di agen ${late.receiver.city}. Mohon maaf atas ketidaknyamanannya.`)} target="_blank" rel="noreferrer">
                  Kabari penerima
                </a>
              </div>
            )}

            <div className="row-between wrap" style={{ marginTop: 20 }}>
              <div className="tabs grow" role="tablist">
                {TABS.map(([k, label, ck]) => (
                  <button key={k} type="button" role="tab" aria-selected={status === k} className={`tab${status === k ? ' is-active' : ''}`} onClick={() => setStatus(k)}>
                    {label} <span className="tab-count">{counts[ck] || 0}</span>
                  </button>
                ))}
              </div>
              <div className="row no-print">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}>Cetak manifest</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal({ type: 'new' })}>+ Terima paket</button>
              </div>
            </div>
            {q && (
              <p className="body-s" style={{ marginTop: 10 }}>
                Hasil cari "<strong>{q}</strong>" · <button type="button" className="btn btn-link" onClick={() => setQ('')}>hapus</button>
              </p>
            )}

            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Resi</th>
                    <th>Pengirim → penerima</th>
                    <th>Rute</th>
                    <th>Berat · layanan</th>
                    <th>Bus</th>
                    <th>Tarif</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.length === 0 && <tr><td colSpan={7} className="empty">Tidak ada paket.</td></tr>}
                  {data.rows.map((p) => (
                    <tr key={p.resi} className="is-clickable" onClick={() => setModal({ type: 'detail', parcel: p })}>
                      <td className="num">{p.resi}</td>
                      <td><span className="strong">{p.sender.name}</span><span className="cell-sub">→ {p.receiver.name} · {p.receiver.city}</span></td>
                      <td className="num">{p.route}</td>
                      <td>{String(p.weightKg).replace('.', ',')} kg · {p.service === 'ekspres' ? 'Ekspres' : 'Reguler'}</td>
                      <td className="num">{p.bus ? <>{p.bus}<span className="cell-sub">{p.departAt ? dayTime(p.departAt) : ''}</span></> : '—'}</td>
                      <td className="num nowrap">{rupiah(p.fee)}</td>
                      <td>
                        <Badge status={p.status}>
                          {p.status === 'selesai' && p.pickedUpAt ? `Diambil ${time(p.pickedUpAt)}` : undefined}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} label="paket" />
          </>
        )}
      </div>
      {modal?.type === 'new' && <NewParcelModal origin={origin} onClose={() => setModal(null)} onSaved={(r) => { setModal(null); toast(`Paket ${r.resi} diterima · ${rupiah(r.fee)}`); reload(); }} />}
      {modal?.type === 'detail' && <ParcelModal p={modal.parcel} onClose={() => setModal(null)} onSaved={(p) => { setModal(null); toast(`${p.resi}: ${STATUS_LABEL[p.status]}`); reload(); }} />}
    </>
  );
}

function NewParcelModal({ origin, onClose, onSaved }) {
  const options = useLoad(() => api('/admin/options', { admin: true }), []);
  const routes = (options.data?.routes || []).filter((r) => r.status !== 'nonaktif' && (origin === 'ALL' || !origin || r.origin === origin));
  const [f, setF] = useState({ routeId: '', senderName: '', senderPhone: '', receiverName: '', receiverPhone: '', weightKg: '', service: 'reguler', description: '', scheduleId: '' });
  const [trips, setTrips] = useState([]);
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const route = routes.find((r) => r.id === Number(f.routeId));

  useEffect(() => {
    if (!f.routeId && routes.length) set({ routeId: routes[0].id });
  }, [routes.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!f.routeId) return;
    api(`/admin/parcels/trips?routeId=${f.routeId}`, { admin: true }).then((t) => {
      setTrips(t);
      set({ scheduleId: t[0]?.id || '' });
    });
  }, [f.routeId]);
  useEffect(() => {
    const kg = Number(String(f.weightKg).replace(',', '.'));
    if (!route || !(kg > 0)) return setQuote(null);
    api(`/parcels/quote${qs({ from: route.origin, to: route.destination, weight: kg })}`).then(setQuote).catch(() => setQuote(null));
  }, [f.weightKg, f.routeId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api('/admin/parcels', { method: 'POST', admin: true, body: { ...f, weightKg: Number(String(f.weightKg).replace(',', '.')) } }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      eyebrow="Paket baru"
      title="Terima paket di loket"
      onClose={onClose}
      width={540}
      footer={
        <>
          <span className="grow num strong">{quote ? `Tarif ${rupiah(quote[f.service])}` : ''}</span>
          <button type="button" className="btn btn-outline" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? <span className="spinner" /> : 'Terima & cetak resi'}</button>
        </>
      }
    >
      <div className="grid-2">
        <Field label="Nama pengirim" htmlFor="p-sn"><input id="p-sn" className="input" value={f.senderName} onChange={(e) => set({ senderName: e.target.value })} /></Field>
        <Field label="WA pengirim" htmlFor="p-sp"><input id="p-sp" className="input" type="tel" value={f.senderPhone} onChange={(e) => set({ senderPhone: e.target.value })} /></Field>
        <Field label="Nama penerima" htmlFor="p-rn"><input id="p-rn" className="input" value={f.receiverName} onChange={(e) => set({ receiverName: e.target.value })} /></Field>
        <Field label="WA penerima" htmlFor="p-rp"><input id="p-rp" className="input" type="tel" value={f.receiverPhone} onChange={(e) => set({ receiverPhone: e.target.value })} /></Field>
        <Field label="Rute" htmlFor="p-route">
          <select id="p-route" className="select" value={f.routeId} onChange={(e) => set({ routeId: Number(e.target.value) })}>
            {routes.map((r) => <option key={r.id} value={r.id}>{r.origin_name} → {r.destination_name}</option>)}
          </select>
        </Field>
        <Field label="Berat (kg)" htmlFor="p-kg"><input id="p-kg" className="input num" inputMode="decimal" value={f.weightKg} onChange={(e) => set({ weightKg: e.target.value })} /></Field>
        <Field label="Layanan" htmlFor="p-svc">
          <select id="p-svc" className="select" value={f.service} onChange={(e) => set({ service: e.target.value })}>
            <option value="reguler">Reguler · ambil di agen</option>
            <option value="ekspres">Ekspres · diantar</option>
          </select>
        </Field>
        <Field label="Ikut bus" htmlFor="p-bus">
          <select id="p-bus" className="select" value={f.scheduleId} onChange={(e) => set({ scheduleId: e.target.value })}>
            <option value="">Tentukan nanti</option>
            {trips.map((t) => <option key={t.id} value={t.id}>{dayTime(t.departAt)} · {t.bus || 'armada belum ada'}</option>)}
          </select>
        </Field>
      </div>
      <div style={{ marginTop: 14 }}>
        <Field label="Isi paket (opsional)" htmlFor="p-desc"><input id="p-desc" className="input" value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
      </div>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}

function ParcelModal({ p, onClose, onSaved }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const next = NEXT[p.status];
  async function advance() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api(`/admin/parcels/${p.resi}`, { method: 'PATCH', admin: true, body: { status: next } }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      eyebrow={`${p.route} · ${String(p.weightKg).replace('.', ',')} kg ${p.service}`}
      title={p.resi}
      onClose={onClose}
      width={460}
      footer={
        <>
          <a className="btn btn-outline" href={waLink(p.receiver.phone, `Halo ${p.receiver.name}, paket Travel Yuk resi ${p.resi} dari ${p.sender.name}: status ${STATUS_LABEL[p.status]}. Lacak di ${window.location.origin}/lacak-paket?resi=${p.resi}`)} target="_blank" rel="noreferrer">
            WA penerima
          </a>
          {next && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={advance}>
              {busy ? <span className="spinner" /> : NEXT_LABEL[next]}
            </button>
          )}
        </>
      }
    >
      <div className="row" style={{ marginBottom: 12 }}><Badge status={p.status} /></div>
      <dl className="kv">
        <dt>Pengirim</dt><dd>{p.sender.name} · <span className="num">{p.sender.phone}</span></dd>
        <dt>Penerima</dt><dd>{p.receiver.name} · <span className="num">{p.receiver.phone}</span></dd>
        <dt>Isi</dt><dd>{p.description || '—'}</dd>
        <dt>Bus</dt><dd className="num">{p.bus ? `${p.bus} · ${dayTime(p.departAt)}` : 'Belum ditentukan'}</dd>
        <dt>Diterima</dt><dd className="num">{dateTime(p.createdAt)}</dd>
        {p.pickedUpAt && (<><dt>Diambil</dt><dd className="num">{dateTime(p.pickedUpAt)}</dd></>)}
        <dt>Tarif</dt><dd className="num">{rupiah(p.fee)}</dd>
      </dl>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}
