import { RetryableError } from './retry-queue.mjs';

const types = ['receipt', 'chat', 'transcription', 'category', 'review'];

export function createWebAiRouter({ gateway, gemini = {}, groq = {} } = {}) {
  const run = async (type, job) => {
    if (gateway) return gateway.run(type === 'receipt' ? 'receipt' : type === 'transcription' ? 'transcription' : 'text', { type, job });
    const providers = type === 'receipt' ? [gemini] : [groq, gemini];
    let failure;
    for (const provider of providers) {
      const handler = provider[type];
      if (typeof handler !== 'function') continue;
      try { return await handler(job); }
      catch (error) {
        failure = error;
        if (!(error instanceof RetryableError)) throw error;
      }
    }
    throw failure || new Error(`No AI provider supports ${type}.`);
  };
  return { handlers: Object.fromEntries(types.map((type) => [type, (job) => run(type, job)])) };
}
