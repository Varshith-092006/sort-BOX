// A list of item cards with infinite scroll, J/K support, bulk select, and
// loading / empty states.
import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { STATUSES } from '../lib/constants.js';
import { useBulk } from '../features/hooks.js';
import { ItemCard, SkeletonCards } from './ItemCard.jsx';
import { useUi } from './UiContext.jsx';
import { useToast } from './Toasts.jsx';
import { useConfirm } from './ConfirmDialog.jsx';

export function ItemList({ items, loading, hasMore, onLoadMore, empty, grid = false }) {
  const ui = useUi();
  const toast = useToast();
  const bulk = useBulk();
  const confirm = useConfirm();
  const [checked, setChecked] = useState(() => new Set());
  const sentinel = useRef(null);

  // Tell the shortcuts which items are on screen (for J/K).
  useEffect(() => {
    ui.setVisibleItems(items || []);
  }, [items, ui]);

  // Load more when the bottom comes into view.
  useEffect(() => {
    if (!hasMore || !sentinel.current) return;
    const obs = new IntersectionObserver((entries) => entries[0].isIntersecting && onLoadMore?.(), { rootMargin: '400px' });
    obs.observe(sentinel.current);
    return () => obs.disconnect();
  }, [hasMore, onLoadMore, items?.length]);

  const toggle = (item) =>
    setChecked((s) => {
      const next = new Set(s);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });

  const checkedItems = useMemo(() => (items || []).filter((i) => checked.has(i.id)), [items, checked]);

  const runBulk = async (body, message) => {
    try {
      await bulk.mutateAsync({ ids: [...checked], ...body });
      toast.show(message);
      setChecked(new Set());
    } catch (err) {
      toast.show(err.message);
    }
  };

  if (loading) {
    return (
      <div className="item-list">
        <SkeletonCards />
      </div>
    );
  }
  if (!items?.length) return empty || null;

  return (
    <>
      {checked.size > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label="Selected items">
          <strong style={{ fontSize: 13 }}>{checked.size} selected</strong>
          <button className="btn btn-sm" onClick={() => ui.openMove(checkedItems, () => setChecked(new Set()))}>
            Move
          </button>
          <select
            className="select"
            style={{ width: 150, minHeight: 28, padding: '2px 8px' }}
            value=""
            onChange={(e) => e.target.value && runBulk({ action: 'status', status: e.target.value }, `Marked ${STATUSES[e.target.value]}`)}
            aria-label="Change status"
          >
            <option value="">Status…</option>
            {Object.entries(STATUSES).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <button
            className="btn btn-sm btn-danger"
            onClick={async () => {
              const ok = await confirm({
                tone: 'danger',
                title: `Delete ${checked.size} item${checked.size > 1 ? 's' : ''}?`,
                message: "They'll be removed from Sortbox. This can't be undone.",
                details: checkedItems.slice(0, 4).map((i) => i.content?.title || 'Untitled item').concat(checked.size > 4 ? [`and ${checked.size - 4} more`] : []),
                confirmLabel: `Delete ${checked.size}`,
              });
              if (ok) runBulk({ action: 'delete' }, 'Deleted');
            }}
          >
            Delete
          </button>
          <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={() => setChecked(new Set())} aria-label="Clear selection">
            <X size={16} />
          </button>
        </div>
      )}
      <div className={`item-list${grid ? ' grid' : ''}`}>
        {items.map((item, index) => (
          <ItemCard
            key={item.id}
            item={item}
            eager={index < 8}
            selected={item.id === ui.selectedId}
            checked={checked.has(item.id)}
            onOpen={(i) => (checked.size ? toggle(i) : ui.selectItem(i.id))}
            onToggleCheck={toggle}
            onRetry={ui.retry}
            onSortMyself={(i) => ui.openMove([i])}
            onSwipeRight={(i) => ui.setStatus(i, 'done')}
            onSwipeLeft={(i) => ui.openMove([i])}
          />
        ))}
      </div>
      {hasMore && (
        <div ref={sentinel}>
          <SkeletonCards count={1} />
        </div>
      )}
    </>
  );
}
