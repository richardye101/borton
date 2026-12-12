const MIN_CONFIDENCE = 0.7;

const finiteProbability = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
const answersOf = (response) => response?.answers && typeof response.answers === 'object' ? response.answers : response;

export function createTevDecisions({ url = process.env.BORTON_TEV_URL, model = process.env.BORTON_TEV_MODEL, fetch: request = globalThis.fetch, timeoutMs = 2_000 } = {}) {
  if (!url || !model || typeof request !== 'function') return { category: async () => undefined, matches: async () => undefined };
  const ask = async (state, questions) => {
    try {
      const response = await request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, state, questions }), signal: AbortSignal.timeout(timeoutMs) });
      return response?.ok ? answersOf(await response.json()) : undefined;
    } catch { return undefined; }
  };
  return {
    async category(transaction, categories) {
      if (!Array.isArray(categories) || !categories.length) return undefined;
      const answer = (await ask({ transaction }, { category: { type: 'choice', instructions: 'Choose the best allowed category for this transaction.', criteria: Object.fromEntries(categories.map((category) => [category, `Choose ${category} only when it best fits the transaction.`])) } }))?.category;
      if (!answer || !categories.includes(answer.choice) || !finiteProbability(answer.confidence) || answer.confidence < MIN_CONFIDENCE || !answer.probabilities || typeof answer.probabilities !== 'object') return undefined;
      const probabilities = {};
      for (const [category, probability] of Object.entries(answer.probabilities)) {
        if (!categories.includes(category) || !finiteProbability(probability)) return undefined;
        probabilities[category] = probability;
      }
      return { category: answer.choice, probabilities, confidence: answer.confidence };
    },
    async matches(state) {
      const answers = await ask(state, {
        receiptMatch: { type: 'noul', instructions: 'Decide whether the receipt and candidate transaction are the same purchase.', criteria: { true: 'They describe the same purchase.', false: 'They describe different purchases.' } },
        duplicate: { type: 'noul', instructions: 'Decide whether the staged transaction duplicates the candidate transaction.', criteria: { true: 'They describe the same purchase.', false: 'They describe different purchases.' } },
      });
      const decision = (answer) => finiteProbability(answer?.noul) && Math.max(answer.noul, 1 - answer.noul) >= MIN_CONFIDENCE ? { probability: answer.noul, confidence: Math.max(answer.noul, 1 - answer.noul) } : undefined;
      const receiptMatch = decision(answers?.receiptMatch), duplicate = decision(answers?.duplicate);
      return receiptMatch || duplicate ? { ...(receiptMatch ? { receiptMatch } : {}), ...(duplicate ? { duplicate } : {}) } : undefined;
    },
  };
}
