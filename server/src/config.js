// All settings come from environment variables (see .env.example in the project root).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

const isProd = env.NODE_ENV === 'production';

if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.startsWith('change-me'))) {
  throw new Error('JWT_SECRET must be set in production (add it in your host\'s Environment settings)');
}
if (isProd && !env.MONGO_URI) {
  throw new Error('MONGO_URI must be set in production (your MongoDB Atlas connection string)');
}

// The client ID is public (it is sent to the browser), so never accept a client secret here.
function checkGoogleClientId(value = '') {
  const v = value.trim();
  if (!v) return '';
  if (!v.endsWith('.apps.googleusercontent.com')) {
    console.warn(
      v.startsWith('GOCSPX-')
        ? '[config] GOOGLE_CLIENT_ID contains a client SECRET (GOCSPX-...). Use the Client ID instead. Google sign-in is turned off.'
        : '[config] GOOGLE_CLIENT_ID should end with .apps.googleusercontent.com. Google sign-in is turned off.',
    );
    return '';
  }
  return v;
}

export const config = {
  isProd,
  isTest: env.NODE_ENV === 'test' || !!env.VITEST,
  // API_PORT for local dev (the web app on :5173 proxies /api to it). Hosts like Render set PORT.
  port: Number(env.API_PORT || (isProd ? env.PORT : '') || 4000),
  appUrl: env.APP_URL || 'http://localhost:5173',
  jwtSecret: env.JWT_SECRET || 'dev-only-secret-do-not-use-in-production',
  mongoUri: env.MONGO_URI || '',
  redisUrl: env.REDIS_URL || '',
  dataDir: path.resolve(here, '../../.data'),

  openrouterKey: env.OPENROUTER_API_KEY || '',
  aiModel: env.AI_MODEL || 'google/gemini-2.5-flash-lite',
  aiFallbackModel: env.AI_FALLBACK_MODEL || 'openai/gpt-4o-mini',
  embedModel: env.EMBED_MODEL || 'openai/text-embedding-3-small',

  sameThreshold: Number(env.SAME_CATEGORY_THRESHOLD || 0.85),
  maybeThreshold: Number(env.MAYBE_CATEGORY_THRESHOLD || 0.72),
  reviewConfidence: Number(env.REVIEW_CONFIDENCE || 0.6),

  googleClientId: checkGoogleClientId(env.GOOGLE_CLIENT_ID),
  youtubeApiKey: env.YOUTUBE_API_KEY || '',
  githubToken: env.GITHUB_TOKEN || '',

  smtpUrl: env.SMTP_URL || '',
  // Brevo email API (free: 300/day). Needed on hosts that block SMTP, like Render's free plan.
  brevoApiKey: env.BREVO_API_KEY || '',
  mailFrom: env.MAIL_FROM || 'Sortbox <reminders@sortbox.local>',
  inboundDomain: env.INBOUND_EMAIL_DOMAIN || 'in.sortbox.app',
  // CloudMailin (free): your address, e.g. abc123@cloudmailin.net, and a secret for the webhook URL.
  cloudmailinAddress: (env.CLOUDMAILIN_ADDRESS || '').trim().toLowerCase(),
  inboundEmailSecret: env.INBOUND_EMAIL_SECRET || '',
  // Key for POST /api/v1/cron/reminders (called daily by GitHub Actions). Falls back to INBOUND_EMAIL_SECRET.
  cronSecret: env.CRON_SECRET || env.INBOUND_EMAIL_SECRET || '',
  mailgunSigningKey: env.MAILGUN_SIGNING_KEY || '',

  useAtlasVector: env.USE_ATLAS_VECTOR === 'true',
  dailySaveLimit: Number(env.DAILY_SAVE_LIMIT || 100),
};
