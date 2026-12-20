// Detail panel: slides in on desktop, full screen on mobile.
import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, Check, ChevronLeft, ExternalLink, Pin, PinOff, RotateCw, Star, Trash2, X } from 'lucide-react';
import { useItem, useMe, useUpdateItem } from '../features/hooks.js';
import { api } from '../lib/api.js';
import { ShoppingListButton, isRecipe } from './ShoppingListDialog.jsx';
import { WhereToWatch } from '../pages/Watchlist.jsx';
import { ResumeMatch } from './ResumeMatch.jsx';
import { Understand } from './Understand.jsx';
import { deadlineCalendarLink, eventCalendarLink } from '../lib/calendar.js';
import { STAGES } from '../pages/Applications.jsx';
import { SOURCES, STATUSES, TYPES, JOB_TYPES, areaShort } from '../lib/constants.js';
import { isoDate, timeAgo } from '../lib/format.js';
import { CategoryChip, DeadlineChip, EventChip } from './CategoryChip.jsx';
import { SourceIcon } from './SourceIcon.jsx';
import { useUi } from './UiContext.jsx';
import { useToast } from './Toasts.jsx';
import { useConfirm } from './ConfirmDialog.jsx';

function NoteEditor({ item }) {
  const update = useUpdateItem();
  const [note, setNote] = useState(item.input.userNote || '');
  const [saved, setSaved] = useState(false);
  const timer = useRef(null);

  useEffect(() => setNote(item.input.userNote || ''), [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-saves 600 ms after you stop typing.
  const onChange = (value) => {
    setNote(value);
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      update.mutate({ id: item.id, note: value }, { onSuccess: () => setSaved(true) });
    }, 600);
  };

  return (
    <label className="field">
      <span>
        Your note {saved && <span className="muted">· saved</span>}
      </span>
      <textarea className="textarea" rows={3} value={note} maxLength={1000} onChange={(e) => onChange(e.target.value)} placeholder="Add a note…" />
    </label>
  );
}

