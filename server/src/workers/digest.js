// Weekly "You saved these and forgot" email (Sunday morning, India time).
//
// People save far more than they open. Once a week, Sortbox picks up to 5 things the
// user saved over a week ago and never opened, one from each of different categories,
// and emails them. An item is shown at most once a month (resurfacedAt), and nothing
// with a passed deadline or that is done/archived. The same picks appear on Home.
import { Item } from '../models/Item.js';
import { User } from '../models/User.js';
import { POPULATE } from '../services/items.js';
import { mailConfigured, mailMode, sendMail } from '../lib/mail.js';
import { config } from '../config.js';

const DAY = 24 * 3600e3;
const IST_OFFSET = 5.5 * 3600e3;
export const DIGEST_SIZE = 5;

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Saved over a week ago, never opened, not shown in the last month; one per category first. */
export async function forgottenItems(userId, { now = new Date(), limit = DIGEST_SIZE } = {}) {
  const candidates = await Item.find({
    userId,
    pipeline: 'ready',
    status: 'to_watch',
    openedAt: null,
    createdAt: { $lt: new Date(now.getTime() - 7 * DAY), $gt: new Date(now.getTime() - 365 * DAY) },
    $and: [
      { $or: [{ resurfacedAt: null }, { resurfacedAt: { $lt: new Date(now.getTime() - 30 * DAY) } }] },
      { $or: [{ 'job.deadline': null }, { 'job.deadline': { $gte: now } }] },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(60)
    .populate(POPULATE);

  // Round-robin over categories so the digest is a mix, not five of one kind.
  const byCat = new Map();
  for (const it of candidates) {
    const key = String(it.categoryId?._id || it.categoryId || 'none');
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key).push(it);
  }
  const picks = [];
  const queues = [...byCat.values()];
  while (picks.length < limit && queues.some((q) => q.length)) {
    for (const q of queues) if (q.length && picks.length < limit) picks.push(q.shift());
  }
  return picks;
}

const isSundayInIndia = (now) => new Date(now.getTime() + IST_OFFSET).getUTCDay() === 0;

function render(user, items) {
  const link = (it) => `${config.appUrl}/?item=${it._id}`;
  const label = (it) => it.content?.title || it.ai?.summary || 'Saved item';
  const where = (it) => (it.categoryId?.name ? it.categoryId.name : '');
  const text = [
    `Hi ${user.name || 'there'},`,
    '',
    `You saved these a while ago and haven't opened them yet:`,
    '',
    ...items.map((it) => `• ${label(it)}${where(it) ? ` (${where(it)})` : ''}\n  ${link(it)}`),
    '',
    `Not useful any more? Open it and archive it, and Sortbox stays tidy.`,
    `Turn this email off in Settings: ${config.appUrl}/settings`,
  ].join('\n');
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:560px;color:#0a0a0a">
<p>Hi ${escapeHtml(user.name || 'there')},</p>
<p>You saved these a while ago and haven't opened them yet:</p>
${items
  .map(
    (it) => `<a href="${escapeHtml(link(it))}" style="display:block;padding:12px 14px;margin:8px 0;border:1px solid #e4e4e7;border-radius:8px;color:#0a0a0a;text-decoration:none">
<b>${escapeHtml(label(it))}</b>${where(it) ? `<br><span style="color:#6b6b73;font-size:13px">${escapeHtml(where(it))}</span>` : ''}
${it.ai?.summary && it.ai.summary !== label(it) ? `<br><span style="font-size:13px">${escapeHtml(it.ai.summary)}</span>` : ''}</a>`,
  )
  .join('\n')}
<p style="color:#6b6b73;font-size:13px">Not useful any more? Open it and archive it, and Sortbox stays tidy.<br>
<a href="${escapeHtml(config.appUrl)}/settings" style="color:#6b6b73">Turn this weekly email off</a></p></div>`;
  return { text, html };
}

/**
 * Sends the weekly digest (Sundays only, unless force). Safe to call every day.
 * @returns {{ ran: boolean, users: number, emailsSent: number, failed: number, errors: string[] }}
 */
export async function sendWeeklyDigest(now = new Date(), { force = false } = {}) {
  const report = { ran: false, mail: mailMode() || 'not configured', users: 0, emailsSent: 0, failed: 0, errors: [] };
  if (!force && !isSundayInIndia(now)) return report;
  report.ran = true;
  if (!mailConfigured()) return report;

  const users = await User.find({
    'settings.weeklyDigest': { $ne: false },
    $or: [{ lastDigestAt: null }, { lastDigestAt: { $lt: new Date(now.getTime() - 6 * DAY) } }],
  })
    .select('email name')
    .lean();
  for (const user of users) {
    const items = await forgottenItems(user._id, { now });
    if (items.length < 2) continue; // one lonely item isn't worth an email
    report.users++;
    const { text, html } = render(user, items);
    try {
      await sendMail({ to: user.email, subject: `Sortbox: ${items.length} things you saved and forgot`, text, html });
      await Item.updateMany({ _id: { $in: items.map((i) => i._id) } }, { $set: { resurfacedAt: now } }, { timestamps: false });
      await User.updateOne({ _id: user._id }, { $set: { lastDigestAt: now } });
      report.emailsSent++;
    } catch (err) {
      report.failed++;
      report.errors.push(`Digest to user ${user._id} failed: ${err.message}`.slice(0, 300));
    }
  }
  return report;
}
