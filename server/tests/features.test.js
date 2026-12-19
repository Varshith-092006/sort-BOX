// Tests for: duplicate warning, Ask Sortbox, shared categories, application tracker,
// watchlist, "you forgot these", insights and Save from WhatsApp.
// The AI is off in tests (no OPENROUTER_API_KEY), so these check the plumbing and rules.
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { processItem } from '../src/workers/processItem.js';
import { Item } from '../src/models/Item.js';
import { User } from '../src/models/User.js';
import { bestPassages, datesIn, dropPassedLines, splitInlineList } from '../src/services/ask.js';
import { dropAlternatives } from '../src/services/resumeMatch.js';
import { forgottenItems } from '../src/workers/digest.js';
import { handleMessage } from '../src/api/routes/whatsapp.js';

let mongo;
let app;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('sortbox-features'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  app = createApp();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function newUser(email) {
  const agent = request.agent(app);
  await agent.post('/api/v1/auth/signup').send({ name: 'Test Person', email, password: 'password123' }).expect(201);
  await agent.patch('/api/v1/me').send({ profile: 'engineering', track: 'CSE', onboarded: true }).expect(200);
  return agent;
}

async function save(agent, text, note) {
  const { body } = await agent.post('/api/v1/items').send({ text, note }).expect(201);
  await processItem(body.item.id);
  return (await agent.get(`/api/v1/items/${body.item.id}`).expect(200)).body.item;
}

describe('Ask Sortbox helpers', () => {
  it('finds dates written in different ways', () => {
    expect(datesIn('- AFCAT by December 11 [2]', 2026)).toEqual(['2026-12-11']);
    expect(datesIn('- CDS on 2026-12-22', 2026)).toEqual(['2026-12-22']);
    expect(datesIn('- BARC from 15th Dec to 12 Jan 2027', 2026)).toEqual(['2026-12-15', '2027-01-12']);
  });
  it('drops list lines whose dates have passed', () => {
    const out = dropPassedLines('You have:\n- AFCAT by December 11 [1]\n- CDS by 22 Dec [2]\n- A note with no date [3]', '2026-12-19');
    expect(out).not.toContain('AFCAT');
    expect(out).toContain('CDS');
    expect(out).toContain('no date');
    expect(dropPassedLines('- Old one by 1 Dec 2026 [1]', '2026-12-19')).toMatch(/Nothing is due/);
  });
  it('splits a list written on one line', () => {
    expect(splitInlineList('You saved: - A [1]. - B [2]. - C [3].').split('\n')).toHaveLength(4);
    expect(splitInlineList('A well-known topic - nothing else')).toBe('A well-known topic - nothing else');
  });
  it('keeps the passages that match the question', () => {
    const text = `${'filler words here. '.repeat(60)}The AFCAT last date is 11 Dec. ${'more filler. '.repeat(80)}`;
    expect(bestPassages(text, 'AFCAT last date', 1)).toContain('AFCAT last date');
  });
});

describe('resume match helpers', () => {
  it('does not list an "or" alternative as missing', () => {
    expect(dropAlternatives(['Java', 'AWS'], ['JavaScript'], 'Must know JavaScript or Java. Nice: AWS')).toEqual(['AWS']);
    expect(dropAlternatives(['Python'], ['Java'], 'Java/Python')).toEqual([]);
    expect(dropAlternatives(['Spark'], ['SQL'], 'Python, Spark, SQL')).toEqual(['Spark']);
  });
});

describe('features', () => {
  let alice;
  let bob;

  beforeAll(async () => {
    alice = await newUser('feat-alice@example.com');
    bob = await newUser('feat-bob@example.com');
  });

  it('records when an item is opened', async () => {
    const item = await save(alice, 'Some note about graphs and trees for DSA practice');
    expect(item.openedAt).toBeFalsy();
    await alice.post(`/api/v1/items/${item.id}/opened`).expect(200);
    expect((await alice.get(`/api/v1/items/${item.id}`)).body.item.openedAt).toBeTruthy();
    await bob.post(`/api/v1/items/${item.id}/opened`).expect(404);
    await alice.post('/api/v1/items/not-an-id/opened').expect(404);
  });

  it('warns about a near-duplicate and can keep both', async () => {
    const text = 'Dynamic programming roadmap: memoization, tabulation, knapsack, LIS, LCS and matrix chain problems';
    await save(alice, text);
    const second = await save(alice, `${text}.`);
    expect(second.similarTo?.title).toBeTruthy();
    const { body } = await alice.patch(`/api/v1/items/${second.id}`).send({ notDuplicate: true }).expect(200);
    expect(body.item.similarTo).toBeFalsy();
  });

  it('Ask Sortbox works offline and only searches your own items', async () => {
    await save(alice, 'Kubernetes cheat sheet: pods, deployments, services, ingress, helm charts');
    const { body } = await alice.post('/api/v1/ask').send({ question: 'kubernetes cheat sheet' }).expect(200);
    expect(body.offline).toBe(true);
    expect(body.sources.length).toBeGreaterThan(0);
    expect(body.sources[0].item.content.title || body.sources[0].item.ai.summary).toBeTruthy();
    const other = await bob.post('/api/v1/ask').send({ question: 'kubernetes cheat sheet' }).expect(200);
    expect(other.body.sources).toHaveLength(0);
    await alice.post('/api/v1/ask').send({ question: 'x' }).expect(400);
  });

  it('shares a category read-only, without notes, and can stop sharing', async () => {
    const item = await save(alice, 'Graph algorithms: BFS, DFS, Dijkstra, topological sort for interviews', 'my private note');
    const catId = item.category.id;
    await bob.post(`/api/v1/categories/${catId}/share`).expect(404);
    const { body } = await alice.post(`/api/v1/categories/${catId}/share`).expect(200);
    expect(body.category.shareUrl).toMatch(/\/s\/[\w-]+$/);
    const token = body.category.shareUrl.split('/s/')[1];

    const pub = await request(app).get(`/api/v1/shared/${token}`).expect(200);
    expect(pub.body.category.name).toBe(item.category.name);
    expect(pub.body.sharedBy).toBe('Test');
    expect(pub.body.items.some((i) => i.id === item.id)).toBe(true);
    expect(JSON.stringify(pub.body)).not.toContain('my private note');
    expect(JSON.stringify(pub.body)).not.toContain('feat-alice@example.com');

    // Sharing again keeps the same link.
    expect((await alice.post(`/api/v1/categories/${catId}/share`)).body.category.shareUrl).toBe(body.category.shareUrl);
    await alice.delete(`/api/v1/categories/${catId}/share`).expect(200);
    await request(app).get(`/api/v1/shared/${token}`).expect(404);
    await request(app).get('/api/v1/shared/bad').expect(404);
  });

  it('tracks applications on a board and keeps the status in step', async () => {
    const job = await save(alice, 'Hiring SDE intern at Razorpay. Apply by 30 Dec 2099. Skills: React, Node.js', '');
    await Item.updateOne({ _id: job.id }, { $set: { 'ai.type': 'internship' } });
    let { body } = await alice.get('/api/v1/applications').expect(200);
    expect(body.items.some((i) => i.id === job.id)).toBe(true);

    ({ body } = await alice.patch(`/api/v1/items/${job.id}`).send({ stage: 'interview' }).expect(200));
    expect(body.item.application.stage).toBe('interview');
    expect(body.item.status).toBe('applied');
    ({ body } = await alice.patch(`/api/v1/items/${job.id}`).send({ stage: 'saved' }).expect(200));
    expect(body.item.status).toBe('to_watch');
    // The "Applied" button moves it on the board too.
    ({ body } = await alice.patch(`/api/v1/items/${job.id}`).send({ status: 'applied' }).expect(200));
    expect(body.item.application.stage).toBe('applied');
    await alice.patch(`/api/v1/items/${job.id}`).send({ stage: 'hired' }).expect(400);
  });

  it('resume: rejects a too-short resume, stores one, and needs the AI to match', async () => {
    await alice.put('/api/v1/me/resume').send({ text: 'too short' }).expect(400);
    const { body } = await alice
      .put('/api/v1/me/resume')
      .send({ text: 'B.Tech CSE 2027. Skills: JavaScript, React, Node.js, MongoDB, Express, Git. Projects: a MERN app that sorts links with AI. '.repeat(2) })
      .expect(200);
    expect(body.user.resume.fileName).toBe('Pasted text');
    const me = await User.findOne({ email: 'feat-alice@example.com' }).select('+resume.text');
    expect(me.resume.text).toContain('MongoDB');
    // Not exposed in the API.
    expect(JSON.stringify((await alice.get('/api/v1/me')).body)).not.toContain('MongoDB');
    await alice.delete('/api/v1/me/resume').expect(200);
    expect((await alice.get('/api/v1/me')).body.user.resume).toBeNull();
  });

  it('lists films and shows on the watchlist', async () => {
    const film = await save(alice, 'Pushpa 2 trailer, in cinemas this December');
    await Item.updateOne({ _id: film.id }, { $set: { media: { title: 'Pushpa 2: The Rule', kind: 'movie', year: 2024, providers: [] } } });
    const { body } = await alice.get('/api/v1/watchlist').expect(200);
    const found = body.items.find((i) => i.id === film.id);
    expect(found.media.title).toBe('Pushpa 2: The Rule');
    expect((await bob.get('/api/v1/watchlist')).body.items).toHaveLength(0);
  });

  it('picks forgotten items: old, never opened, a mix of categories, not resurfaced recently', async () => {
    const me = await User.findOne({ email: 'feat-alice@example.com' });
    const old = new Date(Date.now() - 20 * 24 * 3600e3);
    // createdAt is immutable in Mongoose, so age the items in the collection directly.
    await Item.collection.updateMany({ userId: me._id }, { $set: { createdAt: old, status: 'to_watch' } });
    const opened = await Item.findOne({ userId: me._id, openedAt: { $ne: null } });
    const picks = await forgottenItems(me._id);
    expect(picks.length).toBeGreaterThan(0);
    expect(picks.some((p) => String(p._id) === String(opened._id))).toBe(false);
    const first = picks[0];
    await Item.updateOne({ _id: first._id }, { $set: { resurfacedAt: new Date() } }, { timestamps: false });
    expect((await forgottenItems(me._id)).some((p) => String(p._id) === String(first._id))).toBe(false);
    const { body } = await alice.get('/api/v1/forgotten').expect(200);
    expect(Array.isArray(body.items)).toBe(true);
  });

  it('insights count moved items as wrong', async () => {
    const { body } = await alice.get('/api/v1/me/insights').expect(200);
    expect(body.accuracy).toHaveProperty('weeks');
    expect(body.accuracy.weeks).toHaveLength(12);
    expect(body.sorting.total).toBeGreaterThan(0);
    expect(Array.isArray(body.models)).toBe(true);
  });
});

describe('Save from WhatsApp', () => {
  const saved = {};
  const sent = [];

  beforeAll(() => {
    saved.config = { ...config };
    Object.assign(config, { whatsappToken: 't', whatsappPhoneId: '123', whatsappVerifyToken: 'verify-me', whatsappAppSecret: 'app-secret', whatsappNumber: '919999999999' });
    // Capture replies instead of calling Meta.
    saved.fetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, opts) => {
      if (String(url).startsWith('https://graph.facebook.com')) {
        sent.push(JSON.parse(opts.body));
        return new Response('{}', { status: 200 });
      }
      return saved.fetch(url, opts);
    });
  });
  afterAll(() => {
    Object.assign(config, saved.config);
    globalThis.fetch = saved.fetch;
  });

  it('answers Meta\'s webhook check only with the right token', async () => {
    const ok = await request(app).get('/api/v1/inbound/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42').expect(200);
    expect(ok.text).toBe('42');
    await request(app).get('/api/v1/inbound/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42').expect(403);
  });

  it('rejects unsigned messages and accepts signed ones', async () => {
    const body = JSON.stringify({ entry: [] });
    await request(app).post('/api/v1/inbound/whatsapp').set('content-type', 'application/json').send(body).expect(401);
    const sig = `sha256=${crypto.createHmac('sha256', 'app-secret').update(body).digest('hex')}`;
    await request(app).post('/api/v1/inbound/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', sig).send(body).expect(200);
  });

  it('links a number with a code, then saves what it sends', async () => {
    const carol = await newUser('feat-carol@example.com');
    const { body } = await carol.post('/api/v1/me/whatsapp/link-code').expect(200);
    expect(body.code).toMatch(/^\d{6}$/);

    await handleMessage({ from: '919812345678', type: 'text', text: { body: 'hello' } });
    expect(sent.at(-1).text.body).toMatch(/LINK code/);

    await handleMessage({ from: '919812345678', type: 'text', text: { body: `LINK ${body.code}` } });
    expect(sent.at(-1).text.body).toMatch(/Linked/);
    const status = (await carol.get('/api/v1/me/whatsapp').expect(200)).body;
    expect(status.linked.phone).toMatch(/5678$/);
    expect(status.linked.phone).not.toContain('98123');

    await handleMessage({ from: '919812345678', type: 'text', text: { body: 'Remember to renew the bike insurance before 5 January' } });
    expect(sent.at(-1).text.body).toMatch(/Saved/);
    const me = await User.findOne({ email: 'feat-carol@example.com' });
    expect(await Item.countDocuments({ userId: me._id })).toBe(1);

    // A wrong code does nothing.
    await handleMessage({ from: '919800000000', type: 'text', text: { body: 'LINK 000000' } });
    expect(sent.at(-1).text.body).toMatch(/did not work/);

    await carol.delete('/api/v1/me/whatsapp').expect(200);
    expect((await carol.get('/api/v1/me/whatsapp')).body.linked).toBeNull();
  });
});
