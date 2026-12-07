/**
 * Responsibility: Fastify application factory: wires storage, orchestrator, scheduler and routes and
 * exposes the agent over loopback-only HTTP. No side effects on import, so tests can build it.
 */
import Fastify from 'fastify';
import { Orchestrator } from './agent/orchestrator.js';
import { ApprovalService } from './approval/approvalService.js';
import { Scheduler } from './scheduler/scheduler.js';
import { ToolRegistry } from './tools/registry.js';
import { registerRoutes } from './routes/index.js';
import { createDictation } from './dictation/index.js';

export async function buildApp(deps) {
  const { config, store, log, llm = null, now = () => new Date() } = deps;
  const dictation = deps.dictation ?? createDictation(config);
  const registry = new ToolRegistry();
  const orchestrator = new Orchestrator({
    llm,
    timezone: () => store.read().profile.timezone ?? config.defaultTimezone,
    now,
  });
  const approvals = deps.approvals ?? new ApprovalService({ now });
  const firedReminders = [];
  const scheduler =
    deps.scheduler ??
    new Scheduler({
      store,
      log,
      now,
      tickMs: config.schedulerTickMs,
      onFire: (schedule) => firedReminders.push({ scheduleId: schedule.id, title: schedule.title }),
    });

  const app = Fastify({ logger: false });
  app.decorate('services', {
    config,
    store,
    log,
    registry,
    orchestrator,
    approvals,
    scheduler,
    firedReminders,
    dictation,
    logger: null,
  });

  app.setErrorHandler((error, _request, reply) => {
    const status = error.statusCode ?? error.status ?? 500;
    reply.status(status).send({
      error: { code: error.code ?? 'internal_error', message: error.message },
    });
  });

  registerRoutes(app);
  return app;
}
