// Share a category as a read-only link (anyone with it can look, no login needed).
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, Link2Off, Share2, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './Toasts.jsx';

export function ShareCategoryButton({ category }) {
  const [open, setOpen] = useState(false);
  if (!category) return null;
  return (
    <>
      <button className="btn btn-sm" onClick={() => setOpen(true)} title="Share this category">
        <Share2 size={14} /> {category.shareUrl ? 'Shared' : 'Share'}
      </button>
      {open && <ShareCategoryDialog category={category} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareCategoryDialog({ category, onClose }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const url = category.shareUrl;

  const call = async (fn, message) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['categories'] });
      if (message) toast.show(message);
    } catch (e) {
      toast.show(e.message);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.show('Link copied');
    } catch {
      toast.show('Could not copy. Select the link and copy it.');
    }
  };
  const shareNative = () =>
    navigator.share?.({ title: `${category.name} · Sortbox`, text: `My saved ${category.name} on Sortbox`, url }).catch(() => {});

  return (
    <div className="overlay sheet-on-mobile" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={`Share ${category.name}`}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="dialog-head">
          <h2>Share {category.name}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {!url ? (
          <>
            <p className="muted" style={{ fontSize: 13 }}>
              Make a link anyone can open to see what is in <b>{category.name}</b>: titles, short summaries, links and pictures. They can't
              change anything, and they don't see your notes, emails' text, or your other categories. You can turn the link off any time.
            </p>
            <div className="dialog-actions">
              <button className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button className="btn btn-primary" disabled={busy} onClick={() => call(() => api.post(`/categories/${category.id}/share`), 'Link ready')}>
                <Share2 size={14} /> Make a link
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Share link" />
              <button className="btn" onClick={copy}>
                <Copy size={14} /> Copy
              </button>
            </div>
            <p className="muted" style={{ fontSize: 13 }}>
              Anyone with this link sees this category, and new items you save here show up there too.
            </p>
            <div className="dialog-actions" style={{ justifyContent: 'space-between' }}>
              <button
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => call(() => api.del(`/categories/${category.id}/share`), 'Link turned off')}
              >
                <Link2Off size={14} /> Stop sharing
              </button>
              {navigator.share && (
                <button className="btn btn-primary" onClick={shareNative}>
                  <Share2 size={14} /> Send…
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
