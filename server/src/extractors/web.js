// Substack, blogs and any website: fetch the HTML and pull out the main text
// with @mozilla/readability + jsdom (removes menus, ads and footers).
import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { safeFetch } from '../lib/safeFetch.js';
import { extractPdfBuffer } from './pdf.js';

function meta(doc, ...names) {
  for (const n of names) {
    const el = doc.querySelector(`meta[property="${n}"], meta[name="${n}"]`);
    const v = el?.getAttribute('content')?.trim();
    if (v) return v;
  }
  return '';
}

export function parseHtml(html, url) {
  const virtualConsole = new VirtualConsole(); // silence CSS parse warnings
  const dom = new JSDOM(html, { url, virtualConsole });
  const doc = dom.window.document;

  const og = {
    title: meta(doc, 'og:title', 'twitter:title') || doc.title || '',
    description: meta(doc, 'og:description', 'description', 'twitter:description'),
    image: meta(doc, 'og:image', 'twitter:image'),
    author: meta(doc, 'author', 'article:author', 'og:site_name'),
    published: meta(doc, 'article:published_time'),
    generator: meta(doc, 'generator'),
  };

  let article = null;
  try {
    article = new Readability(doc).parse();
  } catch {
    /* some pages cannot be parsed */
  }
  const body = (article?.textContent || '').replace(/\s+\n/g, '\n').trim();
  const text = [og.description, body].filter(Boolean).join('\n\n');

  return {
    title: (article?.title || og.title || '').trim(),
    text,
    author: article?.byline || og.author || '',
    thumbnailUrl: og.image ? new URL(og.image, url).toString() : '',
    publishedAt: og.published || null,
    extra: { siteName: article?.siteName || '', isSubstack: /substack/i.test(og.generator) || /substackcdn/.test(html.slice(0, 20000)) },
  };
}

export async function extractWeb(url) {
  const res = await safeFetch(url);
  if (!res.ok) throw new Error(`Page returned ${res.status}`);
  if (res.contentType.includes('application/pdf')) return extractPdfBuffer(res.buffer);
  if (!res.contentType.includes('html') && !res.contentType.includes('xml')) {
    return { title: url, text: '', author: '', thumbnailUrl: '', publishedAt: null, extra: {} };
  }
  const result = parseHtml(res.text(), res.url);
  if (result.text.length < 200) result.extra.thin = true; // JS-heavy page; Playwright fallback would go here
  return result;
}
