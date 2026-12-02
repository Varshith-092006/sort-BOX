// Helpers to update cached lists in place, so a card changes without reloading the list.

function mapLists(qc, fn) {
  // Infinite lists: ['items', filters] -> { pages: [{ items, nextCursor }] }
  qc.setQueriesData({ queryKey: ['items'] }, (data) =>
    data?.pages ? { ...data, pages: data.pages.map((p) => ({ ...p, items: fn(p.items) })) } : data,
  );
  // Plain lists: search results and upcoming -> { items }
  for (const key of ['search', 'upcoming', 'review']) {
    qc.setQueriesData({ queryKey: [key] }, (data) => (data?.items ? { ...data, items: fn(data.items) } : data));
  }
}

export function applyItemUpdate(qc, item) {
  mapLists(qc, (items) => items.map((i) => (i.id === item.id ? item : i)));
  qc.setQueryData(['item', item.id], { item });
}

export function removeItemFromCache(qc, id) {
  mapLists(qc, (items) => items.filter((i) => i.id !== id));
  qc.removeQueries({ queryKey: ['item', id] });
}

// Puts a newly saved item at the top of lists that show everything (optimistic save).
export function prependItem(qc, item) {
  const queries = qc.getQueriesData({ queryKey: ['items'] });
  for (const [key, data] of queries) {
    const filters = key[1] || {};
    const showsAll = !filters.categoryId && !filters.area && !filters.pipeline && !filters.source && !filters.type &&
      !filters.pinned && (!filters.status || filters.status === 'active' || filters.status === 'to_watch') &&
      (filters.sort || 'newest') === 'newest';
    if (!showsAll || !data?.pages?.length) continue;
    if (data.pages.some((p) => p.items.some((i) => i.id === item.id))) continue;
    qc.setQueryData(key, {
      ...data,
      pages: [{ ...data.pages[0], items: [item, ...data.pages[0].items] }, ...data.pages.slice(1)],
    });
  }
}

export function refreshSidebar(qc) {
  qc.invalidateQueries({ queryKey: ['categories'] });
  qc.invalidateQueries({ queryKey: ['stats'] });
}
