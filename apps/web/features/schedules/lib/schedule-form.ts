import {
  isoToZonedLocalInput,
  zonedLocalInputToIso,
} from '@agiworkforce/utils/scheduling/local-input';
import {
  MANAGED_CLOUD_SCHEDULE_DEFAULT_SOURCES,
  MANAGED_CLOUD_SCHEDULE_DEFAULT_NOTIFICATIONS,
  MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP,
  type ManagedCloudScheduleShareSnapshot,
} from '@agiworkforce/cloud-contracts';
import {
  assertDeliverableCadence,
  buildCronExpression,
  describeSweepCadence,
  SWEEP_INTERVAL_MS,
  validateTimeZone,
  type ProductRecurrence,
} from '@/lib/schedules/schedule-time';
import { normalizeRecurrenceRule } from '@/lib/schedules/recurrence-rule';
import type {
  IntervalUnit,
  ScheduleDraft,
  ScheduleFormErrors,
  ScheduleMutation,
  ScheduleTask,
} from '../types';
import { daypartsForPreset, presetForDayparts, taskRecurrence } from '../types';

export { isoToZonedLocalInput, zonedLocalInputToIso };

const MIN_INTERVAL_MS = 60_000;
const MAX_INTERVAL_MS = 365 * 24 * 60 * 60 * 1_000;
const UNIT_MS: Record<IntervalUnit, number> = {
  minutes: 60_000,
  hours: 60 * 60_000,
  days: 24 * 60 * 60_000,
};
const INTERVAL_UNITS_SMALLEST_FIRST: readonly IntervalUnit[] = ['minutes', 'hours', 'days'];

/**
 * The units the interval picker offers under a sweep: a unit is offered while the sweep
 * allows an interval shorter than the next larger unit, so a 15-minute sweep offers
 * Minutes and an hourly one does not. `validateAndBuildScheduleRequest` holds the value
 * to the same sweep.
 */
export function intervalUnitsForSweep(sweepIntervalMs: number): IntervalUnit[] {
  return INTERVAL_UNITS_SMALLEST_FIRST.filter((_unit, index) => {
    const larger = INTERVAL_UNITS_SMALLEST_FIRST[index + 1];
    return larger === undefined || sweepIntervalMs < UNIT_MS[larger];
  });
}

export const INITIAL_SCHEDULE_DRAFT: ScheduleDraft = {
  name: '',
  description: '',
  prompt: '',
  model: 'auto',
  // On-demand/manual is the safer default: a fresh dialog should not pre-load
  // as a standing weekday-9am recurring automation the user has to notice and
  // change. Matches Claude's Frequency default (sched-gap-17).
  recurrence: 'once',
  cronExpression: '',
  scheduledLocal: '',
  intervalValue: '1',
  intervalUnit: 'days',
  timeOfDay: '09:00',
  daysOfWeek: [1, 2, 3, 4, 5],
  dayOfMonth: 1,
  timezone: 'UTC',
  isActive: true,
  expiresLocal: '',
  maxExecutions: '',
  creditCap: '',
  projectId: null,
  agentId: null,
  recurrenceRule: '',
  daypartPreset: 'any',
  customDayparts: null,
  retryMaxAttempts: '0',
  retryBackoffMinutes: '5',
  missedExecutionPolicy: 'run_once',
  conditionUrl: '',
  monitor: false,
  notificationSettings: { ...MANAGED_CLOUD_SCHEDULE_DEFAULT_NOTIFICATIONS },
  sources: { ...MANAGED_CLOUD_SCHEDULE_DEFAULT_SOURCES },
  connectors: null,
};

export function createInitialScheduleDraft(): ScheduleDraft {
  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    validateTimeZone(timezone);
  } catch {
    timezone = 'UTC';
  }
  return {
    ...INITIAL_SCHEDULE_DRAFT,
    daysOfWeek: [...INITIAL_SCHEDULE_DRAFT.daysOfWeek],
    notificationSettings: { ...MANAGED_CLOUD_SCHEDULE_DEFAULT_NOTIFICATIONS },
    sources: { ...INITIAL_SCHEDULE_DRAFT.sources },
    timezone,
  };
}

