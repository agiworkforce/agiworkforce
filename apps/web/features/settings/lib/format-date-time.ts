const SETTINGS_DATE_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
};

/**
 * The one date and time every Settings list shows ("Dec 9, 2026, 1:32 AM"), in
 * the reader's locale. Returns null for a missing or unreadable value so each
 * caller words its own fallback.
 */
export function formatSettingsDateTime(
  value: Date | string | number | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString(undefined, SETTINGS_DATE_TIME_FORMAT);
}
