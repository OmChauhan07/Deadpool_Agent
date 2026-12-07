/**
 * Responsibility: Backend scheduler that loads persisted schedules on startup, fires due reminders
 * at most once per occurrence, and surfaces overdue reminders after downtime instead of auto-firing.
 */
import { AgentError } from '../result.js';

export class Scheduler {
  /**
   * @param {{ store: any, log: any, now?: () => Date, tickMs?: number, onFire?: (schedule: object) => void }} options
   */
  constructor({ store, log, now, tickMs = 1000, onFire }) {
    this.store = store;
    this.log = log;
    this.now = now ?? (() => new Date());
    this.tickMs = tickMs;
    this.onFire = onFire ?? (() => {});
    this.timer = null;
    this.firing = false;
    /** @type {Set<string>} occurrence keys already handled in this process */
    this.handled = new Set();
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch(() => {
        // A failed tick must never crash the service; the next tick retries.
      });
    }, this.tickMs);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Marks reminders whose time passed while the service was down as `overdue`. */
  async recover() {
    const now = this.now();
    const overdue = [];
    await this.store.update((data) => {
      for (const schedule of data.schedules) {
        if (schedule.status !== 'active') continue;
        if (Date.parse(schedule.runAt) <= now.getTime()) {
          schedule.status = 'overdue';
          overdue.push({ scheduleId: schedule.id, title: schedule.title, runAt: schedule.runAt });
        }
      }
      return data;
    });
    for (const item of overdue) {
      await this.log.append({
        executionId: `recover_${item.scheduleId}`,
        scheduleId: item.scheduleId,
        kind: 'overdue',
        status: 'overdue',
        finishedAt: now.toISOString(),
        resultSummary: `Reminder "${item.title}" came due while the agent was not running.`,
      });
    }
    return overdue;
  }

  /** Single scheduler pass. Exposed for tests; production runs it on a timer. */
  async tick() {
    if (this.firing) return [];
    this.firing = true;
    const fired = [];
    try {
      const now = this.now();
      const due = this.store
        .read()
        .schedules.filter(
          (s) => s.status === 'active' && Date.parse(s.runAt) <= now.getTime() && !this.handled.has(this.occurrenceKey(s)),
        );
      for (const schedule of due) {
        const occurrenceKey = this.occurrenceKey(schedule);
        const claimed = await this.#claim(schedule.id, occurrenceKey);
        if (!claimed) continue;
        const executionId = `exec_sched_${schedule.id}`;
        try {
          await this.log.append({
            executionId,
            scheduleId: schedule.id,
            occurrenceKey,
            kind: 'reminder_fired',
            toolName: 'scheduler',
            status: 'succeeded',
            startedAt: schedule.runAt,
            finishedAt: this.now().toISOString(),
            resultSummary: `Reminder fired: ${schedule.title}`,
          });
          this.onFire(schedule);
          fired.push({ scheduleId: schedule.id, occurrenceKey });
        } catch (err) {
          await this.log.append({
            executionId,
            scheduleId: schedule.id,
            occurrenceKey,
            kind: 'reminder_fired',
            status: 'failed',
            finishedAt: this.now().toISOString(),
            resultSummary: `Reminder "${schedule.title}" could not be delivered.`,
            errorCode: err.code ?? 'notification_failed',
          });
        }
      }
    } finally {
      this.firing = false;
    }
    return fired;
  }

  occurrenceKey(schedule) {
    return `${schedule.id}@${schedule.runAt}`;
  }

  /** Atomically marks a schedule completed so a repeated tick cannot fire it twice. */
  async #claim(scheduleId, occurrenceKey) {
    try {
      await this.store.update((data) => {
        const schedule = data.schedules.find((s) => s.id === scheduleId);
        if (!schedule || schedule.status !== 'active') {
          throw new AgentError('already_handled', 'Schedule already handled.', { status: 409 });
        }
        schedule.status = 'completed';
        schedule.firedAt = this.now().toISOString();
        schedule.firedBy = occurrenceKey;
        return data;
      });
      this.handled.add(occurrenceKey);
      return true;
    } catch (err) {
      if (err instanceof AgentError && err.code === 'already_handled') return false;
      throw err;
    }
  }
}
