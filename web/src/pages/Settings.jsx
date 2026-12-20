// Settings: theme, reminders, forwarding email, packs, export, log out, delete account.
import { useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, LogOut } from 'lucide-react';
import { api } from '../lib/api.js';
import { useMe, useSortingStats, useUpdateMe } from '../features/hooks.js';
import { EmailSaving, useInstallPrompt } from './Onboarding.jsx';
import { useToast } from '../components/Toasts.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { ResumeSettings } from '../components/ResumeSettings.jsx';
import { WhatsAppSettings } from '../components/WhatsAppSettings.jsx';
import { CalendarSettings } from '../components/CalendarSettings.jsx';
import { PublicPageSettings } from '../components/PublicPageSettings.jsx';

// Who the user is (set at sign-up). Sortbox uses it to suggest categories that fit.
function AboutYou({ user, onChange }) {
  const { data } = useQuery({ queryKey: ['packs'], queryFn: () => api.get('/me/packs') });
  const profile = data?.profiles?.find((p) => p.id === user.profile);
  const label = profile
    ? profile.label + (user.track ? ` (${user.track})` : '')
    : user.branch
      ? `Engineering student (${user.branch})`
      : 'Not set';
  const interests = (data?.packs || []).filter((p) => p.interest && user.packs?.includes(p.id)).map((p) => p.label);
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <p style={{ fontSize: 14 }}>
        <span className="muted">You are:</span> <b>{label}</b>
        {interests.length > 0 && <span className="muted"> · likes {interests.join(', ')}</span>}
      </p>
      <button className="btn" style={{ justifySelf: 'start' }} onClick={onChange}>
        Change, or add starter packs
      </button>
    </div>
  );
}

// How often the AI got the category right, from your own answers:
// "Right category? Yes" counts as right, moving an item out counts as wrong.
function SortingAccuracy() {
  const { data } = useSortingStats();
  const s = data?.stats;
  if (!s) return null;
  return (
    <section className="panel" style={{ display: 'grid', gap: 10 }}>
      <b>How well Sortbox sorts for you</b>
      {s.checked ? (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <span style={{ fontSize: 28, fontWeight: 600 }}>{Math.round(s.accuracy * 100)}%</span>
            <span className="muted" style={{ fontSize: 14 }}>
              right · {s.right} of {s.checked} items you checked
            </span>
          </div>
          <div className="meter" aria-hidden="true">
            <span style={{ width: `${Math.round(s.accuracy * 100)}%` }} />
          </div>
        </>
      ) : (
        <p className="muted" style={{ fontSize: 14 }}>No checked items yet.</p>
      )}
      <p className="muted" style={{ fontSize: 13 }}>
        Open an item and answer “Right category?” to check it ({s.unchecked} not checked yet). When you move an item, Sortbox learns
        from it: new items like it are sorted the way you showed.
      </p>
    </section>
  );
}

export function Settings() {
  const { data: user } = useMe();
  const update = useUpdateMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const install = useInstallPrompt();
  if (!user) return null;

  const setSetting = (key, value) =>
    update.mutate({ settings: { [key]: value } }, { onSuccess: () => toast.show('Saved', { duration: 1500 }) });

  const logout = async () => {
    await api.post('/auth/logout');
    qc.clear();
    navigate('/login', { replace: true });
  };

  const deleteAccount = async () => {
    const ok = await confirm({
      tone: 'danger',
      title: 'Delete your account?',
      message: 'This permanently removes everything. Export your data first if you want a copy.',
      details: ['All your saved items and notes', 'All your categories', 'Uploaded screenshots and PDFs'],
      requireText: 'DELETE',
      confirmLabel: 'Delete my account',
    });
    if (!ok) return;
    await api.del('/me');
    qc.clear();
    navigate('/login', { replace: true });
  };

  const days = user.settings.remindDaysBefore || [];
  const toggleDay = (d) => setSetting('remindDaysBefore', days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => b - a));

  return (
    <>
      <h1 className="page-title">Settings</h1>

      <section className="panel" style={{ display: 'grid', gap: 12 }}>
        <b>Account</b>
        <p className="muted" style={{ fontSize: 14 }}>
          {user.name} · {user.email}
        </p>
        <AboutYou user={user} onChange={() => navigate('/onboarding')} />
      </section>

      <SortingAccuracy />
      <Link to="/insights" className="btn" style={{ justifySelf: 'start' }}>
        See Insights: accuracy by week, AI cost and speed
      </Link>

      <ResumeSettings user={user} />

      <section className="panel" style={{ display: 'grid', gap: 12 }}>
        <b>Appearance</b>
        <label className="field">
          <span>Theme</span>
          <select className="select" value={user.settings.theme} onChange={(e) => setSetting('theme', e.target.value)}>
            <option value="system">Follow system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </section>

      <section className="panel" style={{ display: 'grid', gap: 12 }}>
        <b>Deadline reminders</b>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
          <input type="checkbox" checked={user.settings.emailReminders} onChange={(e) => setSetting('emailReminders', e.target.checked)} />
          Email me a daily digest of close deadlines (8:00 AM)
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
          <input type="checkbox" checked={user.settings.weeklyDigest !== false} onChange={(e) => setSetting('weeklyDigest', e.target.checked)} />
          Every Sunday, email me up to 5 things I saved and never opened
        </label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
          Remind me
          {[7, 3, 1].map((d) => (
            <button key={d} className="filter-chip" aria-pressed={days.includes(d)} onClick={() => toggleDay(d)}>
              {d} day{d > 1 ? 's' : ''} before
            </button>
          ))}
        </div>
      </section>

      <CalendarSettings />

      <PublicPageSettings user={user} />

      <section className="panel" style={{ display: 'grid', gap: 12 }}>
        <b>Ways to save</b>
        <b style={{ fontSize: 14 }}>Emails</b>
        <EmailSaving user={user} />
        <WhatsAppSettings />
        {install && (
          <button className="btn" style={{ justifySelf: 'start' }} onClick={() => install.prompt()}>
            Install the app (adds Sortbox to the Share menu on Android)
          </button>
        )}
      </section>

      <section className="panel" style={{ display: 'grid', gap: 12 }}>
        <b>Your data</b>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a className="btn" href="/api/v1/export?format=json">
            <Download size={15} /> Export JSON
          </a>
          <a className="btn" href="/api/v1/export?format=csv">
            <Download size={15} /> Export CSV
          </a>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={logout}>
            <LogOut size={15} /> Log out
          </button>
          <button className="btn btn-danger" onClick={deleteAccount}>
            Delete account
          </button>
        </div>
      </section>
    </>
  );
}
