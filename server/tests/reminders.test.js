// Reminders for deadlines and events, and the daily cron endpoint.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.CRON_SECRET = 'test-cron-key';
const { createApp } = await import('../src/app.js');
const { User } = await import('../src/models/User.js');
const { Item } = await import('../src/models/Item.js');
const { findDueReminders, sendReminders } = await import('../src/workers/reminders.js');
const { classificationSchema } = await import('../src/ai/schema.js');

let mongo;
let app;
let user;
// "Now" is 8:00 AM India time on 3 Dec 2026 (02:30 UTC).
const NOW = new Date('2026-12-03T02:30:00Z');
const day = (iso) => new Date(`${iso}T00:00:00Z`); // deadlines are stored as the date at 00:00 UTC

const base = (over) => ({ userId: user._id, input: { kind: 'text', text: 'x' }, pipeline: 'ready', ...over });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('sortbox-reminders-test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  app = createApp();
  user = await User.create({ name: 'R', email: 'r@example.com', settings: { remindDaysBefore: [7, 3, 1], emailReminders: true } });
  await Item.insertMany([
    base({ content: { title: 'Internship in 7 days' }, job: { company: 'Acme', role: 'SDE Intern', deadline: day('2026-12-10') } }),
    base({ content: { title: 'Internship in 5 days' }, job: { deadline: day('2026-12-08') } }),
    base({ content: { title: 'Already applied' }, status: 'applied', job: { deadline: day('2026-12-04') } }),
    base({ content: { title: 'Session tonight' }, event: { title: 'Orientation session', at: new Date('2026-12-03T20:30:00+05:30'), hasTime: true } }),
    base({ content: { title: 'Interview tomorrow' }, status: 'applied', event: { title: 'Interview', at: new Date('2026-12-04T11:00:00+05:30'), hasTime: true } }),
    base({ content: { title: 'Event already over' }, event: { title: 'Webinar', at: new Date('2026-12-03T07:00:00+05:30'), hasTime: true } }),
  ]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('reminders', () => {
  it('finds the right deadlines and events', async () => {
    const { due } = await findDueReminders(NOW);
    const list = (due.get(String(user._id)) || []).map((e) => `${e.kind}:${e.item.content.title}:${e.daysLeft}`).sort();
    expect(list).toEqual([
      'deadline:Internship in 7 days:7', // 7 days before (chosen in Settings)
      'event:Interview tomorrow:1', // events are reminded even after applying
      'event:Session tonight:0', // and on the day itself
    ]);
  });

  it('sends one email and never repeats the same reminder', async () => {
    expect(await sendReminders(NOW)).toMatchObject({ due: 3, emailsSent: 1, alreadySent: 0, failed: 0 });
    expect(await sendReminders(NOW)).toMatchObject({ due: 3, emailsSent: 0, alreadySent: 3 });
  });

  it('protects the cron endpoint with a key', async () => {
    await request(app).post('/api/v1/cron/reminders').expect(401);
    const res = await request(app).post('/api/v1/cron/reminders').set('x-cron-key', 'test-cron-key').expect(200);
    expect(res.body.ok).toBe(true);
  });

  it('shows events in Upcoming, soonest first', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/signup').send({ name: 'U', email: 'u@example.com', password: 'password123' });
    const me = await User.findOne({ email: 'u@example.com' });
    const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await Item.insertMany([
      { userId: me._id, input: { kind: 'text' }, content: { title: 'Deadline later' }, job: { deadline: new Date(Date.now() + 5 * 864e5) } },
      { userId: me._id, input: { kind: 'text' }, content: { title: 'Session soon' }, event: { title: 'Session', at: soon, hasTime: true } },
    ]);
    const { body } = await agent.get('/api/v1/upcoming').expect(200);
    expect(body.items.map((i) => i.content.title)).toEqual(['Session soon', 'Deadline later']);
    expect(body.items[0].event.title).toBe('Session');
  });
});

describe('AI event field', () => {
  const good = { area: 'career', category: 'Internships', type: 'internship', summary: 's', tags: ['a'], confidence: 0.9 };
  it('keeps a valid event and drops broken ones', () => {
    expect(classificationSchema.parse({ ...good, event: { title: 'Orientation', date: '2026-12-03', time: '20:30' } }).event)
      .toEqual({ title: 'Orientation', date: '2026-12-03', time: '20:30' });
    expect(classificationSchema.parse({ ...good, event: { title: 'X', date: '2026-12-03', time: '8:30 PM' } }).event.time).toBeNull();
    expect(classificationSchema.parse({ ...good, event: { title: 'X', date: 'next friday' } }).event).toBeNull();
  });
});
