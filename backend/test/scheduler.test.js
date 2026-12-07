/**
 * Responsibility: Tests for the scheduler: due firing, duplicate prevention, and restart recovery.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeContext, cleanup } from './helpers.js';
import { Scheduler } from '../src/scheduler/scheduler.js';

function seed(store, runAt) {
  return store.update((d) => {
    d.schedules.push({
      id: 'schedule_test1',
      type: 'one_time_reminder',
      title: 'test',
      message: 'test',
      runAt,
      timezone: 'Asia/Kolkata',
      status: 'active',
      approvalPolicy: 'approval_required',
      createdAt: '2026-12-07T13:00:00.000Z',
    });
    return d;
  });
}

test('fires a due reminder exactly once', async () => {
  const ctx = await makeContext();
  const fired = [];
  const scheduler = new Scheduler({ store: ctx.store, log: ctx.log, onFire: (s) => fired.push(s.id) });
  await seed(ctx.store, '2026-12-07T13:00:00.000Z');
  const first = await scheduler.tick();
  const second = await scheduler.tick();
  assert.equal(first.length, 1);
  assert.equal(second.length, 0);
  assert.deepEqual(fired, ['schedule_test1']);
  assert.equal(ctx.store.read().schedules[0].status, 'completed');
  const entries = await ctx.log.list();
  assert.equal(entries.filter((e) => e.kind === 'reminder_fired').length, 1);
  await cleanup(ctx);
});

test('restart recovery marks missed reminders overdue without firing them', async () => {
  const ctx = await makeContext();
  await seed(ctx.store, '2026-12-07T10:00:00.000Z');
  const scheduler = new Scheduler({ store: ctx.store, log: ctx.log });
  const overdue = await scheduler.recover();
  assert.equal(overdue.length, 1);
  assert.equal(ctx.store.read().schedules[0].status, 'overdue');
  assert.equal((await scheduler.tick()).length, 0);
  const entries = await ctx.log.list();
  assert.equal(entries[0].kind, 'overdue');
  await cleanup(ctx);
});

test('future reminders are untouched', async () => {
  const ctx = await makeContext();
  await seed(ctx.store, '2099-01-01T00:00:00.000Z');
  const scheduler = new Scheduler({ store: ctx.store, log: ctx.log });
  assert.equal((await scheduler.tick()).length, 0);
  assert.equal(ctx.store.read().schedules[0].status, 'active');
  await cleanup(ctx);
});
