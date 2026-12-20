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
      weeklyDigest: { type: Boolean, default: true },
    },
    pushSubscriptions: { type: [Object], default: [] },
    // Resume text for the job match score (the file itself is not kept).
    resume: {
      text: { type: String, select: false },
      fileName: String,
      updatedAt: Date,
    },
    // Save from WhatsApp: the linked phone number, and the code used to link it.
    whatsapp: {
      phone: { type: String, default: undefined },
      linkCode: String,
      linkCodeAt: Date,
      linkedAt: Date,
    },
    lastDigestAt: { type: Date, default: null }, // last weekly "you forgot these" email
    // Public "Sortbox picks" page at /u/<handle>.
    publicPage: {
      handle: { type: String, default: undefined, lowercase: true, trim: true },
      enabled: { type: Boolean, default: false },
      bio: { type: String, default: '' },
    },
    // Secret part of the calendar feed link (deadlines and events as .ics).
    calendarToken: { type: String, default: undefined },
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
    resume: this.resume?.fileName ? { fileName: this.resume.fileName, updatedAt: this.resume.updatedAt } : null,
    whatsapp: this.whatsapp?.phone ? { phone: this.whatsapp.phone.replace(/\d(?=\d{4})/g, '•'), linkedAt: this.whatsapp.linkedAt } : null,
    publicPage: this.publicPage?.handle ? { handle: this.publicPage.handle, enabled: !!this.publicPage.enabled, bio: this.publicPage.bio || '' } : null,
    hasCalendar: !!this.calendarToken,
    createdAt: this.createdAt,
  };
};

userSchema.index({ 'whatsapp.phone': 1 }, { unique: true, sparse: true });
userSchema.index({ 'publicPage.handle': 1 }, { unique: true, sparse: true });
userSchema.index({ calendarToken: 1 }, { unique: true, sparse: true });

export const User = mongoose.model('User', userSchema);
