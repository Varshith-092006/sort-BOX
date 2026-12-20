import { Router } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.js';
import { Category } from '../../models/Category.js';
import { Item } from '../../models/Item.js';
import { Correction, ReminderSent } from '../../models/misc.js';
import { PACKS, PROFILES, expandPacks, profilePacks } from '../../starterPacks.js';
import { seedPacks } from '../../services/categories.js';
import { deleteUploads } from '../../lib/files.js';
import { HttpError } from '../middleware/errors.js';
import { clearSessionCookie } from '../middleware/auth.js';
import { upload } from '../upload.js';
import { RESUME_MAX, saveResume } from '../../services/resumeMatch.js';
import { insights } from '../../services/insights.js';
import { newLinkCode } from './whatsapp.js';
import { whatsappEnabled } from '../../lib/whatsapp.js';
import { config } from '../../config.js';
import crypto from 'node:crypto';
import { HANDLE } from './public.js';
import { SmartFolder } from '../../models/misc.js';

const router = Router();

async function currentUser(req) {
  const user = await User.findById(req.userId);
  if (!user) throw new HttpError(401, 'Please log in');
  return user;
}

router.get('/', async (req, res) => {
  res.json({ user: (await currentUser(req)).toPublic() });
});

// Live sorting accuracy, from what the user actually did with the AI's choices:
// "Right category? Yes" = right; moved out of the category the AI filed it in = wrong.
router.get('/sorting-stats', async (req, res) => {
  const userId = req.userId;
  const movedIds = (await Correction.distinct('itemId', { userId, fromCategoryId: { $ne: null } })).map(String);
  // Picked by the user in Needs review: the AI asked, so it is neither right nor wrong.
  const pickedIds = (await Correction.distinct('itemId', { userId })).map(String);
  const existingMoved = await Item.countDocuments({ userId, _id: { $in: movedIds } });
  const [right, unchecked, needsReview] = await Promise.all([
    Item.countDocuments({ userId, checkedAt: { $ne: null }, categoryId: { $ne: null }, _id: { $nin: pickedIds } }),
    Item.countDocuments({ userId, checkedAt: null, categoryId: { $ne: null }, pipeline: 'ready' }),
    Item.countDocuments({ userId, pipeline: 'needs_review' }),
  ]);
  const checked = right + existingMoved;
  res.json({
    stats: { right, moved: existingMoved, checked, unchecked, needsReview, accuracy: checked ? right / checked : null },
  });
});

// Profiles ("Who are you?") and packs for onboarding, with a live preview of the categories.
// Save from WhatsApp: a short-lived code the user sends as "LINK 123456".
router.get('/whatsapp', async (req, res) => {
  const user = await currentUser(req);
  res.json({ enabled: whatsappEnabled(), number: config.whatsappNumber || null, linked: user.toPublic().whatsapp });
});

router.post('/whatsapp/link-code', async (req, res) => {
  if (!whatsappEnabled()) throw new HttpError(503, 'Save from WhatsApp is not set up on this server yet');
  const user = await currentUser(req);
  const code = newLinkCode();
  user.set('whatsapp.linkCode', code);
  user.set('whatsapp.linkCodeAt', new Date());
  await user.save();
  res.json({ code, number: config.whatsappNumber || null, expiresInMinutes: 30 });
});

router.delete('/whatsapp', async (req, res) => {
  await User.updateOne({ _id: req.userId }, { $unset: { whatsapp: 1 } });
  res.json({ user: (await currentUser(req)).toPublic() });
});

// ---------- Calendar feed ----------
// The link has a secret in it; "New link" makes a new secret and the old link stops working.

const calendarUrl = (token) => `${config.appUrl.replace(/\/$/, '')}/api/v1/public/calendar/${token}.ics`;

router.get('/calendar', async (req, res) => {
  const user = await User.findById(req.userId).select('calendarToken');
  res.json({ url: user?.calendarToken ? calendarUrl(user.calendarToken) : null });
});

router.post('/calendar', async (req, res) => {
  const token = crypto.randomBytes(18).toString('base64url');
  await User.updateOne({ _id: req.userId }, { $set: { calendarToken: token } });
  res.json({ url: calendarUrl(token) });
});

router.delete('/calendar', async (req, res) => {
  await User.updateOne({ _id: req.userId }, { $unset: { calendarToken: 1 } });
  res.json({ url: null });
});

// ---------- Public "Sortbox picks" page ----------

const RESERVED = new Set(['admin', 'api', 'app', 'sortbox', 'support', 'help', 'login', 'signup', 'settings', 'about', 'www', 'mail', 'root', 'null', 'undefined']);
const pageSchema = z.object({
  handle: z.string().trim().toLowerCase().regex(HANDLE, 'Use 3-30 letters, numbers, - or _ (start with a letter or number)'),
  enabled: z.boolean(),
  bio: z.string().trim().max(200).optional(),
});

