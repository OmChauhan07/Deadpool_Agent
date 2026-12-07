/**
 * Responsibility: Process entrypoint: loads config, initialises storage, recovers overdue reminders,
 * starts the scheduler and serves the agent API on loopback.
 */
import { loadConfig } from './config.js';
import { buildApp } from './app.js';
import { OllamaProvider } from './agent/ollamaProvider.js';
import { JsonStore } from './storage/jsonStore.js';
import { ExecutionLog } from './storage/executionLog.js';

async function main() {
  const config = loadConfig();
  const store = new JsonStore(config.dataDir);
  await store.init();
  const log = new ExecutionLog(config.dataDir);
  await log.init();

  const llm =
    config.llm.provider === 'ollama'
      ? new OllamaProvider({
          baseUrl: config.llm.ollamaUrl,
          model: config.llm.model,
          timeoutMs: config.llm.timeoutMs,
        })
      : null;

  const app = await buildApp({ config, store, log, llm });
  const overdue = await app.services.scheduler.recover();
  app.services.scheduler.start();

  await app.listen({ host: config.host, port: config.port });
  console.log(`Agent API listening on http://${config.host}:${config.port}`);
  console.log(`Provider: ${llm ? llm.name : 'rules (deterministic)'} | data: ${config.dataDir}`);
  console.log(`Dictation STT: ${config.dictation.provider} (${config.dictation.url})`);
  if (overdue.length > 0) {
    console.log(`${overdue.length} reminder(s) came due while the agent was offline and need review.`);
  }

  const shutdown = async () => {
    app.services.scheduler.stop();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start agent:', err.message);
  process.exit(1);
});
