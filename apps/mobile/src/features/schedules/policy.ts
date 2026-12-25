import { getBillingPlanPricing, scheduledTasksMinimumPlan } from '@agiworkforce/types';
import type { RecurrenceType } from './store';

export const MOBILE_SUPPORTED_SCHEDULE_RECURRENCES = [
  'once',
  'daily',
  'weekly',
  'monthly',
] as const satisfies readonly RecurrenceType[];

export type MobileSupportedScheduleRecurrence =
  (typeof MOBILE_SUPPORTED_SCHEDULE_RECURRENCES)[number];

const MOBILE_SUPPORTED_RECURRENCE_SET = new Set<string>(MOBILE_SUPPORTED_SCHEDULE_RECURRENCES);

export const CLOUD_SCHEDULE_SWEEP_INTERVAL_MS = 15 * 60 * 1000;

export function describeCloudScheduleSweep(): { cadence: string; window: string } {
  const hours = CLOUD_SCHEDULE_SWEEP_INTERVAL_MS / (60 * 60 * 1000);
  if (hours < 1) {
    const minutes = CLOUD_SCHEDULE_SWEEP_INTERVAL_MS / (60 * 1000);
    return minutes === 1
      ? { cadence: 'once a minute', window: '1-minute' }
      : { cadence: `every ${minutes} minutes`, window: `${minutes}-minute` };
  }
  if (hours >= 24) {
    const days = hours / 24;
    return days === 1
      ? { cadence: 'once a day', window: 'daily' }
      : { cadence: `every ${days} days`, window: `${days}-day` };
  }
  return hours === 1
    ? { cadence: 'once an hour', window: 'hourly' }
    : { cadence: `every ${hours} hours`, window: `${hours}-hour` };
}

export const MOBILE_SCHEDULE_CADENCE_NOTE = `Schedules are checked ${describeCloudScheduleSweep().cadence}, so a run can start later in the ${describeCloudScheduleSweep().window} Cloud window.`;

export const MOBILE_SCHEDULES_EMPTY_NOTE = `Tasks that AGI Cloud runs at the times you choose. It looks for due runs ${describeCloudScheduleSweep().cadence}.`;

export function isMobileScheduleRecurrenceSupported(
  recurrence: unknown,
): recurrence is MobileSupportedScheduleRecurrence {
  return typeof recurrence === 'string' && MOBILE_SUPPORTED_RECURRENCE_SET.has(recurrence);
}

export function assertMobileScheduleRecurrenceSupported(recurrence: unknown): void {
  if (!isMobileScheduleRecurrenceSupported(recurrence)) {
    throw new Error(
      'Mobile schedules support Once, Daily, Weekly, or Monthly. Create interval or custom cron schedules on Web.',
    );
  }
}

export function requestsSubDailySchedule(text: string): boolean {
  const normalized = text.toLowerCase().trim();
  return (
    /\bhourly\b/.test(normalized) ||
    /\bevery\s+(?:an?\s+|\d+\s+)?hours?\b/.test(normalized) ||
    /\bevery\s+(?:a\s+|\d+\s+)?minutes?\b/.test(normalized) ||
    /\bevery\s+\d+\s+(?:mins?|hrs?)\b/.test(normalized)
  );
}

/** Locked-state title; it names the plan that unlocks scheduled tasks only where the app may sell it. */
export function scheduledTasksLockedTitle(purchasesAvailable: boolean): string {
  const minimumPlan = scheduledTasksMinimumPlan();
  return purchasesAvailable && minimumPlan
    ? `Scheduled tasks require ${getBillingPlanPricing(minimumPlan).label}`
    : "Scheduled tasks aren't included in your plan";
}
