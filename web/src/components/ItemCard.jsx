// Item card anatomy (Section 12.8): thumbnail, title (2 lines), one-line summary,
// area · category chip + tags, source · author · time, status.
import { memo, useEffect, useRef, useState } from 'react';
import { Check, Pin, RotateCw } from 'lucide-react';
import { SOURCES, STATUSES, JOB_TYPES } from '../lib/constants.js';
import { itemImage, timeAgo } from '../lib/format.js';
import { SourceIcon } from './SourceIcon.jsx';
import { defaultImage } from '../lib/defaultImages.js';
import { CategoryChip, DeadlineChip, EventChip } from './CategoryChip.jsx';

// Our own server (/api/...) can be slow to wake up, so those images are retried
// a few times (after 2, 4 and 6 seconds). Links to other sites are tried once:
// if they are dead (e.g. an expired Instagram link) retrying won't help.
const IMAGE_RETRIES = 3;

export function Thumb({ item, eager }) {
  const base = itemImage(item);
  const ownImage = base?.startsWith('/');
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState('loading'); // loading | ok | broken
  const timer = useRef(null);

  // A different image (e.g. the item was just sorted) gets a fresh start.
  useEffect(() => {
    setAttempt(0);
    setState('loading');
    return () => clearTimeout(timer.current);
  }, [base]);

  const onError = () => {
    if (!ownImage || attempt >= IMAGE_RETRIES) return setState('broken');
    timer.current = setTimeout(() => setAttempt((a) => a + 1), 2000 * (attempt + 1));
  };

  const src = base && attempt ? `${base}${base.includes('?') ? '&' : '?'}retry=${attempt}` : base;
  const showReal = src && state !== 'broken';

  // Underneath: the category's default photo (in grey, colour on hover) with a small
  // badge for where it came from — or just the icon while still sorting. The real
  // picture covers it only once it has actually loaded, so a dead link never shows.
  const fallback = defaultImage(item);
  return (
    <div className={`thumb${state === 'ok' ? '' : fallback ? ' thumb-default' : ''}`}>
      {state !== 'ok' &&
        (fallback ? (
          <>
            <img src={fallback} alt="" loading={eager ? 'eager' : 'lazy'} aria-hidden="true" />
            <span className="thumb-badge" aria-hidden="true">
              <SourceIcon item={item} size={13} />
            </span>
          </>
        ) : (
          <SourceIcon item={item} size={22} />
        ))}
      {showReal && (
        <img
          key={src}
          src={src}
          alt={item.content?.title || ''}
          loading={eager ? 'eager' : 'lazy'}
          referrerPolicy="no-referrer"
          className={state === 'ok' ? '' : 'thumb-pending'}
          onLoad={() => setState('ok')}
          onError={onError}
        />
      )}
    </div>
  );
}

function ItemCardInner({ item, eager, selected, checked, selectMode, onOpen, onToggleCheck, onRetry, onSortMyself, onSwipeRight, onSwipeLeft }) {
  const [dx, setDx] = useState(0);
  const start = useRef(null);
  const isJob = JOB_TYPES.includes(item.ai?.type) && item.job;
  const summary = isJob
    ? [item.job.company, item.job.role, item.job.location].filter(Boolean).join(' · ') || item.ai.summary
    : item.ai?.summary;
  const meta = [SOURCES[item.source] || item.source, item.content?.author, timeAgo(item.createdAt)].filter(Boolean).join(' · ');

  // Touch gestures: swipe right = done, swipe left = move, press and hold = select.
  const pressTimer = useRef(null);
  const skipClick = useRef(false); // ignore the click that follows a swipe or long-press
  const cancelPress = () => clearTimeout(pressTimer.current);

  const onPointerDown = (e) => {
    if (e.pointerType !== 'touch') return;
    start.current = { x: e.clientX, y: e.clientY };
    skipClick.current = false;
    pressTimer.current = setTimeout(() => {
      skipClick.current = true;
      navigator.vibrate?.(15);
      onToggleCheck?.(item);
    }, 500);
  };
  const onPointerMove = (e) => {
    if (!start.current) return;
    const mx = e.clientX - start.current.x;
    const my = e.clientY - start.current.y;
    if (Math.abs(mx) > 8 || Math.abs(my) > 8) cancelPress(); // moving is not a long-press
    if (Math.abs(my) > Math.abs(mx) && Math.abs(dx) < 8) return; // vertical scroll
    setDx(Math.max(-120, Math.min(120, mx)));
  };
  const onPointerUp = () => {
    cancelPress();
    if (!start.current) return;
    start.current = null;
    if (Math.abs(dx) > 5) skipClick.current = true;
    if (dx > 80) onSwipeRight?.(item);
    else if (dx < -80) onSwipeLeft?.(item);
    setDx(0);
  };

  return (
    <article
      className={`card${selected ? ' selected' : ''}${checked ? ' checked' : ''}${item.status === 'done' ? ' done' : ''}`}
      style={dx ? { transform: `translateX(${dx}px)`, transition: 'none' } : undefined}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/sortbox-item', item.id);
        e.dataTransfer.effectAllowed = 'move';
        e.currentTarget.classList.add('dragging');
      }}
      onDragEnd={(e) => e.currentTarget.classList.remove('dragging')}
      onClick={(e) => {
        if (skipClick.current) {
          skipClick.current = false;
          return;
        }
        if (e.shiftKey || e.metaKey || e.ctrlKey || selectMode) onToggleCheck?.(item);
        else onOpen?.(item);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen?.(item);
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(e) => start.current && e.preventDefault()}
      tabIndex={0}
      aria-label={item.content?.title || 'Saved item'}
      data-item-id={item.id}
    >
      {(checked || selectMode) && (
        <span className={`card-check${checked ? '' : ' empty'}`} aria-hidden="true">
          {checked && <Check size={14} />}
        </span>
      )}
      <Thumb item={item} eager={eager} />
      <div className="card-body">
        <div className="card-title">
          {item.pinned && <Pin size={13} style={{ marginRight: 4, verticalAlign: '-1px' }} aria-label="Pinned" />}
          {item.content?.title || item.input?.canonicalUrl || 'Reading…'}
        </div>
        {summary && <div className="card-summary">{summary}</div>}
        <div className="card-row">
          <CategoryChip item={item} />
          <EventChip event={item.event} />
          {isJob && <DeadlineChip deadline={item.job.deadline} />}
          {item.ai?.tags?.slice(0, 3).map((t) => (
            <span key={t} className="tag">
              #{t.replace(/\s+/g, '')}
            </span>
          ))}
        </div>
        <div className="card-meta">
          <span className="meta">{meta}</span>
          <span className="status-label muted">{STATUSES[item.status]}</span>
        </div>
        {item.pipeline === 'failed' && (
          <div className="card-actions" onClick={(e) => e.stopPropagation()}>
            <button className="btn btn-sm" onClick={() => onRetry?.(item)}>
              <RotateCw size={13} /> Retry
            </button>
            <button className="btn btn-sm" onClick={() => onSortMyself?.(item)}>
              Sort myself
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export const ItemCard = memo(ItemCardInner);

export function SkeletonCards({ count = 4 }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="skeleton-card" aria-hidden="true">
      <div className="sk" style={{ aspectRatio: '16 / 9' }} />
      <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
        <div className="sk" style={{ height: 14, width: '70%' }} />
        <div className="sk" style={{ height: 12, width: '90%' }} />
        <div className="sk" style={{ height: 18, width: 120 }} />
      </div>
    </div>
  ));
}
