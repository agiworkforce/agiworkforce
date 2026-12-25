const FIELDS = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12 },
  { name: 'day of week', min: 0, max: 6 },
];
const MINUTE_MS = 60_000;

function parseField(text, { name, min, max }) {
  const values = new Set();
  for (const part of text.split(',')) {
    const match = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if (!match) throw new Error(`"${text}" is not a ${name} this scheduler reads`);
    const [range, stepText] = [match[1], match[2]];
    const [from, to = stepText ? String(max) : from] =
      range === '*' ? [String(min), String(max)] : range.split('-');
    const step = stepText ? Number(stepText) : 1;
    if (step < 1 || Number(from) < min || Number(to) > max || Number(from) > Number(to)) {
      throw new Error(`"${text}" is outside the ${name} range`);
    }
    for (let value = Number(from); value <= Number(to); value += step) values.add(value);
  }
  return values;
}

/** The five-field expressions Vercel accepts, always in UTC. */
export function parseSchedule(expression) {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== FIELDS.length) throw new Error(`"${expression}" does not have five fields`);
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts.map((part, index) =>
    parseField(part, FIELDS[index]),
  );
  if (parts[2] !== '*' && parts[4] !== '*') {
    throw new Error(`"${expression}" names both a day of the month and a day of the week`);
  }
  return { minute, hour, dayOfMonth, month, dayOfWeek };
}

export const minuteOf = (time) => Math.floor(time / MINUTE_MS) * MINUTE_MS;

export function isDue(schedule, minute) {
  const date = new Date(minute);
  return (
    schedule.minute.has(date.getUTCMinutes()) &&
    schedule.hour.has(date.getUTCHours()) &&
    schedule.dayOfMonth.has(date.getUTCDate()) &&
    schedule.month.has(date.getUTCMonth() + 1) &&
    schedule.dayOfWeek.has(date.getUTCDay())
  );
}

/** The latest due minute after `after` and up to `until`, or null. */
export function lastDue(schedule, after, until) {
  for (let minute = minuteOf(until); minute > after; minute -= MINUTE_MS) {
    if (isDue(schedule, minute)) return minute;
  }
  return null;
}
