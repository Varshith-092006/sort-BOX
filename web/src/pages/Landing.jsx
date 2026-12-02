// Landing page: one clear line, a tiny demo of a link being sorted, and sign in.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuthConfig } from '../features/hooks.js';
import { ThemeToggle } from '../components/ThemeToggle.jsx';

function GoogleButton({ clientId, onCredential }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!clientId) return;
    const render = () => {
      window.google?.accounts.id.initialize({ client_id: clientId, callback: (r) => onCredential(r.credential) });
      window.google?.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 320, text: 'continue_with' });
    };
    if (window.google?.accounts) return render();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = render;
    document.head.appendChild(s);
  }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!clientId) return null;
  return <div ref={ref} style={{ display: 'flex', justifyContent: 'center', minHeight: 44 }} />;
}

export function Landing({ initialMode = 'login' }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const { data: authConfig } = useAuthConfig();
  const [mode, setMode] = useState(initialMode);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const done = (user) => {
    qc.setQueryData(['me'], user);
    navigate(user.onboarded ? '/' : '/onboarding', { replace: true });
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = mode === 'signup' ? form : { email: form.email, password: form.password };
      const { user } = await api.post(`/auth/${mode}`, body);
      done(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async (credential) => {
    try {
      const { user } = await api.post('/auth/google', { credential });
      done(user);
    } catch (err) {
      setError(err.message);
    }
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="landing">
      <ThemeToggle className="landing-theme" />
      <section>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, marginBottom: 32 }}>
          <img src="/icon.svg" alt="" width={28} height={28} /> Sortbox
        </div>
        <h1>Save anything from anywhere. It sorts itself.</h1>
        <p className="lead">
          Reels, videos, posts, job mails, AI answers and screenshots, all in one place, sorted by topic, with
          reminders before deadlines pass.
        </p>
        <div className="demo" aria-hidden="true">
          <div className="meta">Paste: instagram.com/reel/C9x… &nbsp;“kafka partitions”</div>
          <div className="card">
            <div className="thumb">
              <Camera size={20} />
            </div>
            <div className="card-body">
              <div className="card-title">Kafka partitions in 60s</div>
              <div className="card-summary">Why ordering only holds within a partition.</div>
              <div className="card-row">
                <span className="chip demo-chip">
                  <span className="demo-label" />
                </span>
                <span className="tag">#kafka</span>
              </div>
              <div className="meta">Instagram · now</div>
            </div>
          </div>
        </div>
      </section>

      <section className="auth-card">
        {params.get('shared') && <p className="meta">Log in first, then share again to save it.</p>}
        <div className="auth-tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'login'} onClick={() => setMode('login')}>
            Log in
          </button>
          <button role="tab" aria-selected={mode === 'signup'} onClick={() => setMode('signup')}>
            Sign up
          </button>
        </div>
        <GoogleButton clientId={authConfig?.googleClientId} onCredential={onGoogle} />
        {authConfig?.googleClientId && <div className="divider">or</div>}
        <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
          {mode === 'signup' && (
            <label className="field">
              <span>Name</span>
              <input className="input" value={form.name} onChange={set('name')} required autoComplete="name" />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              className="input"
              type="password"
              value={form.password}
              onChange={set('password')}
              required
              minLength={mode === 'signup' ? 8 : 1}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            />
          </label>
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="btn btn-primary btn-lg" disabled={busy}>
            {mode === 'signup' ? 'Create account' : 'Log in'}
          </button>
        </form>
      </section>
    </div>
  );
}
