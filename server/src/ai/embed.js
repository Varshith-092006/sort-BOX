// Turns text into a vector for "search by meaning" and for comparing category names.
//
// With OPENROUTER_API_KEY: a real embedding model (EMBED_MODEL).
// Without a key: a small local "hashing" embedding. It only matches shared words,
// not true meaning, but it keeps search and category matching working offline.
import { aiEnabled, embedRemote } from './openrouter.js';

const LOCAL_DIMS = 256;
const STOP = new Set(
  'a an the and or of to in on for with is are was were be this that it its by as at from how what why your you i my we our'.split(' '),
);

export function tokenize(text, { stem = true } = {}) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (stem && w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)); // tiny stemmer
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function localEmbed(text) {
  const vec = new Array(LOCAL_DIMS).fill(0);
  const words = tokenize(text);
  for (const w of words) {
    const h = hash(w);
    vec[h % LOCAL_DIMS] += (h & 1 ? 1 : -1) * 1;
    // character trigrams help with "docker" vs "dockerfile"
    for (let i = 0; i + 3 <= w.length; i++) {
      const g = hash('#' + w.slice(i, i + 3));
      vec[g % LOCAL_DIMS] += (g & 1 ? 0.3 : -0.3);
    }
  }
  return normalize(vec);
}

function normalize(vec) {
  const n = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
  return vec.map((x) => x / n);
}

export function cosine(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// Returns an array of vectors, one per text.
export async function embedMany(texts) {
  if (aiEnabled()) {
    try {
      return await embedRemote(texts);
    } catch (err) {
      console.warn('[embed] remote embedding failed, using local:', err.message);
    }
  }
  return texts.map(localEmbed);
}

export async function embedOne(text) {
  const [v] = await embedMany([text]);
  return v;
}
