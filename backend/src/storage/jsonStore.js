/**
 * Responsibility: Versioned JSON persistence for agent configuration and schedules with atomic
 * writes, a backup copy, and refusal to overwrite corrupt data.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { AgentError } from '../result.js';
import { defaultData, validateDataFile } from '../schemas/validate.js';

export class JsonStore {
  /**
   * @param {string} dataDir directory that holds agent-data.json
   */
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'agent-data.json');
    this.backupPath = path.join(dataDir, 'agent-data.backup.json');
    this.data = null;
    this.writeChain = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    let raw;
    try {
      raw = await fs.readFile(this.filePath, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      this.data = defaultData();
      await this.#writeAtomic(this.data);
      return this.data;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new AgentError(
        'corrupt_data',
        `Data file is not valid JSON: ${this.filePath}. Fix or move it; it will not be overwritten.`,
        { status: 500 },
      );
    }
    try {
      this.data = validateDataFile(parsed);
    } catch (err) {
      throw new AgentError('corrupt_data', `Data file failed validation (${err.message}). It will not be overwritten.`, {
        status: 500,
      });
    }
    return this.data;
  }

  /** Returns a deep copy so callers cannot mutate state without committing. */
  read() {
    if (!this.data) throw new AgentError('store_not_ready', 'Data store has not been initialised.', { status: 500 });
    return structuredClone(this.data);
  }

  /**
   * Applies a mutation function to a copy, validates it, then persists atomically.
   * If validation or the write fails, in-memory state is unchanged.
   */
  update(mutator) {
    const run = this.writeChain.then(async () => {
      const draft = this.read();
      const next = (await mutator(draft)) ?? draft;
      next.updatedAt = new Date().toISOString();
      validateDataFile(next);
      await this.#writeAtomic(next);
      this.data = next;
      return structuredClone(next);
    });
    this.writeChain = run.catch(() => {});
    return run;
  }

  async #writeAtomic(data) {
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    const payload = `${JSON.stringify(data, null, 2)}\n`;
    await fs.writeFile(tmpPath, payload, 'utf8');
    try {
      await fs.copyFile(this.filePath, this.backupPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    await fs.rename(tmpPath, this.filePath);
  }
}
