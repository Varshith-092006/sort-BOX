// Screenshot / image: read the text with OCR (tesseract.js).
// The first run downloads the English language data (~10 MB) into .data/tesseract.
import path from 'node:path';
import { config } from '../config.js';

let workerPromise = null;

async function getWorker() {
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(({ createWorker }) =>
      createWorker('eng', 1, { cachePath: path.join(config.dataDir, 'tesseract') }),
    );
  }
  return workerPromise;
}

// `image` is a Buffer (or a file path) of the uploaded screenshot.
export async function extractImageFile(image, originalName) {
  const worker = await getWorker();
  const { data } = await worker.recognize(image);
  const text = (data.text || '').trim();
  const title = text.split('\n').find((l) => l.trim().length > 3)?.trim().slice(0, 100) || originalName || 'Screenshot';
  return { title, text, author: '', thumbnailUrl: '', publishedAt: null, extra: { ocr: true } };
}

// Keeps OCR lines that look like words, not noise from photos ("el LAK", "| ft | vl"):
// at least two real words of 3+ letters, or one of 5+, and mostly letters.
export function cleanOcrText(text) {
  return String(text || '')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => {
      const words = l
        .split(' ')
        .map((w) => w.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, ''))
        .filter((w) => /^[A-Za-z][A-Za-z'’-]*$/.test(w));
      const long = words.filter((w) => w.length >= 3);
      const letters = (l.match(/[A-Za-z]/g) || []).length;
      return (long.length >= 2 || long.some((w) => w.length >= 5)) && letters / l.replace(/ /g, '').length >= 0.6;
    })
    .join('\n')
    .trim();
}

/**
 * Reads the text written on a picture (e.g. a reel's cover, which often says what the
 * reel is about when the caption only says "Comment LINK"). Returns '' on any problem.
 */
export async function readTextOnImage(url, { maxBytes = 4 * 1024 * 1024 } = {}) {
  try {
    const { safeFetch } = await import('../lib/safeFetch.js');
    const res = await safeFetch(url, { headers: { accept: 'image/*' } });
    const type = (res.contentType || '').toLowerCase();
    if (!res.ok || !type.startsWith('image/') || type.includes('svg') || !res.buffer.length || res.buffer.length > maxBytes) return '';
    const worker = await getWorker();
    const { data } = await worker.recognize(res.buffer);
    return cleanOcrText(data.text).slice(0, 1500);
  } catch (err) {
    console.warn('[ocr] cover text:', err.message);
    return '';
  }
}
