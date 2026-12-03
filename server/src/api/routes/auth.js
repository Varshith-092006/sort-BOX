import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../../config.js';
import { User } from '../../models/User.js';
import { HttpError } from '../middleware/errors.js';
import { setSessionCookie, clearSessionCookie } from '../middleware/auth.js';

const router = Router();

// Slow down password guessing: 20 tries per 15 minutes per IP.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 1000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes.' },
});

const signupSchema = z.object({
  name: z.string().trim().min(1).max(60),
  email: z.email().max(200),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
});
const loginSchema = z.object({ email: z.email(), password: z.string().min(1).max(200) });

router.get('/config', (_req, res) => {
  // Forwarding email only works once an inbound-email service is set up.
  // inboundAddress is a template: {key} becomes the user's private key (u-xxxxxxxx).
  let inboundAddress = null;
  if (config.cloudmailinAddress && config.inboundEmailSecret) {
    const [local, domain] = config.cloudmailinAddress.split('@');
    inboundAddress = local + '+{key}@' + domain;
  } else if (config.mailgunSigningKey) {
    inboundAddress = '{key}@' + config.inboundDomain;
  }
  res.json({ googleClientId: config.googleClientId || null, inboundEnabled: !!inboundAddress, inboundAddress });
});

router.post('/signup', authLimiter, async (req, res) => {
  const body = signupSchema.parse(req.body);
  const email = body.email.toLowerCase();
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists');
  const user = await User.create({ name: body.name, email, passwordHash: await bcrypt.hash(body.password, 10) });
  setSessionCookie(res, user._id);
  res.status(201).json({ user: user.toPublic() });
});

router.post('/login', authLimiter, async (req, res) => {
  const body = loginSchema.parse(req.body);
  const user = await User.findOne({ email: body.email.toLowerCase() });
  const ok = user?.passwordHash && (await bcrypt.compare(body.password, user.passwordHash));
  if (!ok) throw new HttpError(401, 'Wrong email or password');
  setSessionCookie(res, user._id);
  res.json({ user: user.toPublic() });
});

// Google sign-in: the browser gets an ID token from Google's button and sends it here.
router.post('/google', authLimiter, async (req, res) => {
  if (!config.googleClientId) throw new HttpError(400, 'Google sign-in is not set up on this server');
  const { credential } = z.object({ credential: z.string().min(10) }).parse(req.body);
  const { OAuth2Client } = await import('google-auth-library');
  const client = new OAuth2Client(config.googleClientId);
  const ticket = await client.verifyIdToken({ idToken: credential, audience: config.googleClientId }).catch(() => null);
  const payload = ticket?.getPayload();
  if (!payload?.email || !payload.email_verified) throw new HttpError(401, 'Google sign-in failed');

  let user = await User.findOne({ $or: [{ googleId: payload.sub }, { email: payload.email.toLowerCase() }] });
  if (!user) {
    user = await User.create({ name: payload.name || '', email: payload.email.toLowerCase(), googleId: payload.sub });
  } else if (!user.googleId) {
    user.googleId = payload.sub;
    await user.save();
  }
  setSessionCookie(res, user._id);
  res.json({ user: user.toPublic() });
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default router;
