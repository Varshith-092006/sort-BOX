// The Express app. Kept separate from index.js so tests can use it without starting a server.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { requireAuth } from './api/middleware/auth.js';
import { errorHandler, notFound } from './api/middleware/errors.js';
import authRoutes from './api/routes/auth.js';
import meRoutes from './api/routes/me.js';
import itemRoutes from './api/routes/items.js';
import categoryRoutes from './api/routes/categories.js';
import searchRoutes from './api/routes/search.js';
import miscRoutes from './api/routes/misc.js';
import inboundRoutes from './api/routes/inbound.js';
import askRoutes from './api/routes/ask.js';
import sharedRoutes from './api/routes/shared.js';
import toolRoutes from './api/routes/tools.js';
import whatsappRoutes from './api/routes/whatsapp.js';
import publicRoutes from './api/routes/public.js';
import folderRoutes from './api/routes/folders.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Forwarded emails can be bigger, so the inbound routes read their own bodies.
  const jsonBody = express.json({ limit: '200kb' });
  const formBody = express.urlencoded({ extended: false, limit: '200kb' });
  const isInbound = (req) => req.path.startsWith('/api/v1/inbound/');
  app.use((req, res, next) => (isInbound(req) ? next() : jsonBody(req, res, next)));
  app.use((req, res, next) => (isInbound(req) ? next() : formBody(req, res, next)));
  app.use(cookieParser());

  // Basic security headers.
  app.use((_req, res, next) => {
    res.set('x-content-type-options', 'nosniff');
    res.set('referrer-policy', 'strict-origin-when-cross-origin');
    res.set('x-frame-options', 'DENY');
    next();
  });

  // General limit on writes per IP (saves also have a per-user daily limit).
  const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.isTest ? 10_000 : 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req) => req.method === 'GET',
    message: { error: 'Too many requests, slow down a little.' },
  });

  const api = express.Router();
  api.get('/health', (_req, res) => res.json({ ok: true }));
  api.use(writeLimiter);
  api.use('/auth', authRoutes);
  api.use('/inbound/whatsapp', whatsappRoutes); // Meta webhook (reads its own raw body)
  api.use('/inbound', inboundRoutes);
  api.use('/shared', sharedRoutes); // public, read-only shared categories
  api.use('/public', publicRoutes); // public picks pages and calendar feeds (turned on by the user)
  api.use('/', miscRoutes); // share-target, upcoming, stats, export (auth checked inside)
  api.use('/me', requireAuth, meRoutes);
  api.use('/items', requireAuth, itemRoutes);
  api.use('/categories', requireAuth, categoryRoutes);
  api.use('/search', requireAuth, searchRoutes);
  api.use('/ask', requireAuth, askRoutes);
  api.use('/tools', requireAuth, toolRoutes);
  api.use('/folders', requireAuth, folderRoutes);
  api.use(notFound);

  app.use('/api/v1', api);

  // In production, also serve the built React app (web/dist) from the same server.
  const webDist = path.resolve(config.dataDir, '../web/dist');
  if (config.isProd && fs.existsSync(webDist)) {
    app.use(express.static(webDist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
