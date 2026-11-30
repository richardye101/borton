export function createReviewPageStability() {
  let pendingCompletions = 0;
  let successfulCompletions = 0;
  const completionWaiters = [];

  function waitForCompletions() {
    return pendingCompletions === 0
      ? Promise.resolve()
      : new Promise((resolve) => completionWaiters.push(resolve));
  }

  function releaseWaiters() {
    if (pendingCompletions !== 0) return;
    for (const resolve of completionWaiters.splice(0)) resolve();
  }

  return {
    async trackCompletion(operation) {
      pendingCompletions += 1;
      try {
        const result = await operation();
        successfulCompletions += 1;
        return result;
      } finally {
        pendingCompletions -= 1;
        releaseWaiters();
      }
    },

    async loadPage(fetchPage, getOffset) {
      while (true) {
        await waitForCompletions();
        if (pendingCompletions) continue;

        const completionVersion = successfulCompletions;
        const offset = getOffset();
        const page = await fetchPage(offset);

        await waitForCompletions();
        if (pendingCompletions || completionVersion !== successfulCompletions || offset !== getOffset()) continue;
        return page;
      }
    },
  };
}
