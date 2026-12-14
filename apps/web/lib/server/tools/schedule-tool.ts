import 'server-only';

import { z } from 'zod';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isSourceSurface } from '@agiworkforce/types';

import { describeSweepCadence } from '@/lib/schedules/schedule-time';
import { scheduleSweepIntervalMs } from '@/lib/schedules/schedule-sweep-cadence';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import { evaluateWorkspacePolicyFor } from '@/lib/services/organization-policy-gate';
import type { PolicySurface } from '@/lib/services/organization-policy-evaluator';
import {
  ScheduleConflictError,
  ScheduleLimitError,
  ScheduleValidationError,
  assertScheduleQuota,
  lockScheduleAllowance,
  createSchedule,
  type ScheduleInput,
} from '@/lib/services/schedule-service';

export const CREATE_SCHEDULE_TOOL_NAME = 'create_schedule';

const DEFAULT_TIME_ZONE = 'UTC';
const MAX_NAME_CHARS = 120;
const MAX_PROMPT_CHARS = 4_000;
const MAX_INTERVAL_MINUTES = 7 * 24 * 60;
const TIME_OF_DAY_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SCHEDULE_INTENT_RE =
  /\b(every\s+(day|morning|evening|night|week|weekday|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d+\s*(hours?|days?|weeks?))|each\s+(day|morning|week|month)|daily|weekly|monthly|remind me|reminder|schedule|recurring|tomorrow at|at \d{1,2}(:\d{2})?\s*(am|pm))\b/i;

export function isScheduleTool(name: string): boolean {
  return name === CREATE_SCHEDULE_TOOL_NAME;
}

export function asksForSchedule(message: string): boolean {
  return SCHEDULE_INTENT_RE.test(message);
}

export function scheduleToolDefinition() {
  const sweepIntervalMs = scheduleSweepIntervalMs();
  const sweep = describeSweepCadence(sweepIntervalMs);
  return {
    type: 'function' as const,
    function: {
      name: CREATE_SCHEDULE_TOOL_NAME,
      description:
        'Create a scheduled task that runs a prompt on its own at a set time, once or on a repeating cadence, and appears in the Schedules screen. Use it when the user asks for something to happen later or regularly, such as a daily briefing, a weekly summary or a regular check. Write the prompt as the full instruction the task should follow each run.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', maxLength: MAX_NAME_CHARS, description: 'A short name.' },
          prompt: {
            type: 'string',
            maxLength: MAX_PROMPT_CHARS,
            description: 'What the task should do each time it runs.',
          },
          recurrence: {
            type: 'string',
            enum: ['once', 'daily', 'weekly', 'monthly', 'interval'],
            description: 'How often it runs.',
          },
          everyMinutes: {
            type: 'integer',
            minimum: Math.ceil(sweepIntervalMs / 60_000),
            maximum: MAX_INTERVAL_MINUTES,
            description: `For interval: the minutes between runs. Runs are swept ${sweep.cadence}, so it cannot be shorter than ${sweep.minimum}.`,
          },
          scheduledAt: {
            type: 'string',
            description: 'For once: the ISO 8601 date and time to run, with its offset.',
          },
          timeOfDay: {
            type: 'string',
            description: 'For daily, weekly and monthly: the local time as HH:MM, 24-hour.',
          },
          daysOfWeek: {
            type: 'array',
            items: { type: 'integer', minimum: 0, maximum: 6 },
            description: 'For weekly: days to run, 0 for Sunday through 6 for Saturday.',
          },
          dayOfMonth: {
            type: 'integer',
            minimum: 1,
            maximum: 31,
            description: 'For monthly: the day of the month.',
          },
          timezone: {
            type: 'string',
            description: "IANA time zone, such as Europe/London. Defaults to the user's own.",
          },
        },
        required: ['name', 'prompt', 'recurrence'],
      },
    },
  };
}

