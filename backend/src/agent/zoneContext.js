/**
 * Responsibility: Builds the small time-context block shared with any LLM provider.
 */
import { wallClockIn, formatOffset, offsetMinutesAt } from '../time/zones.js';

export function zoneMessage(timezone, now = new Date()) {
  const local = wallClockIn(timezone, now);
  const offset = formatOffset(offsetMinutesAt(now, timezone));
  const pad = (n) => String(n).padStart(2, '0');
  const localText = `${local.year}-${pad(local.month)}-${pad(local.day)}T${pad(local.hour)}:${pad(local.minute)}:${pad(local.second)}${offset}`;
  return `Current local time: ${localText} (timezone ${timezone}). UTC now: ${now.toISOString()}.`;
}
