// API tests with Supertest against a throwaway in-memory MongoDB.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { processItem } from '../src/workers/processItem.js';
import { similarItems } from '../src/ai/neighbours.js';
import { localEmbed } from '../src/ai/embed.js';

let mongo;
let app;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('sortbox-test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  app = createApp();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function newUser(email) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/signup').send({ name: 'Test', email, password: 'password123' });
  expect(res.status).toBe(201);
  await agent.patch('/api/v1/me').send({ branch: 'CSE', packs: ['cse'], onboarded: true }).expect(200);
  return agent;
}

describe('auth', () => {
  it('needs login for items', async () => {
    await request(app).get('/api/v1/items').expect(401);
  });
  it('rejects a wrong password', async () => {
    await newUser('auth@example.com');
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'auth@example.com', password: 'nope-nope' });
    expect(res.status).toBe(401);
  });
  it('seeds starter categories', async () => {
    const agent = await newUser('cats@example.com');
    const { body } = await agent.get('/api/v1/categories').expect(200);
    const names = body.categories.map((c) => c.name);
    expect(names).toContain('DSA');
    expect(names).toContain('Internships');
  });
});

describe('items', () => {
  let alice;
  let bob;
  let itemId;

  beforeAll(async () => {
    alice = await newUser('alice@example.com');
    bob = await newUser('bob@example.com');
  });

  it('saves a note at once with status queued', async () => {
    const res = await alice
      .post('/api/v1/items')
      .send({ text: 'Two pointers technique for leetcode array problems explained with examples' })
      .expect(201);
    expect(res.body.item.pipeline).toBe('queued');
    expect(res.body.item.source).toBe('note');
    itemId = res.body.item.id;
  });

  it('sorts it with the worker (offline sorter)', async () => {
    await processItem(itemId);
    const { body } = await alice.get(`/api/v1/items/${itemId}`).expect(200);
    expect(body.item.pipeline).toBe('ready');
    expect(body.item.category.name).toBe('DSA');
  });

  it('detects the same link saved twice', async () => {
    const first = await alice.post('/api/v1/items').send({ url: 'https://www.youtube.com/watch?v=abcdefghijk&si=x' }).expect(201);
    expect(first.body.item.input.canonicalUrl).toBe('https://youtube.com/watch?v=abcdefghijk');
    const again = await alice.post('/api/v1/items').send({ url: 'https://youtu.be/abcdefghijk' }).expect(200);
    expect(again.body.duplicate).toBe(true);
    expect(again.body.item.id).toBe(first.body.item.id);
  });

  it('never shows one user’s item to another (404)', async () => {
    await bob.get(`/api/v1/items/${itemId}`).expect(404);
    await bob.patch(`/api/v1/items/${itemId}`).send({ status: 'done' }).expect(404);
    await bob.delete(`/api/v1/items/${itemId}`).expect(404);
    const { body } = await bob.get('/api/v1/items').expect(200);
    expect(body.items.find((i) => i.id === itemId)).toBeUndefined();
  });

  it('moving an item writes a correction and updates counts', async () => {
    const cats = (await alice.get('/api/v1/categories')).body.categories;
    const sd = cats.find((c) => c.name === 'System Design');
    const res = await alice.patch(`/api/v1/items/${itemId}`).send({ categoryId: sd.id }).expect(200);
    expect(res.body.item.category.name).toBe('System Design');
    const after = (await alice.get('/api/v1/categories')).body.categories.find((c) => c.id === sd.id);
    expect(after.itemCount).toBe(1);
  });

  it('cannot move an item into another user’s category', async () => {
    const bobCats = (await bob.get('/api/v1/categories')).body.categories;
    await alice.patch(`/api/v1/items/${itemId}`).send({ categoryId: bobCats[0].id }).expect(400);
  });

  it('filters the list and finds items by keyword', async () => {
    const list = await alice.get('/api/v1/items?source=note').expect(200);
    expect(list.body.items.every((i) => i.source === 'note')).toBe(true);
    const search = await alice.get('/api/v1/search?q=pointers').expect(200);
    expect(search.body.items[0].id).toBe(itemId);
  });

  it('exports data as CSV', async () => {
    const res = await alice.get('/api/v1/export?format=csv').expect(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text.split('\n')[0]).toContain('title');
  });
});

