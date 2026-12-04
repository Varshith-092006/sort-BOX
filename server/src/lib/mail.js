// Sends email.
//
// - BREVO_API_KEY set: sends through Brevo's web API (HTTPS). Use this on Render's free plan,
//   which blocks outgoing SMTP (ports 25, 465, 587). Brevo's free plan: 300 emails/day.
// - Else SMTP_URL set: sends with Nodemailer over SMTP (works on your computer / paid hosts).
// - Neither: the email is printed to the console (handy while developing).
import nodemailer from 'nodemailer';
import { config } from '../config.js';

let transport = null;

/** Which way email is sent: 'brevo', 'smtp' or null (not configured). */
export function mailMode() {
  if (config.brevoApiKey) return 'brevo';
  if (config.smtpUrl) return 'smtp';
  return null;
}

/** True when real email can be sent. */
export function mailConfigured() {
  return !!mailMode();
}

/** "Sortbox <me@gmail.com>" -> { name: 'Sortbox', email: 'me@gmail.com' } */
export function parseAddress(value) {
  const m = String(value || '').match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || undefined, email: m[2].trim() };
  return { email: String(value || '').trim() };
}

async function sendWithBrevo({ to, subject, text, html }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    signal: AbortSignal.timeout(20_000),
    headers: { 'api-key': config.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: parseAddress(config.mailFrom),
      to: [{ email: to }],
      subject,
      textContent: text,
      ...(html ? { htmlContent: html } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export async function sendMail({ to, subject, text, html }) {
  const mode = mailMode();
  if (mode === 'brevo') return sendWithBrevo({ to, subject, text, html });
  if (mode === 'smtp') {
    // Fail fast (instead of hanging for minutes) if the host blocks SMTP.
    transport ??= nodemailer.createTransport(config.smtpUrl, {
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
    await transport.sendMail({ from: config.mailFrom, to, subject, text, html });
    return;
  }
  console.log(`\n[mail] (no BREVO_API_KEY or SMTP_URL set, printing instead)\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
}
