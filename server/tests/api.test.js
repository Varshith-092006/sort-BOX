// API tests with Supertest against a throwaway in-memory MongoDB.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { processItem } from '../src/workers/processItem.js';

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
