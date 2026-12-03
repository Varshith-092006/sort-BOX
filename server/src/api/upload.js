// File uploads: only images and PDFs, max 10 MB (Section 13).
// The file is kept in memory just long enough to save it into MongoDB (see lib/files.js).
import path from 'node:path';
import multer from 'multer';
import { saveUpload } from '../lib/files.js';
import { HttpError } from './middleware/errors.js';

const ALLOWED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'];

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED.includes(file.mimetype)) cb(null, true);
    else cb(new HttpError(400, 'Only images (PNG, JPG, WebP, GIF) and PDFs can be uploaded'));
  },
});

/** Saves the uploaded file and returns the item fields that point to it. */
export async function storeUpload(file, userId) {
  const fileName = await saveUpload(file.buffer, { mime: file.mimetype, originalName: file.originalname, userId });
  return {
    kind: file.mimetype === 'application/pdf' ? 'pdf' : 'image',
    fileName,
    fileStorage: 'db',
    fileMime: file.mimetype,
    title: path.parse(file.originalname || '').name.slice(0, 100) || undefined,
    source: 'note',
  };
}
