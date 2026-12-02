// Live updates from the server (Server-Sent Events, Section 5.7).
// When the worker finishes an item, the open page updates that one card.
// If the connection drops, we re-fetch when the page gets focus.
import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { applyItemUpdate, refreshSidebar, removeItemFromCache } from './cache.js';
import { pendingSaves, rememberFinished } from './hooks.js';

const FINAL = ['ready', 'needs_review', 'failed'];

export function useSSE({ onSorted } = {}) {
  const qc = useQueryClient();
  const onSortedRef = useRef(onSorted);
  onSortedRef.current = onSorted;

  useEffect(() => {
    let source = null;
    let refreshTimer = null;

    const refreshSoon = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshSidebar(qc);
        // Lists filtered by category need a refetch, because the item may now belong there.
        qc.invalidateQueries({ queryKey: ['items'] });
        qc.invalidateQueries({ queryKey: ['upcoming'] });
        qc.invalidateQueries({ queryKey: ['review'] });
      }, 400);
    };

    const connect = () => {
      source = new EventSource('/api/v1/items/events');
      source.addEventListener('item.updated', (e) => {
        const { item } = JSON.parse(e.data);
        if (!item) return;
        applyItemUpdate(qc, item);
        if (FINAL.includes(item.pipeline)) {
          refreshSoon();
          rememberFinished(item);
          if (pendingSaves.has(item.id)) {
            pendingSaves.delete(item.id);
            onSortedRef.current?.(item);
          }
        }
      });
      source.addEventListener('item.deleted', (e) => {
        const { itemId } = JSON.parse(e.data);
        removeItemFromCache(qc, itemId);
        refreshSoon();
      });
    };
    connect();

    const onFocus = () => {
      if (!source || source.readyState === EventSource.CLOSED) {
        qc.invalidateQueries();
        connect();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      clearTimeout(refreshTimer);
      source?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc]);
}
