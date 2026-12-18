import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs, downloadCsv } from '../lib/api.js';
import { rupiah, dayTime, dateTime, todayWIB, waLink } from '../lib/format.js';
import { Badge, useLoad, Spinner, ErrorBox, Pagination, useToast, Modal } from '../components/ui.jsx';
import { Topbar, useAdmin } from './AdminLayout.jsx';

const TABS = [
  ['', 'Semua', 'all'],
  ['menunggu_bayar', 'Menunggu bayar', 'menunggu_bayar'],
  ['lunas', 'Lunas', 'lunas'],
  ['dibatalkan', 'Dibatalkan', 'dibatalkan'],
];

export default function Bookings() {
  const { origin: ctxOrigin } = useAdmin();
  const [params, setParams] = useSearchParams();
  const origin = params.get('origin') || ctxOrigin;
  const toast = useToast();
  const status = params.get('status') || '';
  const date = params.get('date') || '';
  const route = params.get('route') || '';
  const q = params.get('q') || '';
  const page = Number(params.get('page') || 1);
  const [selected, setSelected] = useState(null);
  const filters = { origin, status, date, route, q, page };
  const { data, error, reload } = useLoad(() => api(`/admin/bookings${qs(filters)}`, { admin: true }), [origin, status, date, route, q, page]);
  const options = useLoad(() => api('/admin/options', { admin: true }), []);

  const set = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };

  useEffect(() => {
    if (data?.rows?.length && (!selected || !data.rows.some((r) => r.code === selected))) setSelected(data.rows[0].code);
    if (data && !data.rows.length) setSelected(null);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const routes = (options.data?.routes || []).filter((r) => origin === 'ALL' || !origin || r.origin === origin);

  async function exportCsv() {
    try {
      await downloadCsv(`/admin/bookings/export.csv${qs({ origin, status, date, route, q })}`, `pemesanan-${todayWIB()}.csv`);
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <>
      <Topbar title="Pemesanan" onSearch={(v) => set({ q: v })} />
      <div className="admin-body">
        <div className="tabs" role="tablist">
          {TABS.map(([k, label, countKey]) => (
            <button key={k} type="button" role="tab" aria-selected={status === k} className={`tab${status === k ? ' is-active' : ''}`} onClick={() => set({ status: k })}>
              {label}
              {data && <span className="tab-count">{(data.counts[countKey] || 0).toLocaleString('id-ID')}</span>}
            </button>
          ))}
        </div>

        <div className="row-between wrap" style={{ margin: '16px 0' }}>
          <div className="row wrap">
            <label className="filter-pill">
              <span>Tanggal:</span>
              <input type="date" value={date} onChange={(e) => set({ date: e.target.value })} />
              {date && <button type="button" onClick={() => set({ date: '' })} aria-label="Hapus filter tanggal">✕</button>}
            </label>
            <label className="filter-pill">
              <span>Rute:</span>
              <select value={route} onChange={(e) => set({ route: e.target.value })}>
                <option value="">Semua</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>{r.origin_name} → {r.destination_name}</option>
                ))}
              </select>
            </label>
            {q && (
              <span className="filter-pill">
                Cari: <strong>{q}</strong>
                <button type="button" onClick={() => set({ q: '' })} aria-label="Hapus pencarian">✕</button>
              </span>
            )}
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={exportCsv}>Ekspor CSV</button>
        </div>

        {error && <ErrorBox error={error} onRetry={reload} />}
        {!data && !error && <Spinner />}
        {data && (
          <div className="master-detail">
            <div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Kode</th>
                      <th>Penumpang</th>
                      <th>Rute &amp; jadwal</th>
                      <th>Total</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.length === 0 && (
                      <tr><td colSpan={5} className="empty">Tidak ada pemesanan yang cocok.</td></tr>
                    )}
                    {data.rows.map((b) => (
                      <tr key={b.code} className={`is-clickable${selected === b.code ? ' is-selected' : ''}`} onClick={() => setSelected(b.code)}>
                        <td className="num">{b.code}</td>
                        <td><span className="strong">{b.name}</span><span className="cell-sub num">{b.phone}</span></td>
                        <td><span className="num">{b.route}</span><span className="cell-sub num">{dayTime(b.departAt)}</span></td>
                        <td className="num nowrap">{rupiah(b.total)}</td>
                        <td>
                          <Badge status={b.status} />
                          {b.checkedIn && <span className="cell-sub">Sudah check-in</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: String(p) })} label="pemesanan" />
            </div>
            {selected && <BookingDetail code={selected} onChanged={reload} />}
          </div>
        )}
      </div>
    </>
  );
}

