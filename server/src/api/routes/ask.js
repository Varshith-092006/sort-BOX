// Ask Sortbox: questions answered from the user's own saved items (see services/ask.js).
import { Router } from 'express';
import { z } from 'zod';
import { ask } from '../../services/ask.js';
import { serializeItem } from '../../services/items.js';

const router = Router();

const askSchema = z.object({
  question: z.string().trim().min(2).max(500),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) }))
    .max(12)
    .default([]),
});

router.post('/', async (req, res) => {
  const { question, history } = askSchema.parse(req.body);
  const result = await ask(req.userId, question, history);
  res.json({
    answer: result.answer,
    offline: !!result.offline,
    followUps: result.followUps,
    sources: result.sources.map(({ n, item }) => ({ n, item: serializeItem(item) })),
  });
});

export default router;