const ScheduleArgs = z
  .object({
    name: z.string().trim().min(1).max(MAX_NAME_CHARS),
    prompt: z.string().trim().min(1).max(MAX_PROMPT_CHARS),
    recurrence: z.enum(['once', 'daily', 'weekly', 'monthly', 'interval']),
    everyMinutes: z.number().int().min(1).max(MAX_INTERVAL_MINUTES).optional(),
    scheduledAt: z.string().trim().min(1).optional(),
    timeOfDay: z.string().regex(TIME_OF_DAY_RE).optional(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    dayOfMonth: z.number().int().min(1).max(31).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
  })
  .superRefine((value, context) => {
    const missing = (field: string) =>
      context.addIssue({ code: 'custom', message: `${field} is required`, path: [field] });
    if (value.recurrence === 'once' && !value.scheduledAt) missing('scheduledAt');
    if (value.recurrence === 'interval' && !value.everyMinutes) missing('everyMinutes');
    if (value.recurrence !== 'once' && value.recurrence !== 'interval' && !value.timeOfDay) {
      missing('timeOfDay');
    }
    if (value.recurrence === 'weekly' && !value.daysOfWeek) missing('daysOfWeek');
    if (value.recurrence === 'monthly' && !value.dayOfMonth) missing('dayOfMonth');
  });

export interface ScheduleToolContext {
  db: DatabaseAdapter;
  userId: string;
  clientTimeZone?: string | undefined;
  temporaryChat: boolean;
  /** The agent whose turn this is. A schedule it creates is bound to it. */
  agentId?: string | null | undefined;
  /** The workspace the turn runs in, whose Schedules switch is read again here. */
  organizationId: string | null;
  surface: string | null | undefined;
  /** Outside content or an event was in the turn when the model wrote the prompt. */
  outsideContent: boolean;
  signal?: AbortSignal;
}

function policySurface(surface: string | null | undefined): PolicySurface {
  return surface === 'api' || isSourceSurface(surface) ? surface : 'unknown';
}

function refused(message: string): { content: string; isError: boolean } {
  return { content: JSON.stringify({ created: false, reason: message }), isError: false };
}

export async function executeScheduleTool(
  args: Record<string, unknown>,
  context: ScheduleToolContext,
): Promise<{ content: string; isError: boolean }> {
  context.signal?.throwIfAborted();
  const parsed = ScheduleArgs.safeParse(args);
  if (!parsed.success) {
    return {
      content: `${CREATE_SCHEDULE_TOOL_NAME} was called with invalid arguments: ${parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'input'} ${issue.message}`)
        .join('; ')}.`,
      isError: true,
    };
  }
  if (context.temporaryChat) {
    return refused('A temporary chat cannot create scheduled tasks.');
  }
  // The offer was withheld when the switch was off, but the call is checked on
  // its own: a tool the turn should not have reached never writes a task.
  const workspace = await evaluateWorkspacePolicyFor(
    context.db,
    context.userId,
    context.organizationId,
    { resource: 'feature', feature: 'schedules', surface: policySurface(context.surface) },
  );
  context.signal?.throwIfAborted();
  if (!workspace.allowed) return refused(workspace.reason);

  const input: ScheduleInput = {
    name: parsed.data.name,
    prompt: parsed.data.prompt,
    recurrence: parsed.data.recurrence,
    timezone: parsed.data.timezone ?? context.clientTimeZone ?? DEFAULT_TIME_ZONE,
    ...(parsed.data.scheduledAt ? { scheduledAt: parsed.data.scheduledAt } : {}),
    ...(parsed.data.timeOfDay ? { timeOfDay: parsed.data.timeOfDay } : {}),
    ...(parsed.data.daysOfWeek ? { daysOfWeek: parsed.data.daysOfWeek } : {}),
    ...(parsed.data.dayOfMonth ? { dayOfMonth: parsed.data.dayOfMonth } : {}),
    ...(parsed.data.everyMinutes ? { intervalMs: parsed.data.everyMinutes * 60_000 } : {}),
    ...(context.agentId ? { agentId: context.agentId } : {}),
  };

  try {
    const planTier = await resolveEntitledPlanTier(context.db, context.userId);
    context.signal?.throwIfAborted();
    const schedule = await context.db.transaction(async (tx) => {
      context.signal?.throwIfAborted();
      await lockScheduleAllowance(tx, context.userId);
      context.signal?.throwIfAborted();
      await assertScheduleQuota(tx, context.userId, planTier);
      context.signal?.throwIfAborted();
      return createSchedule(tx, context.userId, input, {
        planTier,
        signal: context.signal,
        promptOrigin: { author: 'assistant', outsideContent: context.outsideContent },
      });
    });
    return {
      content: JSON.stringify({
        created: true,
        id: schedule.id,
        name: schedule.name,
        timezone: input.timezone,
        nextRunAt: schedule.nextExecutionAt,
      }),
      isError: false,
    };
  } catch (error) {
    if (context.signal?.aborted && error === context.signal.reason) throw error;
    if (
      error instanceof ScheduleLimitError ||
      error instanceof ScheduleValidationError ||
      error instanceof ScheduleConflictError
    ) {
      return refused(error.message);
    }
    throw error;
  }
}
