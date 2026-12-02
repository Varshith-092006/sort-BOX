// The job queue (Section 4.1).
//
// With REDIS_URL: BullMQ. Jobs survive restarts and a separate worker process
// (npm run worker -w server) picks them up.
//
// Without REDIS_URL: a small in-process queue with the same retry rules, so you
// can run the whole app with no Redis installed. On startup, items that were
// still waiting are put back in the queue, so nothing is lost.
import { config } from '../config.js';

export const QUEUE_NAME = 'process-item';
// Retry delays from Section 14: 10 s, 60 s, 5 min.
export const RETRY_DELAYS = [10_000, 60_000, 300_000];
export const MAX_ATTEMPTS = RETRY_DELAYS.length + 1;

let bullQueue = null;
let memoryHandler = null;
const memoryJobs = [];
let running = 0;
const CONCURRENCY = 2;

export function usingRedis() {
  return !!config.redisUrl;
}

export function redisConnection() {
  const url = new URL(config.redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

async function getBullQueue() {
  if (!bullQueue) {
    const { Queue } = await import('bullmq');
    bullQueue = new Queue(QUEUE_NAME, { connection: redisConnection() });
  }
  return bullQueue;
}

export async function enqueueItem(itemId) {
  const id = String(itemId);
  if (usingRedis()) {
    const q = await getBullQueue();
    await q.add(
      'process',
      { itemId: id },
      {
        jobId: `${id}-${Date.now()}`,
        attempts: MAX_ATTEMPTS,
        backoff: { type: 'sortbox' },
        removeOnComplete: 1000,
        removeOnFail: 1000,
      },
    );
    return;
  }
  memoryJobs.push({ itemId: id, attempt: 1 });
  pump();
}

// Used only in memory mode. handler(itemId, attempt, isLastAttempt)
export function setMemoryHandler(handler) {
  memoryHandler = handler;
  pump();
}

function pump() {
  if (!memoryHandler) return;
  while (running < CONCURRENCY && memoryJobs.length) {
    const job = memoryJobs.shift();
    running++;
    const isLast = job.attempt >= MAX_ATTEMPTS;
    memoryHandler(job.itemId, job.attempt, isLast)
      .catch((err) => {
        if (!isLast) {
          const delay = RETRY_DELAYS[job.attempt - 1];
          console.warn(`[queue] item ${job.itemId} attempt ${job.attempt} failed: ${err.message}. Retrying in ${delay / 1000}s`);
          setTimeout(() => {
            memoryJobs.push({ itemId: job.itemId, attempt: job.attempt + 1 });
            pump();
          }, delay).unref?.();
        }
      })
      .finally(() => {
        running--;
        pump();
      });
  }
}
