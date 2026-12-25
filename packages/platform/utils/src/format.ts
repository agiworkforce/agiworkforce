/**
 * Formatting Utilities
 *
 * Shared formatting functions for dates, numbers, bytes, and currencies.
 * These utilities provide consistent formatting across all applications.
 *
 * @module format
 * @packageDocumentation
 */

/**
 * Format a date using the user's locale.
 *
 * @param date - Date to format (string, number timestamp, or Date object)
 * @param options - Intl.DateTimeFormat options
 * @returns Formatted date string
 *
 * @example
 * ```typescript
 * formatDate(new Date()); // "January 15, 2026"
 * formatDate('2026-01-15', { dateStyle: 'short' }); // "1/15/26"
 * ```
 */
/**
 * These formatters pass `undefined` as the locale so Intl uses the viewer's
 * own locale. They previously pinned 'en-US', which meant a non-US user saw
 * US date order and separators, and the consistency work that wanted every
 * ad-hoc `toLocaleString()` call routed through here would have spread that
 * to every screen rather than fixing it.
 */
export function formatDate(
  date: string | number | Date,
  options: Intl.DateTimeFormatOptions = {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  },
  locale?: string,
): string {
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, options).format(d);
}

/**
 * Format a date with time.
 *
 * @param date - Date to format
 * @returns Formatted date and time string
 *
 * @example
 * ```typescript
 * formatDateTime(new Date()); // "January 15, 2026, 2:30 PM"
 * ```
 */
export function formatDateTime(date: string | number | Date, locale?: string): string {
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

/**
 * Format a relative time (e.g., "2 hours ago", "in 3 days").
 *
 * @param date - Date to compare against now
 * @returns Relative time string
 *
 * @example
 * ```typescript
 * formatRelativeTime(Date.now() - 3600000); // "1 hour ago"
 * formatRelativeTime(Date.now() + 86400000); // "in 1 day"
 * ```
 */
export function formatRelativeTime(date: string | number | Date): string {
  const now = Date.now();
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  const then = d.getTime();
  const diffMs = then - now;
  const diffSecs = Math.round(diffMs / 1000);
  const diffMins = Math.round(diffMs / 60_000);
  const diffHours = Math.round(diffMs / 3_600_000);
  const diffDays = Math.round(diffMs / 86_400_000);

  const hasRelativeTimeFormat = typeof Intl.RelativeTimeFormat === 'function';
  const rtf = hasRelativeTimeFormat ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' }) : null;

  if (Math.abs(diffSecs) < 60) {
    return formatRelativeUnit(rtf, diffSecs, 'second');
  }
  if (Math.abs(diffMins) < 60) {
    return formatRelativeUnit(rtf, diffMins, 'minute');
  }
  if (Math.abs(diffHours) < 24) {
    return formatRelativeUnit(rtf, diffHours, 'hour');
  }
  return diffDays < 0 ? daysAgoPhrase(-diffDays) : formatRelativeUnit(rtf, diffDays, 'day');
}

const DAY_MS = 86_400_000;
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30.4375;
const DAYS_PER_YEAR = 365;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Whole calendar days: UTC days for a date-only value, the viewer's own days for a moment. */
function calendarDaysBetween(date: string | number | Date, now: number): number | null {
  const then = new Date(date);
  if (Number.isNaN(then.getTime())) return null;
  if (typeof date === 'string' && DATE_ONLY.test(date)) {
    return Math.floor(now / DAY_MS) - Math.floor(then.getTime() / DAY_MS);
  }
  const today = new Date(now);
  return Math.round(
    (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) -
      Date.UTC(then.getFullYear(), then.getMonth(), then.getDate())) /
      DAY_MS,
  );
}

export interface DaysAgo {
  unit: 'day' | 'week' | 'month' | 'year';
  /** Zero means today. */
  count: number;
}

