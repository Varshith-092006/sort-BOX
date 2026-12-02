// File uploads: only images and PDFs, max 10 MB, saved with random names (Section 13).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { uploadsDir } from '../extractors/index.js';
import { HttpError } from './middleware/errors.js';

const ALLOWED = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = uploadsDir();
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + ALLOWED[file.mimetype]),
});

export const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED[file.mimetype]) cb(null, true);
    else cb(new HttpError(400, 'Only images (PNG, JPG, WebP, GIF) and PDFs can be uploaded'));
  },
});

export function fileFields(file) {
  return {
    kind: file.mimetype === 'application/pdf' ? 'pdf' : 'image',
    fileName: file.filename,
    fileMime: file.mimetype,
    title: path.parse(file.originalname || '').name.slice(0, 100) || undefined,
    source: 'note',
  };
}
