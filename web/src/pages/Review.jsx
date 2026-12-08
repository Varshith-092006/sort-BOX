// Needs review: one item at a time. Top 3 suggestions as big buttons (keys 1/2/3), plus "Other…".
import { useEffect, useMemo, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { useCategories, useReviewItems, useUpdateItem } from '../features/hooks.js';
import { SOURCES, areaShort } from '../lib/constants.js';
import { itemImage, timeAgo } from '../lib/format.js';
import { SourceIcon } from '../components/SourceIcon.jsx';
import { useUi } from '../components/UiContext.jsx';
import { useToast } from '../components/Toasts.jsx';

export function Review() {
  const ui = useUi();
  const toast = useToast();
  const { data, isLoading } = useReviewItems();
  const { data: cats } = useCategories();
  const update = useUpdateItem();
  const [skipped, setSkipped] = useState(() => new Set());
  const [doneCount, setDoneCount] = useState(0);

  const queue = (data?.items || []).filter((i) => !skipped.has(i.id) && ['needs_review', 'failed'].includes(i.pipeline));
  const item = queue[0];

  const options = useMemo(() => {
    if (!item || !cats) return [];
    const byId = new Map(cats.categories.map((c) => [c.id, c]));
    const list = [];
    const suggested = item.ai.suggestedCategory;
    const existing = suggested && cats.categories.find((c) => c.name.toLowerCase() === suggested.toLowerCase());
    if (suggested && !existing) list.push({ newCategory: { name: suggested, area: item.ai.suggestedArea || 'other' }, label: suggested, area: item.ai.suggestedArea || 'other', isNew: true });
    for (const id of [item.categoryHint?.id, ...item.ai.alternatives].filter(Boolean)) {
      const c = byId.get(id);
      if (c && !list.some((o) => o.categoryId === c.id)) list.push({ categoryId: c.id, label: c.name, area: c.area });
    }
    return list.slice(0, 3);
  }, [item, cats]);

  const pick = (option) => {
    if (!item) return;
    update.mutate(
      { id: item.id, ...(option.newCategory ? { newCategory: option.newCategory } : { categoryId: option.categoryId }) },
      {
        onSuccess: () => {
          setDoneCount((n) => n + 1);
          toast.show(`Put in ${option.label}`, { duration: 2000 });
        },
        onError: (e) => toast.show(e.message),
      },
    );
  };

  useEffect(() => {
    const onKey = (e) => {
      if (!item || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (document.querySelector('.overlay')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= options.length) pick(options[n - 1]);
      else if (e.key === 'o' || e.key === String(options.length + 1)) ui.openMove([item]);
      else if (e.key === 's') setSkipped((s) => new Set(s).add(item.id));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (isLoading) return <div className="sk" style={{ height: 240 }} />;

  const total = doneCount + queue.length;

  return (
    <>
      <div className="list-head">
        <h1 className="page-title" style={{ flex: 1 }}>
          Needs review
        </h1>
        {queue.length > 0 && <span className="meta">{queue.length} left</span>}
      </div>
      {total > 0 && (
        <div className="progress" aria-hidden="true">
          <div style={{ width: `${(doneCount / total) * 100}%` }} />
        </div>
      )}

      {!item ? (
        <div className="empty">
          <b>All sorted.</b>
          <p className="muted">Nothing needs your help right now.</p>
        </div>
      ) : (
        <section className="panel review-card" aria-live="polite">
          <div style={{ display: 'flex', gap: 12, alignItems: 'start' }}>
            <div className="thumb" style={{ width: 120, flexShrink: 0 }}>
              {itemImage(item) ? <img src={itemImage(item)} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <SourceIcon item={item} size={22} />}
            </div>
            <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
              <b style={{ fontSize: 15 }}>{item.content.title || item.input.canonicalUrl || 'Saved item'}</b>
              {item.ai.summary && <span className="muted" style={{ fontSize: 14 }}>{item.ai.summary}</span>}
              {item.input.userNote && <span style={{ fontSize: 14 }}>Note: {item.input.userNote}</span>}
              <span className="meta">
                {SOURCES[item.source]} · {timeAgo(item.createdAt)}
              </span>
              {item.input.url && (
                <a className="meta mono" href={item.input.url} target="_blank" rel="noopener noreferrer">
                  {item.input.url}
                </a>
              )}
            </div>
          </div>

          {item.pipeline === 'failed' ? (
            <div className="hint-box">
              <span>
                <span className="chip chip-danger">Couldn't read this</span> {item.pipelineError}
              </span>
              <button className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => ui.retry(item)}>
                <RotateCw size={13} /> Retry
              </button>
            </div>
          ) : (
            <p className="meta">Where does this go?</p>
          )}

          <div className="review-options">
            {options.map((o, i) => (
              <button key={o.label} className="review-option" onClick={() => pick(o)}>
                <kbd>{i + 1}</kbd>
                <span style={{ flex: 1 }}>
                  {o.isNew ? 'New: ' : ''}
                  {o.label}
                </span>
                <span className="chip" data-area={o.area}>
                  {areaShort(o.area)}
                </span>
              </button>
            ))}
            <button className="review-option" onClick={() => ui.openMove([item])}>
              <kbd>{options.length + 1}</kbd> Other…
            </button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setSkipped((s) => new Set(s).add(item.id))}>
              Skip for now <kbd>S</kbd>
            </button>
            <button className="btn btn-ghost btn-sm btn-danger" onClick={() => ui.remove(item)}>
              Delete
            </button>
          </div>
        </section>
      )}
    </>
  );
}
