// Learning from corrections (similar examples) and the accuracy-test helpers.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { pickCorrections, correctionsFor, recordCorrection } from '../src/ai/corrections.js';
import { localEmbed } from '../src/ai/embed.js';
import { Correction } from '../src/models/misc.js';
import { Category } from '../src/models/Category.js';
import { findCategory, parseCsv, score, toCsv } from '../src/lib/evaluate.js';

const id = () => new mongoose.Types.ObjectId();
const row = (summary, extra = {}) => ({ _id: id(), itemId: id(), itemSummary: summary, embedding: localEmbed(summary), ...extra });

describe('pickCorrections', () => {
  const rows = [
    row('kubernetes pods and docker containers explained'), // newest
    row('weekend biryani recipe'),
    row('docker compose for node developers'),
    row('binary search interview questions'),
    row('docker image layers and caching'),
  ];

  it('puts the most similar corrections first', () => {
    const picked = pickCorrections(rows, localEmbed('docker volumes tutorial'), { similar: 2, recent: 0 });
    expect(picked).toHaveLength(2);
    expect(picked.every((p) => p.itemSummary.includes('docker'))).toBe(true);
    expect(picked[0].score).toBeGreaterThanOrEqual(picked[1].score);
  });

  it('adds the newest ones too, without repeats', () => {
    const picked = pickCorrections(rows, localEmbed('docker volumes tutorial'), { similar: 2, recent: 2 });
    const ids = picked.map((p) => String(p._id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(String(rows[1]._id)); // newest unrelated one is still shown
  });

  it('skips unrelated corrections in the similar part', () => {
    const picked = pickCorrections(rows, localEmbed('docker volumes tutorial'), { similar: 6, recent: 0 });
    expect(picked.some((p) => p.itemSummary.includes('biryani'))).toBe(false);
  });

  it('uses only the latest correction for an item moved twice', () => {
    const itemId = id();
    const twice = [row('react hooks guide', { itemId, toCategoryId: 'B' }), row('react hooks guide', { itemId, toCategoryId: 'A' })];
    const picked = pickCorrections(twice, localEmbed('react hooks'), { similar: 5, recent: 5 });
    expect(picked).toHaveLength(1);
    expect(picked[0].toCategoryId).toBe('B');
  });

  it('falls back to the newest ones without an embedding', () => {
    const picked = pickCorrections(rows, null, { similar: 2, recent: 1 });
    expect(picked.map((p) => p.itemSummary)).toEqual(rows.slice(0, 3).map((r) => r.itemSummary));
  });
});

describe('correctionsFor (database)', () => {
  let mongo;
  const userId = id();
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri('sortbox-corrections'));
  }, 120_000);
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
  });

  it('finds similar corrections, backfills embeddings and never uses the item itself', async () => {
    const devops = await Category.create({ userId, area: 'learning', name: 'DevOps', slug: 'devops' });
    const food = await Category.create({ userId, area: 'other', name: 'Food', slug: 'food' });
    const dockerItem = { _id: id(), content: { title: 'Docker networking basics' }, ai: { summary: 'How containers talk' } };
    await recordCorrection({ userId, item: dockerItem, fromCategoryId: food._id, toCategoryId: devops._id });
    // An old correction saved before embeddings existed:
    await Correction.create({ userId, itemId: id(), toCategoryId: food._id, itemSummary: 'Paneer butter masala recipe' });

    const query = localEmbed('docker networking bridge mode');
    const got = await correctionsFor(userId, query, { mode: 'similar' });
    expect(got[0]).toMatchObject({ summary: 'Docker networking basics', area: 'learning', name: 'DevOps' });
    const old = await Correction.findOne({ itemSummary: /Paneer/ }).select('+embedding').lean();
    expect(old.embedding?.length).toBeGreaterThan(0);

    const withoutOwn = await correctionsFor(userId, query, { mode: 'similar', excludeItemId: dockerItem._id });
    expect(withoutOwn.some((c) => c.summary === 'Docker networking basics')).toBe(false);
    expect(await correctionsFor(userId, query, { mode: 'none' })).toEqual([]);
  });
});

describe('accuracy helpers', () => {
  it('reads back the CSV it writes (quotes, commas, newlines, emoji)', () => {
    const rows = [{ id: '1', title: 'Say "hi", then\nleave 🚀', correct: 'Learning / DSA' }];
    expect(parseCsv('﻿' + toCsv(rows, ['id', 'title', 'correct']))).toEqual(rows);
  });

  it('matches labels to categories with or without the area', () => {
    const cats = [
      { _id: 1, area: 'Learning', name: 'System Design' },
      { _id: 2, area: 'Career', name: 'Internships' },
    ];
    expect(findCategory('Learning / system design', cats)?._id).toBe(1);
    expect(findCategory('Internships', cats)?._id).toBe(2);
    expect(findCategory('Cooking', cats)).toBeNull();
  });

  it('scores accuracy, best guess and review rate', () => {
    const s = score([
      { expectedId: 'a', autoId: 'a', guessId: 'a', needsReview: false, ms: 1000 },
      { expectedId: 'a', autoId: 'b', guessId: 'b', needsReview: false, ms: 2000 },
      { expectedId: 'b', autoId: null, guessId: 'b', needsReview: true, ms: 3000 },
      { expectedId: 'c', autoId: null, guessId: null, needsReview: true, ms: 4000 },
    ]);
    expect(s).toMatchObject({ total: 4, accuracy: 0.25, guessAccuracy: 0.5, needsReviewRate: 0.5, autoPrecision: 0.5, medianMs: 2000 });
  });
});
