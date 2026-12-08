// The main pipeline job (Section 5): extract -> classify -> resolve category -> embed -> save.
//
// States: queued -> extracting -> classifying -> ready | needs_review | failed
// A failed item is still saved with its link and note. Nothing is ever thrown away.
import { config } from '../config.js';
import { Item, JOB_TYPES } from '../models/Item.js';
import { Category } from '../models/Category.js';
import { Correction } from '../models/misc.js';
import { extractContent } from '../extractors/index.js';
import { classify } from '../ai/classify.js';
import { resolveCategory } from '../ai/resolveCategory.js';
import { cosine, embedOne } from '../ai/embed.js';
import { trimForAi, nameKey } from '../lib/text.js';
import { findDeadline } from '../lib/dates.js';
import { storeThumbnail } from '../lib/thumbnails.js';
import { createCategory, refreshCounts } from '../services/categories.js';
import { notifyItem } from '../services/items.js';

async function setPipeline(item, pipeline, extra = {}) {
  Object.assign(item, { pipeline, ...extra });
  await item.save();
  await notifyItem(item);
}

async function recentCorrections(userId) {
  const rows = await Correction.find({ userId }).sort({ createdAt: -1 }).limit(10).lean();
  if (!rows.length) return [];
  const cats = await Category.find({ _id: { $in: rows.map((r) => r.toCategoryId) } }).lean();
  const byId = new Map(cats.map((c) => [String(c._id), c]));
  return rows
    .map((r) => {
      const c = byId.get(String(r.toCategoryId));
      return c && r.itemSummary ? { summary: r.itemSummary, area: c.area, name: c.name } : null;
    })
    .filter(Boolean);
}

