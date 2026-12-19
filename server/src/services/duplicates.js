// "You saved this before": finds an older item that means the same thing as a new one,
// even when it came from a different link (the same reel shared from YouTube and
// Instagram, the same job post on LinkedIn and Unstop...). Exact same links are already
// caught when saving; this catches the rest by comparing meaning (embeddings).
import { Item } from '../models/Item.js';
import { cosine } from '../ai/embed.js';

// text-embedding-3-small: the same post or job from two places scores ~0.93-0.99,
// two different recipes for the same dish ~0.8-0.9, unrelated items ~0.15.
export const DUPLICATE_SCORE = 0.92;
const POOL = 3000;

/** The most similar older item of this user, if it is close enough to be the same thing. */
export async function findSimilarSaved(userId, itemId, embedding, { min = DUPLICATE_SCORE } = {}) {
  if (!embedding?.length) return null;
  const docs = await Item.find({ userId, _id: { $ne: itemId }, pipeline: { $in: ['ready', 'needs_review'] } })
    .sort({ createdAt: -1 })
    .limit(POOL)
    .select({ embedding: 1, 'content.title': 1, 'ai.summary': 1 })
    .lean();
  let best = null;
  for (const d of docs) {
    const score = cosine(embedding, d.embedding);
    if (score >= min && (!best || score > best.score)) best = { itemId: d._id, title: d.content?.title || d.ai?.summary || 'an older item', score };
  }
  return best;
}
