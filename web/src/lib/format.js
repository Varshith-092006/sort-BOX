// Formatting helpers for times and deadlines.

export function timeAgo(date) {
  const s = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d`;
  return new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

// Whole days from today until the deadline (deadline is stored as a UTC date).
export function daysUntil(deadline) {
  const d = new Date(deadline);
  const target = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}

// "Closes in 3 days": amber at 3 days, red at 1 day (Section 11). Text always included.
export function deadlineChip(deadline) {
  if (!deadline) return null;
  const n = daysUntil(deadline);
  let text;
  if (n < 0) text = 'Closed';
  else if (n === 0) text = 'Closes today';
  else if (n === 1) text = 'Closes tomorrow';
  else text = `Closes in ${n} days`;
  const tone = n < 0 ? 'muted' : n <= 1 ? 'danger' : n <= 3 ? 'warn' : 'muted';
  return { text, tone, days: n };
}

export function isoDate(deadline) {
  return deadline ? new Date(deadline).toISOString().slice(0, 10) : '';
}

export function looksLikeUrl(text) {
  return /^https?:\/\/\S+$/i.test(String(text || '').trim());
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

// The picture to show for an item: the uploaded screenshot itself, or the page's preview image.
export function itemImage(item) {
  if (item?.input?.kind === 'image' && item.input.hasFile) return `/api/v1/items/${item.id}/file`;
  return item?.content?.thumbnailUrl || null;
}

// "Today 8:30 PM", "Tomorrow", "Fri 12 Dec, 10:00 AM" for an event { at, hasTime }.
export function eventWhen(event) {
  if (!event?.at) return '';
  const at = new Date(event.at);
  const days = daysUntil(at);
  const time = event.hasTime ? at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
  const day =
    days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : at.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return [day, time].filter(Boolean).join(days > 1 && time ? ', ' : ' ');
}

// Chip for an upcoming event; null once it is over.
export function eventChip(event) {
  if (!event?.at) return null;
  const at = new Date(event.at);
  if (at.getTime() < Date.now() - 60 * 60 * 1000) return null; // ended more than an hour ago
  const days = daysUntil(at);
  return { text: `${event.title} · ${eventWhen(event)}`, tone: days <= 0 ? 'danger' : days <= 1 ? 'warn' : 'muted', days };
}

// The soonest upcoming date of an item (deadline or event), for sorting and grouping.
export function nextDate(item) {
  const dates = [item.job?.deadline, item.event?.at].filter(Boolean).map((d) => new Date(d));
  const future = dates.filter((d) => daysUntil(d) >= 0);
  return (future.length ? future : dates).sort((a, b) => a - b)[0] || null;
}