export function ItemDetail({ id }) {
  const ui = useUi();
  const toast = useToast();
  const { data, isLoading, error } = useItem(id);
  const update = useUpdateItem();
  const confirm = useConfirm();
  const item = data?.item;
  const { data: me } = useMe();

  useEffect(() => {
    if (error) ui.selectItem(null);
  }, [error]); // eslint-disable-line react-hooks/exhaustive-deps

  // Remember that it was opened ("you forgot these" only shows items never opened).
  useEffect(() => {
    if (id) api.post(`/items/${id}/opened`).catch(() => {});
  }, [id]);

  if (isLoading || !item) {
    return (
      <aside className="detail" aria-label="Item details">
        <div className="detail-body">
          <div className="sk" style={{ aspectRatio: '16 / 9' }} />
          <div className="sk" style={{ height: 18, width: '70%' }} />
        </div>
      </aside>
    );
  }

  const isJob = JOB_TYPES.includes(item.ai.type);
  const sorting = ['queued', 'extracting', 'classifying'].includes(item.pipeline);
  const link = item.input.url || item.input.canonicalUrl;
  const fileUrl = item.input.hasFile ? `/api/v1/items/${item.id}/file` : null;
  const patch = (body, message) =>
    update.mutate({ id: item.id, ...body }, { onSuccess: () => message && toast.show(message), onError: (e) => toast.show(e.message) });

  return (
    <aside className="detail" aria-label="Item details">
      <div className="detail-head">
        <button className="icon-btn" onClick={() => ui.selectItem(null)} aria-label="Back">
          <ChevronLeft size={18} />
        </button>
        <span className="meta" style={{ flex: 1 }}>
          {sorting ? 'Sorting…' : `Saved ${timeAgo(item.createdAt)} ago`}
        </span>
        <button
          className={`icon-btn${item.picked ? ' on' : ''}`}
          onClick={() =>
            patch(
              { picked: !item.picked },
              item.picked
                ? 'Removed from your picks'
                : me?.publicPage?.enabled
                  ? 'Added to your public picks page'
                  : 'Added to your picks. Turn on your public page in Settings to share them.',
            )
          }
          aria-label={item.picked ? 'Remove from my picks' : 'Add to my picks'}
          aria-pressed={item.picked}
          title={item.picked ? 'Remove from my picks' : 'Add to my picks (your public page)'}
        >
          <Star size={16} fill={item.picked ? 'currentColor' : 'none'} />
        </button>
        <button className="icon-btn" onClick={() => patch({ pinned: !item.pinned })} aria-label={item.pinned ? 'Unpin' : 'Pin'} title={item.pinned ? 'Unpin' : 'Pin'}>
          {item.pinned ? <PinOff size={16} /> : <Pin size={16} />}
        </button>
        <button
          className="icon-btn"
          onClick={async () => {
            const ok = await confirm({
              tone: 'danger',
              title: 'Delete this item?',
              message: `“${item.content.title || 'This item'}” will be removed from Sortbox. This can't be undone.`,
              confirmLabel: 'Delete item',
            });
            if (ok) ui.remove(item);
          }}
          aria-label="Delete item"
          title="Delete"
        >
          <Trash2 size={16} />
        </button>
        <button className="icon-btn" onClick={() => ui.selectItem(null)} aria-label="Close">
          <X size={16} />
        </button>
      </div>

      <div className="detail-body">
        {item.input.kind === 'image' && fileUrl ? (
          // Uploaded screenshot: show all of it (tap to open full size)
          <a className="screenshot" href={fileUrl} target="_blank" rel="noopener noreferrer" title="Open full size">
            <img
              src={fileUrl}
              alt={item.content.title || 'Screenshot'}
              onError={(e) => e.currentTarget.parentElement.classList.add('missing')}
            />
            <span className="screenshot-missing">This image is no longer available</span>
          </a>
        ) : item.content.thumbnailUrl ? (
          <div className="thumb">
            <img
              src={item.content.thumbnailUrl}
              alt={item.content.title || ''}
              referrerPolicy="no-referrer"
              onError={(e) => (e.currentTarget.parentElement.style.display = 'none')}
            />
          </div>
        ) : null}

        <div style={{ display: 'grid', gap: 6 }}>
          <h2 style={{ fontSize: 17, lineHeight: '24px', fontWeight: 600 }}>{item.content.title || 'Reading…'}</h2>
          <div className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <SourceIcon item={item} size={14} />
            {[SOURCES[item.source], item.content.author].filter(Boolean).join(' · ')}
          </div>
        </div>

        {item.pipeline === 'failed' && (
          <div className="hint-box">
            <span>
              <span className="chip chip-danger">Couldn't read this</span> {item.pipelineError}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-sm" onClick={() => ui.retry(item)}>
                <RotateCw size={13} /> Retry
              </button>
              <button className="btn btn-sm" onClick={() => ui.openMove([item])}>
                Sort myself
              </button>
            </div>
          </div>
        )}

        {item.categoryHintName && item.category && (
          <div className="hint-box">
            <span>
              Put in <b>{item.category.name}</b>. New category <b>{item.categoryHintName}</b> instead?
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-sm" onClick={() => patch({ newCategory: { name: item.categoryHintName, area: item.category.area } }, `Created ${item.categoryHintName}`)}>
                Create {item.categoryHintName}
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => patch({ dismissHint: true })}>
                Keep in {item.category.name}
              </button>
            </div>
          </div>
        )}

        {item.pipeline === 'ready' && <Understand item={item} key={item.id} />}

        {isJob && item.pipeline === 'ready' && <ResumeMatch item={item} />}

        {isRecipe(item) && item.pipeline === 'ready' && (
          <ShoppingListButton recipes={[item]} label="Make a shopping list" className="btn" />
        )}

        {item.similarTo && (
          // Same meaning as something saved earlier (from any link).
          <div className="hint-box">
            <span>
              You saved something like this before: <b>{item.similarTo.title}</b>
            </span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-sm" onClick={() => ui.selectItem(item.similarTo.id)}>
                Open it
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => patch({ notDuplicate: true }, 'Kept both')}>
                Keep both
              </button>
              <button
                className="btn btn-sm btn-ghost"
                onClick={async () => {
                  const ok = await confirm({ tone: 'danger', title: 'Delete this copy?', message: 'The older one stays in Sortbox.', confirmLabel: 'Delete this one' });
                  if (ok) ui.remove(item);
                }}
              >
                Delete this one
              </button>
            </div>
          </div>
        )}

        {item.pipeline === 'ready' && item.category && item.ai.model && !item.checkedAt && !item.categoryHintName && (
          // One tap tells Sortbox it got this right (or opens Move). Each answer is
          // counted in the live accuracy (Settings) and makes this item a trusted example.
          <div className="hint-box check-box">
            <span>
              Right category? Sortbox put this in <b>{item.category.name}</b>.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-sm" onClick={() => patch({ checked: true }, 'Thanks! Sortbox will use this as an example.')}>
                <Check size={13} /> Yes, it's right
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => ui.openMove([item])}>
                No, move it
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gap: 10 }}>
          <div className="detail-row">
            <span>Category</span>
            <button className="btn" style={{ justifyContent: 'space-between' }} onClick={() => ui.openMove([item])} disabled={sorting}>
              <CategoryChip item={item} />
              <span className="meta">Change</span>
            </button>
          </div>
          <div className="detail-row">
            <span>Status</span>
            <select className="select" value={item.status} onChange={(e) => ui.setStatus(item, e.target.value)}>
              {Object.entries(STATUSES).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {item.media?.title && (
            <div className="detail-row">
              <span>Watch</span>
              <span style={{ display: 'grid', gap: 6 }}>
                <span>
                  {item.media.title}
                  {item.media.year ? ` (${item.media.year})` : ''}
                </span>
                <WhereToWatch item={item} />
              </span>
            </div>
          )}
          {item.ai.type && (
            <div className="detail-row">
              <span>Type</span>
              <span>{TYPES[item.ai.type]}</span>
            </div>
          )}
          {item.event && (
            <div className="detail-row">
              <span>Event</span>
              <span style={{ display: 'grid', gap: 4 }}>
                <span>
                  <b style={{ fontWeight: 500 }}>{item.event.title}</b> ·{' '}
                  {new Date(item.event.at).toLocaleString(undefined, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    ...(item.event.hasTime ? { hour: 'numeric', minute: '2-digit' } : {}),
                  })}
                </span>
                <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <EventChip event={item.event} />
                  <a className="cal-link" href={eventCalendarLink(item)} target="_blank" rel="noopener noreferrer">
                    <CalendarPlus size={13} /> Add to Google Calendar
                  </a>
                </span>
              </span>
            </div>
          )}
          {(isJob || item.job?.deadline) && (
            <>
              {isJob && (
                <div className="detail-row">
                  <span>Stage</span>
                  <select
                    className="select"
                    value={item.application?.stage || (item.status === 'applied' ? 'applied' : 'saved')}
                    onChange={(e) => patch({ stage: e.target.value }, 'Moved on your Applications board')}
                  >
                    {STAGES.map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {item.job?.company && (
                <div className="detail-row">
                  <span>Company</span>
                  <span>{[item.job.company, item.job.role, item.job.location].filter(Boolean).join(' · ')}</span>
                </div>
              )}
              <div className="detail-row">
                <span>Deadline</span>
                <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="date"
                    className="input"
                    style={{ width: 160 }}
                    value={isoDate(item.job?.deadline)}
                    onChange={(e) => patch({ deadline: e.target.value || null }, e.target.value ? 'Deadline saved' : 'Deadline removed')}
                    aria-label="Deadline"
                  />
                  <DeadlineChip deadline={item.job?.deadline} />
                  {item.job?.deadline && (
                    <a className="cal-link" href={deadlineCalendarLink(item)} target="_blank" rel="noopener noreferrer">
                      <CalendarPlus size={13} /> Add to Google Calendar
                    </a>
                  )}
                </span>
              </div>
            </>
          )}
          {!isJob && !item.job?.deadline && !sorting && (
            <div className="detail-row">
              <span>Deadline</span>
              <input
                type="date"
                className="input"
                style={{ width: 160 }}
                value=""
                onChange={(e) => e.target.value && patch({ deadline: e.target.value }, 'Deadline saved')}
                aria-label="Add a deadline"
              />
            </div>
          )}
        </div>

        {item.ai.summary && (
          <div className="field">
            <span>Summary</span>
            <p style={{ fontSize: 14 }}>{item.ai.summary}</p>
          </div>
        )}
        {item.ai.tags.length > 0 && (
          <div className="card-row">
            {item.ai.tags.map((t) => (
              <span key={t} className="chip chip-outline">
                #{t}
              </span>
            ))}
          </div>
        )}
        {item.ai.reason && item.category && (
          <p className="why">
            Why here? {item.ai.reason}
            {item.ai.confidence != null && ` (${Math.round(item.ai.confidence * 100)}% sure)`}
          </p>
        )}

        <NoteEditor item={item} />

        {item.input.text && item.input.kind !== 'url' && (
          <details>
            <summary className="meta" style={{ cursor: 'pointer' }}>
              Saved text
            </summary>
            <p style={{ fontSize: 14, whiteSpace: 'pre-wrap', marginTop: 8 }}>{item.input.text}</p>
          </details>
        )}
        {!item.input.text && item.content.textPreview && (
          <details>
            <summary className="meta" style={{ cursor: 'pointer' }}>
              Preview
            </summary>
            <p style={{ fontSize: 14, whiteSpace: 'pre-wrap', marginTop: 8 }}>{item.content.textPreview}</p>
          </details>
        )}
        {link && <p className="mono muted">{link}</p>}

        <div className="detail-actions">
          {(link || fileUrl) && (
            <a className="btn btn-primary" href={link || fileUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={15} /> Open original
            </a>
          )}
          {isJob && item.status !== 'applied' ? (
            <button className="btn" onClick={() => ui.setStatus(item, 'applied')}>
              Mark applied
            </button>
          ) : (
            item.status !== 'done' && (
              <button className="btn" onClick={() => ui.setStatus(item, 'done')}>
                Mark done
              </button>
            )
          )}
        </div>
        {item.category && <p className="meta">In {areaShort(item.category.area)} → {item.category.name}</p>}
      </div>
    </aside>
  );
}
