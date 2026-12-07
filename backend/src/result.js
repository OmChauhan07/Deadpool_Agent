/**
 * Responsibility: Defines the uniform result/error shape used by every service and route
 * so failures are never reported as success.
 */

/**
 * @template T
 * @typedef {{ ok: true, value: T } | { ok: false, error: AgentError }} Result
 */

export class AgentError extends Error {
  /**
   * @param {string} code stable, machine-readable code
   * @param {string} message human-readable explanation
   * @param {{ status?: number, details?: unknown }} [options]
   */
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'AgentError';
    this.code = code;
    this.status = options.status ?? 400;
    this.details = options.details;
  }
}

export const ok = (value) => ({ ok: true, value });
export const fail = (error) => ({ ok: false, error });

export function toAgentError(err) {
  if (err instanceof AgentError) return err;
  return new AgentError('internal_error', err?.message ?? 'Unexpected error', { status: 500 });
}
