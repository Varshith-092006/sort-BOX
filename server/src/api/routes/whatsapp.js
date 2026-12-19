// Save from WhatsApp: message the Sortbox WhatsApp number (a link, text, photo or PDF)
// and it is saved and sorted like anything else.
//
// Linking: Settings → "Save from WhatsApp" shows a 6-digit code; the user sends
// "LINK 123456" to the Sortbox number once, and that phone number is tied to the account.
//
// Meta calls:  GET  /api/v1/inbound/whatsapp  (one-time webhook check, WHATSAPP_VERIFY_TOKEN)
//              POST /api/v1/inbound/whatsapp  (messages; signed with WHATSAPP_APP_SECRET)
import crypto from 'node:crypto';
import express, { Router } from 'express';
import { User } from '../../models/User.js';
import { config } from '../../config.js';
import { ingest } from '../../services/items.js';
import { saveUpload } from '../../lib/files.js';
import { downloadMedia, sendText, validSignature, whatsappEnabled } from '../../lib/whatsapp.js';

const router = Router();
export const LINK_CODE_MINUTES = 30;
const ALLOWED_MEDIA = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

// Meta's one-time webhook verification.
router.get('/', (req, res) => {
  const ok =
    req.query['hub.mode'] === 'subscribe' &&
    config.whatsappVerifyToken &&
    String(req.query['hub.verify_token'] || '') === config.whatsappVerifyToken;
  if (!ok) return res.status(403).send('Forbidden');
  res.type('text/plain').send(String(req.query['hub.challenge'] || ''));
});

router.post('/', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  if (!whatsappEnabled()) return res.status(503).json({ error: 'WhatsApp is not set up' });
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!validSignature(raw, req.get('x-hub-signature-256'))) return res.status(401).json({ error: 'Bad signature' });
  let payload;
  try {
    payload = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Bad JSON' });
  }
  // Answer Meta at once (it retries slow webhooks); handle the messages after.
  res.sendStatus(200);
  const messages = (payload.entry || []).flatMap((e) => (e.changes || []).flatMap((c) => c.value?.messages || []));
  for (const m of messages) handleMessage(m).catch((err) => console.error('[whatsapp] message failed:', err.message));
});

/** Exported for tests. */
export async function handleMessage(m) {
  const from = String(m.from || '').replace(/\D/g, '');
  if (!from) return;
  const text = m.type === 'text' ? String(m.text?.body || '').trim() : '';

  // "LINK 123456" ties this number to the account that showed the code.
  const link = text.match(/^link\s+(\d{6})$/i);
  if (link) {
    const user = await User.findOne({
      'whatsapp.linkCode': link[1],
      'whatsapp.linkCodeAt': { $gte: new Date(Date.now() - LINK_CODE_MINUTES * 60e3) },
    });
    if (!user) return sendText(from, 'That code did not work. Open Sortbox → Settings → Save from WhatsApp for a new one.');
    // A number belongs to one account: unlink it from any other first.
    await User.updateMany({ 'whatsapp.phone': from, _id: { $ne: user._id } }, { $unset: { 'whatsapp.phone': 1, 'whatsapp.linkedAt': 1 } });
    user.whatsapp = { phone: from, linkedAt: new Date() };
    await user.save();
    return sendText(from, `Linked ✓ Send me any link, text, photo or PDF and I'll save and sort it in Sortbox, ${user.name?.split(' ')[0] || 'friend'}.`);
  }

  const user = await User.findOne({ 'whatsapp.phone': from });
  if (!user) {
    return sendText(from, `Hi! To save things here, open Sortbox → Settings → Save from WhatsApp and send me the LINK code shown there.\n${config.appUrl}/settings`);
  }

  try {
    let result;
    if (m.type === 'text') {
      if (!text) return;
      result = await ingest(user._id, { text, source: undefined });
    } else if (m.type === 'image' || m.type === 'document') {
      const media = m.image || m.document || {};
      const { buffer, mime } = await downloadMedia(media.id);
      if (!ALLOWED_MEDIA.includes(mime)) return sendText(from, 'I can save photos and PDFs. This file type is not supported yet.');
      const name = media.filename || (mime === 'application/pdf' ? 'WhatsApp document.pdf' : 'WhatsApp photo');
      const fileName = await saveUpload(buffer, { mime, originalName: name, userId: user._id });
      result = await ingest(user._id, {
        kind: mime === 'application/pdf' ? 'pdf' : 'image',
        fileName,
        fileStorage: 'db',
        fileMime: mime,
        title: media.filename ? media.filename.replace(/\.[a-z0-9]+$/i, '').slice(0, 100) : undefined,
        note: media.caption || '',
        source: 'whatsapp',
      });
    } else {
      return sendText(from, 'I can save links, text, photos and PDFs.');
    }
    if (result.duplicate) return sendText(from, `${result.message}.`);
    return sendText(from, 'Saved ✓ Sortbox is sorting it now.');
  } catch (err) {
    return sendText(from, `Couldn't save that: ${err.message}`.slice(0, 300));
  }
}

/** A fresh 6-digit linking code for Settings. */
export function newLinkCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export default router;
