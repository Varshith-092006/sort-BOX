// Tests for: bulk pin / picks, public picks page, calendar feed, smart folders,
// Explain simply / Key points (helpers and offline behaviour).
// The AI is off in tests (no OPENROUTER_API_KEY), so these check the plumbing and rules.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { processItem } from '../src/workers/processItem.js';
import { Item } from '../src/models/Item.js';
import { fold, icsText, itemEvents } from '../src/services/calendar.js';
import { formatTime, parseTime, transcriptBlocks } from '../src/services/understand.js';

let mongo;
let app;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('sortbox-more'));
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

describe('Key points helpers', () => {
  it('formats and reads times', () => {
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(3725)).toBe('1:02:05');
    expect(parseTime('1:05')).toBe(65);
    expect(parseTime('1:02:05')).toBe(3725);
    expect(parseTime('soon')).toBeNull();
  });
  it('groups a transcript into timed blocks within the budget', () => {
    const lines = Array.from({ length: 200 }, (_, i) => ({ at: i * 10, text: `line ${i} ` + 'word '.repeat(30) }));
    const out = transcriptBlocks(lines, 8000);
    expect(out.startsWith('[0:00] line 0')).toBe(true);
    expect(out).toContain('[0:40] line 4');
    expect(out.length).toBeLessThan(8800);
  });
});

