/**
 * Responsibility: Builds the dictation dependency (provider adapter or null) from configuration,
 * so app wiring and process entrypoint share one construction path.
 */
import { HttpSttProvider } from './sttProvider.js';

export function createDictation(config, { fetchImpl } = {}) {
  if (!config.dictation.provider) return { stt: null, maxBytes: config.dictation.maxBytes };
  return {
    stt: new HttpSttProvider({
      baseUrl: config.dictation.url,
      timeoutMs: config.dictation.timeoutMs,
      fetchImpl,
    }),
    maxBytes: config.dictation.maxBytes,
  };
}
