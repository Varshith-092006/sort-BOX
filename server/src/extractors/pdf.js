// PDF: read the text of the first few pages with pdf-parse.
import fs from 'node:fs/promises';
// Import the inner file: the package's index.js tries to read a test PDF when imported as ESM.
import pdfParse from 'pdf-parse/lib/pdf-parse.js';

export async function extractPdfBuffer(buffer, fallbackTitle = 'PDF document') {
  const data = await pdfParse(buffer, { max: 5 });
  const text = (data.text || '').trim();
  const title = data.info?.Title?.trim() || text.split('\n').find((l) => l.trim().length > 3)?.trim().slice(0, 100) || fallbackTitle;
  return { title, text, author: data.info?.Author || '', thumbnailUrl: '', publishedAt: null, extra: { pages: data.numpages } };
}

export async function extractPdfFile(filePath, originalName) {
  return extractPdfBuffer(await fs.readFile(filePath), originalName);
}
