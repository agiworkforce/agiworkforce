import { formatDaysAgo, formatDaysAgoIn, formatRelativeTime } from '@agiworkforce/utils/format';

const DAY_MS = 86_400_000;

export function formatTimestamp(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleString();
}

/**
 * How long ago something happened: "5 minutes ago", "8 days ago". With a
 * language it counts days in it, for a line that is translated.
 */
export function formatPast(iso: string, now = Date.now(), locale?: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  if (locale) return formatDaysAgoIn(locale, parsed, now);
  return now - parsed < DAY_MS ? formatRelativeTime(parsed) : formatDaysAgo(parsed, now);
}

export function formatDuration(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1_000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
