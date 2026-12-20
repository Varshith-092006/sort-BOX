// Public, read-only view of a shared category: /api/v1/shared/<token>.
// No login. Shows only the items in that one category, and only what is safe to
// share: title, summary, tags, link, picture, dates. Never the user's notes,
// email, other categories, or the text of forwarded emails.
import { Router } from 'express';
import { Category } from '../../models/Category.js';
import { Item } from '../../models/Item.js';
import { User } from '../../models/User.js';
import { sendStoredFile, sendUpload } from '../../lib/files.js';
import { HttpError } from '../middleware/errors.js';

const router = Router();

/** What a public page may show about an item: never notes, email text or other private fields. */
export function publicItem(i, base) {
  return {
    id: String(i._id),
    title: i.content?.title || i.ai?.summary || 'Saved item',
    summary: i.ai?.summary || '',
    tags: i.ai?.tags || [],
    type: i.ai?.type || null,
    source: i.source,
    // Emails are private by nature: share the summary, not the link or text.
    url: i.input?.kind === 'url' ? i.input.url : null,
    picture: i.content?.thumbFile
      ? `${base}/thumb/${i._id}`
      : i.input?.fileMime?.startsWith('image/')
        ? `${base}/file/${i._id}`
        : i.content?.thumbnailUrl || null,
    deadline: i.job?.deadline || null,
    event: i.event?.at ? { title: i.event.title, at: i.event.at, hasTime: !!i.event.hasTime } : null,
    createdAt: i.createdAt,
  };
}

const TOKEN = /^[A-Za-z0-9_-]{10,40}$/;

async function sharedCategory(token) {
  if (!TOKEN.test(token)) throw new HttpError(404, 'This link does not work any more');
  const c = await Category.findOne({ shareToken: token });
  if (!c) throw new HttpError(404, 'This link does not work any more');
  return c;
}

router.get('/:token', async (req, res) => {
  const c = await sharedCategory(req.params.token);
  const [owner, items] = await Promise.all([
    User.findById(c.userId).select('name').lean(),
    Item.find({ userId: c.userId, categoryId: c._id, status: { $ne: 'archived' }, pipeline: 'ready' })
      .sort({ pinned: -1, createdAt: -1 })
      .limit(300)
      .lean(),
  ]);
  const base = `/api/v1/shared/${req.params.token}`;
  res.set('cache-control', 'no-store');
  res.set('x-robots-tag', 'noindex');
  res.json({
    category: { name: c.name, area: c.area },
    // First name only.
    sharedBy: (owner?.name || '').split(' ')[0] || 'Someone',
    items: items.map((i) => publicItem(i, base)),
  });
});

async function sharedItem(token, itemId) {
  const c = await sharedCategory(token);
  if (!/^[a-f\d]{24}$/i.test(itemId)) throw new HttpError(404, 'Not found');
  const item = await Item.findOne({ _id: itemId, userId: c.userId, categoryId: c._id });
  if (!item) throw new HttpError(404, 'Not found');
  return item;
}

router.get('/:token/thumb/:itemId', async (req, res) => {
  const item = await sharedItem(req.params.token, req.params.itemId);
  if (!item.content?.thumbFile) throw new HttpError(404, 'No picture');
  res.set('x-content-type-options', 'nosniff');
  res.set('cache-control', 'public, max-age=86400');
  if (!(await sendStoredFile(item.content.thumbFile, res))) throw new HttpError(404, 'Not found');
});

// Only pictures (screenshots) are shared, not PDFs or other files.
router.get('/:token/file/:itemId', async (req, res) => {
  const item = await sharedItem(req.params.token, req.params.itemId);
  if (!item.input?.fileMime?.startsWith('image/')) throw new HttpError(404, 'Not found');
  res.set('content-type', item.input.fileMime);
  res.set('x-content-type-options', 'nosniff');
  res.set('cache-control', 'public, max-age=86400');
  if (!(await sendUpload(item, res))) throw new HttpError(404, 'Not found');
});

export default router;
