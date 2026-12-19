import { Router } from 'express';
import { z } from 'zod';
import { Category, AREAS } from '../../models/Category.js';
import { Item } from '../../models/Item.js';
import { Correction } from '../../models/misc.js';
import { createCategory, refreshCounts, uniqueSlug, categoryEmbeddingText } from '../../services/categories.js';
import { embedOne } from '../../ai/embed.js';
import { nameKey } from '../../lib/text.js';
import { HttpError } from '../middleware/errors.js';
import { mergeSuggestions } from '../../services/mergeSuggestions.js';
import { config } from '../../config.js';
import crypto from 'node:crypto';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const publicCategory = (c) => ({
  id: String(c._id),
  area: c.area,
  name: c.name,
  slug: c.slug,
  description: c.description,
  isNew: !!c.isNewCategory,
  createdBy: c.createdBy,
  itemCount: c.itemCount,
  order: c.order,
  shareUrl: c.shareToken ? `${config.appUrl}/s/${c.shareToken}` : null,
});

async function findOwn(userId, id) {
  const c = await Category.findOne({ _id: id, userId });
  if (!c) throw new HttpError(404, 'Category not found');
  return c;
}

async function assertNameFree(userId, name, exceptId) {
  const all = await Category.find({ userId }).select('name').lean();
  if (all.some((c) => nameKey(c.name) === nameKey(name) && String(c._id) !== String(exceptId))) {
    throw new HttpError(409, `You already have a category called "${name}"`);
  }
}

// All categories grouped by area, plus the Needs review count for the sidebar.
router.get('/', async (req, res) => {
  const cats = await Category.find({ userId: req.userId }).sort({ order: 1, name: 1 }).lean();
  const needsReview = await Item.countDocuments({ userId: req.userId, pipeline: { $in: ['needs_review', 'failed'] } });
  const areas = AREAS.map((area) => ({ area, categories: cats.filter((c) => c.area === area).map(publicCategory) }));
  res.json({ areas, categories: cats.map(publicCategory), needsReview });
});

// Pairs that look like the same thing ("Jobs" + "Job Portals"), with a merge suggestion.
router.get('/merge-suggestions', async (req, res) => {
  const pairs = await mergeSuggestions(req.userId);
  res.json({
    suggestions: pairs.map((p) => ({ from: publicCategory(p.from), into: publicCategory(p.into), reason: p.reason })),
  });
});

// "Keep both": stop suggesting to merge these two.
// Share a category as a read-only link anyone can open (no login): /s/<token>.
// The link only shows what is in this category (titles, summaries, links and
// pictures), never notes, other categories or anything about the account.
router.post('/:id/share', async (req, res) => {
  const c = await findOwn(req.userId, req.params.id);
  if (!c.shareToken) {
    c.shareToken = crypto.randomBytes(12).toString('base64url');
    c.sharedAt = new Date();
    await c.save();
  }
  res.json({ category: publicCategory(c) });
});

// Stop sharing: the old link stops working at once.
router.delete('/:id/share', async (req, res) => {
  const c = await findOwn(req.userId, req.params.id);
  c.shareToken = undefined;
  c.sharedAt = null;
  await c.save();
  res.json({ category: publicCategory(c) });
});

router.post('/:id/keep-apart', async (req, res) => {
  const { otherId } = z.object({ otherId: objectId }).parse(req.body);
  const a = await findOwn(req.userId, req.params.id);
  const b = await findOwn(req.userId, otherId);
  await Category.updateOne({ _id: a._id }, { $addToSet: { keepApart: b._id } });
  await Category.updateOne({ _id: b._id }, { $addToSet: { keepApart: a._id } });
  res.json({ ok: true });
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(40),
  area: z.enum(AREAS),
  description: z.string().trim().max(200).optional(),
});

router.post('/', async (req, res) => {
  const body = createSchema.parse(req.body);
  await assertNameFree(req.userId, body.name);
  const c = await createCategory(req.userId, { ...body, createdBy: 'user' });
  res.status(201).json({ category: publicCategory(c) });
});

// Save a new order (and area) for many categories at once (drag to reorder).
router.post('/reorder', async (req, res) => {
  const { order } = z
    .object({ order: z.array(z.object({ id: objectId, area: z.enum(AREAS) })).max(500) })
    .parse(req.body);
  await Promise.all(
    order.map((o, i) => Category.updateOne({ _id: o.id, userId: req.userId }, { $set: { order: i, area: o.area } })),
  );
  res.json({ ok: true });
});

const patchSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  area: z.enum(AREAS).optional(),
  description: z.string().trim().max(200).optional(),
  order: z.number().int().min(0).optional(),
  confirm: z.boolean().optional(), // clears the "New" badge
});

router.patch('/:id', async (req, res) => {
  const body = patchSchema.parse(req.body);
  const c = await findOwn(req.userId, req.params.id);
  let reembed = false;
  if (body.name && body.name !== c.name) {
    await assertNameFree(req.userId, body.name, c._id);
    c.name = body.name;
    c.slug = await uniqueSlug(req.userId, body.name, c._id);
    reembed = true;
  }
  if (body.description !== undefined && body.description !== c.description) {
    c.description = body.description;
    reembed = true;
  }
  if (body.area) c.area = body.area;
  if (body.order !== undefined) c.order = body.order;
  if (body.confirm || body.name) c.isNewCategory = false;
  if (reembed) c.embedding = await embedOne(categoryEmbeddingText(c));
  await c.save();
  res.json({ category: publicCategory(c) });
});

// Merge: move all items into another category, then delete this one.
router.post('/:id/merge', async (req, res) => {
  const { intoId } = z.object({ intoId: objectId }).parse(req.body);
  if (intoId === req.params.id) throw new HttpError(400, 'Cannot merge a category into itself');
  const from = await findOwn(req.userId, req.params.id);
  const into = await findOwn(req.userId, intoId);
  const { modifiedCount } = await Item.updateMany(
    { userId: req.userId, categoryId: from._id },
    { $set: { categoryId: into._id } },
  );
  await Item.updateMany({ userId: req.userId, categoryHint: from._id }, { $set: { categoryHint: into._id } });
  await Correction.updateMany({ userId: req.userId, toCategoryId: from._id }, { $set: { toCategoryId: into._id } });
  await from.deleteOne();
  into.isNewCategory = false;
  await into.save();
  await refreshCounts(req.userId, [into._id]);
  res.json({ ok: true, moved: modifiedCount, into: publicCategory(await Category.findById(into._id)) });
});

// Delete: items inside go to Needs review (never thrown away).
router.delete('/:id', async (req, res) => {
  const c = await findOwn(req.userId, req.params.id);
  const { modifiedCount } = await Item.updateMany(
    { userId: req.userId, categoryId: c._id },
    { $set: { categoryId: null, pipeline: 'needs_review' } },
  );
  await Item.updateMany({ userId: req.userId, categoryHint: c._id }, { $set: { categoryHint: null } });
  await Correction.deleteMany({ userId: req.userId, toCategoryId: c._id });
  await c.deleteOne();
  res.json({ ok: true, movedToReview: modifiedCount });
});

export default router;
