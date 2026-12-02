// Item update events, used for Server-Sent Events (Section 5.7).
// Without Redis: a normal in-process EventEmitter (worker runs inside the API).
// With Redis: Redis pub/sub, so a separate worker process can notify the API.
import { EventEmitter } from 'node:events';
import { config } from '../config.js';

const CHANNEL = 'sortbox:item-events';
const local = new EventEmitter();
local.setMaxListeners(0);

let pub = null;
let sub = null;

async function setupRedis() {
  if (!config.redisUrl || pub) return;
  const { default: Redis } = await import('ioredis');
  pub = new Redis(config.redisUrl);
  sub = new Redis(config.redisUrl);
  await sub.subscribe(CHANNEL);
  sub.on('message', (_channel, message) => {
    try {
      const event = JSON.parse(message);
      local.emit(`user:${event.userId}`, event);
    } catch {
      /* ignore bad messages */
    }
  });
}

export async function initEvents() {
  await setupRedis();
}

// event: { userId, type: 'item.updated' | 'item.deleted', itemId, item? }
export function publishItemEvent(event) {
  const payload = { ...event, userId: String(event.userId) };
  if (pub) pub.publish(CHANNEL, JSON.stringify(payload));
  else local.emit(`user:${payload.userId}`, payload);
}

export function subscribeUser(userId, handler) {
  const key = `user:${userId}`;
  local.on(key, handler);
  return () => local.off(key, handler);
}