function intervalFields(
  intervalMs: number | null,
): Pick<ScheduleDraft, 'intervalValue' | 'intervalUnit'> {
  if (!intervalMs || intervalMs < MIN_INTERVAL_MS)
    return { intervalValue: '1', intervalUnit: 'days' };
  if (intervalMs % UNIT_MS.days === 0) {
    return { intervalValue: String(intervalMs / UNIT_MS.days), intervalUnit: 'days' };
  }
  if (intervalMs % UNIT_MS.hours === 0) {
    return { intervalValue: String(intervalMs / UNIT_MS.hours), intervalUnit: 'hours' };
  }
  return { intervalValue: String(intervalMs / UNIT_MS.minutes), intervalUnit: 'minutes' };
}

function numberArray(value: unknown): number[] {
  return Array.isArray(value)
    ? value.filter((item): item is number => typeof item === 'number' && Number.isInteger(item))
    : [];
}

export function scheduleToDraft(task: ScheduleTask): ScheduleDraft {
  const recurrence = taskRecurrence(task);
  const metadata = task.metadata ?? {};
  const interval = intervalFields(task.intervalMs);
  const storedTime = metadata['timeOfDay'];
  const storedDay = metadata['dayOfMonth'];
  const daypartPreset = presetForDayparts(task.dayparts);
  return {
    name: task.name,
    description: task.description ?? '',
    prompt: task.prompt ?? '',
    model: task.model ?? 'auto',
    recurrence,
    cronExpression: task.cronExpression ?? '',
    scheduledLocal: isoToZonedLocalInput(task.executeAt, task.timezone),
    ...interval,
    timeOfDay: typeof storedTime === 'string' ? storedTime : '09:00',
    daysOfWeek: numberArray(metadata['daysOfWeek']),
    dayOfMonth: typeof storedDay === 'number' && Number.isInteger(storedDay) ? storedDay : 1,
    timezone: task.timezone,
    isActive: task.isEnabled,
    expiresLocal: isoToZonedLocalInput(task.expiresAt, task.timezone),
    maxExecutions: task.maxExecutions === null ? '' : String(task.maxExecutions),
    creditCap:
      task.creditCap === null || task.creditCap === undefined ? '' : String(task.creditCap),
    projectId: task.projectId ?? null,
    agentId: task.agentId ?? null,
    recurrenceRule: task.recurrenceRule ?? '',
    daypartPreset,
    customDayparts:
      daypartPreset === 'custom' && task.dayparts
        ? task.dayparts.map((window) => ({ ...window, days: [...window.days] }))
        : null,
    retryMaxAttempts: String(task.retryMaxAttempts ?? 0),
    retryBackoffMinutes: String(Math.round((task.retryBackoffSeconds ?? 300) / 60)),
    missedExecutionPolicy: task.missedExecutionPolicy ?? 'run_once',
    conditionUrl: task.condition?.url ?? '',
    monitor: Boolean(task.condition),
    notificationSettings: {
      ...(task.notificationSettings ?? MANAGED_CLOUD_SCHEDULE_DEFAULT_NOTIFICATIONS),
    },
    sources: { ...(task.sources ?? MANAGED_CLOUD_SCHEDULE_DEFAULT_SOURCES) },
    connectors: task.connectors ? [...task.connectors] : null,
  };
}

export function scheduleShareTask(
  snapshot: ManagedCloudScheduleShareSnapshot,
  timezone: string,
): ScheduleTask {
  return {
    ...snapshot,
    id: '',
    userId: '',
    executeAt: null,
    timezone,
    isEnabled: true,
    expiresAt: null,
    maxExecutions: null,
    executionCount: 0,
    actionType: 'agent',
    actionConfig: null,
    status: 'active',
    lastExecutedAt: null,
    nextExecutionAt: null,
    lastError: null,
    createdAt: '',
    updatedAt: '',
  };
}

