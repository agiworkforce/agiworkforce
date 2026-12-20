/**
 * Response commitments: how many business hours support has to answer a case of each
 * priority, when that answer is due, and the words the customer is shown when the case
 * opens. Pure; `settings.ts` builds the policy from the governed settings
 * (D-2026-12-13-05) and falls back to these defaults for anything that does not fit.
 */

import { TICKET_PRIORITIES, type TicketPriority } from '@agiworkforce/cloud-contracts/support';

import {
  MINUTES_PER_DAY,
  addBusinessHours,
  assertBusinessCalendar,
  businessMsBetween,
  type BusinessCalendar,
  type Weekday,
} from './business-calendar';

export interface ResponseTarget {
  /** The earliest the commitment text says a reply may come, in business hours. */
  readonly minHours: number;
  /** When the reply is due; past this the case is overdue. */
  readonly maxHours: number;
}

export interface SupportResponsePolicy {
  readonly calendar: BusinessCalendar;
  readonly targets: Readonly<Record<TicketPriority, ResponseTarget>>;
}

/** Mon to Fri, the whole local day, Central Time: the support page's published hours. */
export const DEFAULT_BUSINESS_DAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
export const DEFAULT_SUPPORT_TIME_ZONE = 'America/Chicago';
export const DEFAULT_OPEN_MINUTE = 0;
export const DEFAULT_CLOSE_MINUTE = MINUTES_PER_DAY;
/**
 * Business time is counted over the whole local business day by default, so the
 * founder's "24–48 business hours" (2026-12-13) reads as one to two business days, as
 * the published /sla page states it. Urgent and high keep the page's faster targets:
 * four business hours for a service-down report, one business day for Team and
 * Enterprise (high is the floor those plans resolve to). A CEO changes them in settings.
 */
export const DEFAULT_RESPONSE_TARGETS: Readonly<Record<TicketPriority, ResponseTarget>> = {
  urgent: { minHours: 4, maxHours: 4 },
  high: { minHours: 24, maxHours: 24 },
  normal: { minHours: 24, maxHours: 48 },
  low: { minHours: 24, maxHours: 48 },
};
export const MAX_RESPONSE_TARGET_HOURS = 720;

export const DEFAULT_BUSINESS_CALENDAR: BusinessCalendar = {
  timeZone: DEFAULT_SUPPORT_TIME_ZONE,
  businessDays: new Set(DEFAULT_BUSINESS_DAYS),
  openMinute: DEFAULT_OPEN_MINUTE,
  closeMinute: DEFAULT_CLOSE_MINUTE,
  holidays: new Set(),
};

export const DEFAULT_RESPONSE_POLICY: SupportResponsePolicy = {
  calendar: DEFAULT_BUSINESS_CALENDAR,
  targets: DEFAULT_RESPONSE_TARGETS,
};

export function isValidResponseTarget(target: ResponseTarget): boolean {
  return (
    Number.isInteger(target.minHours) &&
    Number.isInteger(target.maxHours) &&
    target.minHours >= 1 &&
    target.maxHours <= MAX_RESPONSE_TARGET_HOURS &&
    target.minHours <= target.maxHours
  );
}

export function assertResponsePolicy(policy: SupportResponsePolicy): void {
  assertBusinessCalendar(policy.calendar);
  for (const priority of TICKET_PRIORITIES) {
    if (!isValidResponseTarget(policy.targets[priority])) {
      throw new RangeError(`The ${priority} response target is not a valid range of hours`);
    }
  }
}

/** When support owes the customer a reply for a case of this priority that starts waiting at `from`. */
export function responseDueAt(
  from: Date,
  priority: TicketPriority,
  policy: SupportResponsePolicy,
): Date {
  return addBusinessHours(from, policy.targets[priority].maxHours, policy.calendar);
}

export type ResponseClock =
  | { readonly state: 'not_waiting' }
  | { readonly state: 'due'; readonly dueAt: string; readonly remainingMs: number }
  | { readonly state: 'overdue'; readonly dueAt: string; readonly overdueMs: number };

/**
 * The response clock for a case at `now`, in wall-clock time so the desk can say
 * "due in 3 h" or "overdue by 1 h". Only a case waiting on support has one.
 */
export function responseClock(
  input: { waitingOn: 'support' | 'customer' | 'none'; responseDueAt: string | null },
  now: Date,
): ResponseClock {
  if (input.waitingOn !== 'support' || input.responseDueAt === null) {
    return { state: 'not_waiting' };
  }
  const due = Date.parse(input.responseDueAt);
  if (!Number.isFinite(due)) return { state: 'not_waiting' };
  const delta = due - now.getTime();
  return delta > 0
    ? { state: 'due', dueAt: input.responseDueAt, remainingMs: delta }
    : { state: 'overdue', dueAt: input.responseDueAt, overdueMs: -delta };
}

/** Business hours a response took, for first-response and SLA compliance measures. */
export function businessHoursBetween(
  start: Date,
  end: Date,
  policy: SupportResponsePolicy,
): number {
  return businessMsBetween(start, end, policy.calendar) / 3_600_000;
}

export interface ResponseCommitment {
  readonly text: string;
  readonly minHours: number;
  readonly maxHours: number;
  /** The earliest a reply is promised, from the target's floor. */
  readonly earliestAt: string;
  readonly dueAt: string;
  /** Whether the text promises an email; false when none can be sent to this customer. */
  readonly promisesEmail: boolean;
}

const HOURS_PER_DAY = 24;

/**
 * "within 4 business hours", "within 1 business day", "within 24–48 business hours".
 * A single target that is a whole number of days is said in days when the calendar
 * counts the whole day, which is when an hour count and a day count mean the same.
 */
function targetPhrase(target: ResponseTarget, calendar: BusinessCalendar): string {
  if (target.minHours !== target.maxHours) {
    return `${target.minHours}–${target.maxHours} business hours`;
  }
  const hours = target.maxHours;
  const wholeDays =
    calendar.openMinute === 0 &&
    calendar.closeMinute === MINUTES_PER_DAY &&
    hours % HOURS_PER_DAY === 0;
  if (wholeDays) {
    const days = hours / HOURS_PER_DAY;
    return `${days} business ${days === 1 ? 'day' : 'days'}`;
  }
  return `${hours} business ${hours === 1 ? 'hour' : 'hours'}`;
}

/**
 * What the customer is told when a case opens or reopens. It names only what the
 * configuration supports: the range comes from the priority's target, and the email
 * line appears only when an update email can actually reach this customer.
 */
export function responseCommitment(input: {
  priority: TicketPriority;
  openedAt: Date;
  policy: SupportResponsePolicy;
  canEmailCustomer: boolean;
}): ResponseCommitment {
  const target = input.policy.targets[input.priority];
  const dueAt = responseDueAt(input.openedAt, input.priority, input.policy).toISOString();
  const earliestAt = addBusinessHours(
    input.openedAt,
    target.minHours,
    input.policy.calendar,
  ).toISOString();
  const closing = input.canEmailCustomer
    ? 'You can close this chat, and we will notify you by email when there is an update. You can also return here to continue the same conversation.'
    : 'You can close this chat. We cannot email you about this request, so return here to see the reply and continue the same conversation.';
  return {
    text: `Your request has been submitted successfully. A human support specialist will review your case and get back to you within ${targetPhrase(target, input.policy.calendar)}. ${closing}`,
    minHours: target.minHours,
    maxHours: target.maxHours,
    earliestAt,
    dueAt,
    promisesEmail: input.canEmailCustomer,
  };
}
