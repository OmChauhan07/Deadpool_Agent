/**
 * Responsibility: Execution/approval activity log read and clear endpoints.
 */
export function registerActivityRoutes(app) {
  app.get('/api/activity', async (request) => {
    const limit = Math.min(Number(request.query?.limit) || 50, 500);
    const entries = await app.services.log.list(limit);
    return { entries };
  });

  app.delete('/api/activity', async () => {
    await app.services.log.clear();
    return { cleared: true };
  });
}
