import assert from 'node:assert/strict';
import test from 'node:test';
import { createTevDecisions } from '../tev-decisions.mjs';

const enabled = (fetch) => createTevDecisions({ url: 'http://tev.test/v1/systemone', model: 'tev1:0.8b', fetch });

test('keeps only an allowed, confident category decision with its probabilities', async () => {
  const tev = enabled(async (_url, request) => {
    const payload = JSON.parse(request.body);
    assert.equal(payload.model, 'tev1:0.8b');
    assert.equal(payload.questions.category.type, 'choice');
    assert.deepEqual(Object.keys(payload.questions.category.criteria), ['Coffee', 'Groceries']);
    return { ok: true, json: async () => ({ answers: { category: { choice: 'Coffee', probabilities: { Coffee: 0.91, Groceries: 0.09 }, confidence: 0.91 } } }) };
  });

  assert.deepEqual(await tev.category({ merchant: 'Corner Coffee' }, ['Coffee', 'Groceries']), { category: 'Coffee', probabilities: { Coffee: 0.91, Groceries: 0.09 }, confidence: 0.91 });
});

test('falls back when a category decision is malformed, low-confidence, or outside the allowed list', async () => {
  for (const answer of [
    { choice: 'Rent', probabilities: { Rent: 1 }, confidence: 1 },
    { choice: 'Coffee', probabilities: { Coffee: 1 }, confidence: 0.69 },
    { choice: 'Coffee', probabilities: { Coffee: 1.1 }, confidence: 1 },
  ]) {
    const tev = enabled(async () => ({ ok: true, json: async () => ({ answers: { category: answer } }) }));
    assert.equal(await tev.category({ merchant: 'Corner Coffee' }, ['Coffee']), undefined);
  }
});

test('returns only confident receipt and duplicate probabilities as transient suggestions', async () => {
  const tev = enabled(async () => ({ ok: true, json: async () => ({ answers: {
    receiptMatch: { type: 'noul', noul: 0.88 },
    duplicate: { type: 'noul', noul: 0.12 },
  } }) }));

  assert.deepEqual(await tev.matches({ receipt: { merchant: 'Coffee' }, candidate: { id: 'actual-1' } }), {
    receiptMatch: { probability: 0.88, confidence: 0.88 },
    duplicate: { probability: 0.12, confidence: 0.88 },
  });
});

test('disables requests without both environment settings', async () => {
  let calls = 0;
  const tev = createTevDecisions({ url: '', model: 'tev1:0.8b', fetch: async () => { calls += 1; } });
  assert.equal(await tev.category({}, ['Coffee']), undefined);
  assert.equal(calls, 0);
});
