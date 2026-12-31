import { getDateKeyInTimeZone } from '@agiworkforce/types';
import type { ManagedCloudReflectRecap } from './conversations';

const DAY_MS = 24 * 60 * 60_000;
const DAYS_PER_WEEK = 7;
// A 30 day window touches 31 calendar days, or 32 when a clock change falls inside it.
const MAX_DAILY_BUCKETS = 32;

export interface ManagedCloudReflectActivityBucket {
  startDate: string;
  endDate: string;
  conversationCount: number;
}

function dayNumber(dateKey: string): number {
  return Date.parse(`${dateKey}T00:00:00Z`) / DAY_MS;
}

function dateKeyOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Evenly spaced chart buckets over the recap's period, oldest first: one per
 * calendar day in `timeZone`, or one per week ending on the last day for longer
 * ranges. `period.end` is exclusive. A sampled recap starts at its oldest
 * sampled day, because the days before it are unknown rather than empty.
 */
/** Long periods are drawn with one bar per week, which the chart has to say. */
export function isWeeklyReflectActivity(
  buckets: readonly ManagedCloudReflectActivityBucket[],
): boolean {
  return buckets.some((bucket) => bucket.startDate !== bucket.endDate);
}

export function bucketManagedCloudReflectActivity(
  recap: Pick<ManagedCloudReflectRecap, 'period' | 'dailyActivity' | 'sampled'>,
  timeZone: string,
): ManagedCloudReflectActivityBucket[] {
  const startKey = getDateKeyInTimeZone(new Date(recap.period.start), timeZone);
  const endKey = getDateKeyInTimeZone(new Date(Date.parse(recap.period.end) - 1), timeZone);
  if (!startKey || !endKey) return [];

  const activity = recap.dailyActivity.map((entry) => ({
    day: dayNumber(entry.date),
    conversationCount: entry.conversationCount,
  }));
  const last = dayNumber(endKey);
  const first =
    recap.sampled && activity.length > 0
      ? Math.max(dayNumber(startKey), Math.min(...activity.map((entry) => entry.day)))
      : dayNumber(startKey);
  if (last < first) return [];

  const days = last - first + 1;
  const size = days <= MAX_DAILY_BUCKETS ? 1 : DAYS_PER_WEEK;
  const count = Math.ceil(days / size);
  const buckets = Array.from({ length: count }, (_, index) => {
    const end = last - (count - 1 - index) * size;
    return {
      startDate: dateKeyOfDay(Math.max(first, end - size + 1)),
      endDate: dateKeyOfDay(end),
      conversationCount: 0,
    };
  });
  for (const entry of activity) {
    if (entry.day < first || entry.day > last) continue;
    const bucket = buckets[count - 1 - Math.floor((last - entry.day) / size)];
    if (bucket) bucket.conversationCount += entry.conversationCount;
  }
  return buckets;
}
