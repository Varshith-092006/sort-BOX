import crypto from 'node:crypto';
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '' },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, default: null }, // null for Google-only accounts
    googleId: { type: String, default: null, index: { sparse: true } },
    branch: { type: String, enum: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'OTHER', null], default: null },
    // "Who are you?": school, inter, degree, engineering, professional, trades,
    // homemaker, business, farmer, other. track = branch / group / course.
    profile: { type: String, default: null },
    track: { type: String, default: null },
    packs: { type: [String], default: [] },
    onboarded: { type: Boolean, default: false },
    // "u-8f3k2" -> u-8f3k2@in.sortbox.app (forwarding email)
    inboundEmailKey: {
      type: String,
      unique: true,
      default: () => 'u-' + crypto.randomBytes(4).toString('hex'),
    },
    settings: {
      theme: { type: String, enum: ['system', 'light', 'dark'], default: 'system' },
      remindDaysBefore: { type: [Number], default: [3, 1] },
      emailReminders: { type: Boolean, default: true },
      pushReminders: { type: Boolean, default: false },
    },
    pushSubscriptions: { type: [Object], default: [] },
  },
  { timestamps: true },
);

userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    branch: this.branch,
    profile: this.profile,
    track: this.track,
    packs: this.packs,
    onboarded: this.onboarded,
    inboundEmailKey: this.inboundEmailKey,
    hasPassword: !!this.passwordHash,
    hasGoogle: !!this.googleId,
    settings: this.settings,
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model('User', userSchema);
