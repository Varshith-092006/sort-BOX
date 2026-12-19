// Hybrid search (Section 10): keyword search + meaning search, merged with
// Reciprocal Rank Fusion: score = sum of 1 / (60 + rank) over both lists.
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../../config.js';
import { Item, STATUSES, TYPES } from '../../models/Item.js';
import { AREAS } from '../../models/Category.js';
import { SOURCES } from '../../lib/detectSource.js';
import { escapeRegex } from '../../lib/text.js';
import { cosine, embedOne } from '../../ai/embed.js';
import { aiEnabled } from '../../ai/openrouter.js';
import { serializeItem, POPULATE } from '../../services/items.js';
import { buildFilter } from './items.js';

const router = Router();
const TOP = 30;

const searchSchema = z.object({
  q: z.string().trim().min(1).max(200),
  mode: z.enum(['keyword', 'hybrid']).default('hybrid'),
  area: z.enum(AREAS).optional(),
  categoryId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  source: z.enum(SOURCES).optional(),
  type: z.enum(TYPES).optional(),
  status: z.enum([...STATUSES, 'active']).optional(),
});

export async function keywordSearch(filter, q) {
  // 1) MongoDB text index: whole words, ranked by relevance.
  const byText = await Item.find({ ...filter, $text: { $search: q } }, { score: { $meta: 'textScore' } })
    .sort({ score: { $meta: 'textScore' } })
    .limit(TOP)
    .select('_id')
    .lean();
  // 2) Prefix match on title/tags so results appear while typing ("kafk").
  const re = new RegExp(escapeRegex(q), 'i');
  const byPrefix = await Item.find({
    ...filter,
    $or: [{ 'content.title': re }, { 'ai.tags': re }, { 'input.userNote': re }, { 'ai.summary': re }],
  })
    .sort({ createdAt: -1 })
    .limit(TOP)
    .select('_id')
    .lean();
  const seen = new Set();
  return [...byText, ...byPrefix].map((d) => String(d._id)).filter((id) => !seen.has(id) && seen.add(id)).slice(0, TOP);
}

export async function meaningSearch(filter, q) {
  const vector = await embedOne(q);

  if (config.useAtlasVector) {
    try {
      // Atlas Vector Search (needs an Atlas vector index named "item_embedding" with userId as a filter field).
      const rows = await Item.aggregate([
        {
          $vectorSearch: {
            index: 'item_embedding',
            path: 'embedding',
            queryVector: vector,
            numCandidates: 200,
            limit: TOP,
            filter: { userId: filter.userId },
          },
        },
        { $match: filter },
        { $project: { _id: 1 } },
      ]);
      return rows.map((r) => String(r._id));
    } catch (err) {
      console.warn('[search] $vectorSearch failed, using in-app cosine:', err.message);
    }
  }

  // Works on any MongoDB: compare with each of this user's items in memory.
  // Fine for a few thousand items per user.
  // Measured with text-embedding-3-small: related items score ~0.3+, unrelated ~0.15 or less.
  const minScore = aiEnabled() ? 0.22 : 0.25;
  const docs = await Item.find(filter).select({ _id: 1, embedding: 1 }).lean();
  return docs
    .map((d) => ({ id: String(d._id), score: cosine(vector, d.embedding) }))
    .filter((d) => d.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP)
    .map((d) => d.id);
}

export function reciprocalRankFusion(lists, k = 60) {
  const scores = new Map();
  for (const list of lists) {
    list.forEach((id, index) => scores.set(id, (scores.get(id) || 0) + 1 / (k + index + 1)));
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

router.get('/', async (req, res) => {
  const q = searchSchema.parse(req.query);
  const filter = await buildFilter(req.userId, q);

  const keyword = await keywordSearch(filter, q.q);
  const meaning = q.mode === 'hybrid' ? await meaningSearch(filter, q.q).catch(() => []) : [];
  const ids = reciprocalRankFusion([keyword, meaning]).slice(0, TOP);

  const items = await Item.find({ _id: { $in: ids }, userId: req.userId }).populate(POPULATE);
  const byId = new Map(items.map((i) => [String(i._id), i]));
  res.json({
    items: ids.map((id) => byId.get(id)).filter(Boolean).map((i) => serializeItem(i)),
    mode: q.mode,
  });
});

export default router;
