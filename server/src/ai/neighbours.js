// "Items like this one went to ...": the user's confirmed items that are most
// similar in meaning to a new item (cosine similarity of embeddings).
//
// Only items the user confirmed count: they said "Yes, it's right" or moved the item
// themselves (both set checkedAt). Unchecked items sit where the AI put them, so using
// them as examples just teaches the AI its own past mistakes (the accuracy test showed
// this: 78% with corrections only, 74% when unchecked items were added).
//
// Used twice:
//  1. As examples in the AI's prompt, next to the corrections. Every item the user
//     confirmed says something about how they sort, not only the ones moved.
//  2. As a second opinion. If the similar items clearly sit in one category and the AI
//     picked a different one, the item goes to Needs review instead of being filed
//     with false confidence (the AI says "90% sure" even when it is wrong).
import { Item } from '../models/Item.js';
import { cosine } from './embed.js';

export const NEIGHBOURS = 5;
// text-embedding-3-small: related items score ~0.3+, unrelated ~0.15 or less.
export const MIN_NEIGHBOUR_SCORE = 0.35;
const POOL = 2000;

/**
 * The user's confirmed items most similar to `query`.
 * @returns [{ id, title, categoryId, score }]
 */
export async function similarItems(userId, query, { k = NEIGHBOURS, excludeItemId = null, min = MIN_NEIGHBOUR_SCORE } = {}) {
  if (!query?.length) return [];
  const filter = { userId, categoryId: { $ne: null }, checkedAt: { $ne: null }, pipeline: 'ready' };
  if (excludeItemId) filter._id = { $ne: excludeItemId };
  const docs = await Item.find(filter)
    .sort({ checkedAt: -1 })
    .limit(POOL)
    .select({ embedding: 1, categoryId: 1, 'content.title': 1, 'ai.summary': 1, checkedAt: 1 })
    .lean();
  return docs
    .map((d) => ({
      id: String(d._id),
      title: d.content?.title || d.ai?.summary || '',
      categoryId: String(d.categoryId),
      score: cosine(query, d.embedding),
    }))
    .filter((d) => d.score >= min && d.title)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/**
 * What the similar items "vote" for. Closer items count more.
 * @returns { categoryId, share, count } for the strongest category, or null
 */
export function neighbourVote(neighbours) {
  if (!neighbours.length) return null;
  const weights = new Map();
  const counts = new Map();
  let total = 0;
  for (const n of neighbours) {
    const w = n.score;
    weights.set(n.categoryId, (weights.get(n.categoryId) || 0) + w);
    counts.set(n.categoryId, (counts.get(n.categoryId) || 0) + 1);
    total += w;
  }
  const [categoryId, weight] = [...weights.entries()].sort((a, b) => b[1] - a[1])[0];
  return { categoryId, share: weight / total, count: counts.get(categoryId) };
}

/**
 * Second opinion on the AI's pick. Disagreement only counts when the similar items
 * are clear about it: at least `minCount` of them, `minShare` of the vote, and none
 * of them in the AI's category.
 * @returns { agree: boolean, suggestedId?: string, reason?: string }
 */
export function checkAgreement(chosenId, neighbours, { minCount = 3, minShare = 0.6 } = {}) {
  const vote = neighbourVote(neighbours);
  if (!vote || !chosenId) return { agree: true };
  const chosen = String(chosenId);
  if (vote.categoryId === chosen || neighbours.some((n) => n.categoryId === chosen)) return { agree: true };
  if (vote.count < minCount || vote.share < minShare) return { agree: true };
  return { agree: false, suggestedId: vote.categoryId };
}
