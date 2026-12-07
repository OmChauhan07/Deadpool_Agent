/**
 * Responsibility: Append-only JSON Lines execution/approval log with a bounded retention limit
 * and no secrets; supports reading and clearing from the API.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { AgentError } from '../result.js';

const MAX_RECORDS = 500;

function toLine(record) {
  const safe = {
    executionId: record.executionId,
    scheduleId: record.scheduleId ?? null,
    occurrenceKey: record.occurrenceKey ?? null,
    toolName: record.toolName ?? null,
    kind: record.kind ?? 'execution',
    status: record.status,
    startedAt: record.startedAt ?? null,
    finishedAt: record.finishedAt ?? null,
    resultSummary: typeof record.resultSummary === 'string' ? record.resultSummary.slice(0, 500) : null,
    errorCode: record.errorCode ?? null,
  };
  return `${JSON.stringify(safe)}\n`;
}

export class ExecutionLog {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'execution-log.jsonl');
    this.chain = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    try {
      await fs.access(this.filePath);
    } catch {
      await fs.writeFile(this.filePath, '', 'utf8');
    }
  }

  append(record) {
    const run = this.chain.then(async () => {
      await fs.appendFile(this.filePath, toLine(record), 'utf8');
      await this.#trimIfNeeded();
      return record;
    });
    this.chain = run.catch(() => {});
    return run;
  }

  async list(limit = 50) {
    let raw;
    try {
      raw = await fs.readFile(this.filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
    const records = [];
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        records.push(JSON.parse(line));
      } catch {
        // Skip a torn line rather than failing the whole log.
      }
    }
    return records.slice(-limit).reverse();
  }

  async clear() {
    await this.chain;
    await fs.writeFile(this.filePath, '', 'utf8');
  }

  async #trimIfNeeded() {
    const raw = await fs.readFile(this.filePath, 'utf8');
    const lines = raw.split('\n').filter(Boolean);
    if (lines.length <= MAX_RECORDS) return;
    await fs.writeFile(this.filePath, `${lines.slice(-MAX_RECORDS).join('\n')}\n`, 'utf8');
  }
}

export { AgentError };
