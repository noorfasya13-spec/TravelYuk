import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { rupiah, rb, durationApprox, addDays, todayWIB } from '../lib/format.js';
import { Logo, useLoad, ErrorBox } from '../components/ui.jsx';
import { SiteHeader, SUPPORT_PHONE, SUPPORT_HOURS } from '../components/site.jsx';
import SearchForm from '../components/SearchForm.jsx';
import SeatMap from '../components/SeatMap.jsx';

const WHY = [
  ['Operator terverifikasi', 'Berizin, rutin uji KIR, dan 2 sopir untuk setiap rute jauh.'],
  ['Bagasi sudah termasuk', 'Bagasi kabin dan 1 koper besar tanpa biaya tambahan.'],
  ['Jadwal lebih fleksibel', 'Ubah jadwal gratis sampai 12 jam sebelum keberangkatan.'],
  ['Bayar sesukamu', 'VA bank, QRIS, GoPay, OVO, atau tunai di minimarket.'],
];

const LINES = [
  { name: 'Lintas Sumatra', color: 'var(--red)', span: 'Medan – Jakarta · ±42 jam', stops: [['Medan'], ['Pekanbaru', true], ['Jambi'], ['Palembang'], ['Jakarta', true]] },
  { name: 'Sumatra Barat', color: 'var(--yellow)', span: 'Pekanbaru – Padang · ±7 jam', stops: [['Pekanbaru', true], ['Bukittinggi'], ['Padang']] },
  { name: 'Pantura Jawa – Bali', color: 'var(--ink)', span: 'Jakarta – Denpasar · ±24 jam', stops: [['Jakarta', true], ['Cirebon'], ['Semarang'], ['Surabaya', true], ['Denpasar']] },
  { name: 'Selatan Jawa', color: 'var(--green)', span: 'Jakarta – Malang · ±16 jam', stops: [['Jakarta', true], ['Bandung'], ['Yogyakarta'], ['Solo'], ['Surabaya', true], ['Malang']] },
];

const FAQ = [
  ['Apa yang termasuk dalam harga tiket?', 'Harga mencakup satu kursi, bagasi kabin, satu koper besar (maks. 20 kg), dan fasilitas sesuai kelas.'],
  ['Bagaimana cara memesan tiket?', 'Pilih rute dan tanggal, pilih jadwal dan kursi, isi data penumpang sesuai KTP, lalu bayar. E-tiket langsung terbit dan bisa diunduh atau dikirim ke WhatsApp.'],
  ['Dokumen apa yang perlu dibawa?', 'KTP asli (atau kartu identitas lain) yang namanya sama dengan nama di tiket. Anak di bawah 17 tahun cukup membawa kartu pelajar atau akta.'],
  ['Berapa kali bus berhenti?', 'Rute di bawah 8 jam berhenti sekali di rumah makan. Rute jauh berhenti setiap 4–5 jam untuk makan dan istirahat sopir.'],
  ['Bisakah batal atau ubah jadwal?', 'Ubah jadwal gratis sampai 12 jam sebelum berangkat. Pembatalan paling lambat 24 jam sebelumnya mendapat refund 85% harga tiket.'],
  ['Bagaimana cara mengirim paket?', 'Antar paket ke agen asal, bayar tarif sesuai berat, lalu penerima mengambil di agen tujuan dengan kode resi.'],
];

const QUOTES = [
  ['Pesan malam, besok tinggal tunjukkan tiket. Tidak perlu datang lebih awal untuk antre.', 'Nadia — Pekanbaru'],
  ['Bus sesuai foto dan jadwal. Kursi sleeper-nya nyaman untuk perjalanan semalam.', 'Bagus — Yogyakarta'],
  ['Paket suku cadang sampai Padang di hari yang sama. Resinya mudah dilacak.', 'Rizal — Bukittinggi'],
];

