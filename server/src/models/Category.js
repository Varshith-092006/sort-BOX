import mongoose from 'mongoose';

// Life areas. Sortbox is for everyone, so besides study and work there are home,
// health, money and fun. Old keys stay as they were, so no data needs moving.
export const AREAS = ['career', 'learning', 'home', 'health', 'money', 'fun', 'resources', 'research', 'other'];

const categorySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    area: { type: String, enum: AREAS, required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true },
    description: { type: String, default: '' }, // one line, helps the AI and the embedding
    embedding: { type: [Number], default: undefined, select: false },
    // Created by the AI and not confirmed by the user yet ("New" badge).
    // (Called isNewCategory because "isNew" is a reserved word in Mongoose.)
    isNewCategory: { type: Boolean, default: false },
    createdBy: { type: String, enum: ['starter', 'ai', 'user'], default: 'user' },
    itemCount: { type: Number, default: 0 },
    order: { type: Number, default: 0 },
    // Categories the user said are different ("Keep both"): never suggest merging them.
    keepApart: [{ type: mongoose.Schema.Types.ObjectId }],
    // Read-only public link (/s/<token>) to share this category with family or friends.
    shareToken: { type: String, default: undefined },
    sharedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

categorySchema.index({ userId: 1, slug: 1 }, { unique: true });
categorySchema.index({ shareToken: 1 }, { unique: true, sparse: true });

export const Category = mongoose.model('Category', categorySchema);
