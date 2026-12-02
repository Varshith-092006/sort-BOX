// App-wide actions: save, move, mark done, open panels. Also mounts the dialogs,
// live updates (SSE), keyboard shortcuts, paste-anywhere and the offline save queue.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { pendingSaves, recentlyFinished, useBulk, useCategoryMutations, useDeleteItem, useRetryItem, useSaveItem, useUpdateItem } from '../features/hooks.js';
import { useSSE } from '../features/useSSE.js';
import { applyItemUpdate } from '../features/cache.js';
import { areaShort } from '../lib/constants.js';
import { looksLikeUrl } from '../lib/format.js';
import { useToast } from './Toasts.jsx';
import { SaveDialog } from './SaveDialog.jsx';
import { CategoryPickerDialog } from './CategoryPickerDialog.jsx';
import { CommandMenu, ShortcutsHelp } from './CommandMenu.jsx';

const UiContext = createContext(null);
const OFFLINE_KEY = 'sortbox-offline-saves';

function isTyping(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function UiProvider({ children }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const toast = useToast();

  const [saveOpen, setSaveOpen] = useState(null); // null | { text }
  const [moveFor, setMoveFor] = useState(null); // null | { items, onDone }
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const visibleItems = useRef([]); // the list on screen, for J/K

  const saveItem = useSaveItem();
  const updateItem = useUpdateItem();
  const deleteItem = useDeleteItem();
  const retryItem = useRetryItem();
  const bulk = useBulk();
  const { create: createCategory } = useCategoryMutations();

  const selectedId = params.get('item');
  const selectItem = useCallback(
    (id) => {
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (id) next.set('item', id);
          else next.delete('item');
          return next;
        },
        { replace: !!selectedId && !!id },
      );
    },
    [setParams, selectedId],
  );

  const sortedToast = useRef(null); // set below, next to the live-update handler

  // ---------- Save ----------
  const doSave = useCallback(
    async (payload, label = '') => {
      if (!navigator.onLine && !(payload instanceof FormData)) {
        const queue = JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]');
        queue.push(payload);
        localStorage.setItem(OFFLINE_KEY, JSON.stringify(queue));
        toast.show("You're offline. This will be saved when you're back.");
        return;
      }
      try {
        const data = await saveItem.mutateAsync(payload);
        if (data.duplicate) {
          toast.show(data.message || 'Already saved', { actions: [{ label: 'Open', onClick: () => selectItem(data.item.id) }] });
        } else if (recentlyFinished.has(data.item.id)) {
          // Already sorted before the request returned.
          sortedToast.current?.(recentlyFinished.get(data.item.id));
        } else {
          pendingSaves.add(data.item.id);
          toast.show(label && label.length < 60 ? `Saved “${label}”. Sorting…` : 'Saved. Sorting…', { duration: 2500 });
        }
      } catch (err) {
        toast.show(err.message || 'Could not save');
      }
    },
    [saveItem, toast, selectItem],
  );

  // Send saves that were made while offline.
  useEffect(() => {
    const flush = async () => {
      setOffline(false);
      const queue = JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]');
      if (!queue.length) return;
      localStorage.removeItem(OFFLINE_KEY);
      for (const payload of queue) await doSave(payload);
    };
    const goOffline = () => setOffline(true);
    window.addEventListener('online', flush);
    window.addEventListener('offline', goOffline);
    if (navigator.onLine) flush();
    return () => {
      window.removeEventListener('online', flush);
      window.removeEventListener('offline', goOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Move / done ----------
  const moveItems = useCallback(
    async (items, target) => {
      try {
        if (items.length === 1) {
          const item = items[0];
          const previous = item.categoryId;
          const { item: moved } = await updateItem.mutateAsync({
            id: item.id,
            ...(target.newCategory ? { newCategory: target.newCategory } : { categoryId: target.categoryId }),
          });
          toast.show(`Moved to ${areaShort(moved.category?.area)} → ${moved.category?.name}`, {
            actions: previous ? [{ label: 'Undo', onClick: () => updateItem.mutate({ id: item.id, categoryId: previous }) }] : [],
          });
        } else {
          let categoryId = target.categoryId;
          if (target.newCategory) categoryId = (await createCategory.mutateAsync(target.newCategory)).category.id;
          await bulk.mutateAsync({ ids: items.map((i) => i.id), action: 'move', categoryId });
          toast.show(`Moved ${items.length} items to ${target.name}`);
        }
      } catch (err) {
        toast.show(err.message);
      }
    },
    [updateItem, bulk, createCategory, toast],
  );

  const openMove = useCallback((items, onDone) => setMoveFor({ items, onDone }), []);

  const setStatus = useCallback(
    (item, status) => {
      const before = item.status;
      if (before === status) return;
      applyItemUpdate(qc, { ...item, status });
      updateItem.mutate({ id: item.id, status });
      const words = { done: 'Marked done', applied: 'Marked applied', archived: 'Archived', to_watch: 'Marked to watch' };
      toast.show(words[status], { actions: [{ label: 'Undo', onClick: () => updateItem.mutate({ id: item.id, status: before }) }] });
    },
    [qc, updateItem, toast],
  );

  // ---------- Live updates: "Saved to Learning → System Design" ----------
  sortedToast.current = (item) => {
    if (item.pipeline === 'ready' && item.category) {
      toast.show(`Saved to ${areaShort(item.category.area)} → ${item.category.name}`, {
        duration: 6000,
        actions: [
          { label: 'Change', onClick: () => openMove([item]) },
          { label: 'Undo', onClick: () => deleteItem.mutate(item.id) },
        ],
      });
    } else if (item.pipeline === 'needs_review') {
      toast.show('Not sure where this goes.', { actions: [{ label: 'Sort it', onClick: () => openMove([item]) }] });
    } else if (item.pipeline === 'failed') {
      toast.show("Couldn't read this link.", { actions: [{ label: 'Retry', onClick: () => retryItem.mutate(item.id) }] });
    }
  };
  useSSE({ onSorted: (item) => sortedToast.current(item) });

  // ---------- Keyboard shortcuts & paste anywhere ----------
  const anyDialog = !!saveOpen || !!moveFor || commandOpen || shortcutsOpen;
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(true);
        return;
      }
      if (anyDialog || isTyping(document.activeElement) || e.ctrlKey || e.metaKey || e.altKey) {
        if (e.key === 'Escape' && isTyping(document.activeElement)) document.activeElement.blur();
        return;
      }
      const list = visibleItems.current;
      const index = list.findIndex((i) => i.id === selectedId);
      const selected = index >= 0 ? list[index] : null;
      switch (e.key) {
        case '/':
          e.preventDefault();
          document.getElementById('global-search')?.focus();
          break;
        case 'n':
        case 'N':
          e.preventDefault();
          setSaveOpen({ text: '' });
          break;
        case 'j':
        case 'k': {
          if (!list.length) return;
          const next = e.key === 'j' ? Math.min(list.length - 1, index + 1) : Math.max(0, index - 1);
          selectItem(list[next].id);
          document.querySelector(`[data-item-id="${list[next].id}"]`)?.scrollIntoView({ block: 'nearest' });
          break;
        }
        case 'e':
          if (selected) setStatus(selected, 'done');
          break;
        case 'm':
          if (selected) {
            e.preventDefault();
            openMove([selected]);
          }
          break;
        case 'Escape':
          if (selectedId) selectItem(null);
          break;
        case '?':
          setShortcutsOpen(true);
          break;
        default:
      }
    };
    const onPaste = (e) => {
      if (anyDialog || isTyping(document.activeElement)) return;
      const files = e.clipboardData?.files;
      if (files?.length) {
        e.preventDefault();
        const form = new FormData();
        form.append('file', files[0]);
        doSave(form, files[0].name);
        return;
      }
      const text = e.clipboardData?.getData('text') || '';
      if (!text.trim()) return;
      e.preventDefault();
      if (looksLikeUrl(text)) doSave({ url: text.trim() }, text.trim());
      else setSaveOpen({ text });
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, [anyDialog, selectedId, selectItem, setStatus, openMove, doSave]);

  const value = useMemo(
    () => ({
      selectedId,
      selectItem,
      openSave: (text = '') => setSaveOpen({ text }),
      openMove,
      openCommand: () => setCommandOpen(true),
      setStatus,
      doSave,
      retry: (item) => retryItem.mutate(item.id),
      remove: (item) => {
        deleteItem.mutate(item.id);
        if (selectedId === item.id) selectItem(null);
        toast.show('Deleted');
      },
      setVisibleItems: (items) => (visibleItems.current = items),
    }),
    [selectedId, selectItem, openMove, setStatus, doSave, retryItem, deleteItem, toast],
  );

  return (
    <UiContext.Provider value={value}>
      {offline && <div className="offline-bar">You're offline. Saves will sync when you're back.</div>}
      {children}
      {saveOpen && (
        <SaveDialog
          initialText={saveOpen.text}
          onClose={() => setSaveOpen(null)}
          onSave={(payload, label) => {
            setSaveOpen(null);
            doSave(payload, label);
          }}
        />
      )}
      {moveFor && (
        <CategoryPickerDialog
          title={moveFor.items.length > 1 ? `Move ${moveFor.items.length} items to…` : 'Move to…'}
          currentId={moveFor.items.length === 1 ? moveFor.items[0].categoryId : null}
          defaultArea={moveFor.items[0]?.ai?.suggestedArea || moveFor.items[0]?.category?.area || 'learning'}
          onClose={() => setMoveFor(null)}
          onPick={async (target) => {
            const { items, onDone } = moveFor;
            setMoveFor(null);
            await moveItems(items, target);
            onDone?.();
          }}
        />
      )}
      {commandOpen && (
        <CommandMenu
          onClose={() => setCommandOpen(false)}
          onNewSave={() => setSaveOpen({ text: '' })}
          onShortcuts={() => setShortcutsOpen(true)}
        />
      )}
      {shortcutsOpen && <ShortcutsHelp onClose={() => setShortcutsOpen(false)} />}
    </UiContext.Provider>
  );
}

export function useUi() {
  return useContext(UiContext);
}

