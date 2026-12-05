import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { RetryableError } from '../retry-queue.mjs';
import { createWebAiQueue } from '../web-ai-queue.mjs';

const waitFor = async (check) => {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const value = check(); if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Timed out waiting for queue work.');
};

const setup = (handlers, now = Date.now) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-ai-queue-'));
  return {
    directory,
    queue: createWebAiQueue({ filePath: path.join(directory, 'jobs.json'), artifactDir: path.join(directory, 'artifacts'), handlers, now }),
  };
};

test('runs one job at a time and prioritizes interactive work', async () => {
  const seen = []; let release;
  const first = new Promise((resolve) => { release = resolve; });
  const { queue } = setup({
    task: async (job) => { seen.push(job.payload.name); if (job.payload.name === 'first') await first; return { name: job.payload.name }; },
  });
  queue.enqueue({ type: 'task', priority: 'background', payload: { name: 'first' } });
  await waitFor(() => seen.length === 1);
  queue.enqueue({ type: 'task', priority: 'background', payload: { name: 'second' } });
  queue.enqueue({ type: 'task', priority: 'interactive', payload: { name: 'urgent' } });
  release();
  await waitFor(() => queue.list().every((job) => job.status === 'complete'));
  assert.deepEqual(seen, ['first', 'urgent', 'second']);
  assert.deepEqual(queue.list().map((job) => ({ status: job.status, result: job.result })), [
    { status: 'complete', result: { name: 'first' } },
    { status: 'complete', result: { name: 'second' } },
    { status: 'complete', result: { name: 'urgent' } },
  ]);
  queue.close();
});

test('keeps a retryable job and honors a longer provider retry delay', async () => {
  let time = 1_000; let attempts = 0;
  const { queue } = setup({ task: async () => { attempts += 1; throw new RetryableError('Gemini HTTP 429.', 90_000); } }, () => time);
  queue.enqueue({ type: 'task', payload: {} });
  const retrying = await waitFor(() => queue.list().find((job) => job.status === 'retry'));
  assert.equal(retrying.nextAt, 91_000);
  assert.equal(retrying.attempts, 1);
  time = 91_000;
  await queue.run();
  assert.equal(attempts, 2);
  queue.close();
});

test('persists artifacts privately and removes them after a settled job', async () => {
  let stored;
  const { queue, directory } = setup({ task: async (job) => { stored = fs.readFileSync(job.artifactPath, 'utf8'); return { ok: true }; } });
  const job = queue.enqueue({ type: 'task', payload: { private: 'hidden' }, artifact: { name: 'receipt.jpg', buffer: Buffer.from('secret receipt') } });
  await waitFor(() => queue.get(job.id)?.status === 'complete');
  assert.equal(stored, 'secret receipt');
  assert.equal(fs.readdirSync(path.join(directory, 'artifacts')).length, 0);
  const publicJob = queue.get(job.id);
  assert.equal(Object.hasOwn(publicJob, 'payload'), false);
  assert.equal(Object.hasOwn(publicJob, 'artifactPath'), false);
  assert.equal(JSON.stringify(fs.readFileSync(path.join(directory, 'jobs.json'), 'utf8')).includes('secret receipt'), false);
  queue.close();
});


test('exposes a safe chat label without exposing its payload', async () => {
  const { queue } = setup({ chat: async () => ({ text: 'Ready' }) });
  const job = queue.enqueue({ type: 'chat', priority: 'interactive', label: 'Classify this expense', payload: { text: 'Classify this expense', context: { private: true } } });
  await waitFor(() => queue.get(job.id)?.status === 'complete');
  const result = queue.get(job.id);
  assert.equal(result.label, 'Classify this expense');
  assert.deepEqual(result.result, { text: 'Ready' });
  assert.equal(Object.hasOwn(result, 'payload'), false);
  queue.close();
});