/**
 * Responsibility: End-to-end API tests through Fastify inject: settings, approvals, validation, fallback.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeContext, cleanup } from './helpers.js';

async function plan(ctx, command) {
  const res = await ctx.app.inject({ method: 'POST', url: '/api/commands', payload: { command } });
  return { status: res.statusCode, body: res.json() };
}

async function decide(ctx, approvalId, decision, extra = {}) {
  const res = await ctx.app.inject({
    method: 'POST',
    url: `/api/approvals/${approvalId}/${decision}`,
    payload: extra,
  });
  return { status: res.statusCode, body: res.json() };
}

test('health reports provider and timezone', async () => {
  const ctx = await makeContext();
  const res = await ctx.app.inject({ method: 'GET', url: '/health' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().status, 'ok');
  assert.equal(res.json().timezone, 'Asia/Kolkata');
  await cleanup(ctx);
});

test('settings can be read and updated, approval cannot be disabled', async () => {
  const ctx = await makeContext();
  const put = await ctx.app.inject({
    method: 'PUT',
    url: '/api/settings',
    payload: { profile: { displayName: 'Alex', timezone: 'Europe/Berlin' }, preferences: { voiceEnabled: true } },
  });
  assert.equal(put.statusCode, 200);
  assert.equal(put.json().profile.timezone, 'Europe/Berlin');
  const bad = await ctx.app.inject({ method: 'PUT', url: '/api/settings', payload: { preferences: { approvalRequired: false } } });
  assert.equal(bad.statusCode, 422);
  const badTz = await ctx.app.inject({ method: 'PUT', url: '/api/settings', payload: { profile: { timezone: 'Mars/Base' } } });
  assert.equal(badTz.statusCode, 422);
  await cleanup(ctx);
});

test('rejecting a plan creates no schedule', async () => {
  const ctx = await makeContext();
  const p = await plan(ctx, 'Remind me in 30 minutes to stretch');
  assert.equal(p.status, 200);
  assert.equal(p.body.status, 'proposed');
  const r = await decide(ctx, p.body.approval.approvalId, 'reject');
  assert.equal(r.body.status, 'rejected');
  const schedules = (await ctx.app.inject({ method: 'GET', url: '/api/schedules' })).json();
  assert.equal(schedules.schedules.length, 0);
  await cleanup(ctx);
});

test('approving creates exactly one schedule and logs success', async () => {
  const ctx = await makeContext();
  const p = await plan(ctx, 'Remind me in 45 minutes to drink water');
  const id = p.body.approval.approvalId;
  const a = await decide(ctx, id, 'approve');
  assert.equal(a.body.status, 'succeeded');
  const schedules = (await ctx.app.inject({ method: 'GET', url: '/api/schedules' })).json();
  assert.equal(schedules.schedules.length, 1);
  assert.equal(schedules.schedules[0].status, 'active');
  const repeat = await decide(ctx, id, 'approve');
  assert.equal(repeat.status, 404);
  const activity = (await ctx.app.inject({ method: 'GET', url: '/api/activity' })).json();
  assert.ok(activity.entries.some((e) => e.status === 'succeeded'));
  assert.ok(activity.entries.some((e) => e.kind === 'approval_requested'));
  await cleanup(ctx);
});

test('tampered plan cannot be approved', async () => {
  const ctx = await makeContext();
  const p = await plan(ctx, 'Remind me at 11:55 PM to walk');
  const tampered = structuredClone(p.body.approval.plan);
  tampered.steps[0].arguments.runAt = '2026-12-09T10:00:00+05:30';
  const r = await decide(ctx, p.body.approval.approvalId, 'approve', { plan: tampered });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'approval_mismatch');
  const schedules = (await ctx.app.inject({ method: 'GET', url: '/api/schedules' })).json();
  assert.equal(schedules.schedules.length, 0);
  await cleanup(ctx);
});

test('clarification and unsupported commands are not approvable', async () => {
  const ctx = await makeContext();
  const clarify = await plan(ctx, 'Remind me to stretch');
  assert.equal(clarify.body.status, 'needs_clarification');
  assert.equal(clarify.body.approval, undefined);
  const unsupported = await plan(ctx, 'Delete my downloads folder');
  assert.equal(unsupported.body.status, 'unsupported');
  await cleanup(ctx);
});

test('list_reminders executes without side effects', async () => {
  const ctx = await makeContext();
  const p = await plan(ctx, 'show my reminders');
  const a = await decide(ctx, p.body.approval.approvalId, 'approve');
  assert.equal(a.body.status, 'succeeded');
  assert.deepEqual(a.body.results[0].value.reminders, []);
  await cleanup(ctx);
});

test('a failing model falls back to the deterministic parser', async () => {
  const brokenLlm = {
    name: 'broken',
    interpretCommand: async () => {
      throw Object.assign(new Error('ollama down'), { code: 'provider_unavailable' });
    },
  };
  const ctx = await makeContext({ llm: brokenLlm });
  const p = await plan(ctx, 'Remind me in 10 minutes to test');
  assert.equal(p.body.status, 'proposed');
  assert.equal(p.body.provider, 'rules');
  assert.match(p.body.notice, /built-in parser/);
  await cleanup(ctx);
});

test('model output referencing an unknown capability is rejected by validation', async () => {
  const evilLlm = {
    name: 'evil',
    interpretCommand: async () => ({ status: 'proposed', intent: { kind: 'run_shell', command: 'del /s' } }),
  };
  const ctx = await makeContext({ llm: evilLlm });
  const p = await plan(ctx, 'Remind me in 10 minutes to test');
  assert.equal(p.body.status, 'proposed');
  assert.equal(p.body.plan.steps[0].toolName, 'create_reminder');
  assert.match(p.body.notice, /invalid_model_output/);
  await cleanup(ctx);
});
