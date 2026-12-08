// Uploaded screenshots and PDFs are stored in MongoDB (GridFS), not on the server's disk.
// Free hosts like Render wipe their disk on every restart, which made images disappear.
// Older items saved on disk still work: we fall back to .data/uploads for those.
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from '../config.js';

const BUCKET = 'uploads';
export const uploadsDir = () => path.join(config.dataDir, 'uploads');

function bucket() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET });
}

function toObjectId(id) {
  return mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null;
}

/** Saves a file and returns its id (stored on the item as input.fileName). */
export function saveUpload(buffer, { mime, originalName, userId }) {
  return new Promise((resolve, reject) => {
    const stream = bucket().openUploadStream(originalName || 'upload', {
      contentType: mime,
      metadata: { userId: String(userId), mime },
    });
    stream.on('error', reject);
    stream.on('finish', () => resolve(String(stream.id)));
    stream.end(buffer);
  });
}

const onDisk = (item) => item.input?.fileStorage !== 'db';

/** Reads the whole file into memory (used by OCR and the PDF reader). */
export async function readUpload(item) {
  if (onDisk(item)) return fs.promises.readFile(path.join(uploadsDir(), path.basename(item.input.fileName)));
  const chunks = [];
  for await (const chunk of bucket().openDownloadStream(toObjectId(item.input.fileName))) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** Sends the file to the browser. Returns false if it no longer exists. */
export async function sendUpload(item, res) {
  if (onDisk(item)) {
    const file = path.join(uploadsDir(), path.basename(item.input.fileName));
    if (!fs.existsSync(file)) return false;
    res.sendFile(file);
    return true;
  }
  return sendStoredFile(item.input.fileName, res);
}

/** Sends a file stored in MongoDB by its id. Returns false if it does not exist. */
export async function sendStoredFile(fileId, res) {
  const id = toObjectId(fileId);
  const found = id && (await bucket().find({ _id: id }).limit(1).toArray())[0];
  if (!found) return false;
  const type = found.contentType || found.metadata?.mime;
  if (type) res.set('content-type', type);
  res.set('content-length', String(found.length));
  await new Promise((resolve, reject) => {
    bucket().openDownloadStream(id).on('error', reject).on('end', resolve).pipe(res);
  });
  return true;
}

/** Deletes a file stored in MongoDB (ignores one already gone). */
export async function deleteStoredFile(fileId) {
  const id = toObjectId(fileId);
  if (!id) return;
  try {
    await bucket().delete(id);
  } catch {
    /* already gone */
  }
}

/** Deletes the stored files of these items: uploads and saved thumbnails. */
export async function deleteUploads(items) {
  await Promise.all(
    items.map(async (i) => {
      if (i.content?.thumbFile) await deleteStoredFile(i.content.thumbFile);
      if (!i.input?.fileName) return;
      try {
        if (onDisk(i)) await fs.promises.rm(path.join(uploadsDir(), path.basename(i.input.fileName)), { force: true });
        else await deleteStoredFile(i.input.fileName);
      } catch {
        /* already gone */
      }
    }),
  );
}
