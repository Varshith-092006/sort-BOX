// Upcoming deadlines, home stats, export, Android share target.
import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { Item, JOB_TYPES } from '../../models/Item.js';
import { Category } from '../../models/Category.js';
import { User } from '../../models/User.js';
import { ingest, serializeItem, POPULATE } from '../../services/items.js';
import { upload, storeUpload } from '../upload.js';
import { requireAuth } from '../middleware/auth.js';
import { config } from '../../config.js';
import { sendReminders } from '../../workers/reminders.js';
import { watchlistItems } from '../../services/watch.js';
import { forgottenItems, sendWeeklyDigest } from '../../workers/digest.js';

const router = Router();

// Items with deadlines in the next N days (default 14).
// Films and shows the user saved, newest first (Watched = status "done").
router.get('/watchlist', requireAuth, async (req, res) => {
  const items = await watchlistItems(req.userId);
  await Item.populate(items, POPULATE);
  res.json({ items: items.map((i) => serializeItem(i)) });
});

// Application tracker: saved jobs, internships and hackathons, plus anything given a stage.
router.get('/applications', requireAuth, async (req, res) => {
  const items = await Item.find({
    userId: req.userId,
    status: { $ne: 'archived' },
    pipeline: { $in: ['ready', 'needs_review'] },
    $or: [{ 'ai.type': { $in: JOB_TYPES } }, { 'application.stage': { $exists: true, $ne: null } }],
  })
    .sort({ createdAt: -1 })
    .limit(400)
    .populate(POPULATE);
  res.json({ items: items.map((i) => serializeItem(i)) });
});

// Home: "You saved these and never opened them".
router.get('/forgotten', requireAuth, async (req, res) => {
  const items = await forgottenItems(req.userId, { limit: 4 });
  res.json({ items: items.map((i) => serializeItem(i)) });
});

router.get('/upcoming', requireAuth, async (req, res) => {
  const { days } = z.object({ days: z.coerce.number().int().min(1).max(365).default(14) }).parse(req.query);
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
  // Deadlines (last day to apply) and events (sessions, interviews, tests) in the window.
  const inWindow = { $gte: start, $lt: end };
  const items = await Item.find({
    userId: req.userId,
    status: { $ne: 'archived' },
    $or: [{ 'job.deadline': inWindow }, { 'event.at': inWindow }],
  })
    .limit(200)
    .populate(POPULATE);
  // Soonest first: whichever of the two dates comes first and is inside the window.
  const next = (i) =>
    Math.min(
      ...[i.job?.deadline, i.event?.at].filter((d) => d && d >= start && d < end).map((d) => d.getTime()),
    );
  items.sort((a, b) => next(a) - next(b));
  res.json({ items: items.slice(0, 100).map((i) => serializeItem(i)) });
});

// Daily reminders, called at 8:00 AM IST by GitHub Actions (.github/workflows/daily-reminders.yml).
// Free hosts sleep, so an in-process timer alone would miss the morning run.
router.post('/cron/reminders', async (req, res) => {
  const given = String(req.query.key || req.get('x-cron-key') || '');
  const ok = config.cronSecret && given.length === config.cronSecret.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(config.cronSecret));
  if (!ok) return res.status(401).json({ error: 'Bad key' });
  const report = await sendReminders();
  // Sundays: the weekly "you saved these and forgot" email (no-op on other days).
  report.digest = await sendWeeklyDigest().catch((err) => ({ errors: [err.message] }));
  // A non-200 answer makes the GitHub job fail and show why (e.g. SMTP_URL missing),
  // and GitHub then emails you about the failed run.
  res.status(report.errors.length ? 503 : 200).json({ ok: !report.errors.length, ...report });
});

