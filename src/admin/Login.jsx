import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, adminToken, setAdminToken } from '../lib/api.js';
import { Logo, Field } from '../components/ui.jsx';

export default function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const next = params.get('next') || '/admin';

  if (adminToken()) return <Navigate to={next.startsWith('/admin') ? next : '/admin'} replace />;

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api('/admin/login', { method: 'POST', body: { email, password, remember } });
      setAdminToken(res.token, remember);
      navigate(next.startsWith('/admin') ? next : '/admin', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <section className="login-brand">
        <Link to="/" aria-label="Kembali ke beranda">
          <Logo dark size={22} />
        </Link>
        <div>
          <p className="mono-caps" style={{ color: 'var(--yellow)' }}>Panel operator</p>
          <h1 className="login-title">Kelola keberangkatan, kursi, dan paket dari satu layar.</h1>
          <p className="login-sub">Dipakai petugas loket dan agen Travel Yuk di seluruh kota layanan.</p>
          <div className="login-stripes" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>
      </section>
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <h2 className="display-l" style={{ fontSize: 34 }}>Masuk</h2>
          <p className="muted body-s" style={{ marginTop: 6 }}>Gunakan akun operator yang diberikan admin pusat.</p>
          <div className="stack" style={{ marginTop: 22, gap: 16 }}>
            <Field label="Email operator" htmlFor="email">
              <input id="email" type="email" className="input" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Field label="Kata sandi" htmlFor="password">
              <input id="password" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <div className="row-between">
              <label className="check">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Ingat perangkat ini
              </label>
              <button type="button" className="btn btn-link" onClick={() => setForgot(true)}>Lupa kata sandi?</button>
            </div>
            {error && <div className="alert">{error.message}</div>}
            {forgot && <div className="note">Kata sandi operator hanya bisa diatur ulang oleh admin pusat. Hubungi admin pusat lewat grup operator.</div>}
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? <span className="spinner" /> : 'Masuk ke panel'}
            </button>
            <div className="note note-sand body-s">Akses dicatat. Akun terkunci 15 menit setelah 5 kali salah kata sandi.</div>
          </div>
        </form>
      </section>
    </div>
  );
}
