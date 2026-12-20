// Public, no-login routes that a user turns on themselves:
//  - /public/u/<handle>        their "Sortbox picks" page (items they marked as picks)
//  - /public/calendar/<token>.ics  their deadlines and events as a calendar feed,
//    for Google Calendar / Apple / Outlook "subscribe by URL".
import { Router } from 'express';
import { Item } from '../../models/Item.js';
import { User } from '../../models/User.js';
import { config } from '../../config.js';
import { sendStoredFile, sendUpload } from '../../lib/files.js';
import { HttpError } from '../middleware/errors.js';
import { publicItem } from './shared.js';
import { buildCalendar } from '../../services/calendar.js';

const router = Router();
export const HANDLE = /^[a-z0-9][a-z0-9_-]{2,29}$/;
const CAL_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

async function pageOwner(handle) {
  const h = String(handle || '').toLowerCase();
  if (!HANDLE.test(h)) throw new HttpError(404, 'This page does not exist');
  const user = await User.findOne({ 'publicPage.handle': h, 'publicPage.enabled': true }).select('name publicPage').lean();
  if (!user) throw new HttpError(404, 'This page does not exist');
  return user;
}

router.get('/u/:handle', async (req, res) => {
  const user = await pageOwner(req.params.handle);
  const items = await Item.find({ userId: user._id, picked: true, status: { $ne: 'archived' }, pipeline: 'ready' })
    .sort({ pickedAt: -1, createdAt: -1 })
    .limit(200)
    .populate('categoryId', 'name area')
    .lean();
  const base = `/api/v1/public/u/${user.publicPage.handle}`;
  res.set('cache-control', 'no-store');
  res.json({
    name: user.name || user.publicPage.handle,
    handle: user.publicPage.handle,
    bio: user.publicPage.bio || '',
    items: items.map((i) => ({ ...publicItem(i, base), group: i.categoryId?.name || 'Other' })),
  });
});

async function pickedItem(handle, itemId) {
  const user = await pageOwner(handle);
  if (!/^[a-f\d]{24}$/i.test(itemId)) throw new HttpError(404, 'Not found');
  const item = await Item.findOne({ _id: itemId, userId: user._id, picked: true });
  if (!item) throw new HttpError(404, 'Not found');
  return item;
}

router.get('/u/:handle/thumb/:itemId', async (req, res) => {
  const item = await pickedItem(req.params.handle, req.params.itemId);
  if (!item.content?.thumbFile) throw new HttpError(404, 'No picture');
  res.set('x-content-type-options', 'nosniff');
  res.set('cache-control', 'public, max-age=86400');
  if (!(await sendStoredFile(item.content.thumbFile, res))) throw new HttpError(404, 'Not found');
});

router.get('/u/:handle/file/:itemId', async (req, res) => {
  const item = await pickedItem(req.params.handle, req.params.itemId);
  if (!item.input?.fileMime?.startsWith('image/')) throw new HttpError(404, 'Not found');
  res.set('content-type', item.input.fileMime);
  res.set('x-content-type-options', 'nosniff');
  res.set('cache-control', 'public, max-age=86400');
  if (!(await sendUpload(item, res))) throw new HttpError(404, 'Not found');
});

router.get('/calendar/:file', async (req, res) => {
  const token = String(req.params.file).replace(/\.ics$/i, '');
  if (!CAL_TOKEN.test(token)) throw new HttpError(404, 'Not found');
  const user = await User.findOne({ calendarToken: token }).select('_id name');
  if (!user) throw new HttpError(404, 'This calendar link was turned off');
  res.set('content-type', 'text/calendar; charset=utf-8');
  res.set('cache-control', 'private, max-age=900');
  res.set('content-disposition', 'inline; filename="sortbox.ics"');
  res.send(await buildCalendar(user, config.appUrl));
});

export default router;
