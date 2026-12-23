import { RetryableError } from './retry-queue.mjs';

export function createAiFallbackRoutes({ groqModel, geminiModels = [], localModel } = {}) {
  const gemini = geminiModels.map(model => ({ provider: 'gemini', model }));
  const local = localModel ? [{ provider: 'openai', model: localModel }] : [];
  return {
    text: [...(groqModel ? [{ provider: 'groq', model: groqModel }] : []), ...local, ...gemini],
    receipt: [...gemini, ...local],
  };
}

export function mergeAiRoutes(defaultRoutes, configuredRoutes = {}) {
  return { ...defaultRoutes, ...configuredRoutes };
}

export function createAiGateway({ routes = {}, providers = {} } = {}) {
  return {
    async run(type, request) {
      let failure;
      for (const route of routes[type] || []) {
        const handler = providers[route.provider]?.[type];
        if (typeof handler !== 'function') continue;
        try { return await handler(request, route.model); }
        catch (error) {
          failure = error;
          if (!(error instanceof RetryableError) && !/\b(?:429|5\d\d)\b|connection unavailable|timed out/i.test(String(error?.message || ''))) throw error;
        }
      }
      throw failure || new Error(`No configured AI provider supports ${type}.`);
    },
  };
}
