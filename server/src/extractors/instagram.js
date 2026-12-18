// Instagram is the hardest source: it blocks most automatic access.
// We try the Open Graph tags (they often contain the caption). If that fails,
// the classifier still gets the user's note. Empty items end up in Needs review.
import { safeFetch } from '../lib/safeFetch.js';
import { parseHtml } from './web.js';
import { readTextOnImage } from './image.js';

// Captions like "Comment LINK and I'll DM you" or "Follow for more" say nothing about
// the topic. Then the words on the reel's cover usually do.
export function captionIsThin(caption) {
  const words = String(caption || '')
    .replace(/#[\w]+|@[\w.]+|https?:\/\/\S+/g, ' ')
    .split(/\s+/)
    .filter((w) => /[a-z]{2}/i.test(w));
  const bait = /\b(comment|dm|link in (my )?bio|follow (me |us )?for|save (this|it)|share (this|it))\b/i.test(caption || '');
  return words.length < 25 || (bait && words.length < 60);
}

export async function extractInstagram(url) {
  const out = { title: '', text: '', author: '', thumbnailUrl: '', publishedAt: null, extra: {} };
  try {
    // Instagram serves meta tags to link-preview bots more often than to browsers.
    const res = await safeFetch(url, { headers: { 'user-agent': 'facebookexternalhit/1.1' } });
    if (res.ok && res.contentType.includes('html')) {
      const page = parseHtml(res.text(), res.url);
      // og:description looks like: `123 likes, 4 comments - devops.daily on May 1, 2026: "caption..."`
      const desc = page.text.split('\n\n')[0] || '';
      const m = desc.match(/-\s*([\w.]+)\s+on\s+[^:]+:\s*"?([\s\S]*?)"?\s*$/);
      out.author = m?.[1] ? '@' + m[1] : '';
      const caption = (m?.[2] || desc).trim();
      out.text = caption;
      out.title = firstLine(caption) || page.title.replace(/ on Instagram.*$/i, '') || 'Instagram post';
      out.thumbnailUrl = page.thumbnailUrl;
      if (out.thumbnailUrl && captionIsThin(caption)) {
        const onCover = await readTextOnImage(out.thumbnailUrl);
        if (onCover) {
          out.text = [caption, `Text on the cover image: ${onCover}`].filter(Boolean).join('\n\n');
          out.extra.coverText = true;
        }
      }
    }
  } catch (err) {
    out.extra.error = err.message;
  }
  if (!out.title) out.title = url.includes('/reel/') ? 'Instagram reel' : 'Instagram post';
  return out;
}

function firstLine(text) {
  const line = String(text || '').split('\n').find((l) => l.trim()) || '';
  return line.length > 90 ? line.slice(0, 87) + '...' : line;
}
