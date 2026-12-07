/**
 * Responsibility: The single v0.1 side-effecting tool: creates a validated one-time reminder in the
 * JSON store. Never touches the filesystem or the shell directly.
 */
import { randomUUID } from 'node:crypto';
import { AgentError } from '../result.js';

export const createReminderTool = {
  name: 'create_reminder',
  description: 'Creates a one-time reminder that fires once at the given local time.',
  permission: 'write',
  sideEffect: 'write',

  /**
   * @param {{ title: string, message: string, runAt: string, timezone: string }} args
   * @param {{ store: import('../storage/jsonStore.js').JsonStore, now?: Date }} context
   */
  async execute(args, context) {
    const now = context.now ?? new Date();
    if (Date.parse(args.runAt) <= now.getTime()) {
      throw new AgentError('time_in_past', 'The reminder time is in the past.', { status: 422 });
    }
    const schedule = {
      id: `schedule_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      type: 'one_time_reminder',
      title: args.title,
      message: args.message,
      runAt: args.runAt,
      timezone: args.timezone,
      status: 'active',
      approvalPolicy: 'approval_required',
      createdAt: now.toISOString(),
    };
    await context.store.update((data) => {
      data.schedules.push(schedule);
      return data;
    });
    return { scheduleId: schedule.id, runAt: schedule.runAt, title: schedule.title };
  },
};
