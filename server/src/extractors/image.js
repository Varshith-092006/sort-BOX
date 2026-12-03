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