function splitDaysAgo(days: number): DaysAgo {
  if (days < DAYS_PER_WEEK) return { unit: 'day', count: Math.max(0, days) };
  if (days === DAYS_PER_WEEK) return { unit: 'week', count: 1 };
  if (days < 2 * DAYS_PER_WEEK) return { unit: 'day', count: days };
  if (days < 30) return { unit: 'week', count: Math.floor(days / DAYS_PER_WEEK) };
  if (days < DAYS_PER_YEAR) {
    return { unit: 'month', count: Math.max(1, Math.floor(days / DAYS_PER_MONTH)) };
  }
  return { unit: 'year', count: Math.floor(days / DAYS_PER_YEAR) };
}

/** The unit and number behind `formatDaysAgo`, for a surface that has the phrase translated. */
export function daysAgo(date: string | number | Date, now: number = Date.now()): DaysAgo | null {
  const days = calendarDaysBetween(date, now);
  return days === null ? null : splitDaysAgo(days);
}

function daysAgoPhrase(days: number): string {
  const { unit, count } = splitDaysAgo(days);
  return count === 0 ? 'today' : `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

/** `formatDaysAgo` in the given language, for a browser or editor that knows its own. */
export function formatDaysAgoIn(
  locale: string,
  date: string | number | Date,
  now: number = Date.now(),
): string {
  const ago = daysAgo(date, now);
  if (!ago) return '';
  const numeric = ago.count === 0 ? 'auto' : 'always';
  return new Intl.RelativeTimeFormat(locale, { numeric }).format(-ago.count, ago.unit);
}

/**
 * How long ago something happened, the one way every surface shows a past date:
 * "today", "1 day ago", "1 week ago", "8 days ago", "2 weeks ago", "1 month
 * ago", "2 years ago". For the middle of a sentence; `formatDaysAgoLabel`
 * starts one.
 *
 * @param date - When it happened
 * @param now - Clock reading in epoch milliseconds (default: Date.now())
 * @returns The phrase, or an empty string when the date is invalid
 */
export function formatDaysAgo(date: string | number | Date, now: number = Date.now()): string {
  const days = calendarDaysBetween(date, now);
  return days === null ? '' : daysAgoPhrase(days);
}

/** `formatDaysAgo` where the phrase stands on its own: "Today", "8 days ago". */
export function formatDaysAgoLabel(date: string | number | Date, now: number = Date.now()): string {
  const phrase = formatDaysAgo(date, now);
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** When content was last changed: "Updated today", "Updated 8 days ago". */
export function formatUpdatedLabel(date: string | number | Date, now: number = Date.now()): string {
  const phrase = formatDaysAgo(date, now);
  return phrase && `Updated ${phrase}`;
}

function formatRelativeUnit(
  formatter: Intl.RelativeTimeFormat | null,
  value: number,
  unit: Intl.RelativeTimeFormatUnit,
): string {
  if (formatter) return formatter.format(value, unit);

  if (value === 0 && unit === 'second') return 'now';

  const amount = Math.abs(value);
  const label = `${unit}${amount === 1 ? '' : 's'}`;
  return value < 0 ? `${amount} ${label} ago` : `in ${amount} ${label}`;
}

/**
 * Format a currency amount.
 *
 * @param amount - Amount to format
 * @param currency - ISO 4217 currency code (default: 'USD')
 * @returns Formatted currency string
 *
 * @example
 * ```typescript
 * formatCurrency(99.99); // "$99.99"
 * formatCurrency(1234.56, 'EUR'); // "EUR 1,234.56"
 * ```
 */
export function formatCurrency(amount: number, currency = 'USD', locale?: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(amount);
}

/**
 * Format a number with locale-specific thousands separators.
 *
 * @param num - Number to format
 * @param options - Intl.NumberFormat options
 * @returns Formatted number string
 *
 * @example
 * ```typescript
 * formatNumber(1234567); // "1,234,567"
 * formatNumber(0.123, { style: 'percent' }); // "12%"
 * ```
 */
export function formatNumber(
  num: number,
  options?: Intl.NumberFormatOptions,
  locale?: string,
): string {
  return new Intl.NumberFormat(locale, options).format(num);
}

/**
 * Format bytes into a human-readable string.
 *
 * @param bytes - Number of bytes
 * @param decimals - Decimal places (default: 2)
 * @returns Formatted size string (e.g., "1.5 MB")
 *
 * @example
 * ```typescript
 * formatBytes(0); // "0 Bytes"
 * formatBytes(1024); // "1 KB"
 * formatBytes(1536, 1); // "1.5 KB"
 * formatBytes(1073741824); // "1 GB"
 * ```
 */
export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return '0 Bytes';
  if (bytes < 0) return `-${formatBytes(-bytes, decimals)}`;

  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB'];

  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const index = Math.min(i, sizes.length - 1);

  return `${parseFloat((bytes / Math.pow(k, index)).toFixed(dm))} ${sizes[index]}`;
}

/**
 * Format a duration in milliseconds to a human-readable string.
 *
 * @param ms - Duration in milliseconds
 * @returns Formatted duration string
 *
 * @example
 * ```typescript
 * formatDuration(500); // "500ms"
 * formatDuration(5000); // "5.0s"
 * formatDuration(65000); // "1m 5s"
 * formatDuration(3665000); // "1h 1m 5s"
 * ```
 */
export function formatDuration(ms: number): string {
  if (ms < 0) {
    return '0ms';
  }
  if (ms < 1000) {
    return `${Math.round(ms)}ms`;
  }

  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    const m = minutes % 60;
    const s = seconds % 60;
    return `${hours}h ${m}m ${s}s`;
  }

  if (minutes > 0) {
    const s = seconds % 60;
    return `${minutes}m ${s}s`;
  }

  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Format a percentage.
 *
 * @param value - Value between 0 and 1 (or 0-100 if isPercentage is true)
 * @param decimals - Decimal places (default: 0)
 * @param isPercentage - Whether value is already a percentage (default: false)
 * @returns Formatted percentage string
 *
 * @example
 * ```typescript
 * formatPercent(0.5); // "50%"
 * formatPercent(0.123, 1); // "12.3%"
 * formatPercent(75, 0, true); // "75%"
 * ```
 */
export function formatPercent(value: number, decimals = 0, isPercentage = false): string {
  const percentage = isPercentage ? value : value * 100;
  return `${percentage.toFixed(decimals)}%`;
}

/**
 * Truncate a string to a maximum length with ellipsis.
 *
 * @param str - String to truncate
 * @param maxLength - Maximum length including ellipsis
 * @param ellipsis - Ellipsis string (default: '...')
 * @returns Truncated string
 *
 * @example
 * ```typescript
 * truncate('Hello, World!', 8); // "Hello..."
 * truncate('Short', 10); // "Short"
 * ```
 */
export function truncate(str: string, maxLength: number, ellipsis = '...'): string {
  if (str.length <= maxLength) return str;
  if (maxLength <= ellipsis.length) return str.slice(0, maxLength);
  return `${str.slice(0, maxLength - ellipsis.length)}${ellipsis}`;
}

/**
 * Format a file name by truncating the middle if too long.
 *
 * @param filename - File name to format
 * @param maxLength - Maximum length
 * @returns Formatted file name
 *
 * @example
 * ```typescript
 * formatFileName('very-long-document-name.pdf', 20);
 * // "very-lo...ame.pdf"
 * ```
 */
export function formatFileName(filename: string, maxLength: number): string {
  if (filename.length <= maxLength) return filename;

  const extIndex = filename.lastIndexOf('.');
  if (extIndex === -1) {
    return truncate(filename, maxLength);
  }

  const ext = filename.slice(extIndex);
  const name = filename.slice(0, extIndex);

  if (ext.length >= maxLength - 3) {
    return truncate(filename, maxLength);
  }

  const availableLength = maxLength - ext.length - 3;
  const halfLength = Math.floor(availableLength / 2);

  const tail = halfLength > 0 ? name.slice(-halfLength) : '';

  return `${name.slice(0, halfLength)}...${tail}${ext}`;
}
