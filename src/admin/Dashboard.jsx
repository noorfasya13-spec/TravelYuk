import { Link, useNavigate } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { rupiah, rupiahShort, time } from '../lib/format.js';
import { Badge, useLoad, Spinner, ErrorBox } from '../components/ui.jsx';
import { Topbar, StatCard, Fill, useAdmin } from './AdminLayout.jsx';

const signed = (n, unit = '') => (n > 0 ? `+${n}${unit}` : `${n}${unit}`);

export default function Dashboard() {
  const { me, origin } = useAdmin();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad(() => api(`/admin/dashboard${qs({ origin })}`, { admin: true }), [origin]);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  const greet = hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 19 ? 'Selamat sore' : 'Selamat malam';
  const firstName = me.name.split(' ')[0];

  return (
    <>
      <Topbar crumb="Ringkasan" title={`${greet}, ${firstName}`} />
      <div className="admin-body">
        {error && <ErrorBox error={error} onRetry={reload} />}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="stats">
              <StatCard
                label="Pendapatan hari ini"
                value={rupiahShort(data.stats.revenue)}
                sub={data.stats.revenueChangePct === null ? 'Belum ada data kemarin' : `${signed(data.stats.revenueChangePct, '%')} dari kemarin`}
                tone={data.stats.revenueChangePct >= 0 ? 'green' : 'red'}
              />
              <StatCard label="Tiket terjual" value={data.stats.tickets.toLocaleString('id-ID')} sub={`${signed(data.stats.ticketsChange)} dari kemarin`} tone={data.stats.ticketsChange >= 0 ? 'green' : 'red'} />
              <StatCard label="Okupansi 7 hari" value={`${data.stats.occupancy}%`} sub={`${signed(data.stats.occupancyChange)} poin dari minggu lalu`} tone={data.stats.occupancyChange >= 0 ? 'green' : 'red'} />
              <StatCard label="Paket masuk" value={data.stats.parcels} sub={data.stats.parcelsWaiting ? `${data.stats.parcelsWaiting} belum dimuat ke bus` : 'Semua sudah dimuat'} tone={data.stats.parcelsWaiting ? 'red' : 'green'} />
            </div>

            <div className="dash-grid">
              <section className="card">
                <div className="row-between pad-s">
                  <h2 className="h-xs">Keberangkatan hari ini{me.terminal && origin === me.cityCode ? ` · ${me.terminal.replace(/ Pekanbaru$/, '')}` : ''}</h2>
                  <Link className="btn btn-link body-s" to="/admin/jadwal">Lihat semua jadwal</Link>
                </div>
                <div className="table-wrap" style={{ border: 0, borderTop: '1px solid var(--line)' }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Jam</th>
                        <th>Rute &amp; kelas</th>
                        <th>Armada</th>
                        <th>Terisi</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.departures.length === 0 && (
                        <tr><td colSpan={5} className="empty">Tidak ada keberangkatan hari ini.</td></tr>
                      )}
                      {data.departures.map((d) => (
                        <tr key={d.id} className="is-clickable" onClick={() => navigate(`/admin/pemesanan${qs({ date: d.departAt.slice(0, 10) })}`)}>
                          <td className="num">{time(d.departAt)}</td>
                          <td><span className="strong">{d.route}</span><span className="cell-sub">{d.className}</span></td>
                          <td className="num">{d.bus || <span className="red">—</span>}</td>
                          <td><Fill filled={d.filled} capacity={d.capacity} /></td>
                          <td><Badge status={d.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="stack" style={{ gap: 16 }}>
                <section className="card pad-s">
                  <div className="row-between">
                    <h2 className="h-xs">Pemesanan terbaru</h2>
                    <Link className="btn btn-link body-s" to="/admin/pemesanan">Semua</Link>
                  </div>
                  <ul className="recent">
                    {data.recent.map((b) => (
                      <li key={b.code}>
                        <Link to={`/admin/pemesanan?q=${b.code}`} className="row-between">
                          <div>
                            <div className="row" style={{ gap: 8 }}>
                              <span className="num strong">{b.code}</span>
                              <Badge status={b.status} />
                            </div>
                            <div className="body-s muted">{b.name} · {b.route}{b.seats ? ` · ${b.seats}` : ''}</div>
                          </div>
                          <span className="num">{rupiah(b.total)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="card pad-s">
                  <h2 className="h-xs">Okupansi per rute · 7 hari</h2>
                  <ul className="occ">
                    {data.perRoute.map((r, i) => (
                      <li key={r.id}>
                        <div className="row-between body-s">
                          <span>{r.route}</span>
                          <span className="num strong">{r.pct}%</span>
                        </div>
                        <span className="occ-bar"><span style={{ width: `${r.pct}%`, background: i === 0 ? 'var(--red)' : 'var(--ink)' }} /></span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
