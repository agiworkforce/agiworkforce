import 'server-only';

import type { Stripe } from '@/lib/stripe-types';

type ScheduleClient = Pick<Stripe, 'subscriptionSchedules'>;
type ScheduledSubscription = Pick<Stripe.Subscription, 'schedule'>;

function scheduleIdOf(subscription: ScheduledSubscription): string | null {
  const schedule = subscription.schedule;
  return typeof schedule === 'string' ? schedule : (schedule?.id ?? null);
}

function isLiveSchedule(schedule: Stripe.SubscriptionSchedule): boolean {
  return schedule.status === 'active' || schedule.status === 'not_started';
}

export function upcomingPhaseOf(
  schedule: Stripe.SubscriptionSchedule,
): Stripe.SubscriptionSchedule.Phase | null {
  const current = schedule.current_phase;
  if (!isLiveSchedule(schedule) || !current) return null;
  return schedule.phases.find((phase) => phase.start_date >= current.end_date) ?? null;
}

/**
 * `finished`: every change has taken effect and the schedule only waits for its last phase to end,
 * which for a downgrade is a whole billing period. `pending`: a change, or the plan's end, is to come.
 */
export type ScheduleHold = 'none' | 'finished' | 'pending';

export async function readScheduleHold(
  stripe: ScheduleClient,
  subscription: ScheduledSubscription,
): Promise<ScheduleHold> {
  const scheduleId = scheduleIdOf(subscription);
  if (!scheduleId) return 'none';
  const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);
  if (!isLiveSchedule(schedule)) return 'none';
  const finished =
    schedule.status === 'active' &&
    schedule.end_behavior === 'release' &&
    schedule.current_phase !== null &&
    upcomingPhaseOf(schedule) === null;
  return finished ? 'finished' : 'pending';
}

/**
 * Lets go of a finished schedule, so the subscription can be changed or ended directly. Returns
 * false, and touches nothing, while a change is still to come.
 */
export async function releaseFinishedSchedule(
  stripe: ScheduleClient,
  subscription: ScheduledSubscription,
  idempotencyKey: string,
): Promise<boolean> {
  const hold = await readScheduleHold(stripe, subscription);
  const scheduleId = scheduleIdOf(subscription);
  if (hold === 'finished' && scheduleId) {
    await stripe.subscriptionSchedules.release(scheduleId, {}, { idempotencyKey });
  }
  return hold !== 'pending';
}