router.put('/public-page', async (req, res) => {
  const body = pageSchema.parse(req.body);
  if (RESERVED.has(body.handle)) throw new HttpError(400, 'That name is reserved. Try another one.');
  const taken = await User.exists({ 'publicPage.handle': body.handle, _id: { $ne: req.userId } });
  if (taken) throw new HttpError(409, 'Someone already has that name. Try another one.');
  const user = await currentUser(req);
  user.publicPage = { handle: body.handle, enabled: body.enabled, bio: body.bio ?? user.publicPage?.bio ?? '' };
  await user.save();
  res.json({ user: user.toPublic(), picks: await Item.countDocuments({ userId: req.userId, picked: true }) });
});

router.get('/public-page', async (req, res) => {
  res.json({ picks: await Item.countDocuments({ userId: req.userId, picked: true }) });
});

// Insights page: accuracy by week, AI cost and speed, model comparison.
router.get('/insights', async (req, res) => {
  res.json(await insights(req.userId));
});

router.get('/packs', (_req, res) => {
  res.json({
    profiles: Object.entries(PROFILES).map(([id, p]) => ({
      id,
      label: p.label,
      hint: p.hint,
      trackLabel: p.trackLabel || null,
      tracks: p.tracks ? Object.keys(p.tracks) : [],
      packs: p.packs,
      trackPacks: p.tracks || {},
    })),
    packs: Object.entries(PACKS).map(([id, p]) => ({
      id,
      label: p.label,
      interest: !!p.interest,
      categories: p.categories.map(([area, name]) => ({ area, name })),
    })),
  });
});

const patchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  branch: z.enum(['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'OTHER']).optional(),
  profile: z.enum(Object.keys(PROFILES)).nullable().optional(),
  track: z.string().trim().max(20).nullable().optional(),
  packs: z.array(z.enum(Object.keys(PACKS))).optional(),
  onboarded: z.boolean().optional(),
  settings: z
    .object({
      theme: z.enum(['system', 'light', 'dark']).optional(),
      remindDaysBefore: z.array(z.number().int().min(0).max(30)).max(5).optional(),
      emailReminders: z.boolean().optional(),
      weeklyDigest: z.boolean().optional(),
      pushReminders: z.boolean().optional(),
    })
    .optional(),
});

router.patch('/', async (req, res) => {
  const body = patchSchema.parse(req.body);
  const user = await currentUser(req);
  if (body.name !== undefined) user.name = body.name;
  if (body.branch !== undefined) user.branch = body.branch;
  if (body.profile !== undefined) {
    user.profile = body.profile;
    const tracks = PROFILES[body.profile]?.tracks;
    user.track = tracks && tracks[body.track] ? body.track : null;
    if (body.profile === 'engineering' && user.track) user.branch = user.track;
  }
  if (body.onboarded !== undefined) user.onboarded = body.onboarded;
  if (body.settings) {
    for (const [k, v] of Object.entries(body.settings)) user.settings[k] = v;
  }
  if (body.packs || body.profile !== undefined) {
    // The profile's packs are always kept; body.packs adds interests and extras.
    const packs = expandPacks([...profilePacks(user.profile, user.track), ...(body.packs || user.packs || [])]);
    user.packs = packs;
    await seedPacks(user._id, packs); // adds new packs' categories; never deletes
  }
  await user.save();
  res.json({ user: user.toPublic() });
});

// Resume (PDF or pasted text), used only for "How well do I match?" on saved jobs.
router.put('/resume', upload.single('file'), async (req, res) => {
  const text = req.file ? '' : z.string().max(RESUME_MAX * 2).parse(req.body?.text || '');
  const user = await saveResume(req.userId, { file: req.file, text });
  res.json({ user: user.toPublic() });
});

router.delete('/resume', async (req, res) => {
  const user = await currentUser(req);
  user.resume = undefined;
  await user.save();
  await Item.updateMany({ userId: user._id, 'match.at': { $exists: true } }, { $unset: { match: 1 } }, { timestamps: false });
  res.json({ user: user.toPublic() });
});

// Delete account: removes all items, categories, corrections and uploaded files.
router.delete('/', async (req, res) => {
  const files = await Item.find({
    userId: req.userId,
    $or: [{ 'input.fileName': { $exists: true, $ne: null } }, { 'content.thumbFile': { $exists: true, $ne: null } }],
  })
    .select('input.fileName input.fileStorage content.thumbFile')
    .lean();
  await deleteUploads(files);
  await Promise.all([
    Item.deleteMany({ userId: req.userId }),
    Category.deleteMany({ userId: req.userId }),
    Correction.deleteMany({ userId: req.userId }),
    ReminderSent.deleteMany({ userId: req.userId }),
    SmartFolder.deleteMany({ userId: req.userId }),
    User.deleteOne({ _id: req.userId }),
  ]);
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default router;
