import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { rupiah, time, addDays, todayWIB, weekdayShort, dayNum, monthYear, dateDay } from '../lib/format.js';
import { Badge, useLoad, Spinner, ErrorBox, Modal, Field, useToast } from '../components/ui.jsx';
import { Topbar, Fill, useAdmin } from './AdminLayout.jsx';

// Senin dari minggu tanggal `d`
function monday(d) {
  const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
  return addDays(d, wd === 0 ? -6 : 1 - wd);
}

export default function Schedules() {
  const { origin } = useAdmin();
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const date = params.get('date') || todayWIB();
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(monday(date), i)), [date]);
  const { data, error, reload } = useLoad(() => api(`/admin/schedules${qs({ date, origin })}`, { admin: true }), [date, origin]);
  const options = useLoad(() => api('/admin/options', { admin: true }), []);
  const [modal, setModal] = useState(null);
  const [busServiceFor, setBusServiceFor] = useState(null);

  const setDate = (d) => setParams({ date: d });

  async function copyWeek() {
    try {
      const res = await api('/admin/schedules/copy-week', { method: 'POST', admin: true, body: { date: monday(date), origin } });
      toast(res.created ? `${res.created} jadwal tambahan disalin dari minggu lalu.` : 'Tidak ada jadwal tambahan minggu lalu yang perlu disalin.');
      reload();
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <>
      <Topbar crumb="Jadwal & Armada" title="Jadwal keberangkatan" />
      <div className="admin-body">
        <div className="row-between wrap">
          <div className="row wrap">
            <button type="button" className="week-nav" onClick={() => setDate(addDays(week[0], -7))} aria-label="Minggu sebelumnya">‹</button>
            {week.map((d) => (
              <button key={d} type="button" className={`week-day${d === date ? ' is-active' : ''}${d === todayWIB() ? ' is-today' : ''}`} onClick={() => setDate(d)}>
                <span className="mono-caps">{weekdayShort(d)}</span>
                <span className="week-num">{dayNum(d)}</span>
              </button>
            ))}
            <button type="button" className="week-nav" onClick={() => setDate(addDays(week[0], 7))} aria-label="Minggu berikutnya">›</button>
            <span className="strong" style={{ marginLeft: 8 }}>{monthYear(date)}</span>
          </div>
          <div className="row">
            <button type="button" className="btn btn-outline btn-sm" onClick={copyWeek}>Salin dari minggu lalu</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal({ type: 'new' })}>+ Tambah jadwal</button>
          </div>
        </div>

        {error && <div style={{ marginTop: 16 }}><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="card summary-bar">
              <span><strong className="num">{data.summary.departures}</strong> keberangkatan</span>
              <span><strong className="num">{data.summary.busesOnDuty}</strong> armada bertugas</span>
              <span><strong className="num red">{data.summary.busesInService}</strong> armada di bengkel</span>
              <span><strong className="num">{data.summary.soldPct}%</strong> kursi terjual</span>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Jam</th>
                    <th>Rute &amp; kelas</th>
                    <th>Armada &amp; sopir</th>
                    <th>Terisi</th>
                    <th>Harga</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.rows.length === 0 && <tr><td colSpan={7} className="empty">Belum ada jadwal di tanggal ini.</td></tr>}
                  {data.rows.map((s) => (
                    <tr key={s.id} style={s.status === 'batal' ? { opacity: 0.5 } : undefined}>
                      <td className="num">{time(s.departAt)}</td>
                      <td><span className="strong">{s.route}</span><span className="cell-sub">{s.className}</span></td>
                      <td>
                        <span className="num strong">{s.bus || '—'}</span>
                        <span className="cell-sub">{s.drivers.length ? s.drivers.join(' · ') : 'Belum ditentukan'}</span>
                      </td>
                      <td><Fill filled={s.filled} capacity={s.capacity} /></td>
                      <td className="num nowrap">{rupiah(s.price)}</td>
                      <td><Badge status={s.status} /></td>
                      <td>
                        {s.status !== 'tiba' && s.status !== 'berangkat' && s.status !== 'batal' && (
                          <button type="button" className="btn btn-link" onClick={() => setModal({ type: 'edit', schedule: s })}>Ubah</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <section className="card pad-s" style={{ marginTop: 16 }}>
              <div className="row-between">
                <h2 className="h-xs">Status armada · {dateDay(date)}</h2>
              </div>
              <div className="fleet">
                {data.buses.map((b) => (
                  <button key={b.code} type="button" className={`fleet-card${b.status === 'bengkel' ? ' is-service' : ''}`} onClick={() => setBusServiceFor(b)}>
                    <div className="row-between">
                      <span className="num h-xs">{b.code}</span>
                      <Badge status={b.status} />
                    </div>
                    <div className="body-s muted">{b.plate} · {b.className} {b.capacity}</div>
                    <div className="num body-s" style={{ marginTop: 4 }}>{b.note}</div>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
      {modal?.type === 'new' && options.data && (
        <NewScheduleModal options={options.data} date={date} origin={origin} onClose={() => setModal(null)} onSaved={(n) => { setModal(null); toast(`${n} jadwal ditambahkan.`); reload(); }} />
      )}
      {modal?.type === 'edit' && options.data && (
        <EditScheduleModal s={modal.schedule} options={options.data} onClose={() => setModal(null)} onSaved={(m) => { setModal(null); toast(m); reload(); }} />
      )}
      {busServiceFor && <BusServiceModal bus={busServiceFor} onClose={() => setBusServiceFor(null)} onSaved={() => { setBusServiceFor(null); reload(); }} />}
    </>
  );
}

function NewScheduleModal({ options, date, origin, onClose, onSaved }) {
  const routes = options.routes.filter((r) => r.status !== 'nonaktif' && (origin === 'ALL' || !origin || r.origin === origin));
  const [form, setForm] = useState(() => {
    const r = routes[0];
    const cls = r ? Object.keys(r.prices)[0] : 'EKO';
    return { routeId: r?.id || '', date: date < todayWIB() ? todayWIB() : addDays(date, 0), time: '08.30', classCode: cls, busCode: '', price: r?.prices[cls] || '', driverMain: '', driverBackup: '', repeat: false, repeatUntil: '' };
  });
  const [check, setCheck] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const route = routes.find((r) => r.id === Number(form.routeId));
  const classes = options.classes.filter((c) => route?.prices[c.code]);
  const buses = options.buses.filter((b) => b.class_code === form.classCode);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    if (route && !route.prices[form.classCode]) {
      const cls = Object.keys(route.prices)[0];
      set({ classCode: cls, price: route.prices[cls], busCode: '' });
    }
  }, [form.routeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const body = { ...form, repeatUntil: form.repeat ? form.repeatUntil : undefined };

  useEffect(() => {
    setCheck(null);
    if (!form.busCode || !/^\d{2}[.:]\d{2}$/.test(form.time)) return undefined;
    const id = setTimeout(() => {
      api('/admin/schedules/check', { method: 'POST', admin: true, body }).then(setCheck).catch(() => setCheck(null));
    }, 300);
    return () => clearTimeout(id);
  }, [form.busCode, form.time, form.date, form.routeId, form.repeat, form.repeatUntil]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await api('/admin/schedules', { method: 'POST', admin: true, body });
      onSaved(res.created);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      eyebrow="Jadwal baru"
      title="Tambah jadwal keberangkatan"
      onClose={onClose}
      width={520}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy || (check?.conflicts?.length > 0)}>
            {busy ? <span className="spinner" /> : 'Simpan jadwal'}
          </button>
        </>
      }
    >
      <div className="grid-2">
        <Field label="Rute" htmlFor="nr-route">
          <select id="nr-route" className="select" value={form.routeId} onChange={(e) => set({ routeId: Number(e.target.value) })}>
            {routes.map((r) => <option key={r.id} value={r.id}>{r.origin_name} → {r.destination_name}</option>)}
          </select>
        </Field>
        <Field label="Tanggal" htmlFor="nr-date">
          <input id="nr-date" type="date" className="input" min={todayWIB()} value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        <Field label="Jam berangkat" htmlFor="nr-time" hint="Format 24 jam, contoh 08.30">
          <input id="nr-time" className="input num" value={form.time} onChange={(e) => set({ time: e.target.value })} />
        </Field>
        <Field label="Kelas" htmlFor="nr-class">
          <select id="nr-class" className="select" value={form.classCode} onChange={(e) => set({ classCode: e.target.value, price: route?.prices[e.target.value] || '', busCode: '' })}>
            {classes.map((c) => <option key={c.code} value={c.code}>{c.name} · {c.capacity} kursi</option>)}
          </select>
        </Field>
        <Field label="Armada" htmlFor="nr-bus">
          <select id="nr-bus" className="select" value={form.busCode} onChange={(e) => set({ busCode: e.target.value })}>
            <option value="">Tentukan nanti</option>
            {buses.map((b) => <option key={b.code} value={b.code}>{b.code} · {b.plate}{b.in_service ? ' (bengkel)' : ''}</option>)}
          </select>
        </Field>
        <Field label="Harga per kursi" htmlFor="nr-price">
          <input id="nr-price" inputMode="numeric" className="input num" value={form.price} onChange={(e) => set({ price: e.target.value.replace(/\D/g, '') })} />
        </Field>
        <Field label="Sopir utama" htmlFor="nr-d1">
          <input id="nr-d1" className="input" list="drivers" value={form.driverMain} onChange={(e) => set({ driverMain: e.target.value })} />
        </Field>
        <Field label="Sopir cadangan" htmlFor="nr-d2">
          <input id="nr-d2" className="input" list="drivers" value={form.driverBackup} onChange={(e) => set({ driverBackup: e.target.value })} />
        </Field>
      </div>
      <datalist id="drivers">{options.drivers.map((d) => <option key={d} value={d} />)}</datalist>
      <div className="row wrap" style={{ marginTop: 14 }}>
        <label className="check">
          <input type="checkbox" checked={form.repeat} onChange={(e) => set({ repeat: e.target.checked, repeatUntil: e.target.checked ? addDays(form.date, 6) : '' })} />
          Ulangi setiap hari sampai
        </label>
        {form.repeat && <input type="date" className="input" style={{ width: 170, height: 36 }} min={form.date} value={form.repeatUntil} onChange={(e) => set({ repeatUntil: e.target.value })} />}
      </div>
      {check?.inService && <div className="note note-red" style={{ marginTop: 12 }}>{form.busCode} sedang di bengkel: {check.inService}</div>}
      {check?.conflicts?.length > 0 && (
        <div className="note note-red" style={{ marginTop: 12 }}>
          <span>
            {form.busCode} sudah bertugas di waktu yang bertabrakan:
            {check.conflicts.slice(0, 3).map((c) => (
              <span key={c.id} className="cell-sub num">{c.departAt.slice(0, 16)} {c.route}</span>
            ))}
          </span>
        </div>
      )}
      {check?.info && <div className="note" style={{ marginTop: 12 }}>{check.info}</div>}
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}

function EditScheduleModal({ s, options, onClose, onSaved }) {
  const [busCode, setBusCode] = useState(s.bus || '');
  const [price, setPrice] = useState(String(s.price));
  const [driverMain, setDriverMain] = useState(s.driverMain || '');
  const [driverBackup, setDriverBackup] = useState(s.driverBackup || '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const buses = options.buses.filter((b) => b.class_code === s.classCode);

  async function save(body, msg) {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/schedules/${s.id}`, { method: 'PATCH', admin: true, body });
      onSaved(msg);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      eyebrow={`${time(s.departAt)} · ${s.className}`}
      title={s.route}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button type="button" className="btn btn-ghost" style={{ marginRight: 'auto', color: 'var(--red-ink)' }} disabled={busy} onClick={() => save({ cancelled: true }, 'Jadwal dibatalkan.')}>
            Batalkan jadwal
          </button>
          <button type="button" className="btn btn-outline" onClick={onClose}>Tutup</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save({ busCode: busCode || null, price: Number(price), driverMain, driverBackup }, 'Jadwal diperbarui.')}>
            Simpan
          </button>
        </>
      }
    >
      <div className="grid-2">
        <Field label="Armada" htmlFor="es-bus">
          <select id="es-bus" className="select" value={busCode} onChange={(e) => setBusCode(e.target.value)}>
            <option value="">Belum ditentukan</option>
            {buses.map((b) => <option key={b.code} value={b.code}>{b.code} · {b.plate}{b.in_service ? ' (bengkel)' : ''}</option>)}
          </select>
        </Field>
        <Field label="Harga per kursi" htmlFor="es-price" hint="Pesanan yang sudah dibuat tidak ikut berubah.">
          <input id="es-price" inputMode="numeric" className="input num" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="Sopir utama" htmlFor="es-d1">
          <input id="es-d1" className="input" list="drivers-e" value={driverMain} onChange={(e) => setDriverMain(e.target.value)} />
        </Field>
        <Field label="Sopir cadangan" htmlFor="es-d2">
          <input id="es-d2" className="input" list="drivers-e" value={driverBackup} onChange={(e) => setDriverBackup(e.target.value)} />
        </Field>
      </div>
      <datalist id="drivers-e">{options.drivers.map((d) => <option key={d} value={d} />)}</datalist>
      <p className="body-s muted" style={{ marginTop: 12 }}>Terisi {s.filled} dari {s.capacity} kursi. Jadwal hanya bisa dibatalkan bila belum ada pesanan aktif.</p>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}

function BusServiceModal({ bus, onClose, onSaved }) {
  const [inService, setInService] = useState(bus.status === 'bengkel');
  const [note, setNote] = useState(bus.status === 'bengkel' ? bus.note : '');
  const [error, setError] = useState(null);
  async function save() {
    try {
      await api(`/admin/buses/${bus.code}`, { method: 'PATCH', admin: true, body: { inService, note } });
      onSaved();
    } catch (err) {
      setError(err);
    }
  }
  return (
    <Modal
      eyebrow={`${bus.plate} · ${bus.className}`}
      title={`Armada ${bus.code}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Tutup</button>
          <button type="button" className="btn btn-primary" onClick={save}>Simpan</button>
        </>
      }
    >
      <label className="check">
        <input type="checkbox" checked={inService} onChange={(e) => setInService(e.target.checked)} />
        Sedang di bengkel / tidak bisa jalan
      </label>
      {inService && (
        <div style={{ marginTop: 12 }}>
          <Field label="Keterangan" htmlFor="bs-note">
            <input id="bs-note" className="input" placeholder="Servis berkala s.d. 10 Des" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      )}
      <p className="body-s muted" style={{ marginTop: 12 }}>{bus.trips} perjalanan terjadwal di hari ini.</p>
      {error && <div className="alert" style={{ marginTop: 12 }}>{error.message}</div>}
    </Modal>
  );
}
