// Upcoming deadlines and events (sessions, interviews, tests) grouped by This week / Next week / Later, each with an Applied button.
import { useUpcoming } from '../features/hooks.js';
import { daysUntil, nextDate } from '../lib/format.js';
import { CategoryChip, DeadlineChip, EventChip } from '../components/CategoryChip.jsx';
import { useUi } from '../components/UiContext.jsx';

export function Upcoming() {
  const ui = useUi();
  const { data, isLoading } = useUpcoming(90);
  const items = data?.items || [];

  // Days left until the end of this week (Sunday).
  const today = new Date().getDay(); // 0 = Sunday
  const endOfWeek = today === 0 ? 0 : 7 - today;
  // Group by the soonest date of each item: its deadline or its event.
  const left = (i) => daysUntil(nextDate(i));
  const groups = [
    ['This week', items.filter((i) => left(i) <= endOfWeek)],
    ['Next week', items.filter((i) => left(i) > endOfWeek && left(i) <= endOfWeek + 7)],
    ['Later', items.filter((i) => left(i) > endOfWeek + 7)],
  ];

  return (
    <>
      <h1 className="page-title">Upcoming</h1>
      {isLoading && <div className="sk" style={{ height: 120 }} />}
      {!isLoading && !items.length && (
        <div className="empty">
          <b>Nothing coming up.</b>
          <p className="muted">Deadlines and sessions, interviews or tests from your saved posts and emails show up here. You can also add one by hand on any item.</p>
        </div>
      )}
      {groups.map(([label, list]) =>
        list.length ? (
          <section key={label} style={{ display: 'grid', gap: 8 }}>
            <div className="section-label">{label}</div>
            {list.map((i) => (
              <div key={i.id} className="card" style={{ gridTemplateColumns: '1fr auto', alignItems: 'center' }} onClick={() => ui.selectItem(i.id)} tabIndex={0} data-item-id={i.id}>
                <div className="card-body">
                  <div className="card-title">{[i.job?.role, i.job?.company].filter(Boolean).join(' – ') || i.content.title}</div>
                  <div className="card-row">
                    <EventChip event={i.event} />
                    <DeadlineChip deadline={i.job?.deadline} />
                    <CategoryChip item={i} />
                    {i.status === 'applied' && <span className="chip chip-accent">Applied</span>}
                  </div>
                </div>
                {i.status !== 'applied' && (
                  <button
                    className="btn btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      ui.setStatus(i, 'applied');
                    }}
                  >
                    Applied
                  </button>
                )}
              </div>
            ))}
          </section>
        ) : null,
      )}
    </>
  );
}
