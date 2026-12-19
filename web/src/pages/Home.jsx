// Home: greeting, Upcoming deadlines strip, Needs review count, counts per area, recently saved.
import { Link } from 'react-router-dom';
import { Inbox, Plus } from 'lucide-react';
import { useForgotten, useItems, useMe, useStats, useUpcoming } from '../features/hooks.js';
import { CategoryChip } from '../components/CategoryChip.jsx';
import { AREAS } from '../lib/constants.js';
import { greeting } from '../lib/format.js';
import { DeadlineChip, EventChip } from '../components/CategoryChip.jsx';
import { ItemList } from '../components/ItemList.jsx';
import { useUi } from '../components/UiContext.jsx';

export function Home() {
  const ui = useUi();
  const { data: user } = useMe();
  const { data: stats } = useStats();
  const { data: upcoming } = useUpcoming(14);
  const { data: forgotten } = useForgotten();
  const items = useItems({ status: 'active' });
  const list = items.data?.pages.flatMap((p) => p.items) || [];
  const firstName = (user?.name || '').split(' ')[0];

  return (
    <>
      <h1 className="page-title">
        {greeting()}
        {firstName ? `, ${firstName}` : ''}
      </h1>

      {stats?.needsReview > 0 && (
        <Link to="/review" className="panel" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12 }}>
          <Inbox size={18} color="var(--warn)" />
          <span style={{ flex: 1 }}>
            <b>{stats.needsReview}</b> item{stats.needsReview > 1 ? 's' : ''} need{stats.needsReview > 1 ? '' : 's'} a category
          </span>
          <span className="btn btn-sm">Review</span>
        </Link>
      )}

      {upcoming?.items?.length > 0 && (
        <section style={{ display: 'grid', gap: 8 }}>
          <div className="section-label">Upcoming</div>
          <div className="upcoming-strip">
            {upcoming.items.slice(0, 8).map((i) => (
              <button key={i.id} className="deadline-card" onClick={() => ui.selectItem(i.id)}>
                <b style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {[i.job?.role, i.job?.company].filter(Boolean).join(' – ') || i.content.title}
                </b>
                <EventChip event={i.event} />
                <DeadlineChip deadline={i.job?.deadline} />
              </button>
            ))}
          </div>
        </section>
      )}

      {forgotten?.items?.length > 1 && (
        <section style={{ display: 'grid', gap: 8 }}>
          <div className="section-label">You saved these and never opened them</div>
          <div className="upcoming-strip">
            {forgotten.items.map((i) => (
              <button key={i.id} className="deadline-card" onClick={() => ui.selectItem(i.id)}>
                <b style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.content.title || i.ai.summary}</b>
                <span className="meta">Saved {new Date(i.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                <CategoryChip item={i} />
              </button>
            ))}
          </div>
        </section>
      )}

      {stats?.total > 0 && (
        <div className="stats">
          {AREAS.filter((a) => stats.byArea?.[a.id]).map((a) => (
            <Link key={a.id} to={`/area/${a.id}`} className="stat">
              <span className="meta">{a.label}</span>
              <b>{stats.byArea[a.id]}</b>
            </Link>
          ))}
        </div>
      )}

      <section style={{ display: 'grid', gap: 8 }}>
        <div className="section-label">Recently saved</div>
        <ItemList
          items={list}
          loading={items.isLoading}
          hasMore={items.hasNextPage}
          onLoadMore={() => !items.isFetchingNextPage && items.fetchNextPage()}
          empty={
            <div className="empty">
              <b>Nothing saved yet.</b>
              <p className="muted">Paste a link above, or share from any app.</p>
              <p className="meta">On Android: install Sortbox, then use Share → Sortbox from Instagram, YouTube or any app.</p>
              <button className="btn btn-primary" onClick={() => ui.openSave()} style={{ marginTop: 8 }}>
                <Plus size={16} /> Save something
              </button>
            </div>
          }
        />
      </section>
    </>
  );
}
