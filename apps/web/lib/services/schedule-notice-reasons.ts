/** Why a schedule paused (`paused`) or an occurrence did not run (`skipped`). */
const SCHEDULE_NOTICE_REASONS = {
  paused: ['credit_cap_reached'],
  skipped: [
    'managed_compute_access_denied',
    'secret_handling_blocked',
    'plan_schedule_limit',
    'missed_by_over_a_day',
  ],
} as const;

export type ScheduleNoticeReason =
  | (typeof SCHEDULE_NOTICE_REASONS.paused)[number]
  | (typeof SCHEDULE_NOTICE_REASONS.skipped)[number];

export function readScheduleNoticeReason(
  status: string,
  value: unknown,
): ScheduleNoticeReason | null {
  if (status !== 'paused' && status !== 'skipped') return null;
  const reasons: readonly ScheduleNoticeReason[] = SCHEDULE_NOTICE_REASONS[status];
  return reasons.find((reason) => reason === value) ?? null;
}

export const SCHEDULE_PAUSED_FOR_CREDIT_CAP_TEXT =
  'used its credit cap and is paused. Raise the cap to run it again.';

export const SCHEDULE_EVENTS_DURING_APPROVAL_TEXT =
  "New events still start runs. To stop them, turn off the task's triggers.";

export function scheduleSkipReasonText(reason: ScheduleNoticeReason | undefined): string {
  if (reason === 'plan_schedule_limit') {
    return 'You have more active scheduled tasks than your plan allows, so this one is paused. Pause or delete another schedule, then turn this one back on.';
  }
  if (reason === 'missed_by_over_a_day') {
    return 'It could not run at its time and is now more than a day late, so it is paused. Edit it to give it a new time, then turn it back on.';
  }
  if (reason === 'secret_handling_blocked') {
    return 'Its prompt seems to contain a secret, and your workspace blocks secrets. Remove it to run the task again.';
  }
  return 'Your account cannot run scheduled tasks right now. Open the task to see why.';
}
