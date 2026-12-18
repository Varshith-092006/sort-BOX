// "These two categories look like the same thing — merge them?"
//
// Category names alone are a weak signal ("Hackathons" vs "Ethical Hacking" embed as
// similar), and so are items alone (a MongoDB course makes "Courses" look like
// "Databases"). A pair is suggested when the evidence agrees:
//   - the names share a word or one abbreviates the other ("Jobs" / "Job Portals",
//     "Sys Design" / "System Design"), AND the items in them are alike; or
//   - the user keeps moving items between the two; or
//   - both the names' meaning and the items are very close.
import { Category } from '../models/Category.js';
import { Item } from '../models/Item.js';
import { Correction } from '../models/misc.js';
import { cosine } from '../ai/embed.js';

const STOP = new Set(['and', 'the', 'of', 'for', 'to', 'in', 'my']);

export function nameTokens(name) {
  return String(name || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !STOP.has(t))
    .map((t) => (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t));
}

const isShortFor = (x, y) => x.length >= 3 && y.length > x.length && y.startsWith(x); // "sys" -> "system"

/** Do the names share a word, or does one abbreviate the other ("sys" -> "system")? */
export function namesOverlap(a, b) {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || !tb.length) return false;
  if (ta.join('') === tb.join('')) return true; // "UI/UX" vs "UIUX", "Job" vs "Jobs"
  return ta.some((x) => tb.some((y) => x === y || isShortFor(x, y) || isShortFor(y, x)));
}

/**
 * Is one name just a shorter way of writing the other? Same number of words, each
 * word equal or abbreviated: "Sys Design" / "System Design", "ML" is not enough.
 */
export function sameNameShortened(a, b) {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || ta.length !== tb.length) return ta.join('') === tb.join('') && ta.length > 0;
  return ta.every((x, i) => x === tb[i] || isShortFor(x, tb[i]) || isShortFor(tb[i], x));
}

/**
 * Pure part (easy to test).
 * @param categories [{ _id, name, itemCount, embedding, keepApart: [ids], createdAt }]
 * @param centroids  Map(categoryId -> average embedding of its items)
 * @param moves      Map("idA|idB" sorted -> number of items moved between them)
 * @returns [{ from, into, reason, score }] best first; `into` is the bigger category
 */
export function findMergePairs(categories, centroids = new Map(), moves = new Map(), { limit = 5 } = {}) {
  const pairs = [];
  for (let i = 0; i < categories.length; i++) {
    for (let j = i + 1; j < categories.length; j++) {
      const a = categories[i];
      const b = categories[j];
      const ida = String(a._id);
      const idb = String(b._id);
      if ((a.keepApart || []).map(String).includes(idb) || (b.keepApart || []).map(String).includes(ida)) continue;

      const ca = centroids.get(ida);
      const cb = centroids.get(idb);
      const itemSim = ca && cb ? cosine(ca, cb) : null;
      const nameSim = cosine(a.embedding, b.embedding);
      const moved = moves.get([ida, idb].sort().join('|')) || 0;
      const overlap = namesOverlap(a.name, b.name);

      // A shared word alone is not enough: starter categories like "Jobs" and
      // "Job Portals" are meant to be different until their items show otherwise.
      let reason = null;
      if (sameNameShortened(a.name, b.name)) reason = 'Same name, written differently';
      else if (moved >= 2) reason = `You moved ${moved} items between them`;
      else if (overlap && itemSim !== null && itemSim >= 0.6) reason = 'Similar names and similar items';
      else if (nameSim >= 0.8 && itemSim !== null && itemSim >= 0.75) reason = 'Very similar meaning';
      if (!reason) continue;

      // Keep the bigger category; on a tie keep the full name ("System Design", not "Sys Design").
      const aWins = (a.itemCount || 0) !== (b.itemCount || 0) ? (a.itemCount || 0) > (b.itemCount || 0) : a.name.length >= b.name.length;
      const [from, into] = aWins ? [b, a] : [a, b];
      pairs.push({ from, into, reason, score: Math.max(itemSim ?? 0, nameSim) + (overlap ? 0.2 : 0) + moved * 0.1 });
    }
  }
  return pairs.sort((x, y) => y.score - x.score).slice(0, limit);
}

export async function mergeSuggestions(userId) {
  const categories = await Category.find({ userId }).select('+embedding').lean();
  if (categories.length < 2) return [];

  // Average item embedding per category (a few hundred items: cheap in memory).
  const items = await Item.find({ userId, categoryId: { $ne: null } }).select({ embedding: 1, categoryId: 1 }).lean();
  const sums = new Map();
  for (const it of items) {
    if (!it.embedding?.length) continue;
    const key = String(it.categoryId);
    const s = sums.get(key) || { v: new Array(it.embedding.length).fill(0), n: 0 };
    if (s.v.length !== it.embedding.length) continue;
    it.embedding.forEach((x, k) => (s.v[k] += x));
    s.n++;
    sums.set(key, s);
  }
  const centroids = new Map([...sums].map(([k, s]) => [k, s.v.map((x) => x / s.n)]));

  const moves = new Map();
  const rows = await Correction.find({ userId, fromCategoryId: { $ne: null } }).select('fromCategoryId toCategoryId').lean();
  for (const r of rows) {
    const key = [String(r.fromCategoryId), String(r.toCategoryId)].sort().join('|');
    moves.set(key, (moves.get(key) || 0) + 1);
  }
  return findMergePairs(categories, centroids, moves);
}
