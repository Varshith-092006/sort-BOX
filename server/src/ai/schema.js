// The shape the AI must reply with (Section 9.3), checked with zod.
import { z } from 'zod';
import { AREAS } from '../models/Category.js';
import { TYPES } from '../models/Item.js';

// Apps a screenshot or pasted text can come from (same names as the item's "source").
export const ORIGINS = ['email', 'instagram', 'youtube', 'linkedin', 'whatsapp', 'telegram', 'x', 'chatgpt', 'claude', 'github', 'unstop', 'substack', 'web'];

// Models sometimes copy the "area / Name - description" format of the category list.
// Keep only the name: "learning / DevOps - containers" -> "DevOps".
export function cleanCategoryName(raw) {
  let name = String(raw || '').trim();
  const slash = name.match(/^([a-z &]+)\s*[/→>]\s*(.+)$/i);
  if (slash && AREAS.includes(slash[1].trim().toLowerCase().split(' ')[0])) name = slash[2].trim();
  return name.replace(/\s+-\s+.*$/, '').trim();
}

// Models sometimes answer with a label instead of the key ("Fun & Entertainment", "work").
const AREA_ALIASES = {
  work: 'career', jobs: 'career', job: 'career', business: 'career', farming: 'career',
  study: 'learning', education: 'learning', school: 'learning',
  family: 'home', household: 'home', cooking: 'home', food: 'home', kitchen: 'home', shopping: 'home',
  fitness: 'health', medical: 'health', wellness: 'health',
  finance: 'money', savings: 'money', schemes: 'money',
  entertainment: 'fun', movies: 'fun', travel: 'fun', sports: 'fun', music: 'fun', hobbies: 'fun',
  tools: 'resources', resource: 'resources', projects: 'research', ideas: 'research',
};
export function normalizeArea(raw) {
  const first = String(raw || '').trim().toLowerCase().split(/[\s&/,]+/)[0];
  if (AREAS.includes(first)) return first;
  return AREA_ALIASES[first] || 'other';
}

export const classificationSchema = z.object({
  area: z.preprocess(normalizeArea, z.enum(AREAS)),
  category: z.string().trim().min(1).max(80).transform(cleanCategoryName).pipe(z.string().min(1).max(40)),
  isNewCategory: z.boolean().default(false),
  newCategoryDescription: z.string().max(200).nullable().optional(),
  type: z.preprocess((v) => (TYPES.includes(String(v).toLowerCase()) ? String(v).toLowerCase() : 'other'), z.enum(TYPES)),
  summary: z.string().trim().min(1).max(250),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).min(1).max(8),
  job: z
    .object({
      company: z.string().nullable().optional(),
      role: z.string().nullable().optional(),
      location: z.string().nullable().optional(),
      deadline: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .optional(),
    })
    .nullable()
    .optional(),
  confidence: z.number().min(0).max(1),
  reason: z.string().max(200).nullable().optional(),
  // One specific movie or show. Never makes the reply invalid.
  media: z
    .preprocess((v) => {
      if (!v || typeof v !== 'object' || typeof v.title !== 'string' || !v.title.trim()) return null;
      const year = Number(v.year);
      return {
        title: v.title.trim().slice(0, 100),
        kind: v.kind === 'show' ? 'show' : 'movie',
        year: Number.isInteger(year) && year > 1880 && year < 2100 ? year : null,
      };
    }, z.object({ title: z.string(), kind: z.string(), year: z.number().nullable() }).nullable())
    .optional(),
  // What the item is about (asked first so the category follows the topic, not the format).
  topic: z.preprocess((v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null), z.string().nullable()).optional(),
  // Something the user attends at a set date (interview, session, test, webinar). Never makes the reply invalid.
  event: z
    .preprocess((v) => {
      if (!v || typeof v !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(String(v.date || ''))) return null;
      const time = /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(v.time || '')) ? String(v.time).padStart(5, '0') : null;
      return { title: String(v.title || 'Event').trim().slice(0, 80), date: v.date, time };
    }, z.object({ title: z.string(), date: z.string(), time: z.string().nullable() }).nullable())
    .optional(),
  // For screenshots and pasted text: a clean title and the app it came from.
  // Both are optional and never make the reply invalid.
  title: z.preprocess((v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null), z.string().nullable()).optional(),
  cameFrom: z.preprocess((v) => (ORIGINS.includes(String(v).toLowerCase()) ? String(v).toLowerCase() : null), z.string().nullable()).optional(),
});

// Models sometimes wrap JSON in ```json fences. Take the first {...} block.
export function parseModelJson(content) {
  const text = String(content || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('Reply did not contain a JSON object');
  return JSON.parse(text.slice(start, end + 1));
}
