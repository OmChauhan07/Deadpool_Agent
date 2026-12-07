/**
 * Responsibility: Tests that config shapes match what their consumers expect, so the real
 * entrypoint wiring (skipped by tests that inject fakes) cannot drift.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { OllamaProvider } from '../src/agent/ollamaProvider.js';

test('default config selects ollama and exposes the fields the provider needs', () => {
  const config = loadConfig({});
  assert.equal(config.llm.provider, 'ollama');
  assert.equal(typeof config.llm.ollamaUrl, 'string');
  assert.equal(typeof config.llm.model, 'string');
  assert.equal(config.host, '127.0.0.1');
});

test('an OllamaProvider can be built from config.llm without throwing', () => {
  const { llm } = loadConfig({});
  const provider = new OllamaProvider({ baseUrl: llm.ollamaUrl, model: llm.model, timeoutMs: llm.timeoutMs });
  assert.equal(provider.name, `ollama:${llm.model}`);
});

test('rules provider value is accepted; unknown values are rejected', () => {
  assert.equal(loadConfig({ LLM_PROVIDER: 'rules' }).llm.provider, 'rules');
  assert.throws(() => loadConfig({ LLM_PROVIDER: 'openai' }), /Invalid LLM_PROVIDER/);
});

test('an unreachable Ollama surfaces a provider_unavailable error', async () => {
  const provider = new OllamaProvider({ baseUrl: 'http://127.0.0.1:1', model: 'none', timeoutMs: 200 });
  await assert.rejects(
    () => provider.interpretCommand({ command: 'hi', timezone: 'Asia/Kolkata', now: new Date() }),
    (err) => err.code === 'provider_unavailable',
  );
});
