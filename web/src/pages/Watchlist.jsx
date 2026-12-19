// Watchlist: films and shows you saved, where to stream them, and a Watched tick.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, Popcorn, Tv } from 'lucide-react';
import { api } from '../lib/api.js';
import { useWatchlist } from '../features/hooks.js';
import { Thumb } from '../components/ItemCard.jsx';
import { CategoryChip } from '../components/CategoryChip.jsx';
import { useUi } from '../components/UiContext.jsx';
import { useToast } from '../components/Toasts.jsx';

export function WhereToWatch({ item }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [notOne, setNotOne] = useState(false);
  const media = item.media;

  const find = async (e) => {
    e.stopPropagation();
    setBusy(true);
    try {
      const r = await api.post(`/items/${item.id}/where-to-watch`);
      if (r.notOne) setNotOne(true);
      qc.invalidateQueries({ queryKey: ['items', 'watchlist'] });
      qc.invalidateQueries({ queryKey: ['item', item.id] });
    } catch (err) {
      toast.show(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (notOne) return <span className="muted" style={{ fontSize: 12 }}>Not about one film or show</span>;
  if (!media?.checkedAt)
    return (
      <button className="btn btn-sm" onClick={find} disabled={busy}>
        <Tv size={13} /> {busy ? 'Looking…' : 'Where to watch?'}
      </button>
    );
  return (
    <span className="providers" onClick={(e) => e.stopPropagation()}>
      {media.providers?.length ? (
        media.providers.map((p) => (
          <a key={p.name} href={media.link} target="_blank" rel="noopener noreferrer" title={`Watch on ${p.name}`} className="provider">
            {p.logo ? <img src={p.logo} alt={p.name} referrerPolicy="no-referrer" /> : p.name}
          </a>
        ))
      ) : (
        <a className="btn btn-sm btn-ghost" href={media.link} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={13} /> Find where to stream
        </a>
      )}
    </span>
  );
}

export function Watchlist() {
  const ui = useUi();
  const { data, isLoading } = useWatchlist();
  const [tab, setTab] = useState('to_watch');
  const items = data?.items || [];
  const watched = items.filter((i) => i.status === 'done');
  const toWatch = items.filter((i) => i.status !== 'done');
  const shown = tab === 'done' ? watched : toWatch;

  return (
    <>
      <div className="list-head">
        <h1 className="page-title" style={{ flex: 1 }}>
          Watchlist
        </h1>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === 'to_watch'} className={tab === 'to_watch' ? 'active' : ''} onClick={() => setTab('to_watch')}>
            To watch ({toWatch.length})
          </button>
          <button role="tab" aria-selected={tab === 'done'} className={tab === 'done' ? 'active' : ''} onClick={() => setTab('done')}>
            Watched ({watched.length})
          </button>
        </div>
      </div>
      {isLoading && <div className="sk" style={{ height: 160 }} />}
      {!isLoading && !shown.length && (
        <div className="empty">
          <b>
            <Popcorn size={16} style={{ verticalAlign: '-3px' }} /> {tab === 'done' ? 'Nothing watched yet.' : 'No films or shows saved yet.'}
          </b>
          <p className="muted">Save a trailer, review or "must watch" reel and it shows up here, with where to stream it.</p>
        </div>
      )}
      <div className="item-list grid">
        {shown.map((i) => (
          <div key={i.id} className={`card${i.status === 'done' ? ' done' : ''}`} onClick={() => ui.selectItem(i.id)} tabIndex={0} data-item-id={i.id}>
            <Thumb item={i} />
            <div className="card-body">
              <div className="card-title">
                {i.media?.title || i.content.title}
                {i.media?.year ? <span className="muted"> ({i.media.year})</span> : null}
              </div>
              {i.media?.title && i.content.title && i.media.title !== i.content.title && <div className="card-summary">{i.content.title}</div>}
              <div className="card-row">
                <CategoryChip item={i} />
                {i.media?.kind && <span className="chip">{i.media.kind === 'show' ? 'Show' : 'Film'}</span>}
              </div>
              <div className="watch-row">
                <WhereToWatch item={i} />
                <button
                  className={`btn btn-sm${i.status === 'done' ? ' btn-primary' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    ui.setStatus(i, i.status === 'done' ? 'to_watch' : 'done');
                  }}
                  aria-pressed={i.status === 'done'}
                >
                  <Check size={13} /> {i.status === 'done' ? 'Watched' : 'Mark watched'}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
