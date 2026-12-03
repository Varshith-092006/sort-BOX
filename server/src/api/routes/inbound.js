// Forwarded emails (Section 5.3, "Email").
//
// An inbound-email service receives the email and posts it here:
//   - CloudMailin (free, no domain needed): every user gets an address like
//     abc123+u-8f3k2@cloudmailin.net  ->  POST /api/v1/inbound/cloudmailin
//   - Mailgun Routes (needs your own domain): u-8f3k2@in.yourdomain.com  ->  POST /api/v1/inbound/email
//
// The "u-8f3k2" part is the user's private inbound key (users.inboundEmailKey).
import crypto from 'node:crypto';
import express, { Router } from 'express';
import multer from 'multer';
import { config } from '../../config.js';
import { User } from '../../models/User.js';
import { ingest } from '../../services/items.js';
import { HttpError } from '../middleware/errors.js';

const router = Router();
const form = multer({ limits: { fileSize: 1024 * 1024 } }).none();
// CloudMailin's free plan allows messages up to 512 KB (attachments are base64, so allow some room).
const cloudmailinJson = express.json({ limit: '2mb' });

const KEY_RE = /^u-[a-f0-9]{8}$/i;

// ---------- helpers ----------

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Finds the user an email is for: the "+u-xxxx" tag, a plain "u-xxxx@" address, or the sender's own address. */
export async function findRecipientUser(addresses, fromAddress) {
  for (const raw of addresses) {
    const local = String(raw || '').toLowerCase().trim().replace(/^.*</, '').split('@')[0];
    const key = local.includes('+') ? local.split('+').pop() : local;
    if (KEY_RE.test(key)) {
      const user = await User.findOne({ inboundEmailKey: key });
      if (user) return user;
    }
  }
  // Sent to the shared address without a tag: accept it from the user's own login email.
  const from = String(fromAddress || '').toLowerCase().match(/[^\s<>"]+@[^\s<>"]+/)?.[0];
  return from ? User.findOne({ email: from }) : null;
}

/** Plain text from an HTML email body (used when the email has no text version). */
export function htmlToText(html) {
  return String(html || '')
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** "Fwd: Re: Your application" -> "Your application" */
export function cleanSubject(subject) {
  return String(subject || '').replace(/^\s*((fwd?|fw|re)\s*:\s*)+/i, '').trim() || '(no subject)';
}

/** Saves one email as an item for the user. */
async function saveEmail(user, { subject, from, text, attachments = [] }) {
  const title = cleanSubject(subject).slice(0, 300);
  let body = String(text || '').slice(0, 20000);
  const names = attachments.map((a) => a.file_name || a.filename).filter(Boolean);
  if (names.length) body += `\n\nAttachments: ${names.join(', ')}`;

  // Gmail sends a confirmation email when you set up automatic forwarding.
  // Save it with the confirmation link, so "Open original" finishes the setup.
  if (/gmail forwarding confirmation/i.test(subject || '')) {
    const link = (body.match(/https:\/\/mail(-settings)?\.google\.com\/\S+/i) || [])[0];
    return ingest(user._id, {
      kind: 'email',
      source: 'email',
      title: 'Gmail forwarding confirmation: open the link to finish setup',
      text: `${title}\n\n${body}`,
      url: link ? link.replace(/[.,)>\]]+$/, '') : undefined,
      note: 'Open the original link (or use the code in the email) to turn on Gmail auto-forwarding.',
    });
  }

  // Don't use links from emails as the item's link: they are mostly tracking/unsubscribe links,
  // and two emails sharing one would be treated as duplicates. The AI still reads them in the text.
  return ingest(user._id, {
    kind: 'email',
    source: 'email',
    title,
    text: `From: ${from || 'unknown'}\nSubject: ${title}\n\n${body}`,
    note: '',
  });
}

