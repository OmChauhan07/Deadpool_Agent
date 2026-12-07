/**
 * Responsibility: Loads and validates runtime configuration from environment variables
 * with safe local-only defaults.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, '..');

function intFromEnv(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boolFromEnv(value, fallback) {
  if (value === undefined) return fallback;
  return /^(1|true|yes)$/i.test(value);
}

export function loadConfig(env = process.env) {
  const provider = (env.LLM_PROVIDER ?? 'ollama').toLowerCase();
  if (!['ollama', 'rules'].includes(provider)) {
    throw new Error(`Invalid LLM_PROVIDER "${provider}". Use "ollama" or "rules".`);
  }

  return {
    host: env.HOST ?? '127.0.0.1',
    port: intFromEnv(env.PORT, 4317),
    dataDir: path.resolve(backendRoot, env.DATA_DIR ?? '../data'),
    llm: {
      provider,
      ollamaUrl: env.OLLAMA_URL ?? 'http://127.0.0.1:11434',
      model: env.OLLAMA_MODEL ?? 'lfm3:1.7b',
      timeoutMs: intFromEnv(env.OLLAMA_TIMEOUT_MS, 30000),
    },
    defaultTimezone: env.DEFAULT_TIMEZONE ?? 'Asia/Kolkata',
    schedulerTickMs: intFromEnv(env.SCHEDULER_TICK_MS, 1000),
    voiceEnabled: boolFromEnv(env.VOICE_ENABLED, false),
  };
}
