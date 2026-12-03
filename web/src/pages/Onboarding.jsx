// Onboarding: (1) branch, (2) starter packs with a live preview, (3) how to save. Skippable.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { api } from '../lib/api.js';
import { BRANCHES, BRANCH_PACKS, areaShort } from '../lib/constants.js';
import { useAuthConfig, useMe, useUpdateMe } from '../features/hooks.js';

export function useInstallPrompt() {
  const [prompt, setPrompt] = useState(null);
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);
  return prompt;
}

export function forwardingAddress(user, authConfig) {
  return authConfig?.inboundAddress ? authConfig.inboundAddress.replace('{key}', user.inboundEmailKey) : null;
}

export function ForwardingEmail({ user }) {
  const { data } = useAuthConfig();
  const [copied, setCopied] = useState(false);
  const address = forwardingAddress(user, data);
  if (!address) return null;
  return (
    <div className="copy-row">
      <input className="input mono" readOnly value={address} aria-label="Your forwarding email" />
      <button
        className="btn"
        onClick={async () => {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        <Copy size={14} /> {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

// How to save emails. Shows the private forwarding address only when the server
// can actually receive email; otherwise explains the ways that work today.
export function EmailSaving({ user }) {
  const { data } = useAuthConfig();
  if (data?.inboundEnabled) {
    return (
      <>
        <p className="muted" style={{ fontSize: 14 }}>
          Forward any email to your private address and it is saved and sorted. Keep this address to yourself.
        </p>
        <ForwardingEmail user={user} />
        <ul className="tips">
          <li>
            <b>One email:</b> open it in Gmail, tap <b>Forward</b>, paste this address, send.
          </li>
          <li>
            <b>Automatically</b> (e.g. every mail from Unstop or LinkedIn Jobs): in Gmail on a computer, go to
            Settings → <b>Forwarding and POP/IMAP</b> → <b>Add a forwarding address</b> and paste this address.
            Gmail sends a confirmation email: it appears in Sortbox, open it and click the link. Then create a
            filter (search box → <b>Show search options</b> → e.g. From: <i>unstop.com</i> → <b>Create filter</b> →{' '}
            <b>Forward it to</b> this address).
          </li>
        </ul>
      </>
    );
  }
  return (
    <ul className="tips">
      <li>
        <b>Phone:</b> in Gmail, press and hold the email text, tap <b>Select all</b>, then <b>Share → Sortbox</b>{' '}
        (install the app first).
      </li>
      <li>
        <b>Computer:</b> open the email, press <kbd>Ctrl</kbd> + <kbd>A</kbd>, <kbd>Ctrl</kbd> + <kbd>C</kbd>, then
        paste it into <b>Save</b>. Sortbox works out that it is an email.
      </li>
      <li>
        <b>Screenshot:</b> upload a screenshot of the email. Sortbox reads the text and files it under Email.
      </li>
    </ul>
  );
}

export function Onboarding() {
  const navigate = useNavigate();
  const { data: user } = useMe();
  const update = useUpdateMe();
  const { data: packData } = useQuery({ queryKey: ['packs'], queryFn: () => api.get('/me/packs') });
  const [step, setStep] = useState(1);
  const [branch, setBranch] = useState(user?.branch || null);
  const [packs, setPacks] = useState(new Set(user?.packs?.length ? user.packs : ['common']));
  const install = useInstallPrompt();

  const pickBranch = (id) => {
    setBranch(id);
    setPacks(new Set(BRANCH_PACKS[id]));
    setStep(2);
  };

  const togglePack = (id) => {
    if (id === 'common') return;
    setPacks((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const [error, setError] = useState('');
  const finish = async (skip = false) => {
    const body = { onboarded: true };
    if (!skip || !user?.packs?.length) body.packs = [...packs];
    if (branch) body.branch = branch;
    setError('');
    try {
      await update.mutateAsync(body);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not save. Is the server running?');
    }
  };

  if (!user) return null;

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '32px 16px', display: 'grid', gap: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span className="meta">Step {step} of 3</span>
        <button className="btn btn-ghost btn-sm" onClick={() => finish(true)} disabled={update.isPending}>
          {update.isPending ? 'Setting up…' : 'Skip'}
        </button>
      </div>
      {error && step !== 3 && <p className="error-text" role="alert">{error}</p>}
      <div className="progress" aria-hidden="true">
        <div style={{ width: `${(step / 3) * 100}%` }} />
      </div>

      {step === 1 && (
        <section style={{ display: 'grid', gap: 16 }}>
          <h1 className="page-title">Hi {user.name || 'there'}, what's your branch?</h1>
          <p className="muted">We'll set up categories that fit what you save. You can change them any time.</p>
          <div className="pack-grid">
            {BRANCHES.map((b) => (
              <button key={b.id} className="pack" aria-pressed={branch === b.id} onClick={() => pickBranch(b.id)}>
                <b>{b.label}</b>
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 2 && (
        <section style={{ display: 'grid', gap: 16 }}>
          <h1 className="page-title">Pick your starter packs</h1>
          <p className="muted">Tick as many as you like. New categories are also created automatically when needed.</p>
          <div className="pack-grid">
            {(packData?.packs || []).map((p) => (
              <button key={p.id} className="pack" aria-pressed={packs.has(p.id)} onClick={() => togglePack(p.id)} disabled={p.id === 'common'}>
                <b>
                  {p.label} {p.id === 'common' && <span className="meta">(always on)</span>}
                </b>
                <div className="card-row">
                  {p.categories.slice(0, 8).map((c) => (
                    <span key={c.name} className="chip" data-area={c.area} title={areaShort(c.area)}>
                      {c.name}
                    </span>
                  ))}
                  {p.categories.length > 8 && <span className="meta">+{p.categories.length - 8} more</span>}
                </div>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
            <button className="btn" onClick={() => setStep(1)}>
              Back
            </button>
            <button className="btn btn-primary" onClick={() => setStep(3)}>
              Continue
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section style={{ display: 'grid', gap: 16 }}>
          <h1 className="page-title">How to save</h1>
          <div className="panel" style={{ display: 'grid', gap: 8 }}>
            <b>Install the app</b>
            <p className="muted" style={{ fontSize: 14 }}>
              On Android, install Sortbox and it shows up in every app's Share menu: Share → Sortbox → done.
            </p>
            {install ? (
              <button className="btn" style={{ justifySelf: 'start' }} onClick={() => install.prompt()}>
                Install Sortbox
              </button>
            ) : (
              <p className="meta">In Chrome: menu ⋮ → “Install app” / “Add to Home screen”.</p>
            )}
          </div>
          <div className="panel" style={{ display: 'grid', gap: 8 }}>
            <b>Paste anywhere</b>
            <p className="muted" style={{ fontSize: 14 }}>
              On a computer, just press Ctrl + V on the page with a link copied. It saves at once.
            </p>
          </div>
          <div className="panel" style={{ display: 'grid', gap: 8 }}>
            <b>Save emails</b>
            <EmailSaving user={user} />
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
            <button className="btn" onClick={() => setStep(2)}>
              Back
            </button>
            <button className="btn btn-primary" onClick={() => finish(false)} disabled={update.isPending}>
              {update.isPending ? 'Setting up your categories…' : 'Start using Sortbox'}
            </button>
          </div>
          {error && <p className="error-text" role="alert">{error}</p>}
        </section>
      )}
    </div>
  );
}