describe('stored thumbnails', () => {
  it('serves a saved copy of the picture to its owner only', async () => {
    const { Item } = await import('../src/models/Item.js');
    const { saveUpload } = await import('../src/lib/files.js');
    const agent = await newUser('thumb@example.com');
    const { body } = await agent.post('/api/v1/items').send({ text: 'a note with a picture' }).expect(201);
    const id = body.item.id;
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4a80000000049454e44ae426082', 'hex');
    const item = await Item.findById(id);
    const fileId = await saveUpload(png, { mime: 'image/png', originalName: 'thumbnail', userId: item.userId });
    await Item.updateOne({ _id: id }, { $set: { 'content.thumbFile': fileId, 'content.thumbnailUrl': 'https://expired.example/x.jpg' } });

    const got = await agent.get(`/api/v1/items/${id}`).expect(200);
    expect(got.body.item.content.thumbnailUrl).toBe(`/api/v1/items/${id}/thumb`);
    expect(got.body.item.content.thumbFile).toBeUndefined();

    const img = await agent.get(`/api/v1/items/${id}/thumb`).expect(200);
    expect(img.headers['content-type']).toContain('image/png');

    const other = await newUser('thumb-other@example.com');
    await other.get(`/api/v1/items/${id}/thumb`).expect(404);
  });
});

describe('right category? and sorting stats', () => {
  it('records a yes, counts moves as wrong, and reports accuracy', async () => {
    const { Item } = await import('../src/models/Item.js');
    const { Category } = await import('../src/models/Category.js');
    const agent = await newUser('checks@example.com');
    const cats = (await agent.get('/api/v1/categories').expect(200)).body.categories;
    const [dsa, internships] = [cats.find((c) => c.name === 'DSA'), cats.find((c) => c.name === 'Internships')];

    // Two items the AI filed in DSA.
    const ids = [];
    for (const text of ['binary search notes for arrays', 'graph traversal bfs dfs notes']) {
      const { body } = await agent.post('/api/v1/items').send({ text }).expect(201);
      ids.push(body.item.id);
      await Item.updateOne(
        { _id: body.item.id },
        { $set: { categoryId: dsa.id, pipeline: 'ready', 'ai.summary': text, 'ai.model': 'test' } },
      );
    }
    const yes = await agent.patch(`/api/v1/items/${ids[0]}`).send({ checked: true }).expect(200);
    expect(yes.body.item.checkedAt).toBeTruthy();
    await agent.patch(`/api/v1/items/${ids[1]}`).send({ categoryId: internships.id }).expect(200);

    const { body } = await agent.get('/api/v1/me/sorting-stats').expect(200);
    expect(body.stats).toMatchObject({ right: 1, moved: 1, checked: 2, accuracy: 0.5 });

    // Undo the yes
    const undo = await agent.patch(`/api/v1/items/${ids[0]}`).send({ checked: false }).expect(200);
    expect(undo.body.item.checkedAt).toBeNull();

    // Only items the user confirmed are used as examples: unchecked ones sit where
    // the AI put them, and copying them would repeat its mistakes.
    for (const [i, text] of ['binary search notes for arrays', 'graph traversal bfs dfs notes'].entries()) {
      await Item.updateOne({ _id: ids[i] }, { $set: { embedding: localEmbed(text) } });
    }
    const userId = (await Item.findById(ids[0]).lean()).userId;
    const query = localEmbed('graph traversal bfs dfs binary search notes');
    let similar = await similarItems(userId, query, { min: 0 });
    expect(similar.map((s) => s.id)).toEqual([ids[1]]); // moved = confirmed; ids[0] is unchecked again
    await agent.patch(`/api/v1/items/${ids[0]}`).send({ checked: true }).expect(200);
    similar = await similarItems(userId, query, { min: 0 });
    expect(similar.map((s) => s.id).sort()).toEqual([...ids].sort());
    expect(await Category.countDocuments()).toBeGreaterThan(0);
  });

  it('suggests merges and remembers "keep both"', async () => {
    const agent = await newUser('merges@example.com');
    const a = (await agent.post('/api/v1/categories').send({ name: 'Sys Design', area: 'learning' }).expect(201)).body.category;
    const cats = (await agent.get('/api/v1/categories').expect(200)).body.categories;
    const sd = cats.find((c) => c.name === 'System Design');
    expect(sd).toBeTruthy();

    // Moving items between them twice is strong evidence.
    for (const text of ['load balancer notes', 'caching layer notes']) {
      const { body } = await agent.post('/api/v1/items').send({ text }).expect(201);
      const { Item } = await import('../src/models/Item.js');
      await Item.updateOne({ _id: body.item.id }, { $set: { categoryId: a.id, pipeline: 'ready', 'ai.summary': text } });
      await agent.patch(`/api/v1/items/${body.item.id}`).send({ categoryId: sd.id }).expect(200);
    }
    let { body } = await agent.get('/api/v1/categories/merge-suggestions').expect(200);
    const pair = body.suggestions.find((s) => [s.from.name, s.into.name].sort().join() === 'Sys Design,System Design');
    expect(pair).toBeTruthy();

    await agent.post(`/api/v1/categories/${pair.from.id}/keep-apart`).send({ otherId: pair.into.id }).expect(200);
    ({ body } = await agent.get('/api/v1/categories/merge-suggestions').expect(200));
    expect(body.suggestions.some((s) => [s.from.name, s.into.name].sort().join() === 'Sys Design,System Design')).toBe(false);
  });
});

