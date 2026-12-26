'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Button, Input, Label, Spinner, Switch, Textarea } from '@agiworkforce/ui';
import {
  MANAGED_CLOUD_SCHEDULE_DEFAULT_NOTIFICATIONS,
  MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP,
} from '@agiworkforce/cloud-contracts';
import { formatCredits } from '@agiworkforce/types';
import { CalendarClock } from 'lucide-react';
import { describeSweepCadence } from '@/lib/schedules/schedule-time';
import { describeRecurrenceRule } from '@/lib/schedules/recurrence-rule';
import type { ScheduleModelOption } from '@/lib/schedules/schedule-models';
import type { IntervalUnit, ScheduleDraft, ScheduleFormErrors } from '../types';
import { DAYPART_PRESETS, DAYS_OF_WEEK } from '../types';
import { intervalUnitsForSweep } from '../lib/schedule-form';
import { ScheduleAccessFields } from './ScheduleAccessFields';

export interface ScheduleAgentOption {
  id: string;
  name: string;
  description?: string;
}

export interface ScheduleSubmitError {
  /** User-facing copy, already passed through toUserMessage. */
  text: string;
  /** The server refused a field's value, as opposed to a plan limit or an outage. */
  rejectedInput: boolean;
}

interface ScheduleFormProps {
  draft: ScheduleDraft;
  errors: ScheduleFormErrors;
  submitError: ScheduleSubmitError | null;
  saving: boolean;
  isEdit: boolean;
  creditsUsed: number | null;
  /** How often the server really sweeps due schedules, as it reported. */
  sweepIntervalMs: number;
  modelOptions: readonly ScheduleModelOption[];
  agentOptions?: readonly ScheduleAgentOption[];
  onChange: (patch: Partial<ScheduleDraft>) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

const FIELD_ORDER: (keyof ScheduleDraft)[] = [
  'name',
  'description',
  'prompt',
  'conditionUrl',
  'model',
  'recurrence',
  'scheduledLocal',
  'intervalValue',
  'timeOfDay',
  'daysOfWeek',
  'dayOfMonth',
  'cronExpression',
  'recurrenceRule',
  'timezone',
  'expiresLocal',
  'retryMaxAttempts',
  'retryBackoffMinutes',
  'maxExecutions',
  'creditCap',
];

const fieldId = (field: keyof ScheduleDraft) => `schedule-${field}`;
const NO_AGENT_OPTIONS: readonly ScheduleAgentOption[] = [];

const TIME_ZONE_OPTIONS_ID = 'schedule-timezone-options';
const NO_TIME_ZONES: readonly string[] = [];
let timeZoneList: readonly string[] | null = null;

function readTimeZones(): readonly string[] {
  if (timeZoneList === null) {
    try {
      timeZoneList = Intl.supportedValuesOf('timeZone');
    } catch {
      timeZoneList = NO_TIME_ZONES;
    }
  }
  return timeZoneList;
}

function readNoTimeZones(): readonly string[] {
  return NO_TIME_ZONES;
}

function subscribeToTimeZones(): () => void {
  return () => undefined;
}

function FieldError({ field, errors }: { field: keyof ScheduleDraft; errors: ScheduleFormErrors }) {
  const message = errors[field];
  if (!message) return null;
  return (
    <p id={`${fieldId(field)}-error`} role="alert" className="text-xs text-danger">
      {message}
    </p>
  );
}

function describedBy(field: keyof ScheduleDraft, errors: ScheduleFormErrors, helper?: string) {
  return (
    [helper, errors[field] ? `${fieldId(field)}-error` : null].filter(Boolean).join(' ') ||
    undefined
  );
}

function ConditionUrlField({
  draft,
  errors,
  onChange,
  label,
  helper,
  className,
}: {
  draft: ScheduleDraft;
  errors: ScheduleFormErrors;
  onChange: (patch: Partial<ScheduleDraft>) => void;
  label: string;
  helper: string;
  className: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={fieldId('conditionUrl')}>{label}</Label>
      <Input
        id={fieldId('conditionUrl')}
        name="conditionUrl"
        type="url"
        autoComplete="off"
        spellCheck={false}
        value={draft.conditionUrl}
        onChange={(event) => onChange({ conditionUrl: event.target.value })}
        placeholder="https://example.com/status.json"
        aria-invalid={Boolean(errors.conditionUrl)}
        aria-describedby={describedBy('conditionUrl', errors, 'schedule-condition-helper')}
      />
      <p id="schedule-condition-helper" className="text-xs text-muted-foreground">
        {helper}
      </p>
      <FieldError field="conditionUrl" errors={errors} />
    </div>
  );
}

const nativeSelectClass =
  'h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';

const INTERVAL_UNIT_LABELS: Record<IntervalUnit, string> = {
  minutes: 'Minutes',
  hours: 'Hours',
  days: 'Days',
};

export function ScheduleForm({
  draft,
  errors,
  submitError,
  saving,
  isEdit,
  creditsUsed,
  sweepIntervalMs,
  modelOptions,
  agentOptions = NO_AGENT_OPTIONS,
  onChange,
  onSubmit,
  onCancel,
}: ScheduleFormProps) {
  const timeZones = useSyncExternalStore(subscribeToTimeZones, readTimeZones, readNoTimeZones);
  const offeredIntervalUnits = intervalUnitsForSweep(sweepIntervalMs);
  const visibleIntervalUnits = (Object.keys(INTERVAL_UNIT_LABELS) as IntervalUnit[]).filter(
    (unit) => offeredIntervalUnits.includes(unit) || unit === draft.intervalUnit,
  );
  const sweepCadence = describeSweepCadence(sweepIntervalMs);

  // Focus moves only for a submit: every edit also hands down a new errors object.
  const submittedRef = useRef(false);
  useEffect(() => {
    if (!submittedRef.current) return;
    submittedRef.current = false;
    const firstError = FIELD_ORDER.find((field) => errors[field]);
    if (!firstError) return;
    const target = document.getElementById(fieldId(firstError));
    if (!target) return;
    const fold = target.closest('details');
    if (fold) fold.open = true;
    target.focus();
  }, [errors]);

  const set = (patch: Partial<ScheduleDraft>) => onChange(patch);
  const selectedAgentDescription =
    agentOptions.find((agent) => agent.id === draft.agentId)?.description?.trim() ?? '';
  const toggleDay = (day: number) => {
    set({
      daysOfWeek: draft.daysOfWeek.includes(day)
        ? draft.daysOfWeek.filter((candidate) => candidate !== day)
        : [...draft.daysOfWeek, day],
    });
  };

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submittedRef.current = true;
        onSubmit();
      }}
    >
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-1 pb-6 pe-3">
        <div className="space-y-2 rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          <p>
            Scheduled runs use Cloud and return text, without research or media. Approvals pause a
            run.
          </p>
        </div>

        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-danger"
          >
            {submitError.text}
            {submitError.rejectedInput ? ' Review the fields below or retry.' : null}
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor={fieldId('name')}>Schedule name</Label>
            <Input
              id={fieldId('name')}
              name="scheduleName"
              autoComplete="off"
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
              placeholder="Daily priorities…"
              maxLength={500}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={describedBy('name', errors)}
            />
            <FieldError field="name" errors={errors} />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor={fieldId('description')}>Description</Label>
            <Input
              id={fieldId('description')}
              name="scheduleDescription"
              autoComplete="off"
              value={draft.description}
              onChange={(event) => set({ description: event.target.value })}
              placeholder="Why this task runs…"
              maxLength={2_000}
              aria-invalid={Boolean(errors.description)}
              aria-describedby={describedBy('description', errors, 'schedule-description-helper')}
            />
            <p id="schedule-description-helper" className="text-xs text-muted-foreground">
              Optional. This is visible only in your schedule list.
            </p>
            <FieldError field="description" errors={errors} />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor={fieldId('prompt')}>Task instructions</Label>
            <Textarea
              id={fieldId('prompt')}
              name="taskInstructions"
              autoComplete="off"
              value={draft.prompt}
              onChange={(event) => set({ prompt: event.target.value })}
              placeholder="Describe the text task to run…"
              rows={5}
              maxLength={10_000}
              aria-invalid={Boolean(errors.prompt)}
              aria-describedby={describedBy('prompt', errors, 'schedule-prompt-helper')}
            />
            <p id="schedule-prompt-helper" className="text-xs text-muted-foreground">
              Write it to stand alone. Recent chats are used only when selected below and Search
              past chats is on in Settings.
            </p>
            <FieldError field="prompt" errors={errors} />
          </div>

          {draft.monitor && (
            <ConditionUrlField
              draft={draft}
              errors={errors}
              onChange={set}
              label="Page to watch"
              helper="The server reads this page on each check and compares it with the last one. The task runs, and you are told, only when it changed."
              className="space-y-2 sm:col-span-2"
            />
          )}

          <div className="space-y-2">
            <Label htmlFor={fieldId('model')}>Model</Label>
            <select
              id={fieldId('model')}
              name="model"
              autoComplete="off"
              className={nativeSelectClass}
              value={draft.model}
              onChange={(event) => set({ model: event.target.value })}
              aria-invalid={Boolean(errors.model)}
              aria-describedby={describedBy('model', errors, 'schedule-model-helper')}
            >
              {modelOptions.map((model) => (
                <option key={model.value} value={model.value} disabled={model.disabled}>
                  {model.label}
                </option>
              ))}
            </select>
            <p id="schedule-model-helper" className="text-xs text-muted-foreground">
              Limited to the models Cloud runs schedules on.
            </p>
            <FieldError field="model" errors={errors} />
          </div>

          {agentOptions.length > 0 || draft.agentId ? (
            <div className="space-y-2">
              <Label htmlFor={fieldId('agentId')}>Run as agent</Label>
              <select
                id={fieldId('agentId')}
                name="agentId"
                autoComplete="off"
                className={nativeSelectClass}
                value={draft.agentId ?? ''}
                onChange={(event) => set({ agentId: event.target.value || null })}
                aria-describedby={
                  selectedAgentDescription
                    ? 'schedule-agent-description schedule-agent-helper'
                    : 'schedule-agent-helper'
                }
              >
                <option value="">No agent</option>
                {agentOptions.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
                {draft.agentId && !agentOptions.some((agent) => agent.id === draft.agentId) ? (
                  <option value={draft.agentId} disabled>
                    An agent you can no longer use
                  </option>
                ) : null}
              </select>
              {selectedAgentDescription ? (
                <p id="schedule-agent-description" className="text-sm text-foreground">
                  {selectedAgentDescription}
                </p>
              ) : null}
              <p id="schedule-agent-helper" className="text-xs text-muted-foreground">
                Each run follows the agent&rsquo;s instructions and files and uses only the tools
                and connectors it allows.
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor={fieldId('recurrence')}>Frequency</Label>
            <select
              id={fieldId('recurrence')}
              name="recurrence"
              autoComplete="off"
              className={nativeSelectClass}
              value={draft.recurrence}
              onChange={(event) =>
                set({ recurrence: event.target.value as ScheduleDraft['recurrence'] })
              }
              aria-invalid={Boolean(errors.recurrence)}
              aria-describedby={describedBy('recurrence', errors)}
            >
              <option value="once">One time</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="interval">Interval</option>
              <option value="custom">Custom cron</option>
              <option value="rrule">Recurrence rule</option>
              <option value="event">When an event happens</option>
            </select>
            <FieldError field="recurrence" errors={errors} />
          </div>
        </div>

        {draft.recurrence === 'once' && (
          <div className="space-y-2">
            <Label htmlFor={fieldId('scheduledLocal')}>Run at</Label>
            <Input
              id={fieldId('scheduledLocal')}
              name="scheduledLocal"
              type="datetime-local"
              autoComplete="off"
              value={draft.scheduledLocal}
              onChange={(event) => set({ scheduledLocal: event.target.value })}
              aria-invalid={Boolean(errors.scheduledLocal)}
              aria-describedby={describedBy('scheduledLocal', errors, 'schedule-run-at-helper')}
            />
            <p id="schedule-run-at-helper" className="text-xs text-muted-foreground">
              In the time zone below. Ambiguous daylight-saving times are rejected.
            </p>
            <FieldError field="scheduledLocal" errors={errors} />
          </div>
        )}

        {draft.recurrence === 'interval' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={fieldId('intervalValue')}>Repeat every</Label>
              <Input
                id={fieldId('intervalValue')}
                name="intervalValue"
                type="number"
                inputMode="numeric"
                autoComplete="off"
                min={1}
                step={1}
                value={draft.intervalValue}
                onChange={(event) => set({ intervalValue: event.target.value })}
                aria-invalid={Boolean(errors.intervalValue)}
                aria-describedby={describedBy('intervalValue', errors)}
              />
              <FieldError field="intervalValue" errors={errors} />
              <p id="schedule-cadence-helper" className="text-xs text-muted-foreground">
                Scheduled tasks are swept {sweepCadence.cadence}, so the shortest supported interval
                is {sweepCadence.minimum}.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor={fieldId('intervalUnit')}>Interval unit</Label>
              <select
                id={fieldId('intervalUnit')}
                name="intervalUnit"
                autoComplete="off"
                className={nativeSelectClass}
                value={draft.intervalUnit}
                onChange={(event) =>
                  set({ intervalUnit: event.target.value as ScheduleDraft['intervalUnit'] })
                }
                aria-describedby="schedule-cadence-helper"
              >
                {visibleIntervalUnits.map((unit) => (
                  <option key={unit} value={unit}>
                    {INTERVAL_UNIT_LABELS[unit]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {['daily', 'weekly', 'monthly'].includes(draft.recurrence) && (
          <div className="space-y-2">
            <Label htmlFor={fieldId('timeOfDay')}>Local time</Label>
            <Input
              id={fieldId('timeOfDay')}
              name="timeOfDay"
              type="time"
              autoComplete="off"
              value={draft.timeOfDay}
              onChange={(event) => set({ timeOfDay: event.target.value })}
              aria-invalid={Boolean(errors.timeOfDay)}
              aria-describedby={describedBy('timeOfDay', errors)}
            />
            <FieldError field="timeOfDay" errors={errors} />
          </div>
        )}

        {draft.recurrence === 'weekly' && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Days of Week</legend>
            <div id={fieldId('daysOfWeek')} tabIndex={-1} className="flex flex-wrap gap-2">
              {DAYS_OF_WEEK.map((day) => {
                const selected = draft.daysOfWeek.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-label={day.longLabel}
                    aria-pressed={selected}
                    onClick={() => toggleDay(day.value)}
                    className="min-h-10 min-w-10 rounded-lg border border-border px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
            <FieldError field="daysOfWeek" errors={errors} />
          </fieldset>
        )}

        {draft.recurrence === 'monthly' && (
          <div className="space-y-2">
            <Label htmlFor={fieldId('dayOfMonth')}>Day of Month</Label>
            <Input
              id={fieldId('dayOfMonth')}
              name="dayOfMonth"
              type="number"
              inputMode="numeric"
              autoComplete="off"
              min={1}
              max={31}
              step={1}
              value={draft.dayOfMonth ?? ''}
              onChange={(event) =>
                set({ dayOfMonth: event.target.value ? Number(event.target.value) : null })
              }
              aria-invalid={Boolean(errors.dayOfMonth)}
              aria-describedby={describedBy('dayOfMonth', errors, 'schedule-month-day-helper')}
            />
            <p id="schedule-month-day-helper" className="text-xs text-muted-foreground">
              Months without that day are skipped.
            </p>
            <FieldError field="dayOfMonth" errors={errors} />
          </div>
        )}

        {draft.recurrence === 'custom' && (
          <div className="space-y-2">
            <Label htmlFor={fieldId('cronExpression')}>Cron expression</Label>
            <Input
              id={fieldId('cronExpression')}
              name="cronExpression"
              autoComplete="off"
              spellCheck={false}
              value={draft.cronExpression}
              onChange={(event) => set({ cronExpression: event.target.value })}
              placeholder="0 9 * * 1-5…"
              className="font-mono"
              aria-invalid={Boolean(errors.cronExpression)}
              aria-describedby={describedBy('cronExpression', errors, 'schedule-cron-helper')}
            />
            <p id="schedule-cron-helper" className="text-xs text-muted-foreground">
              Minute, hour, day of month, month, day of week. Tasks are swept
              {` ${sweepCadence.cadence}`}, so faster ones are rejected.
            </p>
            <FieldError field="cronExpression" errors={errors} />
          </div>
        )}

        {draft.recurrence === 'rrule' && (
          <div className="space-y-2">
            <Label htmlFor={fieldId('recurrenceRule')}>Recurrence rule</Label>
            <Textarea
              id={fieldId('recurrenceRule')}
              name="recurrenceRule"
              autoComplete="off"
              spellCheck={false}
              rows={3}
              value={draft.recurrenceRule}
              onChange={(event) => set({ recurrenceRule: event.target.value })}
              placeholder="FREQ=MONTHLY;BYDAY=-1FR;BYHOUR=17;BYMINUTE=0"
              className="font-mono"
              aria-invalid={Boolean(errors.recurrenceRule)}
              aria-describedby={describedBy('recurrenceRule', errors, 'schedule-rrule-helper')}
            />
            <p id="schedule-rrule-helper" className="text-xs text-muted-foreground">
              An iCalendar rule (RFC 5545). FREQ is HOURLY, DAILY, WEEKLY or MONTHLY, with INTERVAL,
              BYDAY, BYMONTHDAY, BYMONTH, BYHOUR, BYMINUTE, COUNT and UNTIL. A rule without DTSTART
              starts from now in the time zone below.
              {draft.recurrenceRule.trim()
                ? ` Reads as: ${describeRecurrenceRule(draft.recurrenceRule, draft.timezone)}.`
                : ''}
            </p>
            <FieldError field="recurrenceRule" errors={errors} />
          </div>
        )}

        {draft.recurrence === 'event' && (
          <p className="rounded-xl border border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground">
            Runs when a trigger fires it. Add triggers after saving.
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor={fieldId('timezone')}>Time zone</Label>
          <Input
            id={fieldId('timezone')}
            name="timezone"
            list={TIME_ZONE_OPTIONS_ID}
            autoComplete="off"
            spellCheck={false}
            value={draft.timezone}
            onChange={(event) => set({ timezone: event.target.value })}
            placeholder="Search by city or region…"
            aria-invalid={Boolean(errors.timezone)}
            aria-describedby={describedBy('timezone', errors, 'schedule-timezone-helper')}
          />
          <datalist id={TIME_ZONE_OPTIONS_ID}>
            {timeZones.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
          <p id="schedule-timezone-helper" className="text-xs text-muted-foreground">
            Type a city or region. Daylight saving follows the zone you pick.
          </p>
          <FieldError field="timezone" errors={errors} />
        </div>

        {(draft.recurrence !== 'once' || draft.expiresLocal) && (
          <div className="space-y-2">
            <Label htmlFor={fieldId('expiresLocal')}>End date (optional)</Label>
            <Input
              id={fieldId('expiresLocal')}
              name="expiresLocal"
              type="datetime-local"
              autoComplete="off"
              value={draft.expiresLocal}
              onChange={(event) => set({ expiresLocal: event.target.value })}
              aria-invalid={Boolean(errors.expiresLocal)}
              aria-describedby={describedBy('expiresLocal', errors, 'schedule-end-date-helper')}
            />
            <p id="schedule-end-date-helper" className="text-xs text-muted-foreground">
              No run starts after this, in the time zone above. Leave it empty to keep repeating.
            </p>
            <FieldError field="expiresLocal" errors={errors} />
          </div>
        )}

        {draft.recurrence !== 'event' && (
          <details className="rounded-xl border border-border/70 bg-muted/20 p-4">
            <summary className="cursor-pointer text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              When It May Run, And What Happens If It Fails
            </summary>
            <div className="mt-4 space-y-4">
              {draft.recurrence !== 'once' && (
                <div className="space-y-2">
                  <Label htmlFor={fieldId('daypartPreset')}>Only run during</Label>
                  <select
                    id={fieldId('daypartPreset')}
                    name="daypartPreset"
                    autoComplete="off"
                    className={nativeSelectClass}
                    value={draft.daypartPreset}
                    onChange={(event) =>
                      set({ daypartPreset: event.target.value as ScheduleDraft['daypartPreset'] })
                    }
                    aria-describedby="schedule-daypart-helper"
                  >
                    {DAYPART_PRESETS.map((preset) => (
                      <option key={preset.value} value={preset.value}>
                        {preset.label}
                      </option>
                    ))}
                    {draft.customDayparts && (
                      <option value="custom">Custom window (keep as saved)</option>
                    )}
                  </select>
                  <p id="schedule-daypart-helper" className="text-xs text-muted-foreground">
                    An occurrence outside the window is not run late; it moves to the next
                    occurrence inside it, in the time zone above.
                  </p>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={fieldId('retryMaxAttempts')}>Retries After A Failed Run</Label>
                  <Input
                    id={fieldId('retryMaxAttempts')}
                    name="retryMaxAttempts"
                    type="number"
                    inputMode="numeric"
                    autoComplete="off"
                    min={0}
                    max={5}
                    step={1}
                    value={draft.retryMaxAttempts}
                    onChange={(event) => set({ retryMaxAttempts: event.target.value })}
                    aria-invalid={Boolean(errors.retryMaxAttempts)}
                    aria-describedby={describedBy(
                      'retryMaxAttempts',
                      errors,
                      'schedule-retry-helper',
                    )}
                  />
                  <FieldError field="retryMaxAttempts" errors={errors} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={fieldId('retryBackoffMinutes')}>
                    First Retry After (Minutes)
                  </Label>
                  <Input
                    id={fieldId('retryBackoffMinutes')}
                    name="retryBackoffMinutes"
                    type="number"
                    inputMode="numeric"
                    autoComplete="off"
                    min={1}
                    max={1440}
                    step={1}
                    value={draft.retryBackoffMinutes}
                    onChange={(event) => set({ retryBackoffMinutes: event.target.value })}
                    aria-invalid={Boolean(errors.retryBackoffMinutes)}
                    aria-describedby={describedBy(
                      'retryBackoffMinutes',
                      errors,
                      'schedule-retry-helper',
                    )}
                  />
                  <FieldError field="retryBackoffMinutes" errors={errors} />
                </div>
              </div>
              <p id="schedule-retry-helper" className="text-xs text-muted-foreground">
                A failed or timed-out run is tried again after this wait, doubling each time, before
                the schedule moves on to its next occurrence.
              </p>

              <div className="space-y-2">
                <Label htmlFor={fieldId('missedExecutionPolicy')}>If A Run Is Missed</Label>
                <select
                  id={fieldId('missedExecutionPolicy')}
                  name="missedExecutionPolicy"
                  autoComplete="off"
                  className={nativeSelectClass}
                  value={draft.missedExecutionPolicy}
                  onChange={(event) =>
                    set({
                      missedExecutionPolicy: event.target
                        .value as ScheduleDraft['missedExecutionPolicy'],
                    })
                  }
                  aria-describedby="schedule-missed-helper"
                >
                  <option value="run_once">Run it once, late</option>
                  <option value="skip">Skip it and wait for the next occurrence</option>
                </select>
                <p id="schedule-missed-helper" className="text-xs text-muted-foreground">
                  A missed occurrence is recorded on the run history and written to the audit log
                  either way.
                  {draft.recurrence === 'once' &&
                    ' A one-time task that is more than a day late is paused instead of run.'}
                </p>
              </div>

              {!draft.monitor && (
                <ConditionUrlField
                  draft={draft}
                  errors={errors}
                  onChange={set}
                  label="Only run when this page changes"
                  helper="Optional. Runs only when this page changed since the last check."
                  className="space-y-2"
                />
              )}
            </div>
          </details>
        )}

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Routine notifications</legend>
          <p className="text-xs text-muted-foreground">
            Push and email also follow your account notification settings.
          </p>
          {(
            [
              ['onSuccess', 'When completed'],
              ['onFailure', 'When failed, skipped or paused'],
              ['onApproval', 'When approval is needed'],
              ['push', 'Mobile push'],
              ['email', 'Email'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-3">
              <Label htmlFor={`schedule-notification-${key}`}>{label}</Label>
              <Switch
                id={`schedule-notification-${key}`}
                disabled={saving}
                checked={
                  (draft.notificationSettings ?? MANAGED_CLOUD_SCHEDULE_DEFAULT_NOTIFICATIONS)[key]
                }
                onCheckedChange={(checked) =>
                  onChange({
                    notificationSettings: {
                      ...(draft.notificationSettings ??
                        MANAGED_CLOUD_SCHEDULE_DEFAULT_NOTIFICATIONS),
                      [key]: checked,
                    },
                  })
                }
              />
            </div>
          ))}
        </fieldset>

        <ScheduleAccessFields
          hasProject={Boolean(draft.projectId)}
          sources={draft.sources}
          connectors={draft.connectors}
          onChange={set}
        />

        <details className="rounded-xl border border-border/70 bg-muted/20 p-4">
          <summary className="cursor-pointer text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Execution Limits
          </summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={fieldId('maxExecutions')}>Maximum runs</Label>
              <Input
                id={fieldId('maxExecutions')}
                name="maxExecutions"
                type="number"
                inputMode="numeric"
                autoComplete="off"
                min={1}
                max={1_000_000}
                step={1}
                value={draft.maxExecutions}
                onChange={(event) => set({ maxExecutions: event.target.value })}
                placeholder="No limit…"
                aria-invalid={Boolean(errors.maxExecutions)}
                aria-describedby={describedBy('maxExecutions', errors)}
              />
              <FieldError field="maxExecutions" errors={errors} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor={fieldId('creditCap')}>Credit cap</Label>
              <Input
                id={fieldId('creditCap')}
                name="creditCap"
                type="number"
                inputMode="numeric"
                autoComplete="off"
                min={1}
                max={MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP}
                step={1}
                value={draft.creditCap}
                onChange={(event) => set({ creditCap: event.target.value })}
                placeholder="No limit…"
                aria-invalid={Boolean(errors.creditCap)}
                aria-describedby={describedBy('creditCap', errors, 'schedule-credit-cap-helper')}
              />
              <p id="schedule-credit-cap-helper" className="text-xs text-muted-foreground">
                Pauses once runs use this many credits. A run already started finishes.
                {creditsUsed !== null ? ` It has used ${formatCredits(creditsUsed)} so far.` : ''}
              </p>
              <FieldError field="creditCap" errors={errors} />
            </div>
          </div>
        </details>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-border/70 bg-muted/20 p-4">
          <div className="min-w-0">
            <Label htmlFor={fieldId('isActive')} className="cursor-pointer">
              Active after save
            </Label>
            <p className="text-xs text-muted-foreground">
              Pause it now if you want to review the schedule before it can run.
            </p>
          </div>
          <Switch
            id={fieldId('isActive')}
            checked={draft.isActive}
            onCheckedChange={(isActive) => set({ isActive })}
            aria-label="Active after save"
          />
        </div>
      </div>

      <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/60 pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving} aria-busy={saving}>
          {saving ? (
            <Spinner size="sm" className="me-2" aria-hidden="true" />
          ) : (
            <CalendarClock className="me-2 h-4 w-4" aria-hidden="true" />
          )}
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create schedule'}
        </Button>
      </div>
    </form>
  );
}

export default ScheduleForm;
