import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs, downloadCsv } from '../lib/api.js';
import { rupiah, rupiahShort, dateShort, monthYear, todayWIB, waLink } from '../lib/format.js';
import { Badge, useLoad, Spinner, ErrorBox, Pagination, useToast } from '../components/ui.jsx';
import { Topbar, StatCard, useAdmin } from './AdminLayout.jsx';

export default function Customers() {
  const { me } = useAdmin();
  const toast = useToast();
  const [segment, setSegment] = useState('');
  const [city, setCity] = useState('');
  const [sort, setSort] = useState('terakhir');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const filters = { segment, city, sort, q, page };
  const { data, error, reload } = useLoad(() => api(`/admin/customers${qs(filters)}`, { admin: true }), [segment, city, sort, q, page]);

  useEffect(() => setPage(1), [segment, city, sort, q]);
  useEffect(() => {
    if (data?.rows?.length && (!selected || !data.rows.some((r) => r.id === selected))) setSelected(data.rows[0].id);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  async function exportCsv() {
    try {
      await downloadCsv(`/admin/customers/export.csv${qs({ segment, city, q })}`, `pelanggan-${todayWIB()}.csv`);
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <>
      <Topbar title="Pelanggan" search="Cari nama, nomor WA, atau email" onSearch={setQ} showOrigin={false} />
      <div className="admin-body">
        {error && <ErrorBox error={error} onRetry={reload} />}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="stats">
              <StatCard label="Total pelanggan" value={data.summary.total.toLocaleString('id-ID')} sub={`+${data.summary.newThisWeek} minggu ini`} tone="green" />
              <StatCard label="Aktif 30 hari" value={data.summary.active30.toLocaleString('id-ID')} sub={`${data.summary.active30Pct}% dari total`} />
              <StatCard label="Pelanggan rutin" value={data.summary.rutin.toLocaleString('id-ID')} sub="≥ 5 perjalanan" />
              <StatCard label="Rata-rata perjalanan" value={data.summary.avgTrips.toLocaleString('id-ID')} sub="per pelanggan" />
            </div>
            <div className="row-between wrap" style={{ margin: '18px 0 14px' }}>
              <div className="row wrap">
                <label className="filter-pill">
                  <span>Segmen:</span>
                  <select value={segment} onChange={(e) => setSegment(e.target.value)}>
                    <option value="">Semua</option>
                    <option value="rutin">Rutin (≥ 5 trip)</option>
                    <option value="aktif">Aktif 30 hari</option>
                    <option value="baru">Baru (≤ 1 trip)</option>
                    <option value="pasif">Tidak aktif 90 hari</option>
                  </select>
                </label>
                <label className="filter-pill">
                  <span>Kota:</span>
                  <select value={city} onChange={(e) => setCity(e.target.value)}>
                    <option value="">Semua</option>
                    {me.origins.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
                  </select>
                </label>
                <label className="filter-pill">
                  <span>Urutkan:</span>
                  <select value={sort} onChange={(e) => setSort(e.target.value)}>
                    <option value="terakhir">Terakhir naik</option>
                    <option value="trip">Trip terbanyak</option>
                    <option value="transaksi">Transaksi terbesar</option>
                    <option value="nama">Nama</option>
                  </select>
                </label>
                {q && (
                  <span className="filter-pill">
                    Cari: <strong>{q}</strong>
                    <button type="button" onClick={() => setQ('')} aria-label="Hapus pencarian">✕</button>
                  </span>
                )}
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={exportCsv}>Ekspor data</button>
            </div>
            <div className="master-detail">
              <div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Pelanggan</th>
                        <th>Trip</th>
                        <th>Rute favorit</th>
                        <th>Total transaksi</th>
                        <th>Terakhir naik</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.length === 0 && <tr><td colSpan={5} className="empty">Tidak ada pelanggan yang cocok.</td></tr>}
                      {data.rows.map((c) => (
                        <tr key={c.id} className={`is-clickable${selected === c.id ? ' is-selected' : ''}`} onClick={() => setSelected(c.id)}>
                          <td><span className="strong">{c.name}</span><span className="cell-sub num">{c.phone}</span></td>
                          <td className="num">{c.trips}</td>
                          <td className="num">{c.favoriteRoute || '—'}</td>
                          <td className="num nowrap">{rupiah(c.spent)}</td>
                          <td className="num nowrap">{c.lastTrip ? dateShort(c.lastTrip) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} label="pelanggan" />
              </div>
              {selected && <CustomerDetail id={selected} />}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function CustomerDetail({ id }) {
  const { data: c, error } = useLoad(() => api(`/admin/customers/${id}`, { admin: true }), [id]);
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const toast = useToast();
  useEffect(() => {
    setNote(c?.note || '');
    setEditing(false);
  }, [c]);

  async function saveNote() {
    try {
      await api(`/admin/customers/${id}`, { method: 'PATCH', admin: true, body: { note } });
      toast('Catatan disimpan.');
      setEditing(false);
    } catch (err) {
      toast(err.message);
    }
  }

  if (error) return <aside className="card pad-s"><ErrorBox error={error} /></aside>;
  if (!c) return <aside className="card pad-s"><Spinner /></aside>;
  const initials = c.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <aside className="card-strong detail">
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div className="row">
          <span className="admin-avatar" style={{ width: 40, height: 40 }}>{initials}</span>
          <div>
            <div className="h-xs">{c.name}</div>
            <div className="body-s muted">Pelanggan sejak {monthYear(c.since)}</div>
          </div>
        </div>
        <Badge status={c.segment} />
      </div>
      <div className="num" style={{ marginTop: 12 }}>{c.phone}</div>
      <div className="body-s muted">{c.email}</div>
      <div className="mini-stats">
        <div><span className="num h-xs">{c.trips}</span><span className="body-s muted">perjalanan</span></div>
        <div><span className="num h-xs">{rupiahShort(c.spent).replace('Rp ', '')}</span><span className="body-s muted">total (Rp)</span></div>
        <div><span className="num h-xs">{c.favoriteSeat || '—'}</span><span className="body-s muted">kursi favorit</span></div>
      </div>
      <div className="mono-caps muted" style={{ marginTop: 16 }}>Riwayat perjalanan</div>
      <ul className="history">
        {c.history.slice(0, 6).map((h) => (
          <li key={h.code} className="row-between">
            <div>
              <div className="strong body-s">{h.route}</div>
              <div className="mono body-s muted">{dateShort(h.departAt)} · {h.className} {h.seats}</div>
            </div>
            <Badge status={h.status} />
          </li>
        ))}
        {!c.history.length && <li className="muted body-s">Belum ada perjalanan.</li>}
      </ul>
      <div className="note" style={{ marginTop: 12, flexDirection: 'column', gap: 6 }}>
        <div className="row-between" style={{ width: '100%' }}>
          <span className="mono-caps muted">Catatan petugas</span>
          {!editing && <button type="button" className="btn btn-link body-s" onClick={() => setEditing(true)}>Ubah</button>}
        </div>
        {editing ? (
          <>
            <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
            <div className="row">
              <button type="button" className="btn btn-dark btn-sm" onClick={saveNote}>Simpan</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditing(false); setNote(c.note || ''); }}>Batal</button>
            </div>
          </>
        ) : (
          <span>{note || <span className="muted">Belum ada catatan.</span>}</span>
        )}
      </div>
      <div className="stack" style={{ gap: 8, marginTop: 14 }}>
        <a className="btn btn-dark btn-block" href={waLink(c.phone, `Halo ${c.name}, `)} target="_blank" rel="noreferrer">Kirim pesan WhatsApp</a>
        <Link className="btn btn-outline btn-block" to={`/admin/pemesanan?q=${encodeURIComponent(c.phone)}&origin=ALL`}>Lihat semua pesanan</Link>
      </div>
    </aside>
  );
}
