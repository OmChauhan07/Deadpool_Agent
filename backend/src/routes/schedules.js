/**
 * Responsibility: Schedule listing, overdue dismissal, and activity-log endpoints.
 */
export function registerScheduleRoutes(app) {
  app.get('/api/schedules', async () => {
    const data = app.services.store.read();
    const schedules = [...data.schedules].sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt));
    return { schedules, timezone: data.profile.timezone };
  });

  app.post('/api/schedules/:id/dismiss', async (request, reply) => {
    const { id } = request.params;
    let dismissed = null;
    try {
      await app.services.store.update((data) => {
        const schedule = data.schedules.find((s) => s.id === id);
        if (!schedule || schedule.status !== 'overdue') {
          const err = new Error('No overdue reminder with that id.');
          err.statusCode = 404;
          err.code = 'not_found';
          throw err;
        }
        schedule.status = 'cancelled';
        dismissed = schedule.id;
        return data;
      });
    } catch (err) {
      return reply.status(err.statusCode ?? 500).send({ error: { code: err.code, message: err.message } });
    }
    await app.services.log.append({
      executionId: `dismiss_${dismissed}`,
      scheduleId: dismissed,
      kind: 'overdue_dismissed',
      status: 'cancelled',
      finishedAt: new Date().toISOString(),
      resultSummary: 'Overdue reminder dismissed by user.',
    });
    return { status: 'cancelled', scheduleId: dismissed };
  });
}