function topAlternatives(categories, vector, suggestedName, n = 3) {
  const key = nameKey(suggestedName);
  return categories
    .map((c) => ({ c, score: nameKey(c.name) === key ? 2 : cosine(vector, c.embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((x) => x.c._id);
}

// When a page cannot be read: use the note, else "example.com/jobs/1".
function fallbackTitle(item) {
  const line = String(item.input.userNote || item.input.text || '').split('\n').find((l) => l.trim()) || '';
  if (line) return line.length > 90 ? line.slice(0, 87) + '...' : line;
  try {
    const u = new URL(item.input.canonicalUrl);
    return (u.hostname + u.pathname).replace(/\/$/, '');
  } catch {
    return 'Saved item';
  }
}

/**
 * @param itemId
 * @param opts { isLastAttempt } - on the last attempt we mark the item failed instead of throwing
 */
export async function processItem(itemId, { isLastAttempt = true } = {}) {
  const item = await Item.findById(itemId);
  if (!item) return;
  const oldCategoryId = item.categoryId;

  // A helper: on errors, retry (throw) unless this was the last attempt.
  const fail = async (stage, err) => {
    if (isLastAttempt) {
      await setPipeline(item, 'failed', { pipelineError: `${stage}: ${err.message}`.slice(0, 300) });
      return;
    }
    item.pipeline = 'queued';
    item.pipelineError = `${stage}: ${err.message}`.slice(0, 300);
    await item.save();
    throw err;
  };

  // ---- Step 2: extract ----
  await setPipeline(item, 'extracting', { pipelineError: null });
  let content;
  try {
    content = await extractContent(item);
  } catch (err) {
    return fail("Couldn't read this", err);
  }

  const oldThumb = item.content?.thumbFile;
  item.content = {
    title: (content.title || item.content?.title || fallbackTitle(item)).slice(0, 300),
    author: content.author || '',
    thumbnailUrl: content.thumbnailUrl || '',
    thumbFile: oldThumb,
    textPreview: (content.text || '').slice(0, 500),
  };
  // Keep our own copy of the thumbnail: links from Instagram and others expire.
  if (item.content.thumbnailUrl) await storeThumbnail(item, item.content.thumbnailUrl);

  // ---- Step 3: classify ----
  await setPipeline(item, 'classifying');
  const categories = await Category.find({ userId: item.userId }).select('+embedding').lean();
  const corrections = await recentCorrections(item.userId);
  const trimmed = trimForAi(content.text);

  let result;
  try {
    result = await classify({
      categories,
      corrections,
      source: item.source,
      kind: item.input.kind,
      title: item.content.title,
      userNote: item.input.userNote,
      text: trimmed,
    });
  } catch (err) {
    return fail('Sorting service', err);
  }

  // Screenshots and pasted text: use the AI's clean title (OCR's first line is often
  // screen clutter like browser tabs) and record which app they came from, so the
  // source filters (Email, Instagram, ...) find them.
  if (result) {
    const fromUpload = item.source === 'note' && ['image', 'text', 'pdf'].includes(item.input.kind);
    // "web" says nothing for text that has no link, so keep it as a note then.
    if (fromUpload && result.cameFrom && result.cameFrom !== 'web') item.source = result.cameFrom;
    const headerLikeTitle = /^\s*(from|to|subject|date|cc)\s*:/i.test(item.content.title || '');
    const useAiTitle =
      item.input.kind === 'image' || !item.content.title || headerLikeTitle || (fromUpload && result.cameFrom === 'email');
    if (result.title && useAiTitle) item.content.title = result.title;
  }

  if (!result) {
    // The AI gave invalid answers even after retries and the fallback model.
    item.set('ai.confidence', 0);
    item.set('ai.reason', 'The AI could not decide');
    await setPipeline(item, 'needs_review', { categoryId: null });
    await refreshCounts(item.userId, [oldCategoryId]);
    return;
  }

  // Too little to understand (e.g. a reel with no caption and no note) -> ask the user.
  const knownText = `${item.content.title} ${item.input.userNote} ${trimmed}`.trim();
  const tooThin = knownText.length < 25 || (!trimmed && !item.input.userNote);
  const confident = result.confidence >= config.reviewConfidence && !tooThin;

  // ---- Step 4: resolve the category (plain code, Section 3.6) ----
  const description = result.newCategoryDescription || '';
  const suggestionVector = await embedOne(`${result.category} - ${description || result.summary}`).catch(() => null);
  const decision = resolveCategory({ name: result.category, area: result.area }, suggestionVector, categories, {
    same: config.sameThreshold,
    maybe: config.maybeThreshold,
  });

  let categoryId = null;
  let categoryHint = null;
  let categoryHintName = null;

  if (confident) {
    if (decision.action === 'use') {
      categoryId = decision.category._id;
    } else if (decision.action === 'hint') {
      categoryId = decision.category._id;
      categoryHintName = result.category; // "Put in DevOps. New category Docker instead?"
    } else {
      const created = await createCategory(item.userId, {
        area: result.area,
        name: result.category,
        description: description || result.summary,
        createdBy: 'ai',
        isNewCategory: true,
      });
      categoryId = created._id;
    }
  } else if (decision.category) {
    categoryHint = decision.category._id; // pre-select the best guess in Needs review
  }

  item.ai = {
    summary: result.summary,
    type: result.type,
    tags: [...new Set(result.tags.map((t) => t.toLowerCase()))].slice(0, 6),
    confidence: tooThin ? Math.min(result.confidence, 0.3) : result.confidence,
    suggestedCategory: result.category,
    suggestedArea: result.area,
    reason: result.reason || null,
    model: result.model,
    tokens: result.tokens,
    alternatives: topAlternatives(categories, suggestionVector, result.category),
  };
  item.categoryId = categoryId;
  item.categoryHint = categoryHint;
  item.categoryHintName = categoryHintName;
  if (JOB_TYPES.includes(result.type)) {
    const job = result.job || {};
    // The AI sometimes misses a deadline that is clearly written ("registrations close on
    // 22 December 2026"); then look for one next to words like "apply by" / "close on".
    const written = job.deadline || findDeadline(`${item.content.title}\n${item.input.userNote}\n${trimmed}`);
    item.job = {
      company: job.company || '',
      role: job.role || '',
      location: job.location || '',
      // keep a deadline the user typed by hand
      deadline: item.job?.deadline || (written ? new Date(written + 'T00:00:00Z') : null),
    };
  }

  // Something to attend (interview, session, test...). Times are India time (IST, +05:30).
  if (result.event) {
    const { title, date, time } = result.event;
    const at = new Date(`${date}T${time || '00:00'}:00+05:30`);
    if (!Number.isNaN(at.getTime())) item.event = { title, at, hasTime: !!time };
  }

  // ---- Step 5: embedding for search (failure is fine: keyword search still works) ----
  const catName = categoryId ? categories.find((c) => String(c._id) === String(categoryId))?.name || result.category : '';
  try {
    item.embedding = await embedOne([item.content.title, item.ai.summary, item.ai.tags.join(' '), catName, item.input.userNote].join(' . '));
  } catch (err) {
    console.warn('[worker] embedding failed:', err.message);
  }

  // ---- Step 6: save and tell the client ----
  item.pipeline = categoryId ? 'ready' : 'needs_review';
  item.pipelineError = null;
  await item.save();
  await refreshCounts(item.userId, [categoryId, oldCategoryId]);
  await notifyItem(item);
}
