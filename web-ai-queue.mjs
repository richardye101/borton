import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { RetryableError } from './retry-queue.mjs';

const DAY = 86_400_000;
const HISTORY_LIMIT = 200;
const DELAYS = [60_000, 300_000, 900_000, 3_600_000];
const priorities = { interactive: 0, background: 1 };

const publicJob = ({ payload, artifactPath, ...job }) => structuredClone(job);

export function createWebAiQueue({ filePath, artifactDir, handlers, now = Date.now } = {}) {
  if (!filePath || !artifactDir || !handlers || typeof handlers !== 'object') throw new Error('filePath, artifactDir, and handlers are required.');
  let state = { version: 1, jobs: [] };
  let running = null;
  let timer = null;
  let closed = false;

  if (fs.existsSync(filePath)) state = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (state.version !== 1 || !Array.isArray(state.jobs)) throw new Error('Invalid web AI queue; preserve the file before recovery.');
  for (const job of state.jobs) if (job.status === 'running') { job.status = 'retry'; job.nextAt = now(); }

  const save = () => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const temporary = `${filePath}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(temporary, filePath);
  };
  const removeArtifact = (job) => {
    if (!job.artifactPath) return;
    fs.rmSync(job.artifactPath, { force: true });
    delete job.artifactPath;
  };
  const trim = () => {
    const settled = state.jobs.filter((job) => job.status === 'complete' || job.status === 'failed').sort((left, right) => (left.finishedAt || 0) - (right.finishedAt || 0));
    while (settled.length > HISTORY_LIMIT) {
      const job = settled.shift();
      removeArtifact(job);
      state.jobs.splice(state.jobs.indexOf(job), 1);
    }
  };
  const next = () => state.jobs.filter((job) => ['queued', 'retry'].includes(job.status) && job.nextAt <= now())
    .sort((left, right) => (priorities[left.priority] ?? priorities.background) - (priorities[right.priority] ?? priorities.background) || left.createdAt - right.createdAt)[0];
  const schedule = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (closed || running) return;
    const jobs = state.jobs.filter((job) => ['queued', 'retry'].includes(job.status));
    if (!jobs.length) return;
    const nextAt = Math.min(...jobs.map((job) => job.nextAt));
    timer = setTimeout(() => { timer = null; void run(); }, Math.max(0, nextAt - now()));
    timer.unref?.();
  };
  const process = async (job) => {
    job.status = 'running'; job.attempts += 1; delete job.lastError; delete job.nextAt; save();
    try {
      const result = await handlers[job.type]({ ...job, artifactPath: job.artifactPath });
      job.status = 'complete'; job.result = structuredClone(result); job.finishedAt = now(); removeArtifact(job);
    } catch (error) {
      job.lastError = String(error?.message || 'AI request failed.').slice(0, 512);
      if (error instanceof RetryableError && now() - job.createdAt < DAY) {
        job.status = 'retry';
        job.nextAt = now() + Math.max(DELAYS[Math.min(job.attempts - 1, DELAYS.length - 1)], error.retryAfterMs || 0);
      } else {
        job.status = 'failed'; job.finishedAt = now(); removeArtifact(job);
      }
    }
    trim(); save();
  };
  const run = async () => {
    if (running) return running;
    running = (async () => { for (let job; (job = next());) await process(job); })().finally(() => { running = null; schedule(); });
    return running;
  };

  fs.mkdirSync(artifactDir, { recursive: true, mode: 0o700 });
  save();
  queueMicrotask(() => { void run(); });
  return {
    enqueue({ type, priority = 'background', label, payload = {}, artifact } = {}) {
      if (typeof type !== 'string' || typeof handlers[type] !== 'function') throw new Error('Choose a supported AI job type.');
      if (!Object.hasOwn(priorities, priority)) throw new Error('Choose a supported AI job priority.');
      const id = randomUUID();
      let artifactPath;
      if (artifact) {
        if (!Buffer.isBuffer(artifact.buffer)) throw new Error('AI job artifact must be a buffer.');
        artifactPath = path.join(artifactDir, id);
        fs.writeFileSync(artifactPath, artifact.buffer, { mode: 0o600 });
      }
      const job = { id, type, priority, ...(typeof label === 'string' && label && { label }), payload: structuredClone(payload), ...(artifactPath && { artifactPath }), createdAt: now(), nextAt: now(), attempts: 0, status: 'queued' };
      state.jobs.push(job); save(); void run();
      return publicJob(job);
    },
    get(id) { const job = state.jobs.find((entry) => entry.id === id); return job ? publicJob(job) : null; },
    list() { return state.jobs.map(publicJob); },
    run,
    close() { closed = true; if (timer) clearTimeout(timer); timer = null; },
  };
}
