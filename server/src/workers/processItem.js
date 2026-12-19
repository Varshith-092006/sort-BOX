// The main pipeline job (Section 5): extract -> classify -> resolve category -> embed -> save.
//
// States: queued -> extracting -> classifying -> ready | needs_review | failed
// A failed item is still saved with its link and note. Nothing is ever thrown away.
import { config } from '../config.js';
import { Item, JOB_TYPES } from '../models/Item.js';
import { Category } from '../models/Category.js';
import { User } from '../models/User.js';
import { describeUser } from '../starterPacks.js';
import { correctionsFor, itemQueryText } from '../ai/corrections.js';
import { checkAgreement, similarItems } from '../ai/neighbours.js';
import { extractContent } from '../extractors/index.js';
import { classify } from '../ai/classify.js';
import { resolveCategory } from '../ai/resolveCategory.js';
import { cosine, embedOne } from '../ai/embed.js';
import { trimForAi, nameKey } from '../lib/text.js';
import { findDeadline } from '../lib/dates.js';
import { storeThumbnail } from '../lib/thumbnails.js';
import { createCategory, refreshCounts } from '../services/categories.js';
import { findSimilarSaved } from '../services/duplicates.js';
import { notifyItem } from '../services/items.js';

async function setPipeline(item, pipeline, extra = {}) {
  Object.assign(item, { pipeline, ...extra });
  await item.save();
  await notifyItem(item);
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
 * What the AI gets to learn from for this item: the user's past corrections and
 * already-sorted items most similar to it (see ai/corrections.js, ai/neighbours.js).
 * options: { mode: 'similar' | 'recent' | 'none', excludeItemId, useItems }
 */
export async function sortingContext(item, text, categories, options = {}) {
  const { useItems = true, ...correctionOptions } = options;
  const query = await embedOne(itemQueryText({ title: item.content?.title, userNote: item.input?.userNote, text })).catch(() => null);
  const [corrections, neighbours] = await Promise.all([
    correctionsFor(item.userId, query, correctionOptions).catch((err) => {
      console.warn('[worker] corrections:', err.message);
      return [];
    }),
    useItems
      ? similarItems(item.userId, query, { excludeItemId: options.excludeItemId || item._id }).catch((err) => {
          console.warn('[worker] similar items:', err.message);
          return [];
        })
      : [],
  ]);
  const byId = new Map(categories.map((c) => [String(c._id), c]));
  const similar = neighbours
    .map((n) => ({ ...n, category: byId.get(n.categoryId) }))
    .filter((n) => n.category)
    .map((n) => ({ summary: n.title.slice(0, 120), area: n.category.area, name: n.category.name, score: n.score }));
  return { corrections, neighbours: neighbours.filter((n) => byId.has(n.categoryId)), similar };
}

/**
 * Steps 3b-4: is the AI sure enough, and which existing category does its answer match?
 * Shared with scripts/accuracy.js so the test measures exactly what the app does.
 */
export async function decideCategory({ result, item, text, categories, neighbours = [] }) {
  // Too little to understand (e.g. a reel with no caption and no note) -> ask the user.
  const knownText = `${item.content.title} ${item.input.userNote} ${text}`.trim();
  const tooThin = knownText.length < 25 || (!text && !item.input.userNote);
  const confident = result.confidence >= config.reviewConfidence && !tooThin;

  // Resolve the category (plain code, Section 3.6)
  const description = result.newCategoryDescription || '';
  const suggestionVector = await embedOne(`${result.category} - ${description || result.summary}`).catch(() => null);
  const decision = resolveCategory({ name: result.category, area: result.area }, suggestionVector, categories, {
    same: config.sameThreshold,
    maybe: config.maybeThreshold,
  });

  // Second opinion: do the user's similar items clearly sit in another category?
  const chosenId = decision.action === 'create' ? 'new' : decision.category?._id;
  const agreement = checkAgreement(chosenId, neighbours);
  const disagreement = agreement.agree ? null : categories.find((c) => String(c._id) === agreement.suggestedId) || null;
  return { tooThin, confident: confident && !disagreement, disagreement, decision, suggestionVector };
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
    text: (content.text || '').slice(0, 12_000),
  };
  // Keep our own copy of the thumbnail: links from Instagram and others expire.
  if (item.content.thumbnailUrl) await storeThumbnail(item, item.content.thumbnailUrl);

  // ---- Step 3: classify ----
  await setPipeline(item, 'classifying');
  const categories = await Category.find({ userId: item.userId }).select('+embedding').lean();
  const trimmed = trimForAi(content.text);
  const [{ corrections, neighbours, similar }, owner] = await Promise.all([
    sortingContext(item, trimmed, categories),
    User.findById(item.userId).select('profile track branch packs').lean(),
  ]);

  let result;
  const sortStarted = Date.now();
  try {
    result = await classify({
      categories,
      corrections,
      similar,
      aboutUser: describeUser(owner),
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

  const { tooThin, confident, disagreement, decision, suggestionVector } = await decideCategory({
    result,
    item,
    text: trimmed,
    categories,
    neighbours,
  });
  const description = result.newCategoryDescription || '';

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
  } else if (disagreement) {
    categoryHint = disagreement._id;
  }

  // Both answers are offered in Needs review: the AI's pick first, then where similar items went.
  let alternatives = topAlternatives(categories, suggestionVector, result.category);
  if (disagreement) {
    alternatives = [disagreement._id, ...alternatives.filter((id) => String(id) !== String(disagreement._id))].slice(0, 3);
    if (decision.category) alternatives = [decision.category._id, ...alternatives.filter((id) => String(id) !== String(decision.category._id))].slice(0, 3);
  }

  item.ai = {
    summary: result.summary,
    type: result.type,
    tags: [...new Set(result.tags.map((t) => t.toLowerCase()))].slice(0, 6),
    confidence: tooThin ? Math.min(result.confidence, 0.3) : result.confidence,
    suggestedCategory: result.category,
    suggestedArea: result.area,
    reason: disagreement
      ? `Similar items you saved are in ${disagreement.name}`
      : result.reason || null,
    model: result.model,
    tokens: result.tokens,
    cost: result.cost || 0,
    ms: Date.now() - sortStarted,
    alternatives,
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

  // "You saved this before": same meaning as an older item, from any link.
  item.similarTo = (await findSimilarSaved(item.userId, item._id, item.embedding).catch(() => null)) || undefined;

  // Movies and shows: remember the title, for the watchlist and "where to watch".
  if (result.media?.title) item.media = { ...result.media, providers: [], checkedAt: null };

  // ---- Step 6: save and tell the client ----
  item.pipeline = categoryId ? 'ready' : 'needs_review';
  item.pipelineError = null;
  await item.save();
  await refreshCounts(item.userId, [categoryId, oldCategoryId]);
  await notifyItem(item);
}
