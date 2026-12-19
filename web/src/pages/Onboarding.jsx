// Onboarding: (1) who are you, (2) interests with a live preview, (3) how to save. Skippable.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { api } from '../lib/api.js';
import { areaShort } from '../lib/constants.js';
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

// The categories a choice would add, for the live preview (no duplicates).
function previewCategories(packIds, packById) {
  const seen = new Map();
  for (const id of packIds) {
    for (const c of packById.get(id)?.categories || []) if (!seen.has(c.name)) seen.set(c.name, c);
  }
  return [...seen.values()];
}

export function Onboarding() {
  const navigate = useNavigate();
  const { data: user } = useMe();
  const update = useUpdateMe();
  const { data: packData } = useQuery({ queryKey: ['packs'], queryFn: () => api.get('/me/packs') });
  const profiles = packData?.profiles || [];
  const allPacks = packData?.packs || [];
  const packById = new Map(allPacks.map((p) => [p.id, p]));

  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState(user?.profile || (user?.branch ? 'engineering' : null));
  const [track, setTrack] = useState(user?.track || user?.branch || null);
  // Interests and any extra packs the user ticks (the profile's own packs are added by the server).
  const [extras, setExtras] = useState(() => new Set(user?.packs || []));
  const [showMore, setShowMore] = useState(false);
  const install = useInstallPrompt();

  const current = profiles.find((p) => p.id === profile);
  const needsTrack = current?.tracks?.length > 0;
  const profilePackIds = current ? [...current.packs, ...(current.trackPacks?.[track] || [])] : [];

  const pickProfile = (id) => {
    setProfile(id);
    setTrack(null);
    const p = profiles.find((x) => x.id === id);
    if (!p?.tracks?.length) setStep(2);
  };
  const pickTrack = (t) => {
    setTrack(t);
    setStep(2);
  };
  const toggle = (id) =>
    setExtras((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const [error, setError] = useState('');
  const finish = async (skip = false) => {
    const body = { onboarded: true };
    if (!skip) {
      body.packs = [...extras].filter((id) => packById.has(id));
      if (profile) {
        body.profile = profile;
        body.track = track;
      }
    } else if (!user?.packs?.length) body.packs = [];
    setError('');
    try {
      await update.mutateAsync(body);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not save. Is the server running?');
    }
  };

  if (!user) return null;

  const interests = allPacks.filter((p) => p.interest);
  const inProfile = new Set(['common', ...profilePackIds]);
  const morePacks = allPacks.filter((p) => !p.interest && !inProfile.has(p.id));
  const preview = previewCategories(['common', ...profilePackIds, ...[...extras].filter((id) => !inProfile.has(id))], packById);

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
          <h1 className="page-title">Hi {user.name || 'there'}, who are you?</h1>
          <p className="muted">
            Sortbox is for everyone. We'll start you with categories that fit your life, and new ones are made
            automatically for anything else you save.
          </p>
          <div className="pack-grid profile-grid">
            {profiles.map((p) => (
              <button key={p.id} className="pack" aria-pressed={profile === p.id} onClick={() => pickProfile(p.id)}>
                <b>{p.label}</b>
                <span className="meta">{p.hint}</span>
              </button>
            ))}
          </div>
          {needsTrack && (
            <div className="panel" style={{ display: 'grid', gap: 10 }}>
              <b>{current.trackLabel}</b>
              <div className="card-row">
                {current.tracks.map((t) => (
                  <button key={t} className="filter-chip" aria-pressed={track === t} onClick={() => pickTrack(t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {step === 2 && (
        <section style={{ display: 'grid', gap: 16 }}>
          <h1 className="page-title">What else do you like?</h1>
          <p className="muted">Tick anything you save about. You can skip this.</p>
          <div className="card-row">
            {interests.map((p) => (
              <button key={p.id} className="filter-chip" aria-pressed={extras.has(p.id)} onClick={() => toggle(p.id)}>
                {p.label}
              </button>
            ))}
          </div>

          <div className="panel" style={{ display: 'grid', gap: 10 }}>
            <b>Your starting categories</b>
            <div className="card-row">
              {preview.map((c) => (
                <span key={c.name} className="chip" data-area={c.area} title={areaShort(c.area)}>
                  {c.name}
                </span>
              ))}
            </div>
            <p className="meta">Save something that fits none of these and Sortbox makes a new category for it.</p>
          </div>

          {morePacks.length > 0 && (
            <div style={{ display: 'grid', gap: 10 }}>
              <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => setShowMore((v) => !v)}>
                {showMore ? 'Hide more packs' : 'Add more starter packs'}
              </button>
              {showMore && (
                <div className="pack-grid">
                  {morePacks.map((p) => (
                    <button key={p.id} className="pack" aria-pressed={extras.has(p.id)} onClick={() => toggle(p.id)}>
                      <b>{p.label}</b>
                      <div className="card-row">
                        {p.categories.slice(0, 6).map((c) => (
                          <span key={c.name} className="chip" data-area={c.area}>
                            {c.name}
                          </span>
                        ))}
                        {p.categories.length > 6 && <span className="meta">+{p.categories.length - 6} more</span>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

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
