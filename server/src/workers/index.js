// Separate worker process (only when REDIS_URL is set): npm run worker -w server
import { connectDb } from '../lib/db.js';
import { initEvents } from '../lib/events.js';
import { config } from '../config.js';
import { startBullWorkers } from './runner.js';

if (!config.mongoUri) {
  console.error('The separate worker needs MONGO_URI (it must share the database with the API).');
  process.exit(1);
}
await connectDb();
await initEvents();
await startBullWorkers();
