// Smaller collections: corrections, extract_cache, reminders_sent (Sections 7.4–7.6).
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const correctionSchema = new mongoose.Schema({
  userId: { type: ObjectId, required: true, index: true },
  itemId: { type: ObjectId, required: true },
  fromCategoryId: { type: ObjectId, default: null },
  toCategoryId: { type: ObjectId, required: true },
  itemSummary: String, // the item's title
  itemAbout: String, // the AI's one-line summary, if different
  // For finding the corrections most similar to a new item (src/ai/corrections.js)
  embedding: { type: [Number], default: undefined, select: false },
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

// One accuracy-test run (scripts/accuracy.js) for one model: numbers only, no item text.
// Shown on the Insights page as "Model comparison".
const evalRunSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    model: { type: String, required: true },
    mode: String,
    cases: Number,
    accuracy: Number, // filed in the right category, no help
    guessAccuracy: Number, // best guess right (including ones it asked about)
    needsReviewRate: Number,
    medianMs: Number,
    costPerItem: Number, // US dollars
  },
  { timestamps: true },
);
export const EvalRun = mongoose.model('EvalRun', evalRunSchema);
