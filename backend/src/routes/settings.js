/**
 * Responsibility: Read and update non-secret profile/preferences settings with validation.
 */
import { requireTimezone } from '../time/zones.js';

export function registerSettingsRoutes(app) {
  app.get('/api/settings', async () => {
    const data = app.services.store.read();
    return { profile: data.profile, preferences: data.preferences, updatedAt: data.updatedAt };
  });

  app.put('/api/settings', async (request, reply) => {
    const body = request.body ?? {};
    const profilePatch = body.profile ?? {};
    const prefsPatch = body.preferences ?? {};
    const allowedProfile = ['displayName', 'timezone'];
    const allowedPrefs = ['voiceEnabled', 'approvalRequired'];
    for (const key of Object.keys(profilePatch)) {
      if (!allowedProfile.includes(key)) {
        return reply.status(422).send({ error: { code: 'validation_failed', message: `Unknown profile field: ${key}` } });
      }
    }
    for (const key of Object.keys(prefsPatch)) {
      if (!allowedPrefs.includes(key)) {
        return reply.status(422).send({ error: { code: 'validation_failed', message: `Unknown preference: ${key}` } });
      }
    }
    if (profilePatch.timezone !== undefined) requireTimezone(profilePatch.timezone);
    if (profilePatch.displayName !== undefined && String(profilePatch.displayName).trim().length === 0) {
      return reply.status(422).send({ error: { code: 'validation_failed', message: 'displayName cannot be empty.' } });
    }
    if (prefsPatch.approvalRequired === false) {
      return reply.status(422).send({
        error: { code: 'approval_required', message: 'Approval cannot be disabled in v0.1 (approval-first design).' },
      });
    }
    const updated = await app.services.store.update((data) => {
      Object.assign(data.profile, profilePatch);
      Object.assign(data.preferences, prefsPatch);
      return data;
    });
    return { profile: updated.profile, preferences: updated.preferences, updatedAt: updated.updatedAt };
  });
}
