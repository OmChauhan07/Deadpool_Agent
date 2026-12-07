/**
 * Responsibility: Combines every HTTP route of the agent API in one place.
 */
import { registerHealthRoutes } from './health.js';
import { registerSettingsRoutes } from './settings.js';
import { registerCommandRoutes } from './commands.js';
import { registerScheduleRoutes } from './schedules.js';
import { registerActivityRoutes } from './activity.js';
import { registerDictationRoutes } from './dictation.js';

export function registerRoutes(app) {
  registerHealthRoutes(app);
  registerSettingsRoutes(app);
  registerCommandRoutes(app);
  registerScheduleRoutes(app);
  registerActivityRoutes(app);
  registerDictationRoutes(app);
}
