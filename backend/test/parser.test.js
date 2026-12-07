/**
 * Responsibility: Tests for the deterministic command parser and timezone conversion.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../src/agent/ruleParser.js';
import { zonedWallClockToIso } from '../src/time/zones.js';

// 2026-12-07 19:00 in Asia/Kolkata = 13:30 UTC.
const NOW = new Date('2026-12-07T13:30:00Z');
const opts = { timezone: 'Asia/Kolkata', now: NOW };

test('converts wall clock to offset-bearing ISO', () => {
  const r = zonedWallClockToIso({ year: 2026, month: 12, day: 7, hour: 20, minute: 0 }, 'Asia/Kolkata');
  assert.equal(r.iso, '2026-12-07T20:00:00+05:30');
  assert.equal(r.utcMs, Date.UTC(2026, 11, 7, 14, 30));
});

test('rejects impossible calendar dates', () => {
  assert.throws(() => zonedWallClockToIso({ year: 2026, month: 2, day: 30, hour: 9, minute: 0 }, 'Asia/Kolkata'));
});

test('parses "remind me at 8 PM to drink water"', () => {
  const r = parseCommand('Remind me at 8 PM to drink water', opts);
  assert.equal(r.status, 'proposed');
  assert.equal(r.intent.kind, 'create_reminder');
  assert.equal(r.intent.runAt, '2026-12-07T20:00:00+05:30');
  assert.equal(r.intent.title, 'drink water');
});

test('rolls an already-passed clock time to the next day', () => {
  const r = parseCommand('Remind me at 7 PM to stretch', opts);
  assert.equal(r.intent.runAt, '2026-12-08T19:00:00+05:30');
});

test('does not silently roll past times when the user said today', () => {
  const r = parseCommand('Remind me today at 7 PM to stretch', opts);
  assert.equal(r.status, 'needs_clarification');
});

test('parses relative minutes', () => {
  const r = parseCommand('Remind me in 15 minutes to check the oven', opts);
  assert.equal(r.intent.runAt, '2026-12-07T19:15:00+05:30');
});

test('parses tomorrow with 24h clock', () => {
  const r = parseCommand('Remind me tomorrow at 09:30 to call mom', opts);
  assert.equal(r.intent.runAt, '2026-12-08T09:30:00+05:30');
});

test('asks for a time when missing', () => {
  assert.equal(parseCommand('Remind me to drink water', opts).status, 'needs_clarification');
});

test('marks non-reminder requests unsupported', () => {
  assert.equal(parseCommand('Open notepad and type hello', opts).status, 'unsupported');
});

test('parses list and cancel intents', () => {
  assert.equal(parseCommand('show my reminders', opts).intent.kind, 'list_reminders');
  assert.equal(parseCommand('cancel the reminder drink water', opts).intent.kind, 'cancel_reminder');
});
