// One-off: save a copy of every saved item's thumbnail on our side (GridFS), so
// pictures keep working after the original link expires (Instagram links do,
// after a few days). Items whose link has already expired are re-read to get a
// fresh picture link first.
//   npm run backfill:thumbs
import { connectDb, disconnectDb } from '../src/lib/db.js';
import { Item } from '../src/models/Item.js';
import { storeThumbnail } from '../src/lib/thumbnails.js';
import { extractInstagram } from '../src/extractors/instagram.js';
import { extractYoutube } from '../src/extractors/youtube.js';
import { extractWeb } from '../src/extractors/web.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freshThumbnail(item) {
  const url = item.input?.canonicalUrl;
  if (!url) return '';
  const extract = item.source === 'instagram' ? extractInstagram : item.source === 'youtube' ? extractYoutube : extractWeb;
  try {
    return (await extract(url)).thumbnailUrl || '';
  } catch {
    return '';
  }
}

await connectDb();
const items = await Item.find({
  'content.thumbnailUrl': { $regex: '^https?://' },
  $or: [{ 'content.thumbFile': { $exists: false } }, { 'content.thumbFile': null }],
});
console.log(`${items.length} item(s) to do`);

const report = { stored: 0, refreshed: 0, failed: 0 };
for (const item of items) {
  let ok = await storeThumbnail(item, item.content.thumbnailUrl);
  if (!ok) {
    const fresh = await freshThumbnail(item);
    if (fresh && (await storeThumbnail(item, fresh))) {
      item.set('content.thumbnailUrl', fresh);
      ok = true;
      report.refreshed++;
    }
    await sleep(1500); // be polite to the site we just re-read
  }
  if (ok) {
    await item.save();
    report.stored++;
  } else report.failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${item.source.padEnd(9)} ${(item.content.title || '').slice(0, 60)}`);
}
console.log(report);
await disconnectDb();
