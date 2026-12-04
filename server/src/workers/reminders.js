// Reminders (Section 11). Runs every morning at 8:00 AM India time.
//
// - Deadlines (last day to apply): reminded on the days chosen in Settings (default 3 and 1
//   days before). Skipped once the item is marked Applied or Archived.
// - Events (interview, session, test, webinar): reminded on the same days AND on the day
//   itself. Skipped once Archived or Done, or if the event already started.
//
// Each user gets ONE digest email listing everything due, and nothing is sent twice
// (reminders_sent has a unique index on item + kind + days before).
import { Item } from '../models/Item.js';
import { User } from '../models/User.js';
import { ReminderSent } from '../models/misc.js';
import { mailConfigured, mailMode, sendMail } from '../lib/mail.js';
import { config } from '../config.js';

const DAY = 24 * 60 * 60 * 1000;
const IST_OFFSET = 5.5 * 60 * 60 * 1000;

/** Day number in India time, so "days left" matches the user's calendar. */
const istDay = (d) => Math.floor((new Date(d).getTime() + IST_OFFSET) / DAY);

function formatEventTime(event) {
  const opts = { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' };
  if (event.hasTime) Object.assign(opts, { hour: 'numeric', minute: '2-digit' });
  return new Date(event.at).toLocaleString('en-IN', opts);
}

const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

/** Collects what each user should be reminded about now. Exported for tests. */
export async function findDueReminders(now = new Date()) {
  const today = istDay(now);
  const users = await User.find({}).select('email name settings').lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const maxDays = Math.max(7, ...users.flatMap((u) => u.settings?.remindDaysBefore || [3, 1]));
  const from = new Date((today * DAY) - IST_OFFSET);
  const to = new Date(from.getTime() + (maxDays + 1) * DAY);

  const items = await Item.find({
    status: { $ne: 'archived' },
    $or: [{ 'job.deadline': { $gte: from, $lt: to } }, { 'event.at': { $gte: from, $lt: to } }],
  }).lean();

  const due = new Map(); // userId -> [{ item, kind, daysLeft }]
  for (const item of items) {
    const user = byId.get(String(item.userId));
    if (!user) continue;
    const wanted = user.settings?.remindDaysBefore?.length ? user.settings.remindDaysBefore : [3, 1];
    const add = (kind, daysLeft) => {
      if (!due.has(String(item.userId))) due.set(String(item.userId), []);
      due.get(String(item.userId)).push({ item, kind, daysLeft });
    };
    if (item.job?.deadline && item.status !== 'applied') {
      const left = istDay(item.job.deadline) - today;
      if (wanted.includes(left)) add('deadline', left);
    }
    if (item.event?.at && item.status !== 'done' && new Date(item.event.at) > now) {
      const left = istDay(item.event.at) - today;
      if (left === 0 || wanted.includes(left)) add('event', left);
    }
  }
  return { due, byId };
}

/**
 * Sends the reminder digests. Returns a report of what happened, e.g.
 * { mail: 'smtp', due: 2, alreadySent: 0, emailsSent: 1, failed: 0, errors: [] }
 */
export async function sendReminders(now = new Date()) {
  const report = { mail: mailMode() || 'not configured (BREVO_API_KEY / SMTP_URL missing)', due: 0, alreadySent: 0, emailsSent: 0, failed: 0, errors: [] };
  // On the live server, never mark reminders as sent when no email can actually go out.
  if (!mailConfigured() && config.isProd) {
    const { due } = await findDueReminders(now);
    report.due = [...due.values()].flat().length;
    report.errors.push('No email service is set on the server (BREVO_API_KEY or SMTP_URL), so no email was sent.');
    console.warn('[reminders]', report.errors[0]);
    return report;
  }

  const { due, byId } = await findDueReminders(now);
  for (const [userId, entries] of due) {
    const user = byId.get(userId);
    report.due += entries.length;
    if (!user?.settings?.emailReminders) continue;

    // Claim reminders not sent before (the unique index makes this safe to run twice).
    const fresh = [];
    for (const e of entries) {
      try {
        const rec = await ReminderSent.create({ userId, itemId: e.item._id, kind: e.kind, daysBefore: e.daysLeft });
        fresh.push({ ...e, rec });
      } catch (err) {
        if (err.code !== 11000) throw err;
        report.alreadySent++;
      }
    }
    if (!fresh.length) continue;

    const name = (item) => [item.job?.role, item.job?.company].filter(Boolean).join(' at ') || item.content?.title || 'Saved item';
    const link = (item) => `${config.appUrl}/?item=${item._id}`;
    const events = fresh.filter((e) => e.kind === 'event').sort((a, b) => a.daysLeft - b.daysLeft);
    const deadlines = fresh.filter((e) => e.kind === 'deadline').sort((a, b) => a.daysLeft - b.daysLeft);

    const parts = [];
    if (events.length) {
      parts.push('Coming up:\n' + events.map(({ item, daysLeft }) =>
        `• ${item.event.title} (${name(item)}) — ${inDays(daysLeft)}, ${formatEventTime(item.event)}\n  ${link(item)}`).join('\n'));
    }
    if (deadlines.length) {
      parts.push('Closing soon:\n' + deadlines.map(({ item, daysLeft }) =>
        `• ${name(item)} — closes ${inDays(daysLeft)}\n  ${link(item)}`).join('\n'));
    }
    const count = fresh.length;
    const today = events.some((e) => e.daysLeft === 0);
    try {
      await sendMail({
        to: user.email,
        subject: today
          ? `Sortbox: ${events.find((e) => e.daysLeft === 0).item.event.title} today`
          : `Sortbox: ${count} reminder${count > 1 ? 's' : ''} coming up`,
        text: `Hi ${user.name || 'there'},\n\n${parts.join('\n\n')}\n\nOpen Sortbox: ${config.appUrl}/upcoming\n`,
      });
      report.emailsSent++;
    } catch (err) {
      // Sending failed: un-mark these reminders so the next run tries again.
      await ReminderSent.deleteMany({ _id: { $in: fresh.map((e) => e.rec._id) } });
      report.failed++;
      report.errors.push(`Email to user ${userId} failed: ${err.message}`.slice(0, 300));
      console.error('[reminders] email failed:', err.message);
    }
  }
  return report;
}

// Milliseconds until the next 8:00 AM IST (02:30 UTC).
export function msUntilNextRun(now = new Date()) {
  const next = new Date(now);
  next.setUTCHours(2, 30, 0, 0);
  if (next <= now) next.setTime(next.getTime() + DAY);
  return next - now;
}

// In-process scheduler (works while the server is awake). On hosts that sleep (Render free),
// the daily GitHub Actions job calls POST /api/v1/cron/reminders instead.
export function startReminderTimer() {
  const schedule = () => {
    setTimeout(async () => {
      try {
        const report = await sendReminders();
        console.log('[reminders]', JSON.stringify(report));
      } catch (err) {
        console.error('[reminders] failed:', err);
      }
      schedule();
    }, msUntilNextRun()).unref?.();
  };
  schedule();
}
