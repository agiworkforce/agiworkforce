import { describe, expect, it } from 'vitest';
import { MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP } from '@agiworkforce/cloud-contracts';
import { describeSweepCadence, SWEEP_INTERVAL_MS } from '@/lib/schedules/schedule-time';
import {
  createInitialScheduleDraft,
  deriveScheduleName,
  INITIAL_SCHEDULE_DRAFT,
  intervalUnitsForSweep,
  isoToZonedLocalInput,
  scheduleToDraft,
  validateAndBuildScheduleRequest,
  zonedLocalInputToIso,
} from './schedule-form';
import type { ScheduleTask } from '../types';

function draft(overrides: Partial<typeof INITIAL_SCHEDULE_DRAFT> = {}) {
  return {
    ...INITIAL_SCHEDULE_DRAFT,
    name: 'Morning brief',
    prompt: 'Summarize the three most important priorities for today.',
    timezone: 'America/Chicago',
    ...overrides,
  };
}

function task(overrides: Partial<ScheduleTask> = {}): ScheduleTask {
  return {
    id: 'schedule-1',
    userId: 'user-1',
    name: 'Morning brief',
    description: null,
    scheduleType: 'cron',
    cronExpression: '30 9 * * 1-5',
    executeAt: null,
    intervalMs: null,
    timezone: 'America/Chicago',
    isEnabled: true,
    expiresAt: null,
    maxExecutions: null,
    executionCount: 2,
    actionType: 'agent',
    actionConfig: null,
    prompt: 'Summarize my priorities.',
    model: 'auto-balanced',
    status: 'active',
    lastExecutedAt: '2026-07-14T14:30:00.000Z',
    nextExecutionAt: '2026-07-15T14:30:00.000Z',
    lastError: null,
    metadata: {
      productRecurrence: 'weekly',
      timeOfDay: '09:30',
      daysOfWeek: [1, 2, 3, 4, 5],
    },
    createdAt: '2026-07-01T00:00:00.000Z',
    updatedAt: '2026-07-14T14:30:00.000Z',
    ...overrides,
  };
}

