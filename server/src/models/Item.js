import mongoose from 'mongoose';
import { SOURCES } from '../lib/detectSource.js';

export const TYPES = [
  'tutorial', 'article', 'job_opening', 'internship', 'hackathon', 'tool', 'repo',
  'course', 'news', 'idea', 'paper', 'recipe', 'entertainment', 'product', 'tip', 'other',
];
export const JOB_TYPES = ['job_opening', 'internship', 'hackathon'];
export const STATUSES = ['to_watch', 'done', 'applied', 'archived'];
export const PIPELINE = ['queued', 'extracting', 'classifying', 'ready', 'needs_review', 'failed'];

const { ObjectId } = mongoose.Schema.Types;

const itemSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    input: {
      kind: { type: String, enum: ['url', 'text', 'image', 'pdf', 'email'], required: true },
      url: String,
      canonicalUrl: String,
      text: String, // pasted text or email body
      fileName: String, // uploaded image/pdf, stored with a random name
      fileMime: String,
      fileStorage: { type: String, enum: ["disk", "db"], default: "disk" }, // db = MongoDB GridFS
      userNote: { type: String, default: '' },
    },
    source: { type: String, enum: SOURCES, default: 'web' },
    content: {
      title: String,
      author: String,
      thumbnailUrl: String, // the original picture link (may expire, e.g. Instagram)
      thumbFile: String, // our stored copy in MongoDB (GridFS), shown instead of the link
      textPreview: String, // first 500 chars, for the detail view
    },
    ai: {
      summary: String,
      type: { type: String, enum: [...TYPES, null] },
      tags: [String],
      confidence: Number,
      suggestedCategory: String,
      suggestedArea: String,
      reason: String, // "Why here?" line
      model: String,
      tokens: Number,
      alternatives: [{ type: ObjectId, ref: 'Category' }], // top suggestions for Needs review
    },
    categoryId: { type: ObjectId, ref: 'Category', default: null },
    categoryHint: { type: ObjectId, ref: 'Category', default: null }, // 0.72–0.85 case
    categoryHintName: String, // the new name the AI wanted ("Docker instead?")
    job: {
      company: String,
      role: String,
      location: String,
      deadline: Date,
    },
    // Something to attend at a set time: an interview, orientation session, online test, webinar...
    event: {
      title: String,
      at: Date, // date and time (India time when no zone is given)
      hasTime: Boolean, // false = only the day is known
    },
    status: { type: String, enum: STATUSES, default: 'to_watch' },
    pipeline: { type: String, enum: PIPELINE, default: 'queued' },
    pipelineError: String,
    embedding: { type: [Number], default: undefined, select: false },
    pinned: { type: Boolean, default: false },
    // When the user said the category is right, or picked it themselves. Used for the
    // live accuracy number and to trust this item more as an example for new ones.
    checkedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

itemSchema.index({ userId: 1, createdAt: -1, _id: -1 });
itemSchema.index({ userId: 1, categoryId: 1, createdAt: -1 });
itemSchema.index({ userId: 1, 'input.canonicalUrl': 1 });
itemSchema.index({ userId: 1, 'job.deadline': 1 });
itemSchema.index(
  { 'content.title': 'text', 'ai.summary': 'text', 'ai.tags': 'text', 'input.userNote': 'text', 'input.text': 'text' },
  { weights: { 'content.title': 5, 'ai.tags': 4, 'ai.summary': 3, 'input.userNote': 3, 'input.text': 1 }, name: 'item_text' },
);

export const Item = mongoose.model('Item', itemSchema);
