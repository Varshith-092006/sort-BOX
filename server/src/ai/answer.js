// Ask the answer model for JSON, falling back to the other models if one fails or
// replies with something unusable. Used by Explain, Key points and smart folders.
import { config } from '../config.js';
import { chatJson } from './openrouter.js';
import { parseModelJson } from './schema.js';

/**
 * @param {{ system: string, user: string, maxTokens?: number, temperature?: number, accept: (parsed: any) => boolean, label?: string }} opts
 * @returns {Promise<any|null>} the parsed JSON, or null if every model failed
 */
export async function askJson({ system, user, maxTokens = 600, temperature = 0.2, accept, label = 'ai' }) {
  for (const model of [...new Set([config.askModel, config.aiFallbackModel, config.aiModel])].filter(Boolean)) {
    try {
      const reply = await chatJson({ model, system, user, maxTokens, temperature });
      const parsed = parseModelJson(reply.content);
      if (parsed && accept(parsed)) return parsed;
    } catch (err) {
      console.warn(`[${label}] ${model} failed:`, err.message);
    }
  }
  return null;
}
