/**
 * Responsibility: Hand-written schema validators for the persisted data file, schedules and
 * action plans. Deterministic, dependency-free, and shared by storage, tools and providers.
 */
import { AgentError } from '../result.js';
import { isValidIsoInstant, isValidTimezone } from '../time/zones.js';

const SCHEDULE_STATUSES = ['active', 'paused', 'cancelled', 'completed', 'overdue'];

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireNonEmptyString(value, field, max = 500) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AgentError('validation_failed', `"${field}" must be a non-empty string.`, { status: 422 });
  }
  if (value.length > max) {
    throw new AgentError('validation_failed', `"${field}" is too long (max ${max}).`, { status: 422 });
  }
  return value.trim();
}

function rejectUnknownKeys(object, allowed, field) {
  const unknown = Object.keys(object).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new AgentError('validation_failed', `Unexpected field(s) in ${field}: ${unknown.join(', ')}`, {
      status: 422,
    });
  }
}

export function defaultData() {
  return {
    version: 1,
    profile: { displayName: 'User', timezone: 'Asia/Kolkata' },
    preferences: { approvalRequired: true, voiceEnabled: false },
    schedules: [],
    updatedAt: new Date().toISOString(),
  };
}

/** Full validation of the on-disk data file. Throws AgentError when unusable. */
export function validateDataFile(data) {
  if (!isPlainObject(data)) throw new AgentError('corrupt_data', 'Data file root must be an object.');
  if (data.version !== 1) {
    throw new AgentError('unsupported_version', `Unsupported data version: ${data.version}`, { status: 409 });
  }
  if (!isPlainObject(data.profile)) throw new AgentError('corrupt_data', 'Missing profile object.');
  requireNonEmptyString(data.profile.displayName, 'profile.displayName', 80);
  if (!isValidTimezone(data.profile.timezone)) {
    throw new AgentError('corrupt_data', `Invalid profile.timezone: ${data.profile.timezone}`);
  }
  if (!isPlainObject(data.preferences)) throw new AgentError('corrupt_data', 'Missing preferences object.');
  if (typeof data.preferences.approvalRequired !== 'boolean') {
    throw new AgentError('corrupt_data', 'preferences.approvalRequired must be boolean.');
  }
  if (typeof data.preferences.voiceEnabled !== 'boolean') {
    throw new AgentError('corrupt_data', 'preferences.voiceEnabled must be boolean.');
  }
  if (!Array.isArray(data.schedules)) throw new AgentError('corrupt_data', 'schedules must be an array.');
  data.schedules.forEach((schedule, index) => validateSchedule(schedule, `schedules[${index}]`));
  return data;
}

export function validateSchedule(schedule, field = 'schedule') {
  if (!isPlainObject(schedule)) throw new AgentError('validation_failed', `${field} must be an object.`);
  rejectUnknownKeys(
    schedule,
    ['id', 'type', 'title', 'message', 'runAt', 'timezone', 'status', 'approvalPolicy', 'createdAt', 'firedAt', 'firedBy'],
    field,
  );
  requireNonEmptyString(schedule.id, `${field}.id`, 120);
  if (schedule.type !== 'one_time_reminder') {
    throw new AgentError('validation_failed', `${field}.type must be "one_time_reminder" (v0.1).`);
  }
  requireNonEmptyString(schedule.title, `${field}.title`, 200);
  requireNonEmptyString(schedule.message, `${field}.message`, 500);
  if (!isValidIsoInstant(schedule.runAt)) {
    throw new AgentError('validation_failed', `${field}.runAt must be an ISO-8601 instant.`);
  }
  if (!isValidTimezone(schedule.timezone)) {
    throw new AgentError('validation_failed', `${field}.timezone must be an IANA timezone.`);
  }
  if (!SCHEDULE_STATUSES.includes(schedule.status)) {
    throw new AgentError('validation_failed', `${field}.status must be one of ${SCHEDULE_STATUSES.join(', ')}.`);
  }
  if (schedule.approvalPolicy !== 'approval_required') {
    throw new AgentError('validation_failed', `${field}.approvalPolicy must be "approval_required" (v0.1).`);
  }
  if (!isValidIsoInstant(schedule.createdAt)) {
    throw new AgentError('validation_failed', `${field}.createdAt must be an ISO-8601 instant.`);
  }
  return schedule;
}

