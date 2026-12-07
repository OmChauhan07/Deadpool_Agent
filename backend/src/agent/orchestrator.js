/**
 * Responsibility: Turns a typed command into a validated, readable plan through the configured LLM
 * provider (falling back to the deterministic parser), and executes approved plans via the registry.
 */
import { randomUUID } from 'node:crypto';
import { AgentError } from '../result.js';
import { validatePlan } from '../schemas/validate.js';
import { parseCommand } from './ruleParser.js';
import { validateProviderIntent } from './provider.js';

function intentToPlan(intent, fallbackQuestion) {
  if (!intent || intent.kind === 'unsupported') {
    return { status: 'unsupported', steps: [] };
  }
  if (intent.kind === 'list_reminders') {
    return {
      status: 'proposed',
      steps: [
        {
          id: 'step_1',
          toolName: 'list_reminders',
          arguments: {},
          sideEffect: 'read',
          summary: 'List the saved reminders',
        },
      ],
    };
  }
  if (intent.kind === 'cancel_reminder') {
    return {
      status: 'proposed',
      steps: [
        {
          id: 'step_1',
          toolName: 'cancel_reminder',
          arguments: intent.scheduleId ? { scheduleId: intent.scheduleId } : { title: intent.title },
          sideEffect: 'write',
          summary: intent.scheduleId ? `Cancel reminder ${intent.scheduleId}` : `Cancel reminder "${intent.title}"`,
        },
      ],
    };
  }
  if (intent.kind === 'create_reminder') {
    return {
      status: 'proposed',
      steps: [
        {
          id: 'step_1',
          toolName: 'create_reminder',
          arguments: {
            title: intent.title,
            message: intent.message ?? intent.title,
            runAt: intent.runAt,
            timezone: intent.timezone,
          },
          sideEffect: 'write',
          summary: `Create reminder "${intent.title}" at ${intent.runAt}`,
        },
      ],
    };
  }
  throw new AgentError('invalid_model_output', `Unsupported intent: ${intent.kind}`, { status: 502 });
}

export class Orchestrator {
  /**
   * @param {{ llm: { name: string, interpretCommand: Function } | null, timezone: () => string, now?: () => Date }} options
   */
  constructor({ llm, timezone, now }) {
    this.llm = llm;
    this.timezone = timezone;
    this.now = now ?? (() => new Date());
  }

  /**
   * @param {string} command
   * @returns {Promise<{ status: string, plan: object, provider: string, notice: string|null, question: string|null }>}
   */
  async planCommand(command) {
    const text = String(command ?? '').trim();
    const timezone = this.timezone();
    const now = this.now();
    const parsed = parseCommand(text, { timezone, now });
    if (parsed.status === 'needs_clarification' && !parsed.intent) {
      return {
        status: 'needs_clarification',
        plan: { status: 'needs_clarification', question: parsed.question },
        provider: 'rules',
        notice: null,
        question: parsed.question,
      };
    }

    let plan;
    let provider = 'rules';
    let notice = null;
    if (this.llm) {
      try {
        const output = await this.llm.interpretCommand({ command: text, timezone, now });
        const intent = validateProviderIntent(output.intent, timezone);
        if (output.status === 'needs_clarification') {
          plan = { status: 'needs_clarification', question: output.question ?? 'Could you clarify the reminder?' };
        } else {
          plan = intentToPlan(intent);
        }
        provider = this.llm.name;
      } catch (err) {
        notice = `Model unavailable or invalid (${err.code ?? 'error'}: ${err.message}); used the built-in parser.`;
      }
    }
    if (!plan) {
      plan = intentToPlan(parsed.intent);
    }
    validatePlan(plan);
    return {
      status: plan.status,
      plan,
      provider,
      notice,
      question: plan.status === 'needs_clarification' ? plan.question : null,
    };
  }

  /**
   * Executes every step of an approved plan in order and reports per-step outcomes.
   * @param {object} plan already validated
   * @param {{ registry: import('../tools/registry.js').ToolRegistry, store: any, log: any, sender: string }} context
   */
  async execute(plan, context) {
    const results = [];
    for (const step of plan.steps) {
      const startedAt = new Date().toISOString();
      const executionId = `exec_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      try {
        const value = await context.registry.execute(step.toolName, step.arguments, {
          store: context.store,
          now: this.now(),
        });
        const finishedAt = new Date().toISOString();
        results.push({ stepId: step.id, status: 'succeeded', value, executionId });
        await context.log.append({
          executionId,
          toolName: step.toolName,
          status: 'succeeded',
          startedAt,
          finishedAt,
          resultSummary: step.summary,
        });
      } catch (err) {
        const finishedAt = new Date().toISOString();
        const code = err.code ?? 'tool_failed';
        results.push({ stepId: step.id, status: 'failed', errorCode: code, message: err.message });
        await context.log.append({
          executionId,
          toolName: step.toolName,
          status: 'failed',
          startedAt,
          finishedAt,
          resultSummary: step.summary,
          errorCode: code,
        });
      }
    }
    const succeeded = results.every((r) => r.status === 'succeeded');
    return { status: succeeded ? 'succeeded' : 'failed', results };
  }
}
