// The shape the AI must reply with (Section 9.3), checked with zod.
import { z } from 'zod';
import { AREAS } from '../models/Category.js';
import { TYPES } from '../models/Item.js';

export const classificationSchema = z.object({
  area: z.enum(AREAS),
  category: z.string().trim().min(1).max(40),
  isNewCategory: z.boolean().default(false),
  newCategoryDescription: z.string().max(200).nullable().optional(),
  type: z.enum(TYPES),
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
});

// Models sometimes wrap JSON in ```json fences. Take the first {...} block.
export function parseModelJson(content) {
  const text = String(content || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('Reply did not contain a JSON object');
  return JSON.parse(text.slice(start, end + 1));
}
