// Public "Sortbox picks" page: /u/<handle>. The items someone starred as their
// best finds, grouped by category. No login. Read-only.
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Copy, ExternalLink, Star } from 'lucide-react';
import { TYPES } from '../lib/constants.js';
import { defaultImage } from '../lib/defaultImages.js';

export function PublicPicks() {
  const { handle } = useParams();
  const [state, setState] = useState({ loading: true });
  const [group, setGroup] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/v1/public/u/${encodeURIComponent(handle)}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body?.error?.message || 'This page does not exist');
        return body;
      })
      .then((data) => live && setState({ data }))
      .catch((e) => live && setState({ error: e.message }));
    return () => {
      live = false;
    };
  }, [handle]);

  useEffect(() => {
    if (state.data) document.title = `${state.data.name}'s picks · Sortbox`;
  }, [state.data]);

  const { data, error, loading } = state;
  const groups = useMemo(() => {
    const counts = new Map();
    for (const i of data?.items || []) counts.set(i.group, (counts.get(i.group) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);
  const shown = (data?.items || []).filter((i) => !group || i.group === group);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the address bar has it */
    }
  };

  return (
    <div className="public-page">
      <header className="public-head">
        <Link to="/" className="brand">
          Sortbox
        </Link>
        <Link to="/signup" className="btn btn-sm">
          Make your own
        </Link>
      </header>
      {loading && <div className="sk" style={{ height: 160 }} />}
      {error && (
        <div className="empty">
          <b>{error}</b>
          <p className="muted">The link may be wrong, or its owner turned the page off.</p>
        </div>
      )}
      {data && (
        <>
          <div className="picks-head">
            <div className="picks-avatar" aria-hidden="true">
              {(data.name || '?').trim()[0]?.toUpperCase()}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h1 className="page-title">{data.name}'s picks</h1>
              <p className="muted" style={{ fontSize: 13 }}>
                {data.bio || `The best things ${data.name.split(' ')[0]} saved on Sortbox.`}
              </p>
            </div>
            <button className="btn btn-sm" onClick={copy}>
              <Copy size={13} /> {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>

          {groups.length > 1 && (
            <div className="filters" role="group" aria-label="Topics">
              <button className="filter-chip" aria-pressed={!group} onClick={() => setGroup('')}>
                All {data.items.length}
              </button>
              {groups.map(([g, n]) => (
                <button key={g} className="filter-chip" aria-pressed={group === g} onClick={() => setGroup(group === g ? '' : g)}>
                  {g} {n}
                </button>
              ))}
            </div>
          )}

          {!data.items.length && (
            <div className="empty">
              <b>No picks yet.</b>
            </div>
          )}
          <div className="item-list grid">
            {shown.map((i) => (
              <article key={i.id} className="card">
                <div className="thumb">
                  <img
                    src={i.picture || defaultImage({ category: { name: i.group } })}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.src = defaultImage({ category: { name: i.group } });
                    }}
                  />
                </div>
                <div className="card-body">
                  <div className="card-title">{i.title}</div>
                  {i.summary && i.summary !== i.title && <div className="card-summary">{i.summary}</div>}
                  <div className="card-row">
                    <span className="chip">{i.group}</span>
                    {i.type && TYPES[i.type] && <span className="chip chip-outline">{TYPES[i.type]}</span>}
                  </div>
                  {i.url && (
                    <a className="btn btn-sm" href={i.url} target="_blank" rel="noopener noreferrer nofollow" style={{ justifySelf: 'start' }}>
                      <ExternalLink size={13} /> Open
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
          <p className="meta" style={{ textAlign: 'center' }}>
            <Star size={12} style={{ verticalAlign: '-2px' }} /> Picked on Sortbox, the app that sorts everything you save.
          </p>
        </>
      )}
    </div>
  );
}
