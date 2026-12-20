// "Add to Google Calendar" links for one deadline or event (no sign-in needed:
// Google opens its own "new event" page with the details filled in).
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const IST_MS = 5.5 * 3600 * 1000;

function link({ text, dates, details }) {
  const p = new URLSearchParams({ action: 'TEMPLATE', text, dates, details, ctz: 'Asia/Kolkata' });
  return `https://calendar.google.com/calendar/render?${p}`;
}

function about(item) {
  return [item.ai?.summary, item.input?.kind === 'url' && item.input.url, `Open in Sortbox: ${window.location.origin}/?item=${item.id}`]
    .filter(Boolean)
    .join('\n');
}

export function eventCalendarLink(item) {
  if (!item.event?.at) return null;
  const at = new Date(item.event.at);
  if (item.event.hasTime) {
    return link({ text: item.event.title || item.content?.title, dates: `${stamp(at)}/${stamp(new Date(at.getTime() + 3600e3))}`, details: about(item) });
  }
  const day = new Date(at.getTime() + IST_MS); // the day in India
  return link({ text: item.event.title || item.content?.title, dates: `${ymd(day)}/${ymd(new Date(day.getTime() + 86400e3))}`, details: about(item) });
}

export function deadlineCalendarLink(item) {
  if (!item.job?.deadline) return null;
  const d = new Date(item.job.deadline);
  const name = [item.job.role, item.job.company].filter(Boolean).join(' · ') || item.content?.title || 'Deadline';
  return link({ text: `Last day: ${name}`, dates: `${ymd(d)}/${ymd(new Date(d.getTime() + 86400e3))}`, details: about(item) });
}
