// Starts the background work: the item pipeline and the daily reminders.
// - No Redis: runs inside the API process (called from src/index.js).
// - Redis: runs as BullMQ workers (called from src/workers/index.js).
import { Item } from '../models/Item.js';
import { processItem } from './processItem.js';
import { sendReminders, startReminderTimer } from './reminders.js';
import { QUEUE_NAME, RETRY_DELAYS, MAX_ATTEMPTS, usingRedis, redisConnection, setMemoryHandler, enqueueItem } from '../lib/queue.js';

export async function startInProcessWorker() {
  setMemoryHandler((itemId, attempt, isLast) => processItem(itemId, { isLastAttempt: isLast }));
  // Put back anything that was waiting when the server stopped.
  const stuck = await Item.find({ pipeline: { $in: ['queued', 'extracting', 'classifying'] } }).select('_id').lean();
  for (const { _id } of stuck) await enqueueItem(_id);
  if (stuck.length) console.log(`[worker] re-queued ${stuck.length} unfinished item(s)`);
  startReminderTimer();
  console.log('[worker] running inside the API process (no REDIS_URL)');
}

export async function startBullWorkers() {
  if (!usingRedis()) throw new Error('REDIS_URL is not set. Without Redis the worker runs inside the API: just run `npm run dev`.');
  const { Worker, Queue } = await import('bullmq');
  const connection = redisConnection();

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const isLast = job.attemptsMade + 1 >= MAX_ATTEMPTS;
      await processItem(job.data.itemId, { isLastAttempt: isLast });
    },
    {
      connection,
      concurrency: 4,
      settings: { backoffStrategy: (attemptsMade) => RETRY_DELAYS[Math.min(attemptsMade - 1, RETRY_DELAYS.length - 1)] },
    },
  );
  worker.on('failed', (job, err) => console.warn(`[worker] job ${job?.id} failed: ${err.message}`));

  // Daily reminders as a repeatable BullMQ job: 8:00 AM IST.
  const remindersQueue = new Queue('reminders', { connection });
  await remindersQueue.upsertJobScheduler('daily-reminders', { pattern: '0 8 * * *', tz: 'Asia/Kolkata' }, { name: 'send' });
  new Worker('reminders', () => sendReminders(), { connection });

  console.log('[worker] BullMQ workers started');
}