describe('schedule form contract', () => {
  it('starts a fresh draft on demand instead of a standing weekday-9am automation', () => {
    expect(createInitialScheduleDraft().recurrence).toBe('once');
    expect(
      validateAndBuildScheduleRequest(
        { ...createInitialScheduleDraft(), name: 'Morning brief', prompt: 'Summarize my day.' },
        new Date('2026-07-15T12:00:00.000Z'),
      ),
    ).toEqual({
      ok: false,
      errors: expect.objectContaining({ scheduledLocal: 'Choose when this task should run.' }),
    });
  });

  it('builds the exact supported recurring payload without notification claims', () => {
    const result = validateAndBuildScheduleRequest(
      draft({
        description: 'A useful weekday summary',
        recurrence: 'weekly',
        timeOfDay: '09:30',
        daysOfWeek: [1, 3, 5],
        maxExecutions: '20',
      }),
      new Date('2026-07-15T12:00:00.000Z'),
    );

    expect(result).toEqual({
      ok: true,
      payload: {
        name: 'Morning brief',
        description: 'A useful weekday summary',
        prompt: 'Summarize the three most important priorities for today.',
        model: 'auto',
        recurrence: 'weekly',
        cronExpression: null,
        scheduledAt: null,
        intervalMs: null,
        timeOfDay: '09:30',
        daysOfWeek: [1, 3, 5],
        dayOfMonth: null,
        timezone: 'America/Chicago',
        isActive: true,
        expiresAt: null,
        maxExecutions: 20,
        projectId: null,
        agentId: null,
        recurrenceRule: null,
        dayparts: null,
        retryMaxAttempts: 0,
        retryBackoffSeconds: 300,
        missedExecutionPolicy: 'run_once',
        condition: null,
        creditCap: null,
        notificationSettings: {
          onSuccess: true,
          onFailure: true,
          onApproval: true,
          push: true,
          email: true,
        },
        sources: { project: true, memory: true, web: true, recentChats: false },
        connectors: null,
      },
    });
    expect(result.ok && result.payload.notificationSettings?.onApproval).toBe(true);
  });

  it('carries a whole-credit spend cap and refuses one outside the allowed range', () => {
    const now = new Date('2026-07-15T12:00:00.000Z');
    const weekly = { recurrence: 'weekly' as const, timeOfDay: '09:30', daysOfWeek: [1] };

    expect(validateAndBuildScheduleRequest(draft({ ...weekly, creditCap: '250' }), now)).toEqual({
      ok: true,
      payload: expect.objectContaining({ creditCap: 250 }),
    });
    for (const creditCap of ['0', '2.5', String(MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP + 1)]) {
      expect(validateAndBuildScheduleRequest(draft({ ...weekly, creditCap }), now)).toEqual({
        ok: false,
        errors: expect.objectContaining({ creditCap: expect.stringContaining('whole number') }),
      });
    }
  });

  it('keeps a stored non-preset run window through an unrelated edit', () => {
    const window = [{ days: [1], start: '10:00', end: '11:00' }];
    const stored = task({
      scheduleType: 'interval',
      cronExpression: null,
      intervalMs: 3_600_000,
      metadata: { productRecurrence: 'interval' },
      dayparts: window,
    });
    const edited = { ...scheduleToDraft(stored), name: 'Renamed' };

    expect(edited.daypartPreset).toBe('custom');
    const result = validateAndBuildScheduleRequest(edited, new Date('2026-07-15T12:00:00.000Z'));
    expect(result).toMatchObject({ ok: true, payload: { name: 'Renamed', dayparts: window } });
  });

  it('round-trips a preset window and clears a window only on an explicit choice', () => {
    const business = [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' }];
    const now = new Date('2026-07-15T12:00:00.000Z');
    const presetDraft = scheduleToDraft(task({ dayparts: business }));
    expect(presetDraft.daypartPreset).toBe('business');
    expect(presetDraft.customDayparts).toBeNull();
    expect(validateAndBuildScheduleRequest(presetDraft, now)).toMatchObject({
      ok: true,
      payload: { dayparts: business },
    });

    const custom = scheduleToDraft(
      task({ dayparts: [{ days: [1], start: '10:00', end: '11:00' }] }),
    );
    expect(validateAndBuildScheduleRequest({ ...custom, daypartPreset: 'any' }, now)).toMatchObject(
      { ok: true, payload: { dayparts: null } },
    );
  });

  it('converts a one-time wall clock value in its selected IANA timezone to UTC', () => {
    expect(zonedLocalInputToIso('2026-07-15T09:30', 'America/New_York')).toBe(
      '2026-07-15T13:30:00.000Z',
    );
  });

  it('rejects a wall clock time skipped by the spring DST transition', () => {
    expect(() => zonedLocalInputToIso('2026-03-08T02:30', 'America/New_York')).toThrow(
      'does not exist',
    );
  });

  it('rejects an ambiguous wall clock time during the fall DST transition', () => {
    expect(() => zonedLocalInputToIso('2026-11-01T01:30', 'America/New_York')).toThrow(
      'occurs twice',
    );
  });

  it('reports field-level validation errors instead of sending invalid schedule input', () => {
    const result = validateAndBuildScheduleRequest(
      draft({
        name: ' ',
        prompt: ' ',
        recurrence: 'weekly',
        daysOfWeek: [],
        timezone: 'Not/A_Timezone',
      }),
      new Date('2026-07-15T12:00:00.000Z'),
    );

    expect(result).toEqual({
      ok: false,
      errors: expect.objectContaining({
        name: 'Enter a name for the task.',
        daysOfWeek: 'Select at least one day.',
        timezone: 'Enter a valid IANA time zone.',
      }),
    });
  });

  it('does not refuse an event task for retry fields its form does not show', () => {
    const result = validateAndBuildScheduleRequest(
      draft({ recurrence: 'event', retryMaxAttempts: '7', retryBackoffMinutes: '0' }),
    );

    expect(result).toMatchObject({
      ok: true,
      payload: { retryMaxAttempts: 0, retryBackoffSeconds: 300 },
    });
  });

  it('builds bounded interval input and rejects intervals outside server limits', () => {
    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'interval', intervalValue: '3', intervalUnit: 'days' }),
        new Date('2026-07-15T12:00:00.000Z'),
      ),
    ).toMatchObject({ ok: true, payload: { intervalMs: 259_200_000 } });

    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'interval', intervalValue: '0', intervalUnit: 'minutes' }),
        new Date('2026-07-15T12:00:00.000Z'),
      ),
    ).toEqual({
      ok: false,
      errors: expect.objectContaining({
        intervalValue: `Use an interval from ${describeSweepCadence().minimum} to 365 days.`,
      }),
    });
  });

  it('offers the interval units in which the sweep allows an interval', () => {
    expect(intervalUnitsForSweep(15 * 60_000)).toEqual(['minutes', 'hours', 'days']);
    expect(intervalUnitsForSweep(60 * 60_000)).toEqual(['hours', 'days']);
    expect(intervalUnitsForSweep(6 * 60 * 60_000)).toEqual(['hours', 'days']);
    expect(intervalUnitsForSweep(24 * 60 * 60_000)).toEqual(['days']);
  });

  it('accepts the shortest interval a fifteen-minute sweep allows, in minutes', () => {
    const now = new Date('2026-07-15T12:00:00.000Z');
    const quarterHourly = { sweepIntervalMs: 15 * 60_000 };

    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'interval', intervalValue: '15', intervalUnit: 'minutes' }),
        now,
        quarterHourly,
      ),
    ).toMatchObject({ ok: true, payload: { intervalMs: 15 * 60_000 } });
  });

  // WEB-SCHEDULE-SWEEP-CADENCE-COPY-01
  it('holds every cadence to the sweep the server reports', () => {
    const now = new Date('2026-07-15T12:00:00.000Z');
    const hourly = { sweepIntervalMs: 60 * 60_000 };

    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'interval', intervalValue: '30', intervalUnit: 'minutes' }),
        now,
        hourly,
      ),
    ).toEqual({
      ok: false,
      errors: expect.objectContaining({
        intervalValue: 'Use an interval from 1 hour to 365 days.',
      }),
    });
    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'custom', cronExpression: '*/30 * * * *' }),
        now,
        hourly,
      ),
    ).toMatchObject({
      ok: false,
      errors: { cronExpression: expect.stringContaining('swept once an hour') },
    });
    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'interval', intervalValue: '2', intervalUnit: 'hours' }),
        now,
        hourly,
      ),
    ).toMatchObject({ ok: true });
  });

  it('allows an unchanged legacy interval through an unrelated edit but rejects a new one', () => {
    const legacyMinutes = Math.max(1, Math.floor(SWEEP_INTERVAL_MS / 60_000 / 2));
    const legacyIntervalMs = legacyMinutes * 60_000;
    const legacyDraft = draft({
      name: 'Renamed legacy task',
      recurrence: 'interval',
      intervalValue: String(legacyMinutes),
      intervalUnit: 'minutes',
    });

    expect(
      validateAndBuildScheduleRequest(legacyDraft, new Date('2026-07-15T12:00:00.000Z'), {
        existingIntervalMs: legacyIntervalMs,
      }),
    ).toMatchObject({
      ok: true,
      payload: { name: 'Renamed legacy task', intervalMs: legacyIntervalMs },
    });

    expect(
      validateAndBuildScheduleRequest(
        { ...legacyDraft, intervalValue: String(legacyMinutes + 1) },
        new Date('2026-07-15T12:00:00.000Z'),
        { existingIntervalMs: legacyIntervalMs },
      ),
    ).toMatchObject({
      ok: false,
      errors: { intervalValue: expect.stringContaining(describeSweepCadence().minimum) },
    });
  });

  it('refuses a cadence finer than the deployed sweep, on both interval and cron', () => {
    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'interval', intervalValue: '5', intervalUnit: 'minutes' }),
        new Date('2026-07-15T12:00:00.000Z'),
      ),
    ).toEqual({
      ok: false,
      errors: expect.objectContaining({
        intervalValue: `Use an interval from ${describeSweepCadence().minimum} to 365 days.`,
      }),
    });

    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'custom', cronExpression: '*/5 * * * *' }),
        new Date('2026-07-15T12:00:00.000Z'),
      ),
    ).toMatchObject({
      ok: false,
      errors: expect.objectContaining({
        cronExpression: expect.stringContaining('cannot fire more often'),
      }),
    });

    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'custom', cronExpression: '30 9 * * *' }),
        new Date('2026-07-15T12:00:00.000Z'),
      ),
    ).toMatchObject({ ok: true });
  });

  it('round-trips canonical task metadata into an editable draft', () => {
    expect(scheduleToDraft(task())).toMatchObject({
      name: 'Morning brief',
      prompt: 'Summarize my priorities.',
      recurrence: 'weekly',
      timeOfDay: '09:30',
      daysOfWeek: [1, 2, 3, 4, 5],
      timezone: 'America/Chicago',
      isActive: true,
      projectId: null,
    });
    expect(scheduleToDraft(task({ projectId: 'project-1' })).projectId).toBe('project-1');
  });

  it('carries a project scope from the draft through to the create/update payload', () => {
    expect(
      validateAndBuildScheduleRequest(
        draft({ recurrence: 'custom', cronExpression: '30 9 * * *', projectId: 'project-1' }),
        new Date('2026-07-15T12:00:00.000Z'),
      ),
    ).toMatchObject({ ok: true, payload: { projectId: 'project-1' } });
    expect(createInitialScheduleDraft().projectId).toBeNull();
  });

  it('formats persisted UTC timestamps back into the selected wall clock timezone', () => {
    expect(isoToZonedLocalInput('2026-07-15T13:30:00.000Z', 'America/New_York')).toBe(
      '2026-07-15T09:30',
    );
  });
});

