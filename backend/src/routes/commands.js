/**
 * Responsibility: Command and approval endpoints: plan a typed command, then approve or reject the
 * exact plan and execute it only after approval.
 */
import { AgentError } from '../result.js';

export function registerCommandRoutes(app) {
  app.post('/api/commands', async (request, reply) => {
    const { command } = request.body ?? {};
    if (typeof command !== 'string' || command.trim().length === 0) {
      return reply.status(422).send({ error: { code: 'validation_failed', message: 'command is required.' } });
    }
    const { orchestrator, approvals, log } = app.services;
    const planned = await orchestrator.planCommand(command);
    const base = { status: planned.status, plan: planned.plan, provider: planned.provider, notice: planned.notice };

    if (planned.status === 'needs_clarification') {
      return { ...base, question: planned.question };
    }
    if (planned.status === 'unsupported') {
      return { ...base, message: 'I can only manage reminders in this prototype.' };
    }
    const review = approvals.create(request, command.trim(), planned.plan);
    await log.append({
      executionId: `approval_${review.approvalId}`,
      kind: 'approval_requested',
      status: 'pending_approval',
      startedAt: review.createdAt,
      resultSummary: planned.plan.steps.map((s) => s.summary).join('; '),
    });
    return { ...base, approval: review };
  });

  app.post('/api/approvals/:approvalId/:decision', async (request, reply) => {
    const { approvalId, decision } = request.params;
    if (!['approve', 'reject'].includes(decision)) {
      return reply.status(404).send({ error: { code: 'not_found', message: 'Unknown decision.' } });
    }
    const { approvals, orchestrator, log, store, registry } = app.services;
    let granted;
    try {
      granted = approvals.decide(approvalId, decision, { plan: request.body?.plan });
    } catch (err) {
      if (err instanceof AgentError) {
        return reply.status(err.status).send({ error: { code: err.code, message: err.message } });
      }
      throw err;
    }

    if (decision === 'reject') {
      await log.append({
        executionId: `exec_rejected_${approvalId}`,
        kind: 'approval_rejected',
        status: 'rejected',
        finishedAt: new Date().toISOString(),
        resultSummary: `Rejected: ${granted.plan.steps.map((s) => s.summary).join('; ')}`,
      });
      return { status: 'rejected', executed: false, message: 'Rejected. Nothing was executed.' };
    }

    const outcome = await orchestrator.execute(granted.plan, { registry, store, log });
    return {
      status: outcome.status,
      executed: true,
      results: outcome.results,
      // Reflect stored state back so the UI shows what actually happened, not what was intended.
      schedules: outcome.results.some((r) => r.value?.reminders)
        ? outcome.results.find((r) => r.value?.reminders).value.reminders
        : undefined,
    };
  });
}
