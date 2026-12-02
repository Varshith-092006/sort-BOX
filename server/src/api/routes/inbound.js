// Forwarded emails (Section 5.3, "Email"). An inbound-email service (e.g. Mailgun Routes)
// posts each email here. Each user has a private address like u-8f3k2@in.sortbox.app.
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { config } from '../../config.js';
import { User } from '../../models/User.js';
import { ingest } from '../../services/items.js';
import { extractFirstUrl } from '../../lib/normalizeUrl.js';
import { HttpError } from '../middleware/errors.js';

const router = Router();
const form = multer({ limits: { fileSize: 1024 * 1024 } }).none();

// Mailgun signs every webhook: HMAC-SHA256(timestamp + token) with your signing key.
function verifyMailgun(body) {
  const { timestamp, token, signature } = body;
  if (!timestamp || !token || !signature) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 15 * 60) return false;
  const expected = crypto.createHmac('sha256', config.mailgunSigningKey).update(timestamp + token).digest('hex');
  return expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

router.post('/email', form, async (req, res) => {
  const body = req.body || {};
  if (config.mailgunSigningKey) {
    if (!verifyMailgun(body)) throw new HttpError(401, 'Bad signature');
  } else if (config.isProd) {
    throw new HttpError(503, 'Inbound email is not configured');
  }

  const recipient = String(body.recipient || body.to || '').toLowerCase();
  const key = recipient.split('@')[0].trim();
  const user = key ? await User.findOne({ inboundEmailKey: key }) : null;
  // Always answer 200 for unknown addresses so the provider does not keep retrying.
  if (!user) return res.json({ ok: true, ignored: true });

  const subject = String(body.subject || '(no subject)').slice(0, 300);
  const text = String(body['stripped-text'] || body['body-plain'] || body.text || '').slice(0, 20000);
  const link = extractFirstUrl(text);
  await ingest(user._id, {
    kind: 'email',
    source: 'email',
    title: subject,
    text: `${subject}\n\n${text}`,
    url: link || undefined,
    note: '',
  });
  res.json({ ok: true });
});

export default router;
