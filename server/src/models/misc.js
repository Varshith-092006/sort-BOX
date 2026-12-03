// Smaller collections: corrections, extract_cache, reminders_sent (Sections 7.4–7.6).
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const correctionSchema = new mongoose.Schema({
  userId: { type: ObjectId, required: true, index: true },
  itemId: { type: ObjectId, required: true },
  fromCategoryId: { type: ObjectId, default: null },
  toCategoryId: { type: ObjectId, required: true },
  itemSummary: String,
  createdAt: { type: Date, default: Date.now },
});
export const Correction = mongoose.model('Correction', correctionSchema);

const extractCacheSchema = new mongoose.Schema(
  {
    canonicalUrl: { type: String, required: true, unique: true },
    title: String,
    text: String,
    author: String,
    thumbnailUrl: String,
    fetchedAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 }, // TTL 7 days
  },
  { collection: 'extract_cache' },
);
export const ExtractCache = mongoose.model('ExtractCache', extractCacheSchema);

const reminderSentSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, required: true },
    itemId: { type: ObjectId, required: true },
    kind: { type: String, enum: ["deadline", "event"], default: "deadline" },
    daysBefore: { type: Number, required: true },
    sentAt: { type: Date, default: Date.now },
  },
  { collection: 'reminders_sent' },
);
// One reminder per item, per kind (deadline or event), per "days before".
reminderSentSchema.index({ itemId: 1, kind: 1, daysBefore: 1 }, { unique: true });
export const ReminderSent = mongoose.model('ReminderSent', reminderSentSchema);
