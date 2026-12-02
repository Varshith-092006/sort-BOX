// Picks the right extractor for an item. Every extractor returns the same shape:
// { title, text, author, thumbnailUrl, publishedAt, extra }
import path from 'node:path';
import { config } from '../config.js';
import { ExtractCache } from '../models/misc.js';
import { extractWeb } from './web.js';
import { extractYoutube } from './youtube.js';
import { extractInstagram } from './instagram.js';
import { extractGithub } from './github.js';
import { extractPdfFile } from './pdf.js';
import { extractImageFile } from './image.js';

export const uploadsDir = () => path.join(config.dataDir, 'uploads');

function fromText(text, title) {
  const firstLine = String(text || '').split('\n').find((l) => l.trim()) || '';
  return {
    title: title || (firstLine.length > 90 ? firstLine.slice(0, 87) + '...' : firstLine) || 'Note',
    text: text || '',
    author: '',
    thumbnailUrl: '',
    publishedAt: null,
    extra: {},
  };
}

async function extractUrl(source, url) {
  // Shared 7-day cache for public pages: if 50 students save the same video, fetch it once.
  const cached = await ExtractCache.findOne({ canonicalUrl: url }).lean();
  if (cached) return { ...cached, extra: { cached: true } };

  let result;
  if (source === 'youtube') result = await extractYoutube(url);
  else if (source === 'instagram') result = await extractInstagram(url);
  else if (source === 'github') result = await extractGithub(url);
  else result = await extractWeb(url);

  if (result.text || result.title) {
    await ExtractCache.updateOne(
      { canonicalUrl: url },
      {
        $set: {
          title: result.title,
          text: result.text.slice(0, 20000),
          author: result.author,
          thumbnailUrl: result.thumbnailUrl,
          fetchedAt: new Date(),
        },
      },
      { upsert: true },
    ).catch(() => {});
  }
  return result;
}

export async function extractContent(item) {
  const { input, source } = item;
  switch (input.kind) {
    case 'url': {
      // LinkedIn usually needs login; the pasted text/note is the main input there.
      let page = { title: '', text: '', author: '', thumbnailUrl: '', extra: {} };
      try {
        page = await extractUrl(source, input.canonicalUrl);
      } catch (err) {
        // If the user gave us text, we can still classify; otherwise let the queue retry.
        if (!input.text && !input.userNote) throw err;
        page.extra = { error: err.message };
      }
      if (input.text) page.text = [input.text, page.text].filter(Boolean).join('\n\n');
      return page;
    }
    case 'image':
      return extractImageFile(path.join(uploadsDir(), input.fileName), item.content?.title);
    case 'pdf':
      return extractPdfFile(path.join(uploadsDir(), input.fileName), item.content?.title);
    case 'email':
      return fromText(input.text, item.content?.title);
    default:
      return fromText(input.text);
  }
}
