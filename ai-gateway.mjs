import { RetryableError } from './retry-queue.mjs';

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
          if (!(error instanceof RetryableError)) throw error;
        }
      }
      throw failure || new Error(`No configured AI provider supports ${type}.`);
    },
  };
}
