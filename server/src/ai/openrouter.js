// Tiny OpenRouter client (OpenAI-compatible API). One API for many models,
// so you can switch models by changing AI_MODEL in .env.
import { config } from '../config.js';

const BASE = 'https://openrouter.ai/api/v1';

export function aiEnabled() {
  return !!config.openrouterKey;
}

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    signal: AbortSignal.timeout(45_000),
    headers: {
      authorization: `Bearer ${config.openrouterKey}`,
      'content-type': 'application/json',
      'x-title': 'Sortbox',
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`OpenRouter ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  return JSON.parse(text);
}

export async function chatJson({ model, system, user, messages, maxTokens = 500, temperature = 0.1 }) {
  const data = await post('/chat/completions', {
    model,
    temperature,
    max_tokens: maxTokens,
    response_format: { type: 'json_object' },
    usage: { include: true }, // OpenRouter then reports the cost in US dollars
    messages: messages || [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  });
  return {
    content: data.choices?.[0]?.message?.content || '',
    tokens: data.usage?.total_tokens || 0,
    cost: Number(data.usage?.cost) || 0,
    model: data.model || model,
  };
}

export async function embedRemote(texts) {
  const data = await post('/embeddings', { model: config.embedModel, input: texts });
  return data.data.map((d) => d.embedding);
}
