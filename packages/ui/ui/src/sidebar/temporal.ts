const MINUTE_MS = 60_000;

const AGO_UNITS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 525_600],
  ['month', 43_200],
  ['week', 10_080],
  ['day', 1_440],
  ['hour', 60],
  ['minute', 1],
];

/** How long ago a chat was used, short enough for its row, in the reader's language. */
export function compactAgo(date: Date, now: number = Date.now(), locale?: string): string {
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / MINUTE_MS));
  const [unit, size] = AGO_UNITS.find(([, each]) => minutes >= each) ?? ['minute', 1];
  const numeric = minutes === 0 ? 'auto' : 'always';
  return new Intl.RelativeTimeFormat(locale, { numeric, style: 'narrow' }).format(
    -Math.floor(minutes / size),
    unit,
  );
}

export function toSafeDate(raw: Date | string | undefined): Date {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? new Date(0) : raw;
  }
  if (!raw) return new Date(0);
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? new Date(0) : d;
}
