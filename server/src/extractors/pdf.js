// PDF: read the text of the first few pages with unpdf (a maintained build of Mozilla's pdf.js).
import fs from 'node:fs/promises';
import { getDocumentProxy, getMeta } from 'unpdf';

const MAX_PAGES = 5;

export async function extractPdfBuffer(buffer, fallbackTitle = 'PDF document') {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const pages = [];
  for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    pages.push(content.items.map((i) => (i.str || '') + (i.hasEOL ? '\n' : ' ')).join(''));
  }
  const text = pages.join('\n\n').replace(/[ \t]+\n/g, '\n').trim();
  const { info } = await getMeta(pdf).catch(() => ({ info: {} }));
  const title =
    (info?.Title || '').trim() ||
    text.split('\n').find((l) => l.trim().length > 3)?.trim().slice(0, 100) ||
    fallbackTitle;
  return { title, text, author: info?.Author || '', thumbnailUrl: '', publishedAt: null, extra: { pages: pdf.numPages } };
}

export async function extractPdfFile(filePath, originalName) {
  return extractPdfBuffer(await fs.readFile(filePath), originalName);
}
