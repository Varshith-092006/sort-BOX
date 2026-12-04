// Email through Brevo's web API (used where SMTP is blocked, like Render's free plan).
import { afterAll, describe, expect, it, vi } from 'vitest';

process.env.BREVO_API_KEY = 'test-brevo-key';
process.env.MAIL_FROM = 'Sortbox <me@example.com>';
const { mailMode, parseAddress, sendMail } = await import('../src/lib/mail.js');

const realFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

describe('mail', () => {
  it('uses Brevo when BREVO_API_KEY is set', () => {
    expect(mailMode()).toBe('brevo');
  });

  it('reads "Name <email>" addresses', () => {
    expect(parseAddress('Sortbox <me@example.com>')).toEqual({ name: 'Sortbox', email: 'me@example.com' });
    expect(parseAddress('me@example.com')).toEqual({ email: 'me@example.com' });
  });

  it('sends the right request to Brevo', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{"messageId":"1"}', { status: 201 }));
    await sendMail({ to: 'you@example.com', subject: 'Hi', text: 'Body' });
    const [url, init] = globalThis.fetch.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('test-brevo-key');
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'Sortbox', email: 'me@example.com' },
      to: [{ email: 'you@example.com' }],
      subject: 'Hi',
      textContent: 'Body',
    });
  });

  it('throws when Brevo refuses, so the reminder is retried later', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{"message":"sender not verified"}', { status: 400 }));
    await expect(sendMail({ to: 'you@example.com', subject: 'Hi', text: 'Body' })).rejects.toThrow('Brevo 400');
  });
});
