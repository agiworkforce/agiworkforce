import { MICROUSD_PER_USD } from '@agiworkforce/types';

const CENT_MICROUSD = MICROUSD_PER_USD / 100;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SHORT_SHA = 7;

/** Model spend in dollars. Less than a cent is said, not rounded to nothing. */
export function formatSpend(microusd: number | null): string {
  if (microusd === null) return 'No data yet';
  if (microusd > 0 && microusd < CENT_MICROUSD) return 'Under $0.01';
  return `$${(microusd / MICROUSD_PER_USD).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatAgo(iso: string | null, now: number): string {
  if (!iso) return 'never';
  const passed = now - Date.parse(iso);
  if (!Number.isFinite(passed)) return 'never';
  if (passed < MINUTE) return 'just now';
  if (passed < HOUR) return `${Math.floor(passed / MINUTE)} min ago`;
  if (passed < DAY) return `${Math.floor(passed / HOUR)} h ago`;
  return `${Math.floor(passed / DAY)} d ago`;
}

export function formatStepTime(ms: number): string {
  if (ms < 1_000) return 'under 1 s';
  if (ms < MINUTE) return `${Math.round(ms / 1_000)} s`;
  const minutes = Math.floor(ms / MINUTE);
  const seconds = Math.round((ms % MINUTE) / 1_000);
  return seconds > 0 ? `${minutes} min ${seconds} s` : `${minutes} min`;
}

/** The engine writes its reasons as parts of a sentence; on a line of its own one starts like one. */
export function asSentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function shortSha(sha: string): string {
  return sha.slice(0, SHORT_SHA);
}

export function count(value: number, one: string, many: string): string {
  return `${value.toLocaleString()} ${value === 1 ? one : many}`;
}

/** Dollars typed by a person as whole micro-dollars, or null when it is not an amount. */
export function parseSpend(text: string): number | null {
  const value = Number(text.trim());
  if (text.trim() === '' || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value * MICROUSD_PER_USD);
}
