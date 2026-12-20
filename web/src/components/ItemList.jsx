// A list of item cards with infinite scroll, J/K support, bulk select, and
// loading / empty states.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, X } from 'lucide-react';
import { STATUSES } from '../lib/constants.js';
import { api } from '../lib/api.js';
import { useBulk, useFolders } from '../features/hooks.js';
import { ItemCard, SkeletonCards } from './ItemCard.jsx';
import { useUi } from './UiContext.jsx';
import { useToast } from './Toasts.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import { useQueryClient } from '@tanstack/react-query';

const plural = (n) => `${n} item${n === 1 ? '' : 's'}`;

/**
 * extraActions: [{ id, label, run: async (ids) => message }] shown in the "More" menu
 * (e.g. "Take out of this folder" on a folder page).
 */
export function ItemList({ items, loading, hasMore, onLoadMore, empty, grid = false, selectable = true, extraActions = [] }) {
  const ui = useUi();
  const toast = useToast();
  const bulk = useBulk();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [checked, setChecked] = useState(() => new Set());
  const [selecting, setSelecting] = useState(false);
  const sentinel = useRef(null);
  const selectMode = selecting || checked.size > 0;
  const folders = useFolders();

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

  const stop = () => {
    setChecked(new Set());
    setSelecting(false);
  };

  // Esc leaves select mode.
  useEffect(() => {
    if (!selectMode) return;
    const onKey = (e) => e.key === 'Escape' && stop();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectMode]);

  // Items that disappear (deleted, moved off this list) stop being selected.
  useEffect(() => {
    if (!checked.size) return;
    const here = new Set((items || []).map((i) => i.id));
    if ([...checked].some((id) => !here.has(id))) setChecked((s) => new Set([...s].filter((id) => here.has(id))));
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (item) =>
    setChecked((s) => {
      const next = new Set(s);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });

  const checkedItems = useMemo(() => (items || []).filter((i) => checked.has(i.id)), [items, checked]);
  const allChecked = items?.length > 0 && checked.size === items.length;

  const runBulk = async (body, message) => {
    try {
      await bulk.mutateAsync({ ids: [...checked], ...body });
      toast.show(message);
      stop();
    } catch (err) {
      toast.show(err.message);
    }
  };

  const more = async (value) => {
    const n = checked.size;
    const ids = [...checked];
    if (value === 'pin') return runBulk({ action: 'pin' }, `Pinned ${plural(n)}`);
    if (value === 'unpin') return runBulk({ action: 'unpin' }, `Unpinned ${plural(n)}`);
    if (value === 'pick') return runBulk({ action: 'pick' }, `Added ${plural(n)} to your picks`);
    if (value === 'unpick') return runBulk({ action: 'unpick' }, `Removed ${plural(n)} from your picks`);
    if (value.startsWith('folder:')) {
      const folder = folders.data?.folders.find((f) => f.id === value.slice(7));
      try {
        await api.post(`/folders/${folder.id}/add`, { ids });
        qc.invalidateQueries({ queryKey: ['items', 'folder', folder.id] });
        toast.show(`Added ${plural(n)} to ${folder.name}`);
        stop();
      } catch (err) {
        toast.show(err.message);
      }
      return;
    }
    const extra = extraActions.find((a) => `extra:${a.id}` === value);
    if (extra) {
      try {
        toast.show(await extra.run(ids));
        stop();
      } catch (err) {
        toast.show(err.message);
      }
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
      {selectMode ? (
        <div className="bulk-bar" role="toolbar" aria-label="Selected items">
          <strong style={{ fontSize: 13 }}>{checked.size ? `${checked.size} selected` : 'Tap items to select'}</strong>
          <button className="btn btn-sm btn-ghost" onClick={() => setChecked(allChecked ? new Set() : new Set(items.map((i) => i.id)))}>
            {allChecked ? 'Select none' : `Select all${hasMore ? ' shown' : ''}`}
          </button>
          {checked.size > 0 && (
            <>
              <button className="btn btn-sm" onClick={() => ui.openMove(checkedItems, stop)}>
                Move
              </button>
              <select
                className="select bulk-select"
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
              <select className="select bulk-select" value="" onChange={(e) => e.target.value && more(e.target.value)} aria-label="More actions">
                <option value="">More…</option>
                {extraActions.map((a) => (
                  <option key={a.id} value={`extra:${a.id}`}>
                    {a.label}
                  </option>
                ))}
                <option value="pin">Pin</option>
                <option value="unpin">Unpin</option>
                <option value="pick">Add to my picks</option>
                <option value="unpick">Remove from my picks</option>
                {folders.data?.folders?.length > 0 && (
                  <optgroup label="Add to smart folder">
                    {folders.data.folders.map((f) => (
                      <option key={f.id} value={`folder:${f.id}`}>
                        {f.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  const ok = await confirm({
                    tone: 'danger',
                    title: `Delete ${plural(checked.size)}?`,
                    message: "They'll be removed from Sortbox. This can't be undone.",
                    details: checkedItems
                      .slice(0, 4)
                      .map((i) => i.content?.title || 'Untitled item')
                      .concat(checked.size > 4 ? [`and ${checked.size - 4} more`] : []),
                    confirmLabel: `Delete ${checked.size}`,
                  });
                  if (ok) runBulk({ action: 'delete' }, 'Deleted');
                }}
              >
                Delete
              </button>
            </>
          )}
          <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={stop} aria-label="Stop selecting" title="Done (Esc)">
            <X size={16} />
          </button>
        </div>
      ) : (
        selectable &&
        items.length > 1 && (
          <div className="list-tools">
            <button className="btn btn-ghost btn-sm" onClick={() => setSelecting(true)} title="Select many items (or Shift + click)">
              <CheckSquare size={14} /> Select
            </button>
          </div>
        )
      )}
      <div className={`item-list${grid ? ' grid' : ''}${selectMode ? ' selecting' : ''}`}>
        {items.map((item, index) => (
          <ItemCard
            key={item.id}
            item={item}
            eager={index < 8}
            selected={item.id === ui.selectedId}
            checked={checked.has(item.id)}
            selectMode={selectMode}
            onOpen={(i) => (selectMode ? toggle(i) : ui.selectItem(i.id))}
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