describe('Sortbox for everyone', () => {
  it('sets up a homemaker with home categories, not engineering ones', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/signup').send({ name: 'Home', email: 'home@example.com', password: 'password123' }).expect(201);
    const packs = (await agent.get('/api/v1/me/packs').expect(200)).body;
    expect(packs.profiles.find((p) => p.id === 'inter').tracks).toContain('BiPC');
    expect(packs.packs.find((p) => p.id === 'movies').interest).toBe(true);

    const { body } = await agent.patch('/api/v1/me').send({ profile: 'homemaker', packs: ['movies'], onboarded: true }).expect(200);
    expect(body.user).toMatchObject({ profile: 'homemaker', packs: ['common', 'homemaker', 'movies'] });
    const names = (await agent.get('/api/v1/categories').expect(200)).body.categories.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(['Recipes', 'Kids', 'Savings', 'Movies', 'Other']));
    expect(names).not.toContain('DSA');
    expect(names).not.toContain('Hackathons');
  });

  it('keeps the group for inter students and ignores a made-up one', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/signup').send({ name: 'S', email: 'inter@example.com', password: 'password123' }).expect(201);
    const ok = await agent.patch('/api/v1/me').send({ profile: 'inter', track: 'BiPC' }).expect(200);
    expect(ok.body.user).toMatchObject({ track: 'BiPC', packs: ['common', 'inter_bipc'] });
    const bad = await agent.patch('/api/v1/me').send({ profile: 'inter', track: 'XYZ' }).expect(200);
    expect(bad.body.user.track).toBeNull();
  });

  it('creates a new category when nothing fits (a movie for a construction worker)', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/signup').send({ name: 'T', email: 'trades@example.com', password: 'password123' }).expect(201);
    await agent.patch('/api/v1/me').send({ profile: 'trades', onboarded: true }).expect(200);
    const before = (await agent.get('/api/v1/categories').expect(200)).body.categories.map((c) => c.name);
    expect(before).toContain('Site Work');
    expect(before).not.toContain('Movies');

    const { body } = await agent
      .post('/api/v1/items')
      .send({ text: 'New Telugu movie trailer released today, the film hits theatres this Friday. Watch the movie trailer now.' })
      .expect(201);
    await processItem(body.item.id);
    const item = (await agent.get(`/api/v1/items/${body.item.id}`).expect(200)).body.item;
    const after = (await agent.get('/api/v1/categories').expect(200)).body.categories;
    const movies = after.find((c) => c.name === 'Movies');
    expect(movies).toMatchObject({ area: 'fun' });
    expect(item.category?.name || item.categoryHintName).toBe('Movies');
  });
});
