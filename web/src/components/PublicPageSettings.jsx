// "Sortbox picks": a public page of the items the user starred, at /u/<handle>.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Star } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './Toasts.jsx';

const suggestHandle = (name) =>
  (name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || '';

export function PublicPageSettings({ user }) {
  const qc = useQueryClient();
  const toast = useToast();
  const page = user.publicPage;
  const [handle, setHandle] = useState(page?.handle || suggestHandle(user.name));
  const [bio, setBio] = useState(page?.bio || '');
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({ queryKey: ['public-page'], queryFn: () => api.get('/me/public-page') });
  const picks = data?.picks ?? 0;
  const url = page?.handle ? `${window.location.origin}/u/${page.handle}` : null;

  const save = async (enabled, message) => {
    setBusy(true);
    try {
      const r = await api.put('/me/public-page', { handle, bio, enabled });
      qc.setQueryData(['me'], r.user);
      qc.setQueryData(['public-page'], { picks: r.picks });
      toast.show(message);
    } catch (e) {
      toast.show(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" style={{ display: 'grid', gap: 12 }}>
      <b>
        <Star size={15} style={{ verticalAlign: '-2px' }} /> Your public picks page
      </b>
      <p className="muted" style={{ fontSize: 14 }}>
        A page of your best finds, like “My best DSA resources”, to share on LinkedIn or WhatsApp. Star an item (☆ at the top of its details)
        to add it. Only titles, short summaries, links and pictures show, never your notes. You have <b>{picks}</b> pick{picks === 1 ? '' : 's'}.
      </p>
      <label className="field">
        <span>Page address</span>
        <div className="handle-input">
          <span className="muted">{window.location.host}/u/</span>
          <input className="input" value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase())} maxLength={30} placeholder="your-name" aria-label="Page name" />
        </div>
      </label>
      <label className="field">
        <span>One line about you (optional)</span>
        <input className="input" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={200} placeholder="e.g. CSE final year. Things that helped me get placed." />
      </label>
      {page?.enabled && url && (
        <div style={{ display: 'flex', gap: 8 }}>
          <a className="input mono" href={url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, display: 'flex', alignItems: 'center', overflow: 'hidden' }}>
            {url}
          </a>
          <button
            className="btn"
            onClick={() =>
              navigator.clipboard
                .writeText(url)
                .then(() => toast.show('Link copied'))
                .catch(() => toast.show('Could not copy'))
            }
          >
            <Copy size={14} /> Copy
          </button>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {page?.enabled ? (
          <>
            <button className="btn" disabled={busy || handle.length < 3} onClick={() => save(true, 'Saved')}>
              Save changes
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => save(false, 'Your page is hidden now')}>
              Hide my page
            </button>
          </>
        ) : (
          <button className="btn btn-primary" disabled={busy || handle.length < 3} onClick={() => save(true, 'Your page is live')}>
            Turn on my page
          </button>
        )}
      </div>
    </section>
  );
}
