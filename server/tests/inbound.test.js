// Forwarded emails via CloudMailin (JSON normalized format).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// These settings are read when the app loads, so set them first.
process.env.CLOUDMAILIN_ADDRESS = 'abc123@cloudmailin.net';
process.env.INBOUND_EMAIL_SECRET = 'test-inbound-secret';

const { createApp } = await import('../src/app.js');
const { Item } = await import('../src/models/Item.js');
const { cleanSubject, htmlToText } = await import('../src/api/routes/inbound.js');

let mongo;
let app;
let user; // { agent, key, email }

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('sortbox-inbound-test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  app = createApp();
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/signup').send({ name: 'Mail', email: 'me@example.com', password: 'password123' });
  user = { agent, key: res.body.user.inboundEmailKey, email: 'me@example.com' };
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const mail = (to, extra = {}) => ({
  envelope: { to, from: 'hr@acme.com', recipients: [to] },
  headers: { subject: 'Fwd: Your internship application is shortlisted', from: 'Acme HR <hr@acme.com>' },
  plain: 'Hi, you are shortlisted for the SDE intern role. Apply by 2026-12-20. https://acme.com/track?id=1',
  ...extra,
});
const post = (body, key = 'test-inbound-secret') => request(app).post(`/api/v1/inbound/cloudmailin?key=${key}`).send(body);

describe('forwarded emails (CloudMailin)', () => {
  it('tells the app each user has a forwarding address', async () => {
    const { body } = await request(app).get('/api/v1/auth/config').expect(200);
    expect(body.inboundEnabled).toBe(true);
    expect(body.inboundAddress).toBe('abc123+{key}@cloudmailin.net');
  });

  it('rejects a wrong key', async () => {
    await post(mail(`abc123+${user.key}@cloudmailin.net`), 'wrong').expect(401);
  });

  it('saves an email sent to the user\'s +key address', async () => {
    await post(mail(`abc123+${user.key}@cloudmailin.net`)).expect(200, { ok: true });
    const item = await Item.findOne({ 'input.kind': 'email' }).sort({ createdAt: -1 });
    expect(item.source).toBe('email');
    expect(item.content.title).toBe('Your internship application is shortlisted');
    expect(item.input.text).toContain('From: Acme HR <hr@acme.com>');
    expect(item.input.canonicalUrl).toBeFalsy(); // links inside emails are not used as the item's link
  });

  it('accepts a big email with an attachment (over the normal 200 KB limit)', async () => {
    const attachment = { file_name: 'offer.pdf', content_type: 'application/pdf', content: 'A'.repeat(400_000) };
    await post(mail(`abc123+${user.key}@cloudmailin.net`, { headers: { subject: 'Offer letter' }, attachments: [attachment] })).expect(200);
    const item = await Item.findOne({ 'content.title': 'Offer letter' });
    expect(item.input.text).toContain('Attachments: offer.pdf');
  });

  it('ignores addresses that belong to nobody', async () => {
    const before = await Item.countDocuments();
    const res = await post(mail('abc123+u-00000000@cloudmailin.net', { envelope: { to: 'abc123+u-00000000@cloudmailin.net', from: 'x@y.com' } })).expect(200);
    expect(res.body.ignored).toBe(true);
    expect(await Item.countDocuments()).toBe(before);
  });

  it('accepts the plain address when the user sends from their own login email', async () => {
    await post(mail('abc123@cloudmailin.net', { envelope: { to: 'abc123@cloudmailin.net', from: user.email }, headers: { subject: 'Note to self' } })).expect(200);
    expect(await Item.exists({ 'content.title': 'Note to self' })).toBeTruthy();
  });

  it('also understands the Multipart format (form fields + attachment files)', async () => {
    const to = `abc123+${user.key}@cloudmailin.net`;
    await request(app)
      .post('/api/v1/inbound/cloudmailin?key=test-inbound-secret')
      .field('envelope[to]', to)
      .field('envelope[from]', 'hr@acme.com')
      .field('envelope[recipients][0]', to)
      .field('headers[Subject]', 'Fwd: Multipart format email')
      .field('headers[From]', 'Acme HR <hr@acme.com>')
      .field('plain', 'Sent as multipart. Apply by 2026-12-30.')
      .attach('attachments[0]', Buffer.from('%PDF-1.4'), 'brochure.pdf')
      .expect(200, { ok: true });
    const item = await Item.findOne({ 'content.title': 'Multipart format email' });
    expect(item).toBeTruthy();
    expect(item.input.text).toContain('Attachments: brochure.pdf');
  });

  it('also understands the URL-encoded format', async () => {
    const to = `abc123+${user.key}@cloudmailin.net`;
    await request(app)
      .post('/api/v1/inbound/cloudmailin?key=test-inbound-secret')
      .type('form')
      .send({ 'envelope[to]': to, 'headers[subject]': 'Form format email', plain: 'hello' })
      .expect(200, { ok: true });
    expect(await Item.exists({ 'content.title': 'Form format email' })).toBeTruthy();
  });

  it('saves Gmail\'s forwarding confirmation with its link', async () => {
    await post(
      mail(`abc123+${user.key}@cloudmailin.net`, {
        headers: { subject: '(#123456789) Gmail Forwarding Confirmation - Receive Mail from me@gmail.com' },
        plain: 'To allow forwarding, click: https://mail-settings.google.com/mail/vf-abc123 . Code 123456789',
      }),
    ).expect(200);
    const item = await Item.findOne({ 'content.title': /Gmail forwarding confirmation/ });
    expect(item.input.url).toBe('https://mail-settings.google.com/mail/vf-abc123');
  });
});

describe('email helpers', () => {
  it('cleans Fwd:/Re: from subjects', () => {
    expect(cleanSubject('Fwd: Re: FW: Hackathon results')).toBe('Hackathon results');
    expect(cleanSubject('')).toBe('(no subject)');
  });
  it('turns an HTML email into text', () => {
    expect(htmlToText('<style>p{}</style><p>Hello&nbsp;<b>there</b></p><p>Apply by 20 Dec</p>')).toBe('Hello there\nApply by 20 Dec');
  });
});
