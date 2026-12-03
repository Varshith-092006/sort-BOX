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
