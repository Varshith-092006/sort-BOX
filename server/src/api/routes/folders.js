// Smart folders (see services/folders.js).
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { SmartFolder } from '../../models/misc.js';
import { Item } from '../../models/Item.js';
import { MAX_FOLDERS, folderItems, serializeFolder } from '../../services/folders.js';
import { serializeItem } from '../../services/items.js';
import { HttpError } from '../middleware/errors.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const folderSchema = z.object({
  name: z.string().trim().min(1, 'Give the folder a name').max(60),
  about: z.string().trim().max(300).optional(),
});

async function ownFolder(userId, id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Folder not found');
  const f = await SmartFolder.findOne({ _id: id, userId });
  if (!f) throw new HttpError(404, 'Folder not found');
  return f;
}

router.get('/', async (req, res) => {
  const folders = await SmartFolder.find({ userId: req.userId }).sort({ name: 1 }).lean();
  res.json({ folders: folders.map((f) => serializeFolder(f)) });
});

router.post('/', async (req, res) => {
  const body = folderSchema.parse(req.body);
  if ((await SmartFolder.countDocuments({ userId: req.userId })) >= MAX_FOLDERS) {
    throw new HttpError(400, `You can have up to ${MAX_FOLDERS} smart folders`);
  }
  const f = await SmartFolder.create({ userId: req.userId, name: body.name, about: body.about || '' });
  res.status(201).json({ folder: serializeFolder(f) });
});

router.get('/:id', async (req, res) => {
  const f = await ownFolder(req.userId, req.params.id);
  const items = await folderItems(req.userId, f);
  res.json({ folder: serializeFolder(f, items.length), items: items.map((i) => serializeItem(i)) });
});

router.patch('/:id', async (req, res) => {
  const f = await ownFolder(req.userId, req.params.id);
  const body = folderSchema.partial().parse(req.body);
  const changed = (body.name !== undefined && body.name !== f.name) || (body.about !== undefined && body.about !== f.about);
  if (body.name !== undefined) f.name = body.name;
  if (body.about !== undefined) f.about = body.about;
  if (changed) f.decisions = []; // a new topic: look at every item again
  await f.save();
  res.json({ folder: serializeFolder(f) });
});

router.delete('/:id', async (req, res) => {
  const f = await ownFolder(req.userId, req.params.id);
  await f.deleteOne();
  res.json({ ok: true });
});

// Add items by hand / take items out ("Not this one").
const idsSchema = z.object({ ids: z.array(objectId).min(1).max(200) });

router.post('/:id/add', async (req, res) => {
  const f = await ownFolder(req.userId, req.params.id);
  const { ids } = idsSchema.parse(req.body);
  const mine = (await Item.find({ _id: { $in: ids }, userId: req.userId }).select('_id').lean()).map((i) => i._id);
  await SmartFolder.updateOne({ _id: f._id }, { $addToSet: { included: { $each: mine } }, $pullAll: { excluded: mine } });
  res.json({ ok: true, count: mine.length });
});

router.post('/:id/remove', async (req, res) => {
  const f = await ownFolder(req.userId, req.params.id);
  const { ids } = idsSchema.parse(req.body);
  const oids = ids.map((id) => new mongoose.Types.ObjectId(id));
  await SmartFolder.updateOne({ _id: f._id }, { $addToSet: { excluded: { $each: oids } }, $pullAll: { included: oids } });
  res.json({ ok: true, count: ids.length });
});

export default router;
