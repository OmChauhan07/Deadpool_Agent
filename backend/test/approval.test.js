/**
 * Responsibility: Tests that approval is bound to the exact plan, single-use, and expiring.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ApprovalService, planFingerprint } from '../src/approval/approvalService.js';

const plan = {
  status: 'proposed',
  steps: [
    {
      id: 'step_1',
      toolName: 'create_reminder',
      arguments: { title: 'drink water', message: 'drink water', runAt: '2026-12-07T23:00:00+05:30', timezone: 'Asia/Kolkata' },
      sideEffect: 'write',
      summary: 'Create reminder',
    },
  ],
};

test('approve returns the exact approved plan', () => {
  const svc = new ApprovalService();
  const review = svc.create({}, 'cmd', plan);
  const granted = svc.decide(review.approvalId, 'approve');
  assert.deepEqual(granted.plan, plan);
});

test('approvals are single-use', () => {
  const svc = new ApprovalService();
  const review = svc.create({}, 'cmd', plan);
  svc.decide(review.approvalId, 'reject');
  assert.throws(() => svc.decide(review.approvalId, 'approve'), /unknown or already used/);
});

test('a changed plan is rejected', () => {
  const svc = new ApprovalService();
  const review = svc.create({}, 'cmd', plan);
  const tampered = structuredClone(plan);
  tampered.steps[0].arguments.runAt = '2026-12-07T23:30:00+05:30';
  assert.throws(() => svc.decide(review.approvalId, 'approve', { plan: tampered }), /differs/);
});

test('fingerprint ignores key order', () => {
  const reordered = structuredClone(plan);
  const a = reordered.steps[0].arguments;
  reordered.steps[0].arguments = { timezone: a.timezone, runAt: a.runAt, message: a.message, title: a.title };
  assert.equal(planFingerprint(reordered), planFingerprint(plan));
});

test('approvals expire', () => {
  let t = 0;
  const svc = new ApprovalService({ ttlMs: 1000, now: () => new Date(t) });
  const review = svc.create({}, 'cmd', plan);
  t = 2000;
  assert.throws(() => svc.decide(review.approvalId, 'approve'), /expired/);
});

test('read-only plans need no approval', () => {
  const svc = new ApprovalService();
  assert.throws(() => svc.create({}, 'cmd', { status: 'unsupported', steps: [] }), /needs no approval/);
});
