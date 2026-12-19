// Public page for a shared category: /s/<token>. No login. Read-only.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { AREA_LABEL, TYPES } from '../lib/constants.js';
import { defaultImage } from '../lib/defaultImages.js';

const dateText = (d, withTime) =>
  new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) });

export function SharedCategory() {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    let live = true;
    fetch(`/api/v1/shared/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body?.error?.message || 'This link does not work any more');
        return body;
      })
      .then((data) => live && setState({ data }))
      .catch((e) => live && setState({ error: e.message }));
    return () => {
      live = false;
    };
  }, [token]);

  useEffect(() => {
    if (state.data) document.title = `${state.data.category.name} · shared on Sortbox`;
  }, [state.data]);

  const { data, error, loading } = state;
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
          <p className="muted">The person who shared it may have turned the link off.</p>
        </div>
      )}
      {data && (
        <>
          <div>
            <div className="section-label">{AREA_LABEL[data.category.area] || ''}</div>
            <h1 className="page-title">{data.category.name}</h1>
            <p className="muted" style={{ fontSize: 13 }}>
              {data.sharedBy} shared {data.items.length} saved {data.items.length === 1 ? 'item' : 'items'} with you.
            </p>
          </div>
          {!data.items.length && (
            <div className="empty">
              <b>Nothing here yet.</b>
            </div>
          )}
          <div className="item-list grid">
            {data.items.map((i) => (
              <article key={i.id} className="card">
                <div className="thumb">
                <img
                  src={i.picture || defaultImage({ category: data.category })}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.src = defaultImage({ category: data.category });
                  }}
                />
                </div>
                <div className="card-body">
                  <div className="card-title">{i.title}</div>
                  {i.summary && i.summary !== i.title && <div className="card-summary">{i.summary}</div>}
                  <div className="card-row">
                    {i.type && TYPES[i.type] && <span className="chip">{TYPES[i.type]}</span>}
                    {i.deadline && <span className="chip">Due {dateText(i.deadline)}</span>}
                    {i.event && <span className="chip">{dateText(i.event.at, i.event.hasTime)}</span>}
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
        </>
      )}
    </div>
  );
}