// Counts per area, source and status for the home page.
router.get('/stats', requireAuth, async (req, res) => {
  const userId = req.userId;
  const [bySource, byStatus, byPipeline, cats] = await Promise.all([
    Item.aggregate([{ $match: { userId } }, { $group: { _id: '$source', n: { $sum: 1 } } }]),
    Item.aggregate([{ $match: { userId } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Item.aggregate([{ $match: { userId } }, { $group: { _id: '$pipeline', n: { $sum: 1 } } }]),
    Category.find({ userId }).select('area itemCount').lean(),
  ]);
  const toObj = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.n]));
  const byArea = {};
  for (const c of cats) byArea[c.area] = (byArea[c.area] || 0) + (c.itemCount || 0);
  const pipeline = toObj(byPipeline);
  res.json({
    total: Object.values(pipeline).reduce((a, b) => a + b, 0),
    byArea,
    bySource: toObj(bySource),
    byStatus: toObj(byStatus),
    byPipeline: pipeline,
    needsReview: (pipeline.needs_review || 0) + (pipeline.failed || 0),
  });
});

// Download all data as JSON or CSV (FR-15).
router.get('/export', requireAuth, async (req, res) => {
  const { format } = z.object({ format: z.enum(['json', 'csv']).default('json') }).parse(req.query);
  const [user, categories, items] = await Promise.all([
    User.findById(req.userId),
    Category.find({ userId: req.userId }).lean(),
    Item.find({ userId: req.userId }).sort({ createdAt: -1 }).populate(POPULATE),
  ]);
  const stamp = new Date().toISOString().slice(0, 10);
  const rows = items.map((i) => serializeItem(i));

  if (format === 'json') {
    res.set('content-disposition', `attachment; filename="sortbox-export-${stamp}.json"`);
    return res.json({
      exportedAt: new Date(),
      user: user?.toPublic(),
      categories: categories.map((c) => ({ id: c._id, area: c.area, name: c.name, description: c.description })),
      items: rows,
    });
  }

  const cols = ['createdAt', 'area', 'category', 'title', 'url', 'source', 'type', 'status', 'summary', 'tags', 'note', 'deadline'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [
      r.createdAt?.toISOString?.() || r.createdAt,
      r.category?.area,
      r.category?.name,
      r.content?.title,
      r.input.url,
      r.source,
      r.ai.type,
      r.status,
      r.ai.summary,
      r.ai.tags.join(' '),
      r.input.userNote,
      r.job?.deadline ? new Date(r.job.deadline).toISOString().slice(0, 10) : '',
    ]
      .map(esc)
      .join(','),
  );
  res.set('content-type', 'text/csv; charset=utf-8');
  res.set('content-disposition', `attachment; filename="sortbox-export-${stamp}.csv"`);
  res.send([cols.join(','), ...lines].join('\n'));
});

// Android share sheet -> Sortbox (PWA share_target, a normal form POST).
// After saving, redirect to a small "Saved" page in the app.
router.post('/share-target', upload.single('file'), async (req, res) => {
  // Not logged in: send them to log in first (they can share again after).
  const next = () => res.redirect(303, '/login?shared=1');
  let userId;
  try {
    await new Promise((resolve, reject) => requireAuth(req, res, (err) => (err ? reject(err) : resolve())));
    userId = req.userId;
  } catch {
    return next();
  }
  const { title = '', text = '', url = '' } = req.body || {};
  try {
    let result;
    if (req.file) {
      const fields = await storeUpload(req.file, userId);
      result = await ingest(userId, { ...fields, note: [title, text].filter(Boolean).join(' ').slice(0, 1000) });
    } else {
      // Many apps put the link inside "text" instead of "url".
      result = await ingest(userId, { url: url || undefined, text: [text, url ? '' : title].filter(Boolean).join('\n') || title });
    }
    const status = result.duplicate ? 'duplicate' : 'saved';
    res.redirect(303, `/shared?status=${status}&id=${result.item._id}`);
  } catch (err) {
    res.redirect(303, `/shared?status=error&message=${encodeURIComponent(err.message)}`);
  }
});

export default router;
