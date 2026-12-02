// Deadline reminders (Section 11). Runs every morning at 8:00 AM IST.
// Finds deadlines 3 days or 1 day away (status not applied/archived, not reminded yet)
// and sends each user ONE digest email listing all of them.
import { Item } from '../models/Item.js';
import { User } from '../models/User.js';
import { ReminderSent } from '../models/misc.js';
import { sendMail } from '../lib/mail.js';
import { config } from '../config.js';

const DAY = 24 * 60 * 60 * 1000;

function startOfUtcDay(d) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export async function sendReminders(now = new Date()) {
  const today = startOfUtcDay(now);
  const horizon = new Date(today.getTime() + 4 * DAY);
  const items = await Item.find({
    'job.deadline': { $gte: today, $lt: horizon },
    status: { $nin: ['applied', 'archived'] },
  }).lean();

  const byUser = new Map();
  for (const item of items) {
    const daysLeft = Math.round((startOfUtcDay(new Date(item.job.deadline)) - today) / DAY);
    if (!byUser.has(String(item.userId))) byUser.set(String(item.userId), []);
    byUser.get(String(item.userId)).push({ item, daysLeft });
  }

  let sent = 0;
  for (const [userId, entries] of byUser) {
    const user = await User.findById(userId).lean();
    if (!user) continue;
    const wanted = user.settings?.remindDaysBefore || [3, 1];
    const due = [];
    for (const e of entries) {
      if (!wanted.includes(e.daysLeft)) continue;
      try {
        // The unique index makes sure no reminder is sent twice.
        await ReminderSent.create({ userId, itemId: e.item._id, daysBefore: e.daysLeft });
        due.push(e);
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
    }
    if (!due.length || !user.settings?.emailReminders) continue;

    const lines = due
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .map(({ item, daysLeft }) => {
        const what = [item.job?.role, item.job?.company].filter(Boolean).join(' at ') || item.content?.title || 'Saved item';
        const when = daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`;
        return `• ${what} — closes ${when}\n  ${item.input?.url || ''}`;
      });
    await sendMail({
      to: user.email,
      subject: `Sortbox: ${due.length} deadline${due.length > 1 ? 's' : ''} coming up`,
      text: `Hi ${user.name || 'there'},\n\nThese saved items close soon:\n\n${lines.join('\n')}\n\nOpen Sortbox: ${config.appUrl}/upcoming\n`,
    });
    sent++;
  }
  return sent;
}

// Milliseconds until the next 8:00 AM IST (02:30 UTC).
export function msUntilNextRun(now = new Date()) {
  const next = new Date(now);
  next.setUTCHours(2, 30, 0, 0);
  if (next <= now) next.setTime(next.getTime() + DAY);
  return next - now;
}

// Simple in-process scheduler (used when there is no Redis).
export function startReminderTimer() {
  const schedule = () => {
    setTimeout(async () => {
      try {
        const n = await sendReminders();
        console.log(`[reminders] sent ${n} digest(s)`);
      } catch (err) {
        console.error('[reminders] failed:', err);
      }
      schedule();
    }, msUntilNextRun()).unref?.();
  };
  schedule();
}