export default function Home() {
  const { data, error, reload } = useLoad(() => api('/home'), []);
  const [tab, setTab] = useState('penumpang');
  const [openFaq, setOpenFaq] = useState(0);
  const searchRef = useRef(null);
  const navigate = useNavigate();
  const tomorrow = addDays(todayWIB(), 1);

  const goParcel = () => {
    setTab('paket');
    searchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const groups = {};
  (data?.fromLists || []).forEach((r) => {
    groups[r.origin_name] = groups[r.origin_name] || [];
    if (groups[r.origin_name].length < 3) groups[r.origin_name].push(r);
  });

  return (
    <div className="page">
      <SiteHeader />

      <section className="hero">
        <div className="container hero-inner">
          <p className="mono-caps hero-eyebrow">PKU / PDG / JKT / DPS</p>
          <h1 className="display-xl hero-title">
            Tiket bus antarkota,
            <br />
            <span className="hero-accent">tanpa antre</span> di loket.
          </h1>
          <p className="body-l hero-sub">Pesan perjalanan tepercaya melintasi Sumatra, Jawa, dan Bali. Harga jelas, kursi pasti.</p>
        </div>
      </section>

      <div className="container hero-search" ref={searchRef} id="cari">
        <SearchForm cities={data?.cities} defaultTab={tab} onTabChange={setTab} />
      </div>

      {error && (
        <div className="container" style={{ marginTop: 24 }}>
          <ErrorBox error={error} onRetry={reload} />
        </div>
      )}

      <section className="section" id="rute">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">01 / Rute pilihan</p>
              <h2 className="display-l">Keberangkatan populer</h2>
            </div>
            <p className="muted section-aside">Jadwal langsung dari operator bus mitra. Diperbarui setiap hari.</p>
          </div>
          <div className="popular-table" role="table">
            <div className="popular-row popular-headrow" role="row">
              <span className="mono-caps muted" role="columnheader">Rute</span>
              <span className="mono-caps muted" role="columnheader">Jam pertama</span>
              <span className="mono-caps muted" role="columnheader">Durasi</span>
              <span className="mono-caps muted" role="columnheader">Mulai dari</span>
              <span role="columnheader" />
            </div>
            {(data?.featured || Array.from({ length: 6 }, () => null)).map((r, i) =>
              r ? (
                <Link key={r.id} className="popular-row" role="row" to={`/cari?from=${r.origin}&to=${r.destination}&date=${tomorrow}&pax=1`}>
                  <span className="strong popular-route" role="cell">
                    {r.origin_name} <span className="red">→</span> {r.destination_name}
                  </span>
                  <span className="num" role="cell">{r.first_time ? r.first_time.slice(0, 5).replace(':', '.') : '—'}</span>
                  <span role="cell">{durationApprox(r.duration_min)}</span>
                  <span className="num" role="cell">{rupiah(r.min_price)}</span>
                  <span className="popular-cta" role="cell">Pesan →</span>
                </Link>
              ) : (
                <div key={i} className="popular-row">
                  <span className="skeleton" style={{ height: 18, width: 200 }} />
                </div>
              ),
            )}
          </div>
        </div>
      </section>

      <section className="section section-dark" id="layanan">
        <div className="container why">
          <div>
            <p className="eyebrow eyebrow-dark">
              <span className="muted-dark">02</span> &nbsp; Standar perjalanan
            </p>
            <h2 className="display-l" style={{ color: '#fff' }}>
              Kenapa
              <br />
              Travel Yuk
            </h2>
          </div>
          <ol className="why-list">
            {WHY.map(([t, d], i) => (
              <li key={t}>
                <span className="mono why-num">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h3 className="h-s">{t}</h3>
                  <p className="why-desc">{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section" id="harga">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">03 / Pilih kenyamananmu</p>
              <h2 className="display-l">Empat kelas, satu tujuan</h2>
            </div>
            <p className="muted section-aside">Contoh harga rute Pekanbaru — Padang. Sudah termasuk bagasi.</p>
          </div>
          <div className="class-table-wrap">
            <table className="class-table">
              <thead>
                <tr>
                  <th className="mono-caps muted">Kelas</th>
                  {(data?.classes || []).map((c) => (
                    <th key={c.code}>
                      <div className="h-xs">{c.name}</div>
                      <div className="num class-price">
                        {rupiah(c.price)} <span className="body-s muted">/ kursi</span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="muted">Denah kursi</td>
                  {(data?.classes || []).map((c) => (
                    <td key={c.code}>
                      <SeatMap classCode={c.code} mini />
                    </td>
                  ))}
                </tr>
                {[
                  ['Susunan', (c) => <span className="mono">{c.layout}</span>],
                  ['Kapasitas', (c) => <span className="mono">{c.capacity} {c.code === 'SLP' ? 'kasur' : 'kursi'}</span>],
                  ['Sandaran', (c) => c.recline],
                  ['Ruang kaki', (c) => c.legroom || '—'],
                  ['Makan', (c) => c.meals || '—'],
                  ['Fasilitas', (c) => c.facilities],
                ].map(([label, fn]) => (
                  <tr key={label}>
                    <td className="muted">{label}</td>
                    {(data?.classes || []).map((c) => (
                      <td key={c.code}>{fn(c)}</td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td />
                  {(data?.classes || []).map((c) => (
                    <td key={c.code}>
                      <button type="button" className="btn btn-outline btn-block" onClick={() => navigate(`/cari?from=PKU&to=PDG&date=${tomorrow}&pax=1&kelas=${c.code}`)}>
                        Pilih {c.name}
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="parcel-band">
        <div className="parcel-photo" role="img" aria-label="Petugas memuat paket ke bagasi bus">
          <div className="parcel-photo-tag">
            <span className="strong">Paket aman</span>
            <span className="mono-caps">Resi / 24 jam</span>
          </div>
        </div>
        <div className="parcel-copy">
          <p className="eyebrow">Layanan bagasi</p>
          <h2 className="display-l">
            Kirim paket
            <br />
            lewat bus.
          </h2>
          <p className="muted body-l" style={{ marginTop: 16 }}>Lebih cepat untuk kiriman antarkota. Berangkat hari ini, bisa diambil setibanya bus tujuan.</p>
          <ol className="parcel-steps">
            {['Antar ke agen asal', 'Paket ikut bus', 'Ambil dengan kode resi'].map((s, i) => (
              <li key={s}>
                <span className="mono red">{String(i + 1).padStart(2, '0')}</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="row-between">
            <div>
              <div className="body-s muted">Tarif mulai</div>
              <div className="num h-s">{rupiah(data?.parcelFrom)}</div>
            </div>
            <button type="button" className="btn btn-primary" onClick={goParcel}>
              Cek tarif paket →
            </button>
          </div>
        </div>
      </section>

      <section className="section section-sand">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">04 / Lintas tiga pulau</p>
              <h2 className="display-l">Jangkauan Travel Yuk</h2>
            </div>
            <p className="muted section-aside">{data ? `${data.cities.length} kota utama` : 'Kota utama'}, terhubung oleh operator pilihan kami.</p>
          </div>
          <div className="reach">
            <div className="card-strong reach-map">
              {LINES.map((l) => (
                <div key={l.name} className="line">
                  <div className="row-between wrap">
                    <span className="row strong">
                      <span className="line-swatch" style={{ background: l.color }} />
                      {l.name}
                    </span>
                    <span className="mono muted body-s">{l.span}</span>
                  </div>
                  <div className="line-track" style={{ '--c': l.color }}>
                    {l.stops.map(([s, transit]) => (
                      <div key={s} className="line-stop">
                        <span className={`line-dot${transit ? ' is-transit' : ''}`} />
                        <span className={transit ? 'strong' : 'muted'}>{s}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <div className="row wrap body-s muted reach-legend">
                <span className="row" style={{ gap: 6 }}>
                  <span className="line-dot is-transit" /> Kota transit, bisa ganti bus
                </span>
                <span>Penyeberangan feri: Bakauheni – Merak, Ketapang – Gilimanuk</span>
              </div>
            </div>
            <div className="reach-list">
              {Object.entries(groups).map(([city, rows]) => (
                <div key={city} className="reach-group">
                  <h3 className="h-xs">Dari {city}</h3>
                  {rows.map((r) => (
                    <Link key={r.destination} to={`/cari?from=${r.origin}&to=${r.destination}&date=${tomorrow}&pax=1`} className="row-between reach-item">
                      <span>→ {r.destination_name}</span>
                      <span className="num">{rb(r.min_price)}</span>
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="bantuan">
        <div className="container faq">
          <div>
            <p className="eyebrow">
              <span className="muted">05</span> &nbsp; Sebelum berangkat
            </p>
            <h2 className="display-l">
              Yang sering
              <br />
              ditanyakan.
            </h2>
            <p className="muted" style={{ marginTop: 20, maxWidth: 280 }}>
              Belum menemukan jawaban? Hubungi layanan pelanggan setiap hari, {SUPPORT_HOURS}.
            </p>
          </div>
          <div className="faq-grid">
            {FAQ.map(([q, a], i) => (
              <div key={q} className={`faq-item${openFaq === i ? ' is-open' : ''}`}>
                <button type="button" className="faq-q" aria-expanded={openFaq === i} onClick={() => setOpenFaq(openFaq === i ? -1 : i)}>
                  <span>{q}</span>
                  <span className="red faq-sign">{openFaq === i ? '−' : '+'}</span>
                </button>
                {openFaq === i && <p className="faq-a">{a}</p>}
              </div>
            ))}
          </div>
        </div>
        <div className="container quotes">
          {QUOTES.map(([q, who]) => (
            <figure key={who} className="quote">
              <blockquote className="h-s">“{q}”</blockquote>
              <figcaption className="mono-caps red">{who}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <footer className="site-footer">
        <div className="footer-stripes" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="container footer-grid">
          <div>
            <Logo dark size={22} />
            <p className="footer-tagline">
              Jalan jauh,
              <br />
              dibuat lebih dekat.
            </p>
          </div>
          <div>
            <p className="mono-caps footer-head">Perjalanan</p>
            <a href="#cari">Cari tiket</a>
            <a href="#harga">Kelas bus</a>
            <button type="button" className="footer-link" onClick={goParcel}>Kirim paket</button>
          </div>
          <div>
            <p className="mono-caps footer-head">Bantuan</p>
            <a href="#bantuan">Pusat bantuan</a>
            <Link to="/cek-pesanan">Ubah jadwal</Link>
            <Link to="/cek-pesanan">Kebijakan refund</Link>
          </div>
          <div>
            <p className="mono-caps footer-head">Hubungi kami</p>
            <p className="footer-muted">
              Jl. Jenderal Sudirman No. 12
              <br />
              Pekanbaru, Riau
            </p>
            <p className="mono" style={{ color: '#fff', marginTop: 10 }}>{SUPPORT_PHONE}</p>
            <p className="footer-muted">Senin–Minggu, {SUPPORT_HOURS}</p>
          </div>
        </div>
        <div className="container footer-bottom">Halaman ini untuk presentasi tugas. Merek, harga, dan jadwal hanya contoh.</div>
      </footer>
    </div>
  );
}
