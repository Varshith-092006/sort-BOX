// Calendar feed (iCalendar / .ics): every deadline and event the user saved.
// Google Calendar, Apple Calendar and Outlook can subscribe to the link, so new
// deadlines show up there by themselves (Google refreshes subscribed links every few hours).
import { Item } from '../models/Item.js';

const PAST_DAYS = 60;
const IST_MS = 5.5 * 3600 * 1000;

/** Escape text for an .ics value. */
export function icsText(s) {
  return String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Lines may be at most 75 bytes; longer ones continue on the next line after a space. */
export function fold(line) {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const parts = [];
  let start = 0;
  let limit = 75;
  while (start < bytes.length) {
    let end = Math.min(start + limit, bytes.length);
    // Don't cut a multi-byte character in half.
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
    parts.push(bytes.subarray(start, end).toString('utf8'));
    start = end;
    limit = 74; // continuation lines start with a space
  }
  return parts.join('\r\n ');
}

const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const day = (iso) => iso.slice(0, 10).replace(/-/g, '');
const nextDay = (iso) => day(new Date(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') + 86400000).toISOString());

function vevent({ uid, start, end, allDay, summary, description, url, alarm }) {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp(new Date())}`,
    allDay ? `DTSTART;VALUE=DATE:${start}` : `DTSTART:${start}`,
    allDay ? `DTEND;VALUE=DATE:${end}` : `DTEND:${end}`,
    `SUMMARY:${icsText(summary)}`,
    description && `DESCRIPTION:${icsText(description)}`,
    url && `URL:${url}`,
    ...(alarm ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(summary)}`, `TRIGGER:${alarm}`, 'END:VALARM'] : []),
    'END:VEVENT',
  ];
  return lines.filter(Boolean);
}

/** The events of one item (an event, a deadline, or both). */
export function itemEvents(item, appUrl) {
  const title = item.content?.title || item.ai?.summary || 'Saved item';
  const link = `${appUrl}/?item=${item._id}`;
  const about = [item.ai?.summary, item.input?.kind === 'url' && item.input.url, `Open in Sortbox: ${link}`].filter(Boolean).join('\n');
  const out = [];

  if (item.event?.at) {
    const at = new Date(item.event.at);
    if (item.event.hasTime) {
      out.push(
        vevent({
          uid: `${item._id}-event@sortbox`,
          start: stamp(at),
          end: stamp(new Date(at.getTime() + 3600 * 1000)),
          summary: item.event.title || title,
          description: about,
          url: link,
          alarm: '-PT1H',
        }),
      );
    } else {
      const iso = new Date(at.getTime() + IST_MS).toISOString(); // the day in India
      out.push(vevent({ uid: `${item._id}-event@sortbox`, start: day(iso), end: nextDay(iso), allDay: true, summary: item.event.title || title, description: about, url: link }));
    }
  }

  // Deadlines matter only while the user hasn't applied or finished.
  if (item.job?.deadline && !['done', 'applied'].includes(item.status)) {
    const iso = new Date(item.job.deadline).toISOString();
    out.push(
      vevent({
        uid: `${item._id}-deadline@sortbox`,
        start: day(iso),
        end: nextDay(iso),
        allDay: true,
        summary: `Last day: ${[item.job.role, item.job.company].filter(Boolean).join(' · ') || title}`,
        description: about,
        url: link,
        alarm: '-P1D',
      }),
    );
  }
  return out;
}

export async function buildCalendar(user, appUrl) {
  const since = new Date(Date.now() - PAST_DAYS * 86400000);
  const items = await Item.find({
    userId: user._id,
    status: { $ne: 'archived' },
    $or: [{ 'event.at': { $gte: since } }, { 'job.deadline': { $gte: since } }],
  })
    .select('content.title ai.summary input.kind input.url event job status')
    .limit(1000)
    .lean();

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sortbox//Deadlines and events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Sortbox',
    'X-WR-TIMEZONE:Asia/Kolkata',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
    ...items.flatMap((i) => itemEvents(i, appUrl).flat()),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}
