import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { User } from '../../models/User.js';
import { Category } from '../../models/Category.js';
import { Item } from '../../models/Item.js';
import { Correction, ReminderSent } from '../../models/misc.js';
import { PACKS } from '../../starterPacks.js';
import { seedPacks } from '../../services/categories.js';
import { uploadsDir } from '../../extractors/index.js';
import { HttpError } from '../middleware/errors.js';
import { clearSessionCookie } from '../middleware/auth.js';

const router = Router();

async function currentUser(req) {
  const user = await User.findById(req.userId);
  if (!user) throw new HttpError(401, 'Please log in');
  return user;
}

router.get('/', async (req, res) => {
  res.json({ user: (await currentUser(req)).toPublic() });
});

// The pack list for onboarding (with a live preview of the categories).
router.get('/packs', (_req, res) => {
  res.json({
    packs: Object.entries(PACKS).map(([id, p]) => ({
      id,
      label: p.label,
      categories: p.categories.map(([area, name]) => ({ area, name })),
    })),
  });
});

const patchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  branch: z.enum(['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'OTHER']).optional(),
  packs: z.array(z.enum(Object.keys(PACKS))).optional(),
  onboarded: z.boolean().optional(),
  settings: z
    .object({
      theme: z.enum(['system', 'light', 'dark']).optional(),
      remindDaysBefore: z.array(z.number().int().min(0).max(30)).max(5).optional(),
      emailReminders: z.boolean().optional(),
      pushReminders: z.boolean().optional(),
    })
    .optional(),
});

router.patch('/', async (req, res) => {
  const body = patchSchema.parse(req.body);
  const user = await currentUser(req);
  if (body.name !== undefined) user.name = body.name;
  if (body.branch !== undefined) user.branch = body.branch;
  if (body.onboarded !== undefined) user.onboarded = body.onboarded;
  if (body.settings) {
    for (const [k, v] of Object.entries(body.settings)) user.settings[k] = v;
  }
  if (body.packs) {
    const packs = [...new Set(['common', ...body.packs])];
    user.packs = packs;
    await seedPacks(user._id, packs); // adds new packs' categories; never deletes
  }
  await user.save();
  res.json({ user: user.toPublic() });
});

// Delete account: removes all items, categories, corrections and uploaded files.
router.delete('/', async (req, res) => {
  const files = await Item.find({ userId: req.userId, 'input.fileName': { $exists: true, $ne: null } })
    .select('input.fileName')
    .lean();
  await Promise.all(files.map((f) => fs.rm(path.join(uploadsDir(), f.input.fileName), { force: true })));
  await Promise.all([
    Item.deleteMany({ userId: req.userId }),
    Category.deleteMany({ userId: req.userId }),
    Correction.deleteMany({ userId: req.userId }),
    ReminderSent.deleteMany({ userId: req.userId }),
    User.deleteOne({ _id: req.userId }),
  ]);
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default router;
