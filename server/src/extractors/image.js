// Screenshot / image: read the text with OCR (tesseract.js).
// The first run downloads the English language data (~10 MB).
let workerPromise = null;

async function getWorker() {
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(({ createWorker }) => createWorker('eng'));
  }
  return workerPromise;
}

export async function extractImageFile(filePath, originalName) {
  const worker = await getWorker();
  const { data } = await worker.recognize(filePath);
  const text = (data.text || '').trim();
  const title = text.split('\n').find((l) => l.trim().length > 3)?.trim().slice(0, 100) || originalName || 'Screenshot';
  return { title, text, author: '', thumbnailUrl: '', publishedAt: null, extra: { ocr: true } };
}
