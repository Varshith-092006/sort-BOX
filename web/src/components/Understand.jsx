// "Understand this": Key points (with jump-to times for YouTube videos) and
// Explain simply (3 lines, or in plain words). Made on request, then kept.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Lightbulb, ListChecks, RotateCw } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './Toasts.jsx';

function formatTime(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function videoAt(item, seconds) {
  const url = item.input.url || item.input.canonicalUrl || '';
  try {
    const u = new URL(url.includes('youtube.com/watch') ? url : item.input.canonicalUrl);
    u.searchParams.set('t', `${seconds}s`);
    return u.toString();
  } catch {
    return null;
  }
}

const TABS = [
  ['points', 'Key points'],
  ['short', 'In 3 lines'],
  ['simple', 'Simply'],
];

export function Understand({ item }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState(item.keyPoints ? 'points' : item.explain ? 'short' : null);
  const [busy, setBusy] = useState(null);
  const isVideo = item.source === 'youtube' || item.source === 'instagram';

  // target: the tab to show when it is ready.
  const run = async (kind, refresh = false, target = kind === 'points' ? 'points' : 'short') => {
    setBusy(kind);
    try {
      const r = await api.post(`/items/${item.id}/${kind === 'points' ? 'key-points' : 'explain'}`, { refresh });
      qc.setQueryData(['item', item.id], (old) => (old ? { ...old, item: r.item } : old));
      setTab(target);
    } catch (e) {
      toast.show(e.message);
      // Nothing to show on that tab: go back to what we have.
      if (kind === 'points' && !item.keyPoints) setTab(item.explain ? 'short' : null);
      if (kind === 'explain' && !item.explain) setTab(item.keyPoints ? 'points' : null);
    } finally {
      setBusy(null);
    }
  };

  const open = (key) => {
    if (key === 'points' && !item.keyPoints) {
      setTab('points');
      return run('points');
    }
    if (key !== 'points' && !item.explain) {
      setTab(key);
      return run('explain', false, key);
    }
    setTab(key);
  };

  if (!tab && !busy) {
    return (
      <div className="understand-start">
        <button className="btn" onClick={() => open('points')}>
          <ListChecks size={14} /> {isVideo ? 'Key points of the video' : 'Key points'}
        </button>
        <button className="btn" onClick={() => open('short')}>
          <Lightbulb size={14} /> Explain simply
        </button>
      </div>
    );
  }

  const kp = item.keyPoints;
  const ex = item.explain;
  const loading = (tab === 'points' && busy === 'points') || (tab !== 'points' && busy === 'explain');

  return (
    <section className="understand" aria-label="Understand this">
      <div className="seg" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => open(key)} disabled={!!busy}>
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted understand-loading">{tab === 'points' ? (isVideo ? 'Watching it for you…' : 'Reading it for you…') : 'Writing it simply…'}</p>
      ) : tab === 'points' && kp ? (
        <>
          {kp.tldr && <p className="understand-tldr">{kp.tldr}</p>}
          <ol className="key-points">
            {kp.points.map((p, i) => (
              <li key={i}>
                {kp.timed && p.at != null && videoAt(item, p.at) ? (
                  <a className="time-chip" href={videoAt(item, p.at)} target="_blank" rel="noopener noreferrer" title="Play from here">
                    {formatTime(p.at)}
                  </a>
                ) : null}
                <span>{p.text}</span>
              </li>
            ))}
          </ol>
        </>
      ) : tab !== 'points' && ex ? (
        <div className="understand-text">
          {(tab === 'short' ? ex.short : ex.simple)
            ?.split(/\n+/)
            .filter(Boolean)
            .map((line, i) => (
              <p key={i}>{line}</p>
            ))}
        </div>
      ) : null}

      {!loading && ((tab === 'points' && kp) || (tab !== 'points' && ex)) && (
        <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => run(tab === 'points' ? 'points' : 'explain', true, tab)} disabled={!!busy}>
          <RotateCw size={12} /> Make again
        </button>
      )}
    </section>
  );
}
