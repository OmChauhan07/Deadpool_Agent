/**
 * Responsibility: Shared test harness: temp data directory, config, store, log and app instances.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { JsonStore } from '../src/storage/jsonStore.js';
import { ExecutionLog } from '../src/storage/executionLog.js';

export function testConfig(overrides = {}) {
  return {
    host: '127.0.0.1',
    port: 0,
    dataDir: null,
    llm: { provider: 'rules', ollamaUrl: 'http://127.0.0.1:1', model: 'none', timeoutMs: 100 },
    dictation: { provider: 'local', url: 'http://127.0.0.1:1', timeoutMs: 100, maxBytes: 20 * 1024, supportedFormats: ['wav'] },
    defaultTimezone: 'Asia/Kolkata',
    schedulerTickMs: 100000,
    voiceEnabled: false,
    ...overrides,
  };
}

export async function makeContext({ now, llm = null, config = {}, dictation } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'deadpool-test-'));
  const cfg = testConfig({ dataDir: dir, ...config });
  const store = new JsonStore(dir);
  await store.init();
  const log = new ExecutionLog(dir);
  await log.init();
  const clock = now ?? (() => new Date());
  const app = await buildApp({ config: cfg, store, log, llm, now: clock, ...(dictation ? { dictation } : {}) });
  return { dir, cfg, store, log, app, now: clock };
}

export async function cleanup(ctx) {
  await ctx.app.close();
  await fs.rm(ctx.dir, { recursive: true, force: true });
}
