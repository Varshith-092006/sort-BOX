// Starts the API server.
import { config } from './config.js';
import { connectDb, disconnectDb } from './lib/db.js';
import { initEvents } from './lib/events.js';
import { usingRedis } from './lib/queue.js';
import { aiEnabled } from './ai/openrouter.js';
import { startInProcessWorker } from './workers/runner.js';
import { createApp } from './app.js';

await connectDb();
await initEvents();

// Make sure indexes exist (text index for search, unique indexes, TTL for the cache).
const mongoose = (await import('mongoose')).default;
await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes().catch((e) => console.warn(`[db] index ${m.modelName}:`, e.message))));

if (!usingRedis()) await startInProcessWorker();

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`\nSortbox API on http://localhost:${config.port}/api/v1`);
  console.log(`  AI: ${aiEnabled() ? `OpenRouter (${config.aiModel})` : 'offline keyword sorter (set OPENROUTER_API_KEY for real AI)'}`);
  console.log(`  Queue: ${usingRedis() ? 'BullMQ + Redis (run the worker too)' : 'in-process (no Redis)'}\n`);
});

async function shutdown() {
  server.close();
  await disconnectDb().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