function BookingDetail({ code, onChanged }) {
  const { data: b, error, setData } = useLoad(() => api(`/admin/bookings/${code}`, { admin: true }), [code]);
  const [busy, setBusy] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [actionError, setActionError] = useState(null);
  const toast = useToast();

  async function act(path, msg) {
    setBusy(path);
    setActionError(null);
    try {
      setData(await api(`/admin/bookings/${code}/${path}`, { method: 'POST', admin: true }));
      toast(msg);
      onChanged();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
      setConfirmCancel(false);
    }
  }

  if (error) return <aside className="card pad-s"><ErrorBox error={error} /></aside>;
  if (!b) return <aside className="card pad-s"><Spinner /></aside>;

  const lead = b.passengers[0];
  const ticketUrl = `${window.location.origin}${b.ticketLink.replace('/pesanan/', '/tiket/')}`;

  return (
    <aside className="card-strong detail">
      <div className="row-between">
        <div>
          <div className="mono-caps muted">Detail pemesanan</div>
          <div className="num h-s" style={{ marginTop: 4 }}>{b.code}</div>
        </div>
        <Badge status={b.status} />
      </div>
      <DetailBlock title="Penumpang">
        {b.passengers.map((p) => (
          <dl key={p.seat} className="kv">
            <dt>Nama</dt><dd>{p.title} {p.name}</dd>
            <dt>NIK</dt><dd className="num">{p.nikMasked}</dd>
            <dt>Kursi</dt><dd className="num">{p.seat}</dd>
          </dl>
        ))}
        <dl className="kv" style={{ marginTop: 8 }}>
          <dt>WhatsApp</dt><dd className="num">{b.contact.phone}</dd>
        </dl>
      </DetailBlock>
      <DetailBlock title="Perjalanan">
        <dl className="kv">
          <dt>Rute</dt><dd>{b.trip.origin.name} → {b.trip.destination.name}</dd>
          <dt>Jadwal</dt><dd className="num">{dayTime(b.trip.departAt)}</dd>
          <dt>Kelas · kursi</dt><dd>{b.trip.className} · {b.passengers.map((p) => p.seat).join(', ')}</dd>
          <dt>Armada</dt><dd className="num">{b.trip.bus ? `${b.trip.bus.code} · ${b.trip.bus.plate}` : '—'}</dd>
          {b.checkedInAt && (<><dt>Check-in</dt><dd className="num">{dateTime(b.checkedInAt)}</dd></>)}
        </dl>
      </DetailBlock>
      <DetailBlock title="Pembayaran">
        <dl className="kv">
          <dt>Metode</dt><dd>{b.payment?.label || 'Belum dipilih'}</dd>
          <dt>{b.status === 'dibatalkan' ? 'Dibatalkan' : 'Dibayar'}</dt>
          <dd className="num">{b.status === 'dibatalkan' ? dateTime(b.cancelledAt) : b.paidAt ? dateTime(b.paidAt) : '—'}</dd>
          {b.refundAmount ? (<><dt>Refund</dt><dd className="num">{rupiah(b.refundAmount)}</dd></>) : null}
          <dt>Total</dt><dd className="num">{rupiah(b.price.total)}</dd>
        </dl>
      </DetailBlock>
      <div className="mono-caps muted" style={{ marginTop: 16 }}>Aksi</div>
      <div className="stack" style={{ gap: 8, marginTop: 8 }}>
        {actionError && <div className="alert">{actionError.message}</div>}
        {b.status === 'lunas' && !b.checkedInAt && b.trip.status !== 'tiba' && (
          <button type="button" className="btn btn-dark btn-block" disabled={busy} onClick={() => act('checkin', `${lead.name} sudah check-in.`)}>
            {busy === 'checkin' ? <span className="spinner" /> : 'Check-in penumpang'}
          </button>
        )}
        {b.status === 'menunggu_bayar' && (
          <button type="button" className="btn btn-dark btn-block" disabled={busy} onClick={() => act('confirm-payment', 'Pembayaran dikonfirmasi.')}>
            {busy === 'confirm-payment' ? <span className="spinner" /> : 'Terima pembayaran tunai'}
          </button>
        )}
        {b.status === 'lunas' && (
          <a className="btn btn-outline btn-block" href={waLink(b.contact.phone, `Halo ${lead.name}, ini e-tiket Travel Yuk ${b.code}: ${ticketUrl}`)} target="_blank" rel="noreferrer">
            Kirim ulang e-tiket
          </a>
        )}
        {b.policy.canCancel && (
          <button type="button" className="btn btn-link" style={{ alignSelf: 'flex-start' }} onClick={() => setConfirmCancel(true)}>
            Batalkan &amp; proses refund
          </button>
        )}
      </div>
      {confirmCancel && (
        <Modal
          eyebrow={b.code}
          title="Batalkan pesanan?"
          onClose={() => setConfirmCancel(false)}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setConfirmCancel(false)}>Kembali</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act('cancel', 'Pesanan dibatalkan.')}>Ya, batalkan</button>
            </>
          }
        >
          <p>Kursi {b.passengers.map((p) => p.seat).join(', ')} akan dilepas.</p>
          <p className="body-s muted" style={{ marginTop: 8 }}>
            {b.policy.refundAmount ? `Refund ${rupiah(b.policy.refundAmount)} (85% harga tiket) perlu ditransfer ke pelanggan.` : 'Tidak ada refund (kurang dari 24 jam sebelum berangkat atau belum dibayar).'}
          </p>
        </Modal>
      )}
    </aside>
  );
}

function DetailBlock({ title, children }) {
  return (
    <div className="detail-block">
      <div className="mono-caps muted">{title}</div>
      <div style={{ marginTop: 8 }}>{children}</div>
    </div>
  );
}