export const TOOL_ARGUMENT_SCHEMAS = {
  create_reminder: {
    title: { type: 'string', required: true, max: 200 },
    message: { type: 'string', required: true, max: 500 },
    runAt: { type: 'string', required: true },
    timezone: { type: 'string', required: true },
  },
  list_reminders: {},
  cancel_reminder: {
    scheduleId: { type: 'string', required: false, max: 120 },
    title: { type: 'string', required: false, max: 200 },
  },
};

/** Tools whose execution changes persisted state. Everything else is read-only. */
export const SIDE_EFFECTING_TOOLS = ['create_reminder', 'cancel_reminder'];

export function validateToolArguments(toolName, args) {
  const schema = TOOL_ARGUMENT_SCHEMAS[toolName];
  if (!schema) throw new AgentError('unknown_tool', `Unknown tool: ${toolName}`, { status: 422 });
  if (!isPlainObject(args)) throw new AgentError('validation_failed', 'Tool arguments must be an object.');
  rejectUnknownKeys(args, Object.keys(schema), `${toolName} arguments`);
  const normalized = {};
  for (const [key, rule] of Object.entries(schema)) {
    if (args[key] === undefined) {
      if (rule.required) throw new AgentError('validation_failed', `Missing argument "${key}" for ${toolName}.`);
      continue;
    }
    if (rule.type === 'string') normalized[key] = requireNonEmptyString(args[key], key, rule.max);
  }
  if (normalized.runAt !== undefined && !isValidIsoInstant(normalized.runAt)) {
    throw new AgentError('validation_failed', 'runAt must be an ISO-8601 instant.');
  }
  if (normalized.timezone !== undefined && !isValidTimezone(normalized.timezone)) {
    throw new AgentError('validation_failed', `Unknown timezone: ${normalized.timezone}`);
  }
  if (Object.keys(schema).length > 1 && normalized.scheduleId === undefined && normalized.title === undefined && toolName === 'cancel_reminder') {
    throw new AgentError('validation_failed', 'cancel_reminder needs scheduleId or title.');
  }
  return normalized;
}

const PLAN_STEP_FIELDS = ['id', 'toolName', 'arguments', 'sideEffect', 'summary'];

export function validatePlan(plan) {
  if (!isPlainObject(plan)) throw new AgentError('invalid_plan', 'Plan must be an object.', { status: 422 });
  rejectUnknownKeys(plan, ['status', 'steps', 'question'], 'plan');
  if (!['proposed', 'needs_clarification', 'unsupported'].includes(plan.status)) {
    throw new AgentError('invalid_plan', `Invalid plan status: ${plan.status}`, { status: 422 });
  }
  if (plan.status === 'needs_clarification') {
    requireNonEmptyString(plan.question, 'plan.question');
    return plan;
  }
  if (plan.status === 'unsupported') return plan;
  if (!Array.isArray(plan.steps) || plan.steps.length === 0 || plan.steps.length > 5) {
    throw new AgentError('invalid_plan', 'A proposed plan needs 1-5 steps.', { status: 422 });
  }
  plan.steps.forEach((step, index) => {
    if (!isPlainObject(step)) throw new AgentError('invalid_plan', `Step ${index} must be an object.`);
    rejectUnknownKeys(step, PLAN_STEP_FIELDS, `plan.steps[${index}]`);
    if (typeof step.id !== 'string' || !/^[a-z0-9_-]{1,40}$/.test(step.id)) {
      throw new AgentError('invalid_plan', `Step ${index} has an invalid id.`);
    }
    if (!TOOL_ARGUMENT_SCHEMAS[step.toolName]) {
      throw new AgentError('invalid_plan', `Plan references unregistered tool: ${step.toolName}`, { status: 422 });
    }
    const normalizedArgs = validateToolArguments(step.toolName, step.arguments);
    const expectedEffect = SIDE_EFFECTING_TOOLS.includes(step.toolName) ? 'write' : 'read';
    if (step.sideEffect !== expectedEffect) {
      throw new AgentError('invalid_plan', `Step ${index} declares the wrong side effect for ${step.toolName}.`);
    }
    step.arguments = normalizedArgs;
  });
  return plan;
}
