// Step 3: classify with the language model (Sections 5.4 and 9).
//
// 1. Ask the small model for JSON.
// 2. Check it with zod. If invalid, retry once with the error message added.
// 3. If still invalid, try the fallback (bigger) model.
// 4. If that fails too, return null -> the item goes to Needs review.
// Network / service errors are thrown, so the queue retries later.
import { config } from '../config.js';
import { aiEnabled, chatJson } from './openrouter.js';
import { classificationSchema, parseModelJson } from './schema.js';
import { SYSTEM_PROMPT, buildUserPrompt } from './prompt.js';
import { heuristicClassify } from './heuristic.js';

async function tryModel(model, userPrompt) {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userPrompt },
  ];
  let tokens = 0;
  let cost = 0;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const reply = await chatJson({ model, messages });
    tokens += reply.tokens;
    cost += reply.cost;
    try {
      const parsed = classificationSchema.parse(parseModelJson(reply.content));
      return { ...parsed, model: reply.model, tokens, cost };
    } catch (err) {
      const message = err.issues ? JSON.stringify(err.issues.slice(0, 5)) : err.message;
      messages.push({ role: 'assistant', content: reply.content });
      messages.push({
        role: 'user',
        content: `Your reply was not valid: ${message}. Reply again with JSON only, matching the rules.`,
      });
    }
  }
  return null;
}

export async function classify(input) {
  if (!aiEnabled()) {
    return { ...heuristicClassify(input), model: 'offline-keywords', tokens: 0, cost: 0 };
  }
  const userPrompt = buildUserPrompt(input);
  // input.model: try one model only (the accuracy script compares models this way).
  const result = input.model
    ? await tryModel(input.model, userPrompt)
    : (await tryModel(config.aiModel, userPrompt)) || (await tryModel(config.aiFallbackModel, userPrompt));
  return result; // null means "could not get a valid answer"
}
