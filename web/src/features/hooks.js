// One hook per feature: data loading and changes, using TanStack Query.
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs, ApiError } from '../lib/api.js';
import { applyItemUpdate, prependItem, refreshSidebar, removeItemFromCache } from './cache.js';

// Items saved in this browser session, so we can toast "Saved to X" when sorting finishes.
export const pendingSaves = new Set();
// Items that finished sorting in the last few seconds. Sorting can finish before the
// save request even returns, so the save code checks here too.
export const recentlyFinished = new Map();
export function rememberFinished(item) {
  recentlyFinished.set(item.id, item);
  setTimeout(() => recentlyFinished.delete(item.id), 10_000);
}

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return (await api.get('/me')).user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function useAuthConfig() {
  return useQuery({ queryKey: ['auth-config'], queryFn: () => api.get('/auth/config'), staleTime: Infinity });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api.patch('/me', body),
    onSuccess: (data, body) => {
      qc.setQueryData(['me'], data.user);
      if (body.packs) refreshSidebar(qc);
    },
  });
}

export function useCategories(enabled = true) {
  return useQuery({ queryKey: ['categories'], queryFn: () => api.get('/categories'), enabled, staleTime: 30_000 });
}

export function useStats() {
  return useQuery({ queryKey: ['stats'], queryFn: () => api.get('/stats') });
}

// Live accuracy from your answers to "Right category?" and your moves.
export function useSortingStats() {
  return useQuery({ queryKey: ['sorting-stats'], queryFn: () => api.get('/me/sorting-stats') });
}

// Pairs of categories that look like the same thing ("Jobs" + "Job Portals").
export function useMergeSuggestions() {
  return useQuery({ queryKey: ['merge-suggestions'], queryFn: () => api.get('/categories/merge-suggestions'), staleTime: 60_000 });
}

export function useUpcoming(days = 14) {
  return useQuery({ queryKey: ['upcoming', days], queryFn: () => api.get(`/upcoming?days=${days}`) });
}

export function useItems(filters) {
  return useInfiniteQuery({
    queryKey: ['items', filters],
    queryFn: ({ pageParam }) => api.get(`/items${qs({ ...filters, cursor: pageParam, limit: 30 })}`),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor || undefined,
  });
}

export function useReviewItems() {
  return useQuery({
    queryKey: ['review'],
    queryFn: async () => {
      const data = await api.get('/items?pipeline=unsorted&sort=oldest&limit=100');
      return { items: data.items };
    },
  });
}

export function useSearch(q, filters) {
  return useQuery({
    queryKey: ['search', q, filters],
    queryFn: () => api.get(`/search${qs({ q, ...filters })}`),
    enabled: !!q,
    placeholderData: (prev) => prev,
  });
}

export function useItem(id) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['item', id],
    queryFn: () => api.get(`/items/${id}`),
    enabled: !!id,
    // Show what we already have in a list while the fresh copy loads.
    placeholderData: () => {
      for (const [, data] of qc.getQueriesData({ queryKey: ['items'] })) {
        const found = data?.pages?.flatMap((p) => p.items).find((i) => i.id === id);
        if (found) return { item: found };
      }
      return undefined;
    },
  });
}

export function useSaveItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => (payload instanceof FormData ? api.post('/items/upload', payload) : api.post('/items', payload)),
    onSuccess: (data) => {
      if (!data.duplicate) {
        // Show the newest known state (it may already be sorted).
        prependItem(qc, recentlyFinished.get(data.item.id) || data.item);
        qc.invalidateQueries({ queryKey: ['stats'] });
      }
    },
  });
}

export function useUpdateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }) => api.patch(`/items/${id}`, body),
    // Optimistic: change the card before the server answers.
    onMutate: async ({ id, ...body }) => {
      const prev = qc.getQueryData(['item', id])?.item;
      if (prev && (body.status || body.pinned !== undefined)) {
        applyItemUpdate(qc, { ...prev, ...('status' in body ? { status: body.status } : {}), ...('pinned' in body ? { pinned: body.pinned } : {}) });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) applyItemUpdate(qc, ctx.prev);
    },
    onSuccess: (data, body) => {
      applyItemUpdate(qc, data.item);
      if (body.checked !== undefined || body.categoryId || body.newCategory) qc.invalidateQueries({ queryKey: ['sorting-stats'] });
      if (body.picked !== undefined) qc.invalidateQueries({ queryKey: ['public-page'] });
      if (body.categoryId || body.newCategory || body.status) {
        refreshSidebar(qc);
        qc.invalidateQueries({ queryKey: ['items'] });
        qc.invalidateQueries({ queryKey: ['review'] });
      }
    },
  });
}

export function useDeleteItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.del(`/items/${id}`),
    onSuccess: (_d, id) => {
      removeItemFromCache(qc, id);
      refreshSidebar(qc);
    },
  });
}

export function useRetryItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.post(`/items/${id}/retry`),
    onSuccess: (data) => {
      pendingSaves.add(data.item.id);
      applyItemUpdate(qc, data.item);
    },
  });
}

export function useBulk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api.post('/items/bulk', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['items'] });
      qc.invalidateQueries({ queryKey: ['search'] });
      qc.invalidateQueries({ queryKey: ['item'] });
      qc.invalidateQueries({ queryKey: ['public-page'] });
      refreshSidebar(qc);
    },
  });
}

export function useCategoryMutations() {
  const qc = useQueryClient();
  const done = () => {
    refreshSidebar(qc);
    qc.invalidateQueries({ queryKey: ['items'] });
    qc.invalidateQueries({ queryKey: ['review'] });
    qc.invalidateQueries({ queryKey: ['merge-suggestions'] });
  };
  return {
    create: useMutation({ mutationFn: (body) => api.post('/categories', body), onSuccess: done }),
    update: useMutation({ mutationFn: ({ id, ...body }) => api.patch(`/categories/${id}`, body), onSuccess: done }),
    merge: useMutation({ mutationFn: ({ id, intoId }) => api.post(`/categories/${id}/merge`, { intoId }), onSuccess: done }),
    remove: useMutation({ mutationFn: (id) => api.del(`/categories/${id}`), onSuccess: done }),
    reorder: useMutation({ mutationFn: (order) => api.post('/categories/reorder', { order }), onSuccess: done }),
  };
}

// Under 'items' so it refreshes whenever an item changes (Watched tick, move, delete).
export function useWatchlist() {
  return useQuery({ queryKey: ['items', 'watchlist'], queryFn: () => api.get('/watchlist') });
}

export function useApplications() {
  return useQuery({ queryKey: ['items', 'applications'], queryFn: () => api.get('/applications') });
}

// Home: saved over a week ago and never opened.
export function useForgotten() {
  return useQuery({ queryKey: ['items', 'forgotten'], queryFn: () => api.get('/forgotten'), staleTime: 5 * 60_000 });
}

// Smart folders. The folder view lives under ['items', ...] so it refreshes when items change.
export function useFolders() {
  return useQuery({ queryKey: ['folders'], queryFn: () => api.get('/folders'), staleTime: 60_000 });
}

export function useFolder(id) {
  return useQuery({ queryKey: ['items', 'folder', id], queryFn: () => api.get(`/folders/${id}`), enabled: !!id });
}

export function useCalendarLink() {
  return useQuery({ queryKey: ['calendar-link'], queryFn: () => api.get('/me/calendar') });
}
