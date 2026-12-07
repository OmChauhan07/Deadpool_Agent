/**
 * Responsibility: Registry of the tools the agent may invoke. The planner may only select from
 * here; unknown tools are rejected before any side effect happens.
 */
import { AgentError } from '../result.js';
import { validateToolArguments } from '../schemas/validate.js';
import { createReminderTool } from './reminderTool.js';

function cancelReminderTool() {
  return {
    name: 'cancel_reminder',
    description: 'Cancels an active reminder by id or exact title.',
    permission: 'write',
    sideEffect: 'write',
    async execute(args, { store }) {
      const scheduleId = typeof args?.scheduleId === 'string' ? args.scheduleId : null;
      const title = typeof args?.title === 'string' ? args.title : null;
      if (!scheduleId && !title) {
        throw new AgentError('validation_failed', 'Provide a scheduleId or a title to cancel.', { status: 422 });
      }
      let cancelled = null;
      await store.update((data) => {
        const match = data.schedules.find((s) =>
          s.status === 'active' && (scheduleId ? s.id === scheduleId : s.title.toLowerCase() === title.toLowerCase()),
        );
        if (!match) {
          throw new AgentError('not_found', 'No active reminder matches that request.', { status: 404 });
        }
        match.status = 'cancelled';
        cancelled = { scheduleId: match.id, title: match.title };
      });
      return cancelled;
    },
  };
}

function listRemindersTool() {
  return {
    name: 'list_reminders',
    description: 'Reads the saved reminders. Read-only, no approval needed.',
    permission: 'read',
    sideEffect: 'read',
    async execute(_args, { store }) {
      const data = store.read();
      const reminders = data.schedules
        .filter((s) => s.status === 'active' || s.status === 'overdue')
        .sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt))
        .map((s) => ({ scheduleId: s.id, title: s.title, runAt: s.runAt, timezone: s.timezone, status: s.status }));
      return { reminders, count: reminders.length };
    },
  };
}

export class ToolRegistry {
  /** @param {Array<{ name: string, execute: Function }>} tools */
  constructor(tools = [createReminderTool, cancelReminderTool(), listRemindersTool()]) {
    this.tools = new Map(tools.map((tool) => [tool.name, tool]));
  }

  describe() {
    return [...this.tools.values()].map(({ name, description, permission, sideEffect }) => ({
      name,
      description,
      permission,
      sideEffect,
    }));
  }

  async execute(toolName, args, context) {
    const tool = this.tools.get(toolName);
    if (!tool) throw new AgentError('unknown_tool', `Unknown tool: ${toolName}`, { status: 422 });
    const normalized = tool.sideEffect === 'write' ? validateToolArguments(toolName, args ?? {}) : (args ?? {});
    return tool.execute(normalized, context);
  }
}