export function scheduleShareToDraft(snapshot: ManagedCloudScheduleShareSnapshot): ScheduleDraft {
  const { timezone } = createInitialScheduleDraft();
  return {
    ...scheduleToDraft(scheduleShareTask(snapshot, timezone)),
    projectId: null,
    agentId: null,
  };
}

export interface RoutineGoal {
  goal: string;
  constraints?: string;
  deliverable?: string;
}

export function routinePromptFromGoal(goal: RoutineGoal): string {
  return [
    goal.goal.trim(),
    goal.constraints?.trim() ? `Constraints: ${goal.constraints.trim()}` : null,
    goal.deliverable?.trim() ? `Deliverable: ${goal.deliverable.trim()}` : null,
  ]
    .filter((line): line is string => Boolean(line))
    .join('\n\n');
}

const DERIVED_NAME_MAX_LENGTH = 60;

/**
 * sched-gap-08: `name` was a required free-text field with nothing to fall back
 * on, so every schedule started with a chore that has one obvious answer. The
 * task's own instructions are the content to derive from, the same first-line
 * truncation the conversation titler uses as its stage-1 title, kept on the
 * client because a schedule is created before any model runs.
 */
export function deriveScheduleName(prompt: string): string {
  const firstLine = prompt.split('\n').find((line) => line.trim()) ?? '';
  const collapsed = firstLine.trim().replace(/\s+/g, ' ');
  if (collapsed.length <= DERIVED_NAME_MAX_LENGTH) return collapsed;
  const cut = collapsed.slice(0, DERIVED_NAME_MAX_LENGTH);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > DERIVED_NAME_MAX_LENGTH / 3 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function addError(errors: ScheduleFormErrors, field: keyof ScheduleFormErrors, message: string) {
  if (!errors[field]) errors[field] = message;
}

export type ScheduleValidationResult =
  { ok: true; payload: ScheduleMutation } | { ok: false; errors: ScheduleFormErrors };

interface ScheduleValidationOptions {
  /**
   * A stored sub-daily interval created before the deployed cadence floor.
   * It may survive an unrelated edit, but cannot be changed to another
   * unsupported cadence.
   */
  existingIntervalMs?: number | null;
  /** How often the server really sweeps; the floor every cadence is held to. */
  sweepIntervalMs?: number;
}

export function validateAndBuildScheduleRequest(
  draft: ScheduleDraft,
  now = new Date(),
  options: ScheduleValidationOptions = {},
): ScheduleValidationResult {
  const errors: ScheduleFormErrors = {};
  const sweepIntervalMs = options.sweepIntervalMs ?? SWEEP_INTERVAL_MS;
  const description = draft.description.trim();
  const prompt = draft.prompt.trim();
  const model = draft.model.trim();
  const name = draft.name.trim() || deriveScheduleName(prompt);

  if (!name) addError(errors, 'name', 'Enter a name for the task.');
  else if (name.length > 500) addError(errors, 'name', 'Use 500 characters or fewer.');
  if (description.length > 2_000) {
    addError(errors, 'description', 'Use 2,000 characters or fewer.');
  }
  if (!prompt) addError(errors, 'prompt', 'Enter instructions for the scheduled task.');
  else if (prompt.length > 10_000) addError(errors, 'prompt', 'Use 10,000 characters or fewer.');
  if (!model) addError(errors, 'model', 'Select a model or Auto mode.');

  try {
    validateTimeZone(draft.timezone);
  } catch {
    addError(errors, 'timezone', 'Enter a valid IANA time zone.');
  }

  let scheduledAt: string | null = null;
  let expiresAt: string | null = null;
  let intervalMs: number | null = null;
  let cronExpression: string | null = null;
  let recurrenceRule: string | null = null;
  const dayparts =
    draft.recurrence === 'once' || draft.recurrence === 'event'
      ? null
      : draft.daypartPreset === 'custom'
        ? draft.customDayparts
        : daypartsForPreset(draft.daypartPreset);
  // An event task does not show the retry fields, so it must not be refused for them.
  const retryFieldsShown = draft.recurrence !== 'event';
  let retryMaxAttempts = Number(draft.retryMaxAttempts || '0');
  if (!Number.isInteger(retryMaxAttempts) || retryMaxAttempts < 0 || retryMaxAttempts > 5) {
    if (retryFieldsShown) {
      addError(errors, 'retryMaxAttempts', 'Use a whole number of retries from 0 to 5.');
    } else {
      retryMaxAttempts = 0;
    }
  }
  let retryBackoffMinutes = Number(draft.retryBackoffMinutes || '5');
  if (
    !Number.isInteger(retryBackoffMinutes) ||
    retryBackoffMinutes < 1 ||
    retryBackoffMinutes > 1_440
  ) {
    if (retryFieldsShown) {
      addError(errors, 'retryBackoffMinutes', 'Wait between 1 minute and 24 hours before a retry.');
    } else {
      retryBackoffMinutes = 5;
    }
  }
  const conditionUrl = draft.conditionUrl.trim();
  let condition: ScheduleMutation['condition'] = null;
  if (draft.monitor) {
    if (!conditionUrl)
      addError(errors, 'conditionUrl', 'Enter the https address of the page to watch.');
    if (draft.recurrence === 'once' || draft.recurrence === 'event') {
      addError(errors, 'recurrence', 'A monitor checks again and again. Choose how often.');
    }
  }
  if (conditionUrl && draft.recurrence !== 'event') {
    try {
      const parsed = new URL(conditionUrl);
      if (parsed.protocol !== 'https:') throw new Error('https only');
      condition = { kind: 'url_changed', url: parsed.toString() };
    } catch {
      addError(errors, 'conditionUrl', 'Enter an https address to watch, or leave it empty.');
    }
  }
  const timeOfDay = draft.timeOfDay;
  const daysOfWeek = [...new Set(draft.daysOfWeek)].sort((a, b) => a - b);

  if (!errors.timezone && draft.expiresLocal) {
    try {
      expiresAt = zonedLocalInputToIso(draft.expiresLocal, draft.timezone);
      if (new Date(expiresAt) <= now)
        addError(errors, 'expiresLocal', 'Choose a future expiration.');
    } catch (error) {
      addError(
        errors,
        'expiresLocal',
        error instanceof Error ? error.message : 'Enter a valid expiration.',
      );
    }
  }

  if (draft.recurrence === 'event') {
    // An event-only task has no clock schedule; its triggers decide when it runs.
  } else if (draft.recurrence === 'rrule') {
    try {
      recurrenceRule = normalizeRecurrenceRule(draft.recurrenceRule, draft.timezone, now);
      assertDeliverableCadence(
        { scheduleType: 'rrule', recurrenceRule, timezone: draft.timezone, dayparts },
        now,
        sweepIntervalMs,
      );
    } catch (error) {
      addError(
        errors,
        'recurrenceRule',
        error instanceof Error ? error.message : 'Enter a valid recurrence rule.',
      );
    }
  } else if (draft.recurrence === 'once') {
    if (!draft.scheduledLocal) {
      addError(errors, 'scheduledLocal', 'Choose when this task should run.');
    } else if (!errors.timezone) {
      try {
        scheduledAt = zonedLocalInputToIso(draft.scheduledLocal, draft.timezone);
        if (new Date(scheduledAt) <= now) {
          addError(errors, 'scheduledLocal', 'Choose a time in the future.');
        }
      } catch (error) {
        addError(
          errors,
          'scheduledLocal',
          error instanceof Error ? error.message : 'Enter a valid date and time.',
        );
      }
    }
  } else if (draft.recurrence === 'interval') {
    const intervalValue = Number(draft.intervalValue);
    intervalMs = intervalValue * UNIT_MS[draft.intervalUnit];
    const unchangedLegacyInterval =
      typeof options.existingIntervalMs === 'number' &&
      options.existingIntervalMs < sweepIntervalMs &&
      intervalMs === options.existingIntervalMs;
    if (
      !Number.isInteger(intervalValue) ||
      intervalValue <= 0 ||
      !Number.isSafeInteger(intervalMs) ||
      (intervalMs < sweepIntervalMs && !unchangedLegacyInterval) ||
      intervalMs > MAX_INTERVAL_MS
    ) {
      // Lower bound is the deployed sweep, not a fixed "1 day", the message is
      // derived so it cannot keep naming a floor the platform no longer enforces.
      addError(
        errors,
        'intervalValue',
        `Use an interval from ${describeSweepCadence(sweepIntervalMs).minimum} to 365 days.`,
      );
    }
  } else {
    try {
      cronExpression =
        draft.recurrence === 'custom'
          ? buildCronExpression({
              recurrence: 'custom',
              cronExpression: draft.cronExpression,
            })
          : buildCronExpression({
              recurrence: draft.recurrence,
              timeOfDay,
              daysOfWeek,
              dayOfMonth: draft.dayOfMonth,
            });
      // Agree with the server's cadence floor here rather than letting the user
      // submit and receive a 400 they had no way to anticipate.
      assertDeliverableCadence(
        { scheduleType: 'cron', cronExpression, timezone: draft.timezone, dayparts },
        new Date(),
        sweepIntervalMs,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Enter a valid schedule.';
      if (draft.recurrence === 'weekly' && daysOfWeek.length === 0) {
        addError(errors, 'daysOfWeek', 'Select at least one day.');
      } else if (draft.recurrence === 'monthly') {
        addError(errors, 'dayOfMonth', message);
      } else if (draft.recurrence === 'custom') {
        addError(errors, 'cronExpression', message);
      } else {
        addError(errors, 'timeOfDay', message);
      }
    }
  }

  let maxExecutions: number | null = null;
  if (draft.maxExecutions.trim()) {
    maxExecutions = Number(draft.maxExecutions);
    if (!Number.isInteger(maxExecutions) || maxExecutions < 1 || maxExecutions > 1_000_000) {
      addError(errors, 'maxExecutions', 'Use a whole number from 1 to 1,000,000.');
    }
  }

  let creditCap: number | null = null;
  if (draft.creditCap.trim()) {
    creditCap = Number(draft.creditCap);
    if (
      !Number.isInteger(creditCap) ||
      creditCap < 1 ||
      creditCap > MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP
    ) {
      addError(
        errors,
        'creditCap',
        `Use a whole number of credits from 1 to ${MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP.toLocaleString('en-US')}.`,
      );
    }
  }

  if (scheduledAt && expiresAt && new Date(expiresAt) <= new Date(scheduledAt)) {
    addError(errors, 'expiresLocal', 'Expiration must be after the scheduled run.');
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      name,
      description: description || null,
      prompt,
      model,
      recurrence: draft.recurrence,
      cronExpression: draft.recurrence === 'custom' ? cronExpression : null,
      scheduledAt,
      intervalMs,
      timeOfDay,
      daysOfWeek,
      dayOfMonth: draft.recurrence === 'monthly' ? draft.dayOfMonth : null,
      timezone: draft.timezone,
      isActive: draft.isActive,
      expiresAt,
      maxExecutions,
      creditCap,
      projectId: draft.projectId,
      agentId: draft.agentId,
      recurrenceRule,
      dayparts,
      retryMaxAttempts,
      retryBackoffSeconds: retryBackoffMinutes * 60,
      missedExecutionPolicy:
        draft.recurrence === 'event' ? 'run_once' : draft.missedExecutionPolicy,
      condition,
      notificationSettings: {
        ...(draft.notificationSettings ?? MANAGED_CLOUD_SCHEDULE_DEFAULT_NOTIFICATIONS),
      },
      sources: draft.sources,
      connectors: draft.connectors,
    },
  };
}

export function recurrenceFromTask(task: ScheduleTask): ProductRecurrence {
  return taskRecurrence(task);
}