describe('a monitor draft', () => {
  const monitor = (overrides: Partial<typeof INITIAL_SCHEDULE_DRAFT> = {}) =>
    draft({
      monitor: true,
      recurrence: 'interval',
      intervalValue: '1',
      intervalUnit: 'hours',
      conditionUrl: 'https://example.com/releases.atom',
      ...overrides,
    });

  it('becomes a schedule with a page condition the server checks', () => {
    const result = validateAndBuildScheduleRequest(monitor());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.condition).toEqual({
        kind: 'url_changed',
        url: 'https://example.com/releases.atom',
      });
      expect(result.payload.intervalMs).toBe(3_600_000);
    }
  });

  it('refuses a monitor with no page to watch', () => {
    const result = validateAndBuildScheduleRequest(monitor({ conditionUrl: '' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.conditionUrl).toMatch(/page to watch/i);
  });

  it('refuses a monitor that would check once', () => {
    const result = validateAndBuildScheduleRequest(monitor({ recurrence: 'once' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.recurrence).toMatch(/how often/i);
  });

  it('is what a schedule with a page condition reopens as', () => {
    const watching = task({
      condition: { kind: 'url_changed', url: 'https://example.com/releases.atom' },
    });
    expect(scheduleToDraft(watching).monitor).toBe(true);
    expect(scheduleToDraft(task()).monitor).toBe(false);
  });
});

// sched-gap-08: the schedule name was a required field that had to be typed even
// though the task's own instructions already say what it is.
describe('deriveScheduleName', () => {
  it('names an unnamed schedule from its instructions instead of refusing to save', () => {
    const result = validateAndBuildScheduleRequest(
      draft({
        name: '  ',
        recurrence: 'daily',
        prompt: 'Summarize yesterday’s support tickets\nGroup them by product.',
      }),
      new Date('2026-07-15T12:00:00.000Z'),
    );

    expect(result).toMatchObject({
      ok: true,
      payload: { name: 'Summarize yesterday’s support tickets' },
    });
  });

  it('never lets a derived name exceed the server field limit', () => {
    const name = deriveScheduleName('word '.repeat(200));
    expect(name.length).toBeLessThanOrEqual(61);
    expect(name.endsWith('…')).toBe(true);
  });

  it('keeps a name the user actually typed', () => {
    expect(
      validateAndBuildScheduleRequest(
        draft({ name: 'Morning brief', recurrence: 'daily' }),
        new Date('2026-07-15T12:00:00.000Z'),
      ),
    ).toMatchObject({ ok: true, payload: { name: 'Morning brief' } });
  });
});
