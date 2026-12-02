// Login sessions: a JWT in an httpOnly cookie (JavaScript in the page cannot read it,
// so an XSS bug cannot steal it).
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { config } from '../../config.js';
import { HttpError } from './errors.js';

export const COOKIE = 'sortbox_session';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000; // 30 days

export function setSessionCookie(res, userId) {
  const token = jwt.sign({ sub: String(userId) }, config.jwtSecret, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'lax',
    maxAge: MAX_AGE,
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

// Every protected route uses req.userId in its database queries,
// so one user can never read another user's data.
export function requireAuth(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next(new HttpError(401, 'Please log in'));
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.userId = new mongoose.Types.ObjectId(String(payload.sub));
    next();
  } catch {
    next(new HttpError(401, 'Session expired, please log in again'));
  }
}
