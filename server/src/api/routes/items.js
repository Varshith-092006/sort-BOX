import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { APPLICATION_STAGES, Item, STATUSES, TYPES, PIPELINE } from '../../models/Item.js';
import { Category, AREAS } from '../../models/Category.js';
import { recordCorrection } from '../../ai/corrections.js';
import { SOURCES } from '../../lib/detectSource.js';
import { enqueueItem } from '../../lib/queue.js';
import { publishItemEvent, subscribeUser } from '../../lib/events.js';
import { ingest, serializeItem, loadItem, notifyItem, ownCategory, POPULATE } from '../../services/items.js';
import { createCategory, refreshCounts } from '../../services/categories.js';
import { deleteUploads, sendStoredFile, sendUpload } from '../../lib/files.js';
import { upload, storeUpload } from '../upload.js';
import { HttpError } from '../middleware/errors.js';
import { whereToWatch } from '../../services/watch.js';
import { matchResume } from '../../services/resumeMatch.js';
import { explainItem, keyPointsFor } from '../../services/understand.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

// ---------- Save ----------

const saveSchema = z
  .object({
    url: z.string().trim().max(4000).optional(),
    text: z.string().max(20000).optional(),
    note: z.string().max(1000).optional(),
    source: z.enum(['chatgpt', 'claude', 'telegram', 'whatsapp']).optional(), // "the user picks it"
  })
  .refine((b) => b.url || b.text || b.note, 'Paste a link or some text');

router.post('/', async (req, res) => {
  const body = saveSchema.parse(req.body);
  const { item, duplicate, message } = await ingest(req.userId, body);
  const populated = await Item.findById(item._id).populate(POPULATE);
  res.status(duplicate ? 200 : 201).json({ item: serializeItem(populated), duplicate, message });
});

router.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose an image or a PDF');
  const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 1000) : '';
  const fields = await storeUpload(req.file, req.userId);
  let item;
  try {
    ({ item } = await ingest(req.userId, { ...fields, note }));
  } catch (err) {
    await deleteUploads([{ input: fields }]); // e.g. daily limit reached: don't keep the file
    throw err;
  }
  res.status(201).json({ item: serializeItem(item), duplicate: false });
});

// ---------- Live updates (Server-Sent Events) ----------

