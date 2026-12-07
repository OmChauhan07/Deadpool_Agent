/**
 * Responsibility: In-memory approval requests for planned actions. Approval is bound to a hash of
 * the exact plan so any parameter change invalidates it; approvals expire and are single-use.
 */
import { createHash, randomUUID } from 'node:crypto';
import { AgentError } from '../result.js';
import { validatePlan } from '../schemas/validate.js';

export function planFingerprint(plan) {
  const canonical = JSON.stringify({
    status: plan.status,
    steps: plan.steps.map((step) => ({
      toolName: step.toolName,
      arguments: Object.fromEntries(Object.entries(step.arguments).sort(([a], [b]) => a.localeCompare(b))),
    })),
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export class ApprovalService {
  /** @param {{ ttlMs?: number, now?: () => Date }} [options] */
  constructor(options = {}) {
    this.ttlMs = options.ttlMs ?? 10 * 60 * 1000;
    this.now = options.now ?? (() => new Date());
    /** @type {Map<string, object>} */
    this.pending = new Map();
  }

  /** Registers a proposed plan and returns a public view of the approval request. */
  create(request, command, plan) {
    validatePlan(plan);
    if (plan.status !== 'proposed') {
      throw new AgentError('approval_not_required', `Plan status ${plan.status} needs no approval.`, {
        status: 409,
      });
    }
    const approvalId = `approval_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const createdAt = this.now();
    const record = {
      approvalId,
      fingerprint: planFingerprint(plan),
      command,
      plan,
      createdAt: createdAt.toISOString(),
      expiresAt: new Date(createdAt.getTime() + this.ttlMs).toISOString(),
    };
    this.pending.set(approvalId, record);
    return this.#publicView(record);
  }

  /**
   * Consumes a pending approval: returns the exact plan it was granted for.
   * @param {string} approvalId
   * @param {'approve'|'reject'} decision
   * @param {{ plan?: object }} [submitted]
   */
  decide(approvalId, decision, submitted = {}) {
    const record = this.pending.get(approvalId);
    if (!record) {
      throw new AgentError('approval_not_found', 'Approval is unknown or already used.', { status: 404 });
    }
    if (this.now().getTime() > Date.parse(record.expiresAt)) {
      this.pending.delete(approvalId);
      throw new AgentError('approval_expired', 'This approval has expired; send the command again.', {
        status: 410,
      });
    }
    if (submitted.plan) {
      const submittedFingerprint = planFingerprint(validatePlan(submitted.plan));
      if (submittedFingerprint !== record.fingerprint) {
        this.pending.delete(approvalId);
        throw new AgentError(
          'approval_mismatch',
          'The plan differs from the one shown for approval. A changed plan requires a new approval.',
          { status: 409 },
        );
      }
    }
    this.pending.delete(approvalId);
    return { decision, plan: record.plan, command: record.command };
  }

  #publicView(record) {
    return {
      approvalId: record.approvalId,
      plan: record.plan,
      command: record.command,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
    };
  }
}
