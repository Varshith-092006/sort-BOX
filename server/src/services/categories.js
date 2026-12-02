// Category helpers shared by the API and the worker.
import mongoose from 'mongoose';
import { Category } from '../models/Category.js';
import { Item } from '../models/Item.js';
import { PACKS } from '../starterPacks.js';
import { embedMany, embedOne } from '../ai/embed.js';
import { slugify } from '../lib/text.js';

export function categoryEmbeddingText(c) {
  return `${c.name} - ${c.description || ''}`;
}

// Makes a unique slug for this user ("devops", "devops-2", ...)
export async function uniqueSlug(userId, name, excludeId = null) {
  const base = slugify(name);
  let slug = base;
  for (let n = 2; ; n++) {
    const clash = await Category.exists({ userId, slug, ...(excludeId ? { _id: { $ne: excludeId } } : {}) });
    if (!clash) return slug;
    slug = `${base}-${n}`;
  }
}

// Adds the categories of the chosen packs. Skips ones the user already has.
export async function seedPacks(userId, packs) {
  const existing = await Category.find({ userId }).select('slug').lean();
  const have = new Set(existing.map((c) => c.slug));
  const toAdd = [];
  let order = existing.length;
  for (const pack of packs) {
    for (const [area, name, description] of PACKS[pack]?.categories || []) {
      const slug = slugify(name);
      if (have.has(slug)) continue;
      have.add(slug);
      toAdd.push({ userId, area, name, slug, description, createdBy: 'starter', order: order++ });
    }
  }
  if (!toAdd.length) return 0;
  const vectors = await embedMany(toAdd.map(categoryEmbeddingText));
  toAdd.forEach((c, i) => (c.embedding = vectors[i]));
  await Category.insertMany(toAdd, { ordered: false }).catch((err) => {
    if (err.code !== 11000) throw err; // ignore duplicate races
  });
  return toAdd.length;
}

export async function createCategory(userId, { area, name, description = '', createdBy = 'user', isNewCategory = false }) {
  const slug = await uniqueSlug(userId, name);
  const embedding = await embedOne(categoryEmbeddingText({ name, description }));
  const order = await Category.countDocuments({ userId });
  return Category.create({ userId, area, name, slug, description, embedding, createdBy, isNewCategory, order });
}

// Recounts items for the given categories (cheap and always correct).
export async function refreshCounts(userId, categoryIds) {
  const ids = [...new Set(categoryIds.filter(Boolean).map(String))].map((id) => new mongoose.Types.ObjectId(id));
  if (!ids.length) return;
  const counts = await Item.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(String(userId)), categoryId: { $in: ids }, status: { $ne: 'archived' } } },
    { $group: { _id: '$categoryId', n: { $sum: 1 } } },
  ]);
  const map = new Map(counts.map((c) => [String(c._id), c.n]));
  await Promise.all(ids.map((id) => Category.updateOne({ _id: id }, { $set: { itemCount: map.get(String(id)) || 0 } })));
}
