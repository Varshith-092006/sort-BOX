// Settings: theme, reminders, forwarding email, packs, export, log out, delete account.
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, LogOut } from 'lucide-react';
import { api } from '../lib/api.js';
import { BRANCHES } from '../lib/constants.js';
import { useMe, useUpdateMe } from '../features/hooks.js';
import { ForwardingEmail, useInstallPrompt } from './Onboarding.jsx';
import { useToast } from '../components/Toasts.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';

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
        <label className="field">
          <span>Branch</span>
          <select className="select" value={user.branch || ''} onChange={(e) => update.mutate({ branch: e.target.value })}>
            <option value="" disabled>
              Choose…
            </option>
            {BRANCHES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" style={{ justifySelf: 'start' }} onClick={() => navigate('/onboarding')}>
          Add starter packs
        </button>
      </section>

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
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
          Remind me
          {[7, 3, 1].map((d) => (
            <button key={d} className="filter-chip" aria-pressed={days.includes(d)} onClick={() => toggleDay(d)}>
              {d} day{d > 1 ? 's' : ''} before
            </button>
          ))}
        </div>
      </section>

      <section className="panel" style={{ display: 'grid', gap: 12 }}>
        <b>Ways to save</b>
        <p className="muted" style={{ fontSize: 14 }}>Forward emails (job mails, newsletters) to your private address:</p>
        <ForwardingEmail user={user} />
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
