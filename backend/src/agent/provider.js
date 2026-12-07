/**
 * Responsibility: Defines the LLM provider interface and the schemas shared by every provider;
 * model output is always parsed and validated, never trusted raw.
 */
import { AgentError } from '../result.js';
import { validateToolArguments } from '../schemas/validate.js';

export const PROVIDER_JSON_SCHEMA = {
  type: 'object',
  required: ['status', 'intent'],
  properties: {
    status: { enum: ['proposed', 'needs_clarification', 'unsupported'] },
    question: { type: 'string' },
    intent: {
      type: 'object',
      required: ['kind'],
      properties: {
        kind: { enum: ['create_reminder', 'list_reminders', 'cancel_reminder', 'unsupported'] },
        title: { type: 'string' },
        message: { type: 'string' },
        runAt: { type: 'string', description: 'ISO-8601 instant with offset' },
        timezone: { type: 'string', description: 'IANA timezone' },
      },
    },
  },
};

/**
 * @typedef {{ name: string, interpretCommand(input: {command: string, timezone: string, now: Date}): Promise<object> }} LlmProvider
 */

/** Validates the intent object a provider returned. Throws AgentError on bad shapes. */
export function validateProviderIntent(intent, timezone) {
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) {
    throw new AgentError('invalid_model_output', 'Model output is not an object.', { status: 502 });
  }
  const allowed = ['kind', 'title', 'message', 'runAt', 'timezone', 'scheduleId', 'dateWasExplicit'];
  const unknown = Object.keys(intent).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new AgentError('invalid_model_output', `Model output has unexpected fields: ${unknown.join(', ')}`, {
      status: 502,
    });
  }
  if (intent.kind === 'create_reminder') {
    validateToolArguments('create_reminder', {
      title: intent.title,
      message: intent.message ?? intent.title,
      runAt: intent.runAt,
      timezone: intent.timezone ?? timezone,
    });
    if (Date.parse(intent.runAt) <= Date.now()) {
      throw new AgentError('invalid_model_output', 'Model proposed a time in the past.', { status: 502 });
    }
  } else if (!['list_reminders', 'cancel_reminder', 'unsupported'].includes(intent.kind)) {
    throw new AgentError('invalid_model_output', `Unknown intent kind: ${intent.kind}`, { status: 502 });
  }
  return intent;
}
