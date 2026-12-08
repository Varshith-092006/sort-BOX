// Thumbnails are downloaded once and stored in MongoDB (GridFS), because links from
// sites like Instagram expire after a few days (they then answer 403 Forbidden).
import { safeFetch } from './safeFetch.js';
import { deleteStoredFile, saveUpload } from './files.js';

const MAX_BYTES = 3 * 1024 * 1024;

/**
 * Downloads `url` and stores it as the item's thumbnail (item.content.thumbFile).
 * Replaces an older stored thumbnail. Returns true on success; never throws.
 */
export async function storeThumbnail(item, url) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  try {
    const res = await safeFetch(url, { headers: { accept: 'image/avif,image/webp,image/*,*/*;q=0.8' } });
    const type = (res.contentType || '').split(';')[0].trim().toLowerCase();
    if (!res.ok || !type.startsWith('image/') || type.includes('svg') || !res.buffer.length || res.buffer.length > MAX_BYTES) {
      return false;
    }
    const old = item.content?.thumbFile;
    const id = await saveUpload(res.buffer, { mime: type, originalName: 'thumbnail', userId: item.userId });
    item.set('content.thumbFile', id);
    if (old && old !== id) await deleteStoredFile(old);
    return true;
  } catch (err) {
    console.warn('[thumbnail] could not store', url.slice(0, 80), err.message);
    return false;
  }
}
