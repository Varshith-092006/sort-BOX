import { areaShort } from '../lib/constants.js';
import { deadlineChip } from '../lib/format.js';

// "Learning · DevOps", or a shimmering "Sorting…" while the worker runs.
export function CategoryChip({ item }) {
  if (['queued', 'extracting', 'classifying'].includes(item.pipeline)) {
    return <span className="chip chip-sorting">Sorting…</span>;
  }
  if (item.pipeline === 'failed') {
    return (
      <span className="chip chip-danger">
        <span className="dot" /> Couldn't read this
      </span>
    );
  }
  if (!item.category) {
    return (
      <span className="chip chip-warn">
        <span className="dot" /> Needs review
      </span>
    );
  }
  return (
    <span className="chip" data-area={item.category.area} title={`${areaShort(item.category.area)} · ${item.category.name}`}>
      {areaShort(item.category.area)} · {item.category.name}
    </span>
  );
}

export function DeadlineChip({ deadline }) {
  const d = deadlineChip(deadline);
  if (!d) return null;
  const cls = d.tone === 'danger' ? 'chip chip-danger' : d.tone === 'warn' ? 'chip chip-warn' : 'chip';
  return <span className={cls}>{d.text}</span>;
}