router.get('/events', (req, res) => {
  res.set({
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  const unsubscribe = subscribeUser(String(req.userId), (event) => {
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

// ---------- List ----------

const listSchema = z.object({
  area: z.enum(AREAS).optional(),
  categoryId: objectId.optional(),
  source: z.enum(SOURCES).optional(),
  type: z.enum(TYPES).optional(),
  status: z.enum([...STATUSES, 'active']).optional(), // active = not archived
  pipeline: z.enum([...PIPELINE, 'unsorted']).optional(),
  pinned: z.enum(['true']).optional(),
  sort: z.enum(['newest', 'oldest', 'deadline']).default('newest'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

// Builds the Mongo filter shared by list and search. Always includes userId.
export async function buildFilter(userId, q) {
  const filter = { userId };
  if (q.categoryId) filter.categoryId = new mongoose.Types.ObjectId(q.categoryId);
  else if (q.area) {
    const cats = await Category.find({ userId, area: q.area }).select('_id').lean();
    filter.categoryId = { $in: cats.map((c) => c._id) };
  }
  if (q.source) filter.source = q.source;
  if (q.type) filter['ai.type'] = q.type;
  if (q.status === 'active') filter.status = { $ne: 'archived' };
  else if (q.status) filter.status = q.status;
  if (q.pipeline === 'unsorted') filter.pipeline = { $in: ['needs_review', 'failed'] };
  else if (q.pipeline) filter.pipeline = q.pipeline;
  if (q.pinned) filter.pinned = true;
  return filter;
}

const encodeCursor = (item) => Buffer.from(`${item.createdAt.toISOString()}|${item._id}`).toString('base64url');
function decodeCursor(cursor) {
  const [date, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (!date || !id || !mongoose.isValidObjectId(id)) throw new HttpError(400, 'Bad cursor');
  return { createdAt: new Date(date), _id: new mongoose.Types.ObjectId(id) };
}

router.get('/', async (req, res) => {
  const q = listSchema.parse(req.query);
  const filter = await buildFilter(req.userId, q);

  if (q.sort === 'deadline') {
    filter['job.deadline'] = { $ne: null };
    const items = await Item.find(filter).sort({ 'job.deadline': 1 }).limit(200).populate(POPULATE);
    return res.json({ items: items.map((i) => serializeItem(i)), nextCursor: null });
  }

  // Cursor pagination (createdAt + _id), so new saves while scrolling do not cause repeats.
  const dir = q.sort === 'oldest' ? 1 : -1;
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    const op = dir === -1 ? '$lt' : '$gt';
    filter.$or = [{ createdAt: { [op]: c.createdAt } }, { createdAt: c.createdAt, _id: { [op]: c._id } }];
  }
  const items = await Item.find(filter)
    .sort({ createdAt: dir, _id: dir })
    .limit(q.limit + 1)
    .populate(POPULATE);
  const hasMore = items.length > q.limit;
  const page = items.slice(0, q.limit);
  res.json({ items: page.map((i) => serializeItem(i)), nextCursor: hasMore ? encodeCursor(page.at(-1)) : null });
});

// ---------- Bulk ----------

const bulkSchema = z.object({
  ids: z.array(objectId).min(1).max(200),
  action: z.enum(['move', 'status', 'delete', 'pin', 'unpin', 'pick', 'unpick']),
  categoryId: objectId.optional(),
  status: z.enum(STATUSES).optional(),
});

router.post('/bulk', async (req, res) => {
  const body = bulkSchema.parse(req.body);
  const items = await Item.find({ _id: { $in: body.ids }, userId: req.userId });
  const touched = items.map((i) => i.categoryId);

  if (body.action === 'delete') {
    await deleteUploads(items);
    await Item.deleteMany({ _id: { $in: items.map((i) => i._id) } });
    items.forEach((i) => publishItemEvent({ userId: req.userId, type: 'item.deleted', itemId: String(i._id) }));
  } else if (body.action === 'pin' || body.action === 'unpin') {
    await Item.updateMany({ _id: { $in: items.map((i) => i._id) } }, { $set: { pinned: body.action === 'pin' } });
  } else if (body.action === 'pick' || body.action === 'unpick') {
    const on = body.action === 'pick';
    await Item.updateMany({ _id: { $in: items.map((i) => i._id) } }, on ? { $set: { picked: true, pickedAt: new Date() } } : { $set: { picked: false }, $unset: { pickedAt: 1 } });
  } else if (body.action === 'status') {
    if (!body.status) throw new HttpError(400, 'status is required');
    await Item.updateMany({ _id: { $in: items.map((i) => i._id) } }, { $set: { status: body.status } });
  } else {
    const cat = await ownCategory(req.userId, body.categoryId);
    if (!cat) throw new HttpError(400, 'categoryId is required');
    for (const item of items) await moveItem(req.userId, item, cat);
    touched.push(cat._id);
  }
  await refreshCounts(req.userId, touched);
  if (body.action !== 'delete') for (const i of items) await notifyItem(i);
  res.json({ ok: true, count: items.length });
});

// ---------- One item ----------

router.get('/:id', async (req, res) => {
  res.json({ item: serializeItem(await loadItem(req.userId, req.params.id)) });
});

// Serves an uploaded file only to its owner.
router.get('/:id/file', async (req, res) => {
  const item = await loadItem(req.userId, req.params.id);
  if (!item.input.fileName) throw new HttpError(404, 'No file');
  res.set('content-type', item.input.fileMime);
  res.set('content-disposition', 'inline');
  res.set('x-content-type-options', 'nosniff');
  res.set('cache-control', 'private, max-age=86400');
  if (!(await sendUpload(item, res))) throw new HttpError(404, 'This file is no longer available');
});

// The item's thumbnail, stored when it was sorted (original links like Instagram's expire).
router.get('/:id/thumb', async (req, res) => {
  const item = await loadItem(req.userId, req.params.id);
  if (!item.content?.thumbFile) throw new HttpError(404, 'No thumbnail');
  res.set('x-content-type-options', 'nosniff');
  res.set('cache-control', 'private, max-age=604800');
  if (!(await sendStoredFile(item.content.thumbFile, res))) throw new HttpError(404, 'Thumbnail not found');
});

// Moving an item writes a correction, so the AI learns from it (Section 3.8).
async function moveItem(userId, item, category) {
  const from = item.categoryId?._id || item.categoryId || null;
  if (from && String(from) === String(category._id) && item.pipeline === 'ready') return;
  const wasAiChoice = item.ai?.summary && item.pipeline !== 'failed';
  if (wasAiChoice) {
    await recordCorrection({ userId, item, fromCategoryId: from, toCategoryId: category._id });
  }
  item.categoryId = category._id;
  item.checkedAt = new Date(); // the user chose this category themselves
  item.categoryHint = null;
  item.categoryHintName = null;
  item.pipeline = 'ready';
  item.pipelineError = null;
  await item.save();
  // Moving into an AI-made category confirms it.
  if (category.isNewCategory) await Category.updateOne({ _id: category._id }, { $set: { isNewCategory: false } });
}

const patchSchema = z.object({
  categoryId: objectId.optional(),
  // Create a new category and move the item there ("Other..." / "New category Docker instead?")
  newCategory: z.object({ name: z.string().trim().min(1).max(40), area: z.enum(AREAS) }).optional(),
  status: z.enum(STATUSES).optional(),
  note: z.string().max(1000).optional(),
  pinned: z.boolean().optional(),
  title: z.string().trim().min(1).max(300).optional(),
  deadline: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]).optional(),
  dismissHint: z.boolean().optional(),
  // "Right category? Yes" (true) - or undo it (false)
  checked: z.boolean().optional(),
  // "You saved this before" -> "Keep both": hide the warning.
  notDuplicate: z.literal(true).optional(),
  // Application tracker: Saved -> Applied -> Interview -> Offer / Rejected
  stage: z.enum(APPLICATION_STAGES).optional(),
  // On the public "Sortbox picks" page or not.
  picked: z.boolean().optional(),
});

router.patch('/:id', async (req, res) => {
  const body = patchSchema.parse(req.body);
  const item = await Item.findOne({ _id: req.params.id, userId: req.userId });
  if (!item) throw new HttpError(404, 'Item not found');
  const oldCategory = item.categoryId;

  if (body.newCategory) {
    const existing = await Category.findOne({
      userId: req.userId,
      name: new RegExp(`^${body.newCategory.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    });
    const cat = existing || (await createCategory(req.userId, { ...body.newCategory, createdBy: 'user' }));
    await moveItem(req.userId, item, cat);
  } else if (body.categoryId) {
    await moveItem(req.userId, item, await ownCategory(req.userId, body.categoryId));
  }
  if (body.status) item.status = body.status;
  if (body.note !== undefined) item.input.userNote = body.note;
  if (body.pinned !== undefined) item.pinned = body.pinned;
  if (body.picked !== undefined && body.picked !== item.picked) {
    item.picked = body.picked;
    item.pickedAt = body.picked ? new Date() : undefined;
  }
  if (body.title) item.content.title = body.title;
  if (body.dismissHint) item.categoryHintName = null;
  if (body.notDuplicate) item.similarTo = undefined;
  if (body.stage) {
    item.application = { stage: body.stage, updatedAt: new Date() };
    // Keep the simple status in step, so lists and filters agree with the board.
    if (['applied', 'interview', 'offer'].includes(body.stage)) item.status = 'applied';
    else if (body.stage === 'saved' && item.status === 'applied') item.status = 'to_watch';
  }
  // The "Applied" button elsewhere moves the card on the board too.
  if (!body.stage && body.status === 'applied' && (!item.application?.stage || item.application.stage === 'saved')) {
    item.application = { stage: 'applied', updatedAt: new Date() };
  }
  if (body.checked !== undefined && !body.categoryId && !body.newCategory) {
    if (body.checked && !item.categoryId) throw new HttpError(400, 'This item has no category yet');
    item.checkedAt = body.checked ? new Date() : null;
  }
  if (body.deadline !== undefined) {
    item.set('job.deadline', body.deadline ? new Date(body.deadline + 'T00:00:00Z') : null);
  }
  await item.save();
  await refreshCounts(req.userId, [oldCategory, item.categoryId]);
  const fresh = await loadItem(req.userId, item._id);
  publishItemEvent({ userId: req.userId, type: 'item.updated', itemId: String(item._id), item: serializeItem(fresh) });
  res.json({ item: serializeItem(fresh) });
});

// The detail view was opened: used for "you forgot these" (saved but never opened).
router.post('/:id/opened', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found');
  const r = await Item.updateOne({ _id: req.params.id, userId: req.userId }, { $set: { openedAt: new Date() } }, { timestamps: false });
  if (!r.matchedCount) throw new HttpError(404, 'Item not found');
  res.json({ ok: true });
});

// Which OTT apps stream this film/show in India (cached for a week).
router.post('/:id/where-to-watch', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found');
  const { item, notOne } = await whereToWatch(req.userId, req.params.id);
  await item.populate(POPULATE);
  res.json({ item: serializeItem(item), notOne: !!notOne });
});

// How well the user's resume fits this job/internship/hackathon (cached on the item).
router.post('/:id/match', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found');
  const item = await matchResume(req.userId, req.params.id);
  await item.populate(POPULATE);
  res.json({ item: serializeItem(item) });
});

// "Explain simply" and "Key points" (made once, kept on the item; refresh=true makes them again).
const refreshSchema = z.object({ refresh: z.boolean().optional() });

router.post('/:id/explain', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found');
  const { refresh } = refreshSchema.parse(req.body || {});
  const item = await explainItem(req.userId, req.params.id, { refresh });
  await item.populate(POPULATE);
  res.json({ item: serializeItem(item) });
});

router.post('/:id/key-points', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found');
  const { refresh } = refreshSchema.parse(req.body || {});
  const item = await keyPointsFor(req.userId, req.params.id, { refresh });
  await item.populate(POPULATE);
  res.json({ item: serializeItem(item) });
});

router.post('/:id/retry', async (req, res) => {
  const item = await Item.findOne({ _id: req.params.id, userId: req.userId });
  if (!item) throw new HttpError(404, 'Item not found');
  item.pipeline = 'queued';
  item.pipelineError = null;
  await item.save();
  await enqueueItem(item._id);
  await notifyItem(item);
  res.json({ item: serializeItem(await loadItem(req.userId, item._id)) });
});

router.delete('/:id', async (req, res) => {
  const item = await Item.findOne({ _id: req.params.id, userId: req.userId });
  if (!item) throw new HttpError(404, 'Item not found');
  await deleteUploads([item]);
  await item.deleteOne();
  await refreshCounts(req.userId, [item.categoryId]);
  publishItemEvent({ userId: req.userId, type: 'item.deleted', itemId: String(item._id) });
  res.json({ ok: true });
});

export default router;
