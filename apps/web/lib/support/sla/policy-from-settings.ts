/**
 * Builds the response policy from the governed settings' values. Each value already
 * fits its own definition; this checks what one definition cannot (the window opens
 * before it closes, a range's floor is not above its ceiling, a holiday is a real date,
 * at least one business day) and puts the default back for the part that does not fit,
 * naming the problem so the caller can log it.
 */

import { TICKET_PRIORITIES, type TicketPriority } from '@agiworkforce/cloud-contracts/support';

import { isCalendarDate, isValidTimeZone, isWeekday, type Weekday } from './business-calendar';
import {
  DEFAULT_BUSINESS_CALENDAR,
  DEFAULT_RESPONSE_POLICY,
  isValidResponseTarget,
  type ResponseTarget,
  type SupportResponsePolicy,
} from './policy';

export const SUPPORT_SLA_SETTING_KEYS = {
  timeZone: 'support_time_zone',
  businessDays: 'support_business_days',
  openMinute: 'support_business_open_minute',
  closeMinute: 'support_business_close_minute',
  holidays: 'support_holidays',
  minHours: {
    urgent: 'support_response_min_hours_urgent',
    high: 'support_response_min_hours_high',
    normal: 'support_response_min_hours_normal',
    low: 'support_response_min_hours_low',
  },
  maxHours: {
    urgent: 'support_response_max_hours_urgent',
    high: 'support_response_max_hours_high',
    normal: 'support_response_max_hours_normal',
    low: 'support_response_max_hours_low',
  },
} as const satisfies {
  timeZone: string;
  businessDays: string;
  openMinute: string;
  closeMinute: string;
  holidays: string;
  minHours: Record<TicketPriority, string>;
  maxHours: Record<TicketPriority, string>;
};

export interface SupportSlaSettingValues {
  readonly timeZone: unknown;
  readonly businessDays: unknown;
  readonly openMinute: unknown;
  readonly closeMinute: unknown;
  readonly holidays: unknown;
  readonly minHours: Readonly<Record<TicketPriority, unknown>>;
  readonly maxHours: Readonly<Record<TicketPriority, unknown>>;
}

export interface ResolvedResponsePolicy {
  readonly policy: SupportResponsePolicy;
  readonly problems: readonly string[];
}

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
    ? (value as string[])
    : null;
}

export function policyFromSettings(values: SupportSlaSettingValues): ResolvedResponsePolicy {
  const problems: string[] = [];
  const fallback = DEFAULT_BUSINESS_CALENDAR;

  let timeZone = fallback.timeZone;
  if (typeof values.timeZone === 'string' && isValidTimeZone(values.timeZone)) {
    timeZone = values.timeZone;
  } else {
    problems.push('The support time zone is not a time zone; the default is used.');
  }

  let businessDays = fallback.businessDays;
  const days = stringList(values.businessDays);
  if (days && days.length > 0 && days.every(isWeekday)) {
    businessDays = new Set(days as Weekday[]);
  } else {
    problems.push('The support business days are empty or not weekdays; the default is used.');
  }

  let openMinute = fallback.openMinute;
  let closeMinute = fallback.closeMinute;
  const open = values.openMinute;
  const close = values.closeMinute;
  if (
    typeof open === 'number' &&
    typeof close === 'number' &&
    Number.isInteger(open) &&
    Number.isInteger(close) &&
    open >= 0 &&
    close <= 1440 &&
    open < close
  ) {
    openMinute = open;
    closeMinute = close;
  } else {
    problems.push(
      'The support working window does not open before it closes; the default is used.',
    );
  }

  let holidays = fallback.holidays;
  const holidayList = stringList(values.holidays);
  if (holidayList) {
    const valid = holidayList.filter(isCalendarDate);
    if (valid.length !== holidayList.length) {
      problems.push('A support holiday is not a date and is ignored.');
    }
    holidays = new Set(valid);
  } else {
    problems.push('The support holidays are not a list; none are used.');
    holidays = new Set();
  }

  const targets = {} as Record<TicketPriority, ResponseTarget>;
  for (const priority of TICKET_PRIORITIES) {
    const candidate = {
      minHours: values.minHours[priority] as number,
      maxHours: values.maxHours[priority] as number,
    };
    if (isValidResponseTarget(candidate)) {
      targets[priority] = candidate;
    } else {
      problems.push(`The ${priority} response range is not valid; the default is used.`);
      targets[priority] = DEFAULT_RESPONSE_POLICY.targets[priority];
    }
  }

  return {
    policy: {
      calendar: { timeZone, businessDays, openMinute, closeMinute, holidays },
      targets,
    },
    problems,
  };
}
