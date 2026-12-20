// Saving items (Step 1: Ingest). Shared by POST /items, uploads, the Android
// share target and forwarded emails. It is fast: no fetching, no AI here.
import { Item } from '../models/Item.js';
import { Category } from '../models/Category.js';
import { normalizeUrl, extractFirstUrl } from '../lib/normalizeUrl.js';
import { detectSource } from '../lib/detectSource.js';
import { enqueueItem } from '../lib/queue.js';
import { publishItemEvent } from '../lib/events.js';
import { config } from '../config.js';
import { HttpError } from '../api/middleware/errors.js';

// The shape sent to the browser.
export function serializeItem(item, category = null) {
  const o = item.toObject ? item.toObject() : item;
  const cat = category || (o.categoryId && o.categoryId.name ? o.categoryId : null);
  const hint = o.categoryHint && o.categoryHint.name ? o.categoryHint : null;
  return {
    id: String(o._id),
    input: {
      kind: o.input?.kind,
      url: o.input?.url || null,
      canonicalUrl: o.input?.canonicalUrl || null,
      text: o.input?.kind === 'url' ? null : o.input?.text?.slice(0, 2000) || null,
      hasFile: !!o.input?.fileName,
      fileMime: o.input?.fileMime || null,
      userNote: o.input?.userNote || '',
    },
    source: o.source,
    // Show our stored copy of the thumbnail when we have one (original links can expire).
    content: {
      ...(o.content || {}),
      thumbFile: undefined,
      text: undefined,
      thumbnailUrl: o.content?.thumbFile ? `/api/v1/items/${o._id}/thumb` : o.content?.thumbnailUrl || '',
    },
    ai: {
      summary: o.ai?.summary || '',
      type: o.ai?.type || null,
      tags: o.ai?.tags || [],
      confidence: o.ai?.confidence ?? null,
      suggestedCategory: o.ai?.suggestedCategory || null,
      reason: o.ai?.reason || null,
      model: o.ai?.model || null,
      alternatives: (o.ai?.alternatives || []).map(String),
    },
    categoryId: cat ? String(cat._id) : o.categoryId ? String(o.categoryId) : null,
    category: cat ? { id: String(cat._id), name: cat.name, area: cat.area, isNew: !!cat.isNewCategory } : null,
    categoryHint: hint ? { id: String(hint._id), name: hint.name, area: hint.area } : null,
    categoryHintName: o.categoryHintName || null,
    job: o.job && (o.job.company || o.job.role || o.job.deadline) ? o.job : null,
    event: o.event?.at ? { title: o.event.title || 'Event', at: o.event.at, hasTime: !!o.event.hasTime } : null,
    status: o.status,
    pipeline: o.pipeline,
    pipelineError: o.pipelineError || null,
    pinned: !!o.pinned,
    checkedAt: o.checkedAt || null,
    similarTo: o.similarTo?.itemId
      ? { id: String(o.similarTo.itemId), title: o.similarTo.title || '', score: o.similarTo.score }
      : null,
    application: o.application?.stage ? { stage: o.application.stage, updatedAt: o.application.updatedAt } : null,
    match: o.match?.at ? o.match : null,
    media: o.media?.title ? o.media : null,
    explain: o.explain?.at ? { short: o.explain.short || null, simple: o.explain.simple || null } : null,
    keyPoints: o.keyPoints?.at ? { tldr: o.keyPoints.tldr || '', points: o.keyPoints.points || [], timed: !!o.keyPoints.timed } : null,
    picked: !!o.picked,
    openedAt: o.openedAt || null,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

export const POPULATE = [
  { path: 'categoryId', select: 'name area isNewCategory' },
  { path: 'categoryHint', select: 'name area' },
];

export async function loadItem(userId, id) {
  const item = await Item.findOne({ _id: id, userId }).populate(POPULATE);
  if (!item) throw new HttpError(404, 'Item not found');
  return item;
}

export async function notifyItem(item) {
  const fresh = await Item.findById(item._id).populate(POPULATE);
  if (fresh) publishItemEvent({ userId: fresh.userId, type: 'item.updated', itemId: String(fresh._id), item: serializeItem(fresh) });
}

async function checkDailyLimit(userId) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const count = await Item.countDocuments({ userId, createdAt: { $gte: since } });
  if (count >= config.dailySaveLimit) {
    throw new HttpError(429, `Daily limit of ${config.dailySaveLimit} saves reached. Try again tomorrow.`);
  }
}

/**
 * Saves a new item and queues it for sorting.
 * fields: { url?, text?, note?, kind?, fileName?, fileMime?, title?, source? }
 * Returns { item, duplicate: boolean, message? }
 */
export async function ingest(userId, fields) {
  await checkDailyLimit(userId);

  let url = fields.url?.trim() || null;
  let text = fields.text?.trim() || '';
  let note = fields.note?.trim() || '';

  // If the text contains a link, take the link out and keep the rest as the note.
  if (!url && text && !fields.kind) {
    const found = extractFirstUrl(text);
    if (found) {
      url = found;
      const rest = text.replace(found, '').trim();
      // Short leftovers are a note; long ones are content (e.g. a pasted job post).
      if (rest.length <= 280) {
        note = [note, rest].filter(Boolean).join(' ');
        text = '';
      } else {
        text = rest;
      }
    }
  }

  let kind = fields.kind || (url ? 'url' : 'text');
  let canonicalUrl = null;
  if (url) {
    canonicalUrl = normalizeUrl(url);
    if (!canonicalUrl) {
      if (kind === 'url') throw new HttpError(400, 'That link does not look valid');
    }
  }
  if (kind === 'text' && !text && !note) throw new HttpError(400, 'Nothing to save');
  if (kind === 'text' && !text) {
    text = note;
    note = '';
  }

  // Duplicate check (FR-14).
  if (canonicalUrl) {
    const existing = await Item.findOne({ userId, 'input.canonicalUrl': canonicalUrl }).populate(POPULATE);
    if (existing) {
      const where = existing.categoryId?.name
        ? `${cap(existing.categoryId.area)} → ${existing.categoryId.name}`
        : 'your list (still sorting)';
      return { item: existing, duplicate: true, message: `Already saved in ${where}` };
    }
  }

  const source = fields.source || (canonicalUrl ? detectSource(canonicalUrl) : 'note');
  const item = await Item.create({
    userId,
    input: { kind, url, canonicalUrl, text, userNote: note, fileName: fields.fileName, fileMime: fields.fileMime, fileStorage: fields.fileStorage },
    source,
    content: fields.title ? { title: fields.title } : {},
    pipeline: 'queued',
  });
  await enqueueItem(item._id);
  return { item, duplicate: false };
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// Validates that a category belongs to this user.
export async function ownCategory(userId, categoryId) {
  if (!categoryId) return null;
  const c = await Category.findOne({ _id: categoryId, userId });
  if (!c) throw new HttpError(400, 'Unknown category');
  return c;
}
