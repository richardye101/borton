import assert from 'node:assert/strict';
import test from 'node:test';
import { createAgent } from '../agent.mjs';

const declarations = ['list_accounts', 'list_categories', 'list_payees', 'find_transactions', 'run_report', 'propose_transaction_changes']
  .map((name) => ({ name, description: name, parameters: { type: 'object', properties: {} } }));

test('compacts a local recent-transactions request', async () => {
  let request;
  const agent = createAgent({
    tools: { declarations },
    generate: async (input) => {
      request = input;
      return { role: 'model', parts: [{ text: 'No transactions found.' }] };
    },
    allowedChatId: 1,
    compactPrompt: true,
  });

  await agent.message(1, 'What are my recent transactions?');

  assert.deepEqual(request.declarations.map(({ name }) => name), ['find_transactions']);
  assert.ok(request.system.length < 1_000);
});