describe('Calendar feed helpers', () => {
  it('escapes text and folds long lines', () => {
    expect(icsText('a, b; c\nd')).toBe('a\\, b\\; c\\nd');
    const folded = fold('SUMMARY:' + 'é'.repeat(80));
    expect(folded.split('\r\n ').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe('SUMMARY:' + 'é'.repeat(80));
  });
  it('makes an all-day deadline with a reminder, and skips it once applied', () => {
    const item = { _id: 'abc', content: { title: 'SDE Intern' }, job: { role: 'SDE Intern', company: 'Razorpay', deadline: new Date('2027-01-10T00:00:00Z') }, status: 'to_watch' };
    const [ev] = itemEvents(item, 'https://x.app');
    expect(ev).toContain('DTSTART;VALUE=DATE:20270110');
    expect(ev).toContain('DTEND;VALUE=DATE:20270111');
    expect(ev).toContain('SUMMARY:Last day: SDE Intern · Razorpay');
    expect(ev).toContain('TRIGGER:-P1D');
    expect(itemEvents({ ...item, status: 'applied' }, 'https://x.app')).toHaveLength(0);
  });
  it('uses the day in India for events without a time', () => {
    // 20:00 UTC on 24 Dec is already 25 Dec in India.
    const [ev] = itemEvents({ _id: 'e1', event: { title: 'Pay bill', at: new Date('2026-12-24T20:00:00Z'), hasTime: false } }, 'https://x.app');
    expect(ev).toContain('DTSTART;VALUE=DATE:20261225');
  });
});

describe('Bulk pin and picks, public page', () => {
  it('pins and picks many items at once, and shows only picks on the public page', async () => {
    const agent = await newUser('picks@example.com');
    const a = await save(agent, 'Striver DSA sheet: 450 questions for placements', 'my private note');
    const b = await save(agent, 'NeetCode roadmap for interview prep');
    const c = await save(agent, 'My bank statement summary');

    await agent.post('/api/v1/items/bulk').send({ ids: [a.id, b.id], action: 'pin' }).expect(200);
    await agent.post('/api/v1/items/bulk').send({ ids: [a.id, b.id], action: 'pick' }).expect(200);
    const fresh = (await agent.get(`/api/v1/items/${a.id}`)).body.item;
    expect(fresh.pinned).toBe(true);
    expect(fresh.picked).toBe(true);

    // Page is off until the user turns it on.
    await agent.put('/api/v1/me/public-page').send({ handle: 'dsa-fan', enabled: false, bio: 'My picks' }).expect(200);
    await request(app).get('/api/v1/public/u/dsa-fan').expect(404);
    const on = await agent.put('/api/v1/me/public-page').send({ handle: 'DSA-Fan', enabled: true }).expect(200);
    expect(on.body.user.publicPage).toEqual({ handle: 'dsa-fan', enabled: true, bio: 'My picks' });
    expect(on.body.picks).toBe(2);

    const page = await request(app).get('/api/v1/public/u/dsa-fan').expect(200);
    expect(page.body.items.map((i) => i.id).sort()).toEqual([a.id, b.id].sort());
    expect(JSON.stringify(page.body)).not.toContain('my private note');
    expect(JSON.stringify(page.body)).not.toContain('bank');
    expect(page.body.items[0].group).toBeTruthy();

    // Unpick one item from its detail view.
    await agent.patch(`/api/v1/items/${b.id}`).send({ picked: false }).expect(200);
    expect((await request(app).get('/api/v1/public/u/dsa-fan')).body.items).toHaveLength(1);
    expect(c.picked).toBe(false);
  });

  it('checks handles: format, reserved names, and names already taken', async () => {
    const agent = await newUser('picks2@example.com');
    await agent.put('/api/v1/me/public-page').send({ handle: 'a!', enabled: true }).expect(400);
    await agent.put('/api/v1/me/public-page').send({ handle: 'admin', enabled: true }).expect(400);
    await agent.put('/api/v1/me/public-page').send({ handle: 'dsa-fan', enabled: true }).expect(409);
    await request(app).get('/api/v1/public/u/nobody-here').expect(404);
  });
});

describe('Calendar feed', () => {
  it('serves deadlines and events at a secret link, and a new link turns the old one off', async () => {
    const agent = await newUser('cal@example.com');
    const job = await save(agent, 'Hiring: SDE intern at Razorpay, apply by 10 January 2027');
    await agent.patch(`/api/v1/items/${job.id}`).send({ deadline: '2027-01-10' }).expect(200);

    expect((await agent.get('/api/v1/me/calendar').expect(200)).body.url).toBeNull();
    const { url } = (await agent.post('/api/v1/me/calendar').expect(200)).body;
    expect(url).toMatch(/\/api\/v1\/public\/calendar\/[\w-]+\.ics$/);
    const path = new URL(url).pathname;

    const feed = await request(app).get(path).expect(200);
    expect(feed.headers['content-type']).toMatch(/text\/calendar/);
    expect(feed.text).toContain('BEGIN:VCALENDAR');
    expect(feed.text).toContain('DTSTART;VALUE=DATE:20270110');
    expect(feed.text).toContain(`${job.id}-deadline@sortbox`);

    const next = (await agent.post('/api/v1/me/calendar').expect(200)).body.url;
    await request(app).get(path).expect(404);
    await request(app).get(new URL(next).pathname).expect(200);
    await agent.delete('/api/v1/me/calendar').expect(200);
    await request(app).get(new URL(next).pathname).expect(404);
    await request(app).get('/api/v1/public/calendar/short.ics').expect(404);
  });
});

describe('Smart folders', () => {
  it('creates, fills by hand, takes items out, renames and deletes', async () => {
    const agent = await newUser('folders@example.com');
    const hotel = await save(agent, 'Beach hotel in Goa near Baga, 2500 a night');
    const job = await save(agent, 'Java developer job in Pune');

    await agent.post('/api/v1/folders').send({ name: '' }).expect(400);
    const { folder } = (await agent.post('/api/v1/folders').send({ name: 'Goa trip', about: 'hotels, beaches, packing' }).expect(201)).body;
    expect((await agent.get('/api/v1/folders').expect(200)).body.folders).toHaveLength(1);

    await agent.post(`/api/v1/folders/${folder.id}/add`).send({ ids: [hotel.id] }).expect(200);
    let view = (await agent.get(`/api/v1/folders/${folder.id}`).expect(200)).body;
    expect(view.items.map((i) => i.id)).toContain(hotel.id);
    expect(view.items.map((i) => i.id)).not.toContain(job.id);

    await agent.post(`/api/v1/folders/${folder.id}/remove`).send({ ids: [hotel.id] }).expect(200);
    view = (await agent.get(`/api/v1/folders/${folder.id}`).expect(200)).body;
    expect(view.items.map((i) => i.id)).not.toContain(hotel.id);

    await agent.patch(`/api/v1/folders/${folder.id}`).send({ name: 'Goa 2027' }).expect(200);
    const other = await newUser('folders2@example.com');
    await other.get(`/api/v1/folders/${folder.id}`).expect(404);
    await other.post(`/api/v1/folders/${folder.id}/add`).send({ ids: [hotel.id] }).expect(404);
    await agent.delete(`/api/v1/folders/${folder.id}`).expect(200);
    await agent.get(`/api/v1/folders/${folder.id}`).expect(404);
  });
});

describe('Explain simply and Key points', () => {
  it('say the AI is off instead of failing, and 404 for other people', async () => {
    const agent = await newUser('explain@example.com');
    const item = await save(agent, 'Kubernetes pods explained: a pod is the smallest unit that runs containers');
    await agent.post(`/api/v1/items/${item.id}/explain`).send({}).expect(503);
    await agent.post(`/api/v1/items/${item.id}/key-points`).send({}).expect(503);
    const other = await newUser('explain2@example.com');
    await other.post(`/api/v1/items/${item.id}/explain`).send({}).expect(404);
    await agent.post('/api/v1/items/nope/key-points').send({}).expect(404);
    expect(await Item.countDocuments({ 'explain.at': { $exists: true } })).toBe(0);
  });
});
