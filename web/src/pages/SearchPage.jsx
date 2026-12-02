// Search results. Keyword results show at once; meaning results are added when they arrive.
import { useMemo } from 'react';
import { useSearch } from '../features/hooks.js';
import { ItemList } from '../components/ItemList.jsx';
import { Filters, useFilterParams } from './ListPage.jsx';

export function SearchPage() {
  const { params, setParam } = useFilterParams();
  const q = params.get('q') || '';
  const filters = useMemo(
    () => ({ source: params.get('source') || undefined, type: params.get('type') || undefined, status: params.get('status') || undefined }),
    [params],
  );
  const keyword = useSearch(q, { ...filters, mode: 'keyword' });
  const hybrid = useSearch(q, filters);
  const data = hybrid.data || keyword.data;
  const filtered = filters.source || filters.type || filters.status;

  return (
    <>
      <h1 className="page-title">Results for “{q}”</h1>
      <Filters params={params} setParam={setParam} />
      <ItemList
        items={data?.items}
        loading={!data && (keyword.isLoading || hybrid.isLoading)}
        empty={
          <div className="empty">
            <b>No matches for ‘{q}’.</b>
            {filtered ? (
              <button
                className="btn"
                onClick={() => {
                  setParam('source', '');
                  setParam('type', '');
                  setParam('status', '');
                }}
              >
                Search in all areas
              </button>
            ) : (
              <p className="muted">Try different words, like what the item was about.</p>
            )}
          </div>
        }
      />
    </>
  );
}
