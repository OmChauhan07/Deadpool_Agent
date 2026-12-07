/**
 * Responsibility: Timezone and timestamp helpers that keep all stored times as explicit
 * ISO-8601 instants plus an IANA zone, avoiding implicit local-time arithmetic.
 */
import { AgentError } from '../result.js';

export function isValidTimezone(timezone) {
  if (typeof timezone !== 'string' || timezone.length === 0) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function requireTimezone(timezone, fallback) {
  const tz = timezone ?? fallback;
  if (!isValidTimezone(tz)) {
    throw new AgentError('invalid_timezone', `Unknown timezone: ${tz}`, { status: 422 });
  }
  return tz;
}

/** Offset in minutes of `timezone` at instant `date` (positive = ahead of UTC). */
export function offsetMinutesAt(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return (asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000;
}

/** Formats an offset in minutes as `+05:30` / `-07:00`. */
export function formatOffset(minutes) {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

/**
 * Converts a wall-clock time in `timezone` into an ISO instant carrying that offset.
 * Rejects impossible calendar dates instead of silently rolling over.
 */
export function zonedWallClockToIso({ year, month, day, hour, minute }, timezone) {
  const naive = Date.UTC(year, month - 1, day, hour, minute, 0);
  const check = new Date(naive);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    throw new AgentError('invalid_datetime', `Not a valid date/time: ${year}-${month}-${day} ${hour}:${minute}`, {
      status: 422,
    });
  }
  const guessOffset = offsetMinutesAt(check, timezone);
  const candidate = new Date(naive - guessOffset * 60000);
  const finalOffset = offsetMinutesAt(candidate, timezone);
  const utcMs = naive - finalOffset * 60000;
  const date = new Date(utcMs);
  const isoLocal = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00${formatOffset(finalOffset)}`;
  return { iso: isoLocal, utcMs: date.getTime() };
}

/** Wall-clock components of an instant in a given timezone. */
export function wallClockIn(timezone, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

export function isValidIsoInstant(value) {
  if (typeof value !== 'string') return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms);
}