// ---------- CloudMailin (free) ----------
// In CloudMailin, set the target to:
//   https://YOUR-SITE/api/v1/inbound/cloudmailin?key=YOUR_INBOUND_EMAIL_SECRET
// with the "JSON (Normalized)" format.
// Accept every CloudMailin POST format: JSON, multipart (form fields like envelope[to],
// headers[subject], attachments as files) and URL-encoded.
const cloudmailinForm = express.urlencoded({ extended: true, limit: '2mb' });
const cloudmailinMultipart = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, fieldSize: 2 * 1024 * 1024, files: 20 } }).any();

/** Header lookup that ignores case and "-" vs "_" (formats differ: Subject, subject, Return-Path, return_path). */
function header(headers, name) {
  const want = name.toLowerCase().replace(/-/g, '_');
  for (const [k, v] of Object.entries(headers || {})) {
    if (k.toLowerCase().replace(/-/g, '_') === want) return Array.isArray(v) ? v[0] : v;
  }
  return undefined;
}

router.post('/cloudmailin', cloudmailinJson, cloudmailinForm, cloudmailinMultipart, async (req, res) => {
  if (!config.inboundEmailSecret) throw new HttpError(503, 'Inbound email is not configured');
  const basicPassword = (() => {
    const auth = req.get('authorization') || '';
    if (!auth.startsWith('Basic ')) return null;
    return Buffer.from(auth.slice(6), 'base64').toString().split(':').slice(1).join(':');
  })();
  const given = req.query.key || basicPassword || '';
  if (!safeEqual(given, config.inboundEmailSecret)) throw new HttpError(401, 'Bad key');

  const mail = req.body || {};
  const headers = mail.headers || {};
  const envelope = mail.envelope || {};
  const recipients = [envelope.to, ...[].concat(envelope.recipients || []), header(headers, 'to')].filter(Boolean);
  const from = envelope.from || header(headers, 'from');
  const user = await findRecipientUser(recipients, from);
  // Answer 200 for unknown addresses so the service does not keep retrying,
  // but log it so a wrong format or address is easy to spot in the server logs.
  if (!user) {
    console.warn('[inbound] email not matched to a user', {
      contentType: req.get('content-type'),
      recipients,
      bodyKeys: Object.keys(mail).slice(0, 10),
    });
    return res.json({ ok: true, ignored: true });
  }

  // Attachments come as JSON objects or (multipart) as uploaded files.
  const attachments = [].concat(mail.attachments || []).concat((req.files || []).map((f) => ({ file_name: f.originalname })));

  try {
    await saveEmail(user, {
      subject: header(headers, 'subject'),
      from: header(headers, 'from') || envelope.from,
      text: mail.plain || htmlToText(mail.html),
      attachments: attachments.filter((a) => a && typeof a === 'object'),
    });
  } catch (err) {
    if (err.status === 429) return res.json({ ok: true, ignored: 'daily limit reached' });
    throw err;
  }
  res.json({ ok: true });
});

// ---------- Mailgun (needs your own domain) ----------

// Mailgun signs every webhook: HMAC-SHA256(timestamp + token) with your signing key.
function verifyMailgun(body) {
  const { timestamp, token, signature } = body;
  if (!timestamp || !token || !signature) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 15 * 60) return false;
  const expected = crypto.createHmac('sha256', config.mailgunSigningKey).update(timestamp + token).digest('hex');
  return safeEqual(expected, signature);
}

router.post('/email', express.urlencoded({ extended: false, limit: '2mb' }), form, async (req, res) => {
  const body = req.body || {};
  if (config.mailgunSigningKey) {
    if (!verifyMailgun(body)) throw new HttpError(401, 'Bad signature');
  } else if (config.isProd) {
    throw new HttpError(503, 'Inbound email is not configured');
  }

  const user = await findRecipientUser([body.recipient, body.to], body.sender || body.from);
  if (!user) return res.json({ ok: true, ignored: true });

  await saveEmail(user, {
    subject: body.subject,
    from: body.from || body.sender,
    text: body['stripped-text'] || body['body-plain'] || body.text || htmlToText(body['body-html']),
  });
  res.json({ ok: true });
});

export default router;
