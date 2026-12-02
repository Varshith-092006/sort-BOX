// Decides what to do with the AI's suggested category (Section 3.6).
// This is plain code, not the AI, so it behaves the same way every time.
import { cosine } from './embed.js';
import { nameKey } from '../lib/text.js';

/**
 * @param suggestion  { name, area }
 * @param suggestionVector  embedding of "name - description" (may be null)
 * @param categories  [{ _id, name, area, embedding }]
 * @param thresholds  { same: 0.85, maybe: 0.72 }
 * @returns { action: 'use' | 'hint' | 'create', category?, similarity }
 *   use    -> put the item in `category`
 *   hint   -> put it in `category`, but show "New category X instead?"
 *   create -> make a new category in suggestion.area
 */
export function resolveCategory(suggestion, suggestionVector, categories, thresholds) {
  // Rule 1: same name ignoring case and spaces.
  const key = nameKey(suggestion.name);
  const exact = categories.find((c) => nameKey(c.name) === key);
  if (exact) return { action: 'use', category: exact, similarity: 1 };

  // Rule 2: compare embeddings with every category of this user.
  let best = null;
  let bestScore = -1;
  for (const c of categories) {
    const score = cosine(suggestionVector, c.embedding);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  if (best && bestScore >= thresholds.same) return { action: 'use', category: best, similarity: bestScore }; // Rule 3
  if (best && bestScore >= thresholds.maybe) return { action: 'hint', category: best, similarity: bestScore }; // Rule 4
  return { action: 'create', similarity: Math.max(bestScore, 0) }; // Rule 5
}
