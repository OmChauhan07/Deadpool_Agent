/**
 * Responsibility: Deterministic, dependency-free parser that turns a typed English command into a
 * structured intent. Serves as the offline fallback and as the reference behaviour for the LLM.
 */
import { wallClockIn, zonedWallClockToIso } from '../time/zones.js';

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
};

const MONTHS = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5,
  june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9,
  october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
};

const REMINDER_VERBS = /\b(remind me|set a reminder|set reminder|reminder to|remember to|alert me|notify me)\b/i;
const LIST_PATTERNS = /\b(list|show|what are|see)\b.*\b(reminders?|schedules?)\b/i;
const CANCEL_PATTERNS = /\b(cancel|delete|remove|dismiss)\b.*\b(reminder|schedule)\b/i;

function wordsToNumber(token) {
  const lower = token.toLowerCase();
  if (/^\d{1,4}$/.test(lower)) return Number(lower);
  return NUMBER_WORDS[lower];
}

/** Parses a 12/24-hour time expression starting at `match`. Returns {hour, minute, tokenEnd}. */
function parseTimeMatch(match) {
  const rawHour = wordsToNumber(match[1]);
  if (!rawHour || rawHour > 24) return null;
  const minute = match[2] ? wordsToNumber(match[2]) : 0;
  if (minute === undefined || minute > 59) return null;
  const meridiem = match[3]?.toLowerCase();
  let hour = rawHour;
  if (meridiem === 'pm' || meridiem === 'p.m.') {
    if (hour < 12) hour += 12;
  } else if (meridiem === 'am' || meridiem === 'a.m.') {
    if (hour === 12) hour = 0;
  } else if (hour > 23) {
    return null;
  }
  return { hour, minute };
}

const TIME_PATTERN =
  /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[- ]one)?|twenty(?:[- ]two)?|twenty(?:[- ]three)?)(?:[:.](\d{2}))?\s*(a\.m\.|p\.m\.|am\b|pm\b)?/i;

/** Finds a clock time inside a text fragment, e.g. "8 PM", "20:30", "in 10 minutes". */
function extractClockTime(text) {
  const relative = text.match(/\bin\s+(\d{1,3})\s*(minutes?|mins?|hours?|hrs?)\b/i);
  if (relative) {
    const amount = Number(relative[1]);
    const isHours = /^h/i.test(relative[2]);
    return { kind: 'relative', minutesFromNow: isHours ? amount * 60 : amount };
  }
  const at = text.match(/\bat\s+(.+)$/i);
  const searchIn = at ? at[1] : text;
  const match = searchIn.match(TIME_PATTERN);
  if (!match) return null;
  const parsed = parseTimeMatch(match);
  if (!parsed) return null;
  // A bare number with no meridiem and no colon is too ambiguous to treat as a time.
  if (!match[2] && !match[3] && !/\bat\b/i.test(text)) return null;
  if (!match[2] && !match[3] && !/^\d{1,2}$/.test(match[1])) return null;
  return { kind: 'clock', ...parsed };
}

/** Finds a calendar date expression; defaults to today and rolls to tomorrow if the time passed. */
function extractCalendarDate(text, now) {
  const lower = text.toLowerCase();
  const base = wallClockIn(now.timezone, now.date);
  if (/\btomorrow\b/.test(lower)) return { dayOffset: 1, explicit: false };
  if (/\btoday\b/.test(lower)) return { dayOffset: 0, explicit: false };
  const isoDate = lower.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoDate) {
    return { explicitDate: { year: Number(isoDate[1]), month: Number(isoDate[2]), day: Number(isoDate[3]) }, explicit: true };
  }
  const monthDay = lower.match(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (monthDay) {
    const month = MONTHS[monthDay[1].toLowerCase()];
    const day = Number(monthDay[2]);
    let year = base.year;
    const candidate = zonedWallClockToIso({ year, month, day, hour: 12, minute: 0 }, now.timezone);
    if (candidate.utcMs < now.date.getTime() - 24 * 3600 * 1000) year += 1;
    return { explicitDate: { year, month, day }, explicit: true };
  }
  return { dayOffset: 0, explicit: false, base };
}

