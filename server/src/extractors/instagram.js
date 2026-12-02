// Instagram is the hardest source: it blocks most automatic access.
// We try the Open Graph tags (they often contain the caption). If that fails,
// the classifier still gets the user's note. Empty items end up in Needs review.
import { safeFetch } from '../lib/safeFetch.js';
import { parseHtml } from './web.js';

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
