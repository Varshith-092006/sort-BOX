// Category view (also used for an area and for "All items"): title, filter chips
// (source, type, status), list/grid toggle and sort. Items load as you scroll.
import { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { LayoutGrid, List } from 'lucide-react';
import { useCategories, useItems } from '../features/hooks.js';
import { AREA_LABEL, SOURCES, SOURCE_FILTERS, STATUSES, TYPES } from '../lib/constants.js';
import { ItemList } from '../components/ItemList.jsx';
import { ShareCategoryButton } from '../components/ShareCategoryDialog.jsx';
import { ShoppingListButton, isRecipe } from '../components/ShoppingListDialog.jsx';

export function Filters({ params, setParam }) {
  const source = params.get('source') || '';
  const status = params.get('status') || 'active';
  return (
    <div className="filters" role="group" aria-label="Filters">
      <button className="filter-chip" aria-pressed={!source} onClick={() => setParam('source', '')}>
        All sources
      </button>
      {SOURCE_FILTERS.map((s) => (
        <button key={s} className="filter-chip" aria-pressed={source === s} onClick={() => setParam('source', source === s ? '' : s)}>
          {SOURCES[s]}
        </button>
      ))}
      <select className="select" style={{ width: 'auto', minHeight: 30, padding: '2px 8px', fontSize: 12 }} value={status} onChange={(e) => setParam('status', e.target.value === 'active' ? '' : e.target.value)} aria-label="Status">
        <option value="active">Any status</option>
        {Object.entries(STATUSES).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      <select className="select" style={{ width: 'auto', minHeight: 30, padding: '2px 8px', fontSize: 12 }} value={params.get('type') || ''} onChange={(e) => setParam('type', e.target.value)} aria-label="Type">
        <option value="">Any type</option>
        {Object.entries(TYPES).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

export function useFilterParams() {
  const [params, setParams] = useSearchParams();
  const setParam = (key, value) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  return { params, setParam };
}

export function ListPage({ mode }) {
  const { categoryId, area } = useParams();
  const { params, setParam } = useFilterParams();
  const { data: cats } = useCategories();
  const [grid, setGrid] = useState(() => localStorage.getItem('sortbox-grid') === '1');

  const category = cats?.categories.find((c) => c.id === categoryId);
  const filters = useMemo(
    () => ({
      categoryId: mode === 'category' ? categoryId : undefined,
      area: mode === 'area' ? area : undefined,
      source: params.get('source') || undefined,
      type: params.get('type') || undefined,
      status: params.get('status') || 'active',
      sort: params.get('sort') || 'newest',
    }),
    [mode, categoryId, area, params],
  );
  const q = useItems(filters);
  const items = q.data?.pages.flatMap((p) => p.items) || [];

  const title =
    mode === 'category'
      ? category
        ? `${AREA_LABEL[category.area]} → ${category.name}`
        : 'Category'
      : mode === 'area'
        ? AREA_LABEL[area] || 'Area'
        : 'All items';
  const name = mode === 'category' ? category?.name : title;
  const filtered = params.get('source') || params.get('type') || params.get('status');

  return (
    <>
      <div className="list-head">
        <h1 className="page-title" style={{ flex: 1 }}>
          {title}
          {category?.isNew && <span className="new-badge" style={{ marginLeft: 8, fontSize: 11, verticalAlign: 'middle' }}>New</span>}
        </h1>
        <ShoppingListButton recipes={items.filter(isRecipe)} />
        {mode === 'category' && <ShareCategoryButton category={category} />}
        <select className="select" style={{ width: 'auto' }} value={filters.sort} onChange={(e) => setParam('sort', e.target.value === 'newest' ? '' : e.target.value)} aria-label="Sort">
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="deadline">Deadline</option>
        </select>
        <button
          className="icon-btn"
          onClick={() => {
            localStorage.setItem('sortbox-grid', grid ? '0' : '1');
            setGrid(!grid);
          }}
          aria-label={grid ? 'Show as list' : 'Show as grid'}
          title={grid ? 'List' : 'Grid'}
        >
          {grid ? <List size={18} /> : <LayoutGrid size={18} />}
        </button>
      </div>
      <Filters params={params} setParam={setParam} />
      <ItemList
        grid={grid}
        items={items}
        loading={q.isLoading}
        hasMore={q.hasNextPage}
        onLoadMore={() => !q.isFetchingNextPage && q.fetchNextPage()}
        empty={
          <div className="empty">
            <b>{filtered ? 'Nothing matches these filters.' : `No items in ${name || 'here'} yet.`}</b>
            <p className="muted">{filtered ? 'Try removing a filter.' : 'Items the app sorts here will show up automatically.'}</p>
          </div>
        }
      />
    </>
  );
}
