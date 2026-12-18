// "Learning" from the user's corrections, without training a model.
//
// When the user moves an item to another category we keep a Correction. When a new
// item is sorted, a few of those corrections are put into the AI's prompt as examples
// ("'DSA roadmap reel' -> Learning / DSA"), and the model follows the pattern.
//
// Instead of just the last 10 corrections, we pick the ones most similar in meaning
// to the new item (cosine similarity between embeddings), plus a couple of recent
// ones so a brand-new habit is picked up straight away.
import { Correction } from '../models/misc.js';
import { Category } from '../models/Category.js';
import { cosine, embedOne } from './embed.js';

export const SIMILAR_LIMIT = 6; // most similar examples
export const RECENT_LIMIT = 2; // plus the newest ones
export const MIN_SIMILARITY = 0.3; // below this an example is not really related
const POOL = 300; // newest corrections considered
const BACKFILL_PER_RUN = 20; // older corrections get an embedding a few at a time

/** The text a correction is compared by: what the item was about. */
export const correctionText = (c) => [c.itemSummary, c.itemAbout].filter(Boolean).join(' . ');

/**
 * Pure selection step (easy to test): from corrections (newest first, each with an
 * optional `embedding`), choose the examples for an item with vector `query`.
 * Only the latest correction per item counts (a later move overrides an earlier one).
 */
export function pickCorrections(rows, query, { similar = SIMILAR_LIMIT, recent = RECENT_LIMIT, min = MIN_SIMILARITY } = {}) {
  const seen = new Set();
  const latest = rows.filter((r) => {
    const key = String(r.itemId);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const chosen = new Map();
  if (query?.length) {
    latest
      .map((r) => ({ r, score: cosine(query, r.embedding) }))
      .filter((x) => x.score >= min)
      .sort((a, b) => b.score - a.score)
      .slice(0, similar)
      .forEach((x) => chosen.set(String(x.r._id), { ...x.r, score: x.score }));
  }
  // Without a query vector (embedding service down) this is simply "the newest ones".
  const recentCount = query?.length ? recent : similar + recent;
  latest
    .filter((r) => !chosen.has(String(r._id)))
    .slice(0, recentCount)
    .forEach((r) => chosen.set(String(r._id), { ...r, score: null }));
  return [...chosen.values()];
}

/**
 * Corrections to show the AI for one new item.
 * @param userId
 * @param query   embedding of the new item (or null)
 * @param options { mode: 'similar' | 'recent' | 'none', excludeItemId }
 *   excludeItemId is for the accuracy test: an item's own correction must not be used
 *   when re-sorting that same item (that would be cheating).
 * @returns [{ summary, area, name, score }]
 */
export async function correctionsFor(userId, query, { mode = 'similar', excludeItemId = null } = {}) {
  if (mode === 'none') return [];
  const filter = { userId };
  if (excludeItemId) filter.itemId = { $ne: excludeItemId };
  const rows = await Correction.find(filter).sort({ createdAt: -1 }).limit(POOL).select('+embedding').lean();
  if (!rows.length) return [];

  if (mode === 'similar' && query?.length) await backfillEmbeddings(rows, query.length);
  const picked =
    mode === 'similar'
      ? pickCorrections(rows, query)
      : pickCorrections(rows, null, { similar: SIMILAR_LIMIT + RECENT_LIMIT, recent: 0 });

  const cats = await Category.find({ _id: { $in: picked.map((r) => r.toCategoryId) } }).lean();
  const byId = new Map(cats.map((c) => [String(c._id), c]));
  return picked
    .map((r) => {
      const c = byId.get(String(r.toCategoryId));
      return c && r.itemSummary ? { summary: r.itemSummary, area: c.area, name: c.name, score: r.score } : null;
    })
    .filter(Boolean);
}

/** Corrections saved before this feature (or while the AI was down) get an embedding now. */
async function backfillEmbeddings(rows, dims) {
  const missing = rows.filter((r) => r.itemSummary && r.embedding?.length !== dims).slice(0, BACKFILL_PER_RUN);
  for (const r of missing) {
    try {
      r.embedding = await embedOne(correctionText(r));
      await Correction.updateOne({ _id: r._id }, { $set: { embedding: r.embedding } });
    } catch {
      return; // embedding service down: use what we have
    }
  }
}

/**
 * Saves a correction. Its embedding is added in the background so moving an item
 * stays instant; if that fails, backfillEmbeddings adds it on a later sort.
 */
export async function recordCorrection({ userId, item, fromCategoryId, toCategoryId }) {
  const doc = await Correction.create({
    userId,
    itemId: item._id,
    fromCategoryId,
    toCategoryId,
    itemSummary: item.content?.title || item.ai?.summary,
    itemAbout: item.ai?.summary && item.ai.summary !== item.content?.title ? item.ai.summary : '',
  });
  embedOne(correctionText(doc))
    .then((embedding) => Correction.updateOne({ _id: doc._id }, { $set: { embedding } }))
    .catch(() => {});
  return doc;
}

/** What the new item is about, for finding similar corrections. */
export function itemQueryText({ title, userNote, text }) {
  return [title, userNote, String(text || '').slice(0, 1500)].filter(Boolean).join(' . ');
}
