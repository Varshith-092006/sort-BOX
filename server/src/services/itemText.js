// The full text Sortbox read for an item (page text, caption, transcript, screenshot
// text). Items saved before the full text was kept get their link read again, once.
import { Item } from '../models/Item.js';
import { extractContent } from '../extractors/index.js';

/** @param item an Item loaded with .select('+content.text') */
export async function fullText(item) {
  let text = item.content?.text || item.input?.text || '';
  if (text.length < 200 && item.input?.kind === 'url') {
    try {
      const fresh = await extractContent(item);
      if (fresh?.text && fresh.text.length > text.length) {
        text = fresh.text;
        await Item.updateOne({ _id: item._id }, { $set: { 'content.text': fresh.text.slice(0, 12000) } }, { timestamps: false });
      }
    } catch {
      // Keep what we have.
    }
  }
  return text || item.content?.textPreview || '';
}
