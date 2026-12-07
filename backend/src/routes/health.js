/**
 * Responsibility: Health and status endpoints, including provider configuration and scheduler state.
 */
export function registerHealthRoutes(app) {
  app.get('/health', async () => {
    const { config, store, approvals } = app.services;
    return {
      status: 'ok',
      version: 1,
      provider: config.llm.provider,
      timezone: store.read().profile.timezone,
      pendingApprovals: approvals.pending.size,
      time: new Date().toISOString(),
    };
  });
}