function extractTitle(command) {
  const cleaned = command
    .replace(/^(please\s+)?/i, '')
    .replace(/\b(remind me|set a reminder|set reminder|reminder to|remember to|alert me|notify me)\b/i, ' ')
    .replace(/\bin\s+\d{1,3}\s*(minutes?|mins?|hours?|hrs?)\b/i, ' ')
    .replace(/\b(at|by|on|around)\s+[^,;]*?(\d{1,2}([:.]\d{2})?\s*(a\.m\.|p\.m\.|am|pm)?|tomorrow|today)\b/gi, ' ')
    .replace(/\b(today|tomorrow)\b/gi, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\s+\d{1,2}(st|nd|rd|th)?\b/gi, ' ')
    .replace(/\b(to|that)\b/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.replace(/^[,.;:\s]+|[,.;:\s]+$/g, '');
}

/**
 * @param {string} command user text
 * @param {{ timezone: string, now?: Date }} options
 * @returns {{ status: 'proposed'|'needs_clarification'|'unsupported', question?: string, intent?: object }}
 */
export function parseCommand(command, options) {
  const text = String(command ?? '').trim();
  const timezone = options.timezone;
  const now = { timezone, date: options.now ?? new Date() };
  if (text.length === 0) {
    return { status: 'needs_clarification', question: 'What would you like me to do?' };
  }
  if (LIST_PATTERNS.test(text) && !REMINDER_VERBS.test(text)) {
    return { status: 'proposed', intent: { kind: 'list_reminders' } };
  }
  if (CANCEL_PATTERNS.test(text)) {
    const idMatch = text.match(/\b(schedule_[a-z0-9_]+|rem_[a-z0-9_]+)\b/i);
    const titleMatch = text.match(/\b(?:cancel|delete|remove)\s+(?:the\s+)?(?:reminder\s+)?["']?(.+?)["']?\s*$/i);
    return {
      status: 'proposed',
      intent: {
        kind: 'cancel_reminder',
        scheduleId: idMatch ? idMatch[1] : null,
        title: !idMatch && titleMatch ? titleMatch[1].trim() : null,
      },
    };
  }
  if (!REMINDER_VERBS.test(text)) {
    return { status: 'unsupported', intent: { kind: 'unsupported' } };
  }

  const time = extractClockTime(text);
  const date = extractCalendarDate(text, now);
  const title = extractTitle(text);
  if (!time) {
    return { status: 'needs_clarification', question: 'What time should I remind you?' };
  }
  if (!title) {
    return { status: 'needs_clarification', question: 'What should the reminder say?' };
  }

  let runAt;
  let dayOffset = date.dayOffset ?? 0;
  if (time.kind === 'relative') {
    runAt = zonedWallClockToIso(
      wallClockIn(timezone, new Date(now.date.getTime() + time.minutesFromNow * 60000)),
      timezone,
    );
  } else {
    const base = date.base ?? wallClockIn(timezone, now.date);
    const candidateDate = date.explicitDate ?? {
      year: base.year,
      month: base.month,
      day: base.day + dayOffset,
    };
    let resolved = zonedWallClockToIso(
      { ...candidateDate, hour: time.hour, minute: time.minute },
      timezone,
    );
    // A clock time without an explicit date that already passed means the next day, unless the
    // user said "today" — then it is in the past and they must choose a new time.
    if (!date.explicit && dayOffset === 0 && resolved.utcMs <= now.date.getTime()) {
      if (/\btoday\b/i.test(text)) {
        return { status: 'needs_clarification', question: 'That time has already passed today. When should I remind you?' };
      }
      dayOffset += 1;
      resolved = zonedWallClockToIso(
        { ...candidateDate, day: candidateDate.day + 1, hour: time.hour, minute: time.minute },
        timezone,
      );
    }
    runAt = resolved;
  }

  if (runAt.utcMs <= now.date.getTime()) {
    return { status: 'needs_clarification', question: 'That time is already in the past. When should I remind you?' };
  }

  return {
    status: 'proposed',
    intent: {
      kind: 'create_reminder',
      title,
      message: title,
      runAt: runAt.iso,
      timezone,
      dateWasExplicit: Boolean(date.explicit || date.explicitDate),
    },
  };
}
