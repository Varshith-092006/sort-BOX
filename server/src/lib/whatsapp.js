// WhatsApp Cloud API (Meta): send a reply and download a photo or PDF someone sent.
// Turned on by setting WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_VERIFY_TOKEN and
// WHATSAPP_APP_SECRET on the server (see README → Save from WhatsApp).
import crypto from 'node:crypto';
import { config } from '../config.js';

const GRAPH = 'https://graph.facebook.com/v21.0';

export const whatsappEnabled = () => !!(config.whatsappToken && config.whatsappPhoneId && config.whatsappAppSecret);

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function validSignature(rawBody, header) {
  if (!config.whatsappAppSecret || !header?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', config.whatsappAppSecret).update(rawBody).digest('hex');
  const given = header.slice(7);
  return given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

const auth = () => ({ authorization: `Bearer ${config.whatsappToken}` });

/** Sends a plain text reply. Errors are logged, never thrown (a reply is a nicety). */
export async function sendText(to, body) {
  if (!whatsappEnabled()) return;
  try {
    const res = await fetch(`${GRAPH}/${config.whatsappPhoneId}/messages`, {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000), preview_url: false } }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) console.warn('[whatsapp] reply failed:', res.status, (await res.text()).slice(0, 200));
  } catch (err) {
    console.warn('[whatsapp] reply failed:', err.message);
  }
}

const MAX_BYTES = 10 * 1024 * 1024;

/** Downloads a media file (photo or document) that was sent to the bot. */
export async function downloadMedia(mediaId) {
  const meta = await fetch(`${GRAPH}/${encodeURIComponent(mediaId)}`, { headers: auth(), signal: AbortSignal.timeout(10000) });
  if (!meta.ok) throw new Error(`media lookup ${meta.status}`);
  const { url, mime_type: mime, file_size: size } = await meta.json();
  if (size && size > MAX_BYTES) throw new Error('File is bigger than 10 MB');
  // The download URL is always on Meta's own servers; refuse anything else.
  if (!/^https:\/\/([a-z0-9-]+\.)*(fbsbx|facebook|whatsapp)\.(com|net)\//i.test(url || '')) throw new Error('Unexpected media URL');
  const file = await fetch(url, { headers: auth(), signal: AbortSignal.timeout(20000) });
  if (!file.ok) throw new Error(`media download ${file.status}`);
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length > MAX_BYTES) throw new Error('File is bigger than 10 MB');
  return { buffer, mime: (mime || '').split(';')[0].trim() };
}
