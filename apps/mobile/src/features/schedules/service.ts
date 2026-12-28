import { api } from '@/services/api';
import { workspaceHeaders, workspaceScopeOf } from '@/services/workspaceScope';
import { FEATURES } from '@/lib/v1FeatureFlags';
import * as Crypto from 'expo-crypto';
import {
  MANAGED_CLOUD_SCHEDULES_MAX_PAGE_SIZE,
  MANAGED_CLOUD_SCHEDULES_PATH,
  ManagedCloudScheduleListResponseSchema,
  ManagedCloudScheduleRecurrenceSchema,
  ManagedCloudScheduleResponseSchema,
  ManagedCloudScheduleRunApprovalResponseSchema,
  ManagedCloudScheduleDeleteResponseSchema,
  ManagedCloudScheduleRunListResponseSchema,
  ManagedCloudScheduleRunResponseSchema,
  MANAGED_CLOUD_SCHEDULE_RUN_FUNCTION_LIMIT_MS,
  managedCloudSchedulePath,
  managedCloudScheduleRunApprovalPath,
  managedCloudScheduleRunsPath,
  describeScheduleRunTiming,
  type ManagedCloudScheduleRun,
  type ManagedCloudScheduleRunApproval,
  type ManagedCloudScheduleTask,
  type ManagedCloudScheduleRecurrence,
} from '@agiworkforce/cloud-contracts';
import type { Schedule, ScheduleRun, CreateScheduleInput } from './store';
import { assertMobileScheduleRecurrenceSupported } from './policy';
import { isoToZonedTimeInput } from './timing';

function assertSchedulesAvailable(): void {
  if (!FEATURES.schedules) throw new Error('schedules: cloud schedules not available in v1');
}

function invalidResponse(message: string): Error {
  return new Error(message);
}

function parseResponse<T>(
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } },
  value: unknown,
  message: string,
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw invalidResponse(message);
  return parsed.data;
}

function recurrenceFromTask(task: ManagedCloudScheduleTask): ManagedCloudScheduleRecurrence {
  const stored = ManagedCloudScheduleRecurrenceSchema.safeParse(
    task.metadata?.['productRecurrence'],
  );
  if (stored.success) return stored.data;
  return task.scheduleType === 'cron' ? 'custom' : task.scheduleType;
}

function optionalIntegerArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.every((item) => Number.isInteger(item)) ? (value as number[]) : undefined;
}

function onceTimeOfDay(task: ManagedCloudScheduleTask): string | null {
  try {
    return isoToZonedTimeInput(task.executeAt, task.timezone) || null;
  } catch {
    return null;
  }
}

function mapSchedule(task: ManagedCloudScheduleTask): Schedule {
  if (task.actionType !== 'agent' || task.prompt === null || task.model === null) {
    throw invalidResponse('Schedules returned an unsupported task type.');
  }
  const recurrence = recurrenceFromTask(task);
  const timeOfDay = task.metadata?.['timeOfDay'];
  const daysOfWeek = optionalIntegerArray(task.metadata?.['daysOfWeek']);
  const dayOfMonth = task.metadata?.['dayOfMonth'];

  return {
    id: task.id,
    name: task.name,
    prompt: task.prompt,
    model: task.model,
    recurrence,
    cronExpression: task.cronExpression ?? undefined,
    recurrenceRule: task.recurrenceRule ?? undefined,
    scheduledAt: task.executeAt,
    intervalMs: task.intervalMs ?? undefined,
    daysOfWeek,
    dayOfMonth:
      typeof dayOfMonth === 'number' && Number.isInteger(dayOfMonth) ? dayOfMonth : undefined,
    timeOfDay:
      (recurrence === 'once' ? onceTimeOfDay(task) : null) ??
      (typeof timeOfDay === 'string' ? timeOfDay : '09:00'),
    timezone: task.timezone,
    isActive: task.isEnabled,
    status: task.status,
    actionType: task.actionType,
    agentId: task.agentId ?? null,
    connectors: task.connectors ?? null,
    lastRunAt: task.lastExecutedAt,
    nextRunAt: task.nextExecutionAt,
    lastRunStatus:
      task.lastExecutedAt === null ? null : task.lastError === null ? 'success' : 'failed',
    pausedReason: task.pausedReason ?? null,
    projectId: task.projectId ?? null,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

function resultText(run: ManagedCloudScheduleRun): string | null {
  const text = run.result?.['text'];
  if (typeof text === 'string' && text.trim()) return text;
  return run.result === null ? null : JSON.stringify(run.result);
}

function formatRunWhen(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function mapRun(run: ManagedCloudScheduleRun): ScheduleRun {
  const error = run.error
    ? run.status === 'timeout'
      ? 'This run exceeded its time limit. Try again.'
      : run.status === 'cancelled'
        ? 'This run was canceled.'
        : 'This run could not finish. Try again.'
    : null;
  return {
    id: run.id,
    scheduleId: run.taskId,
    status: run.status,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    result: resultText(run),
    error,
    pendingApproval: run.pendingApproval ?? null,
    timingNote: describeScheduleRunTiming(run, formatRunWhen)?.note ?? null,
  };
}

export async function fetchSchedules(): Promise<Schedule[]> {
  assertSchedulesAvailable();
  const value = await api.get<unknown>('/api/schedules');
  const data = parseResponse(
    ManagedCloudScheduleListResponseSchema,
    value,
    'Schedules returned an invalid response.',
  );
  return data.schedules.map(mapSchedule);
}

export interface ScheduleWithdrawalOptions {
  withdrawalControl?: boolean;
  /** The workspace of the schedules. Left out, it is the one the account has selected. */
  organizationId?: string | null;
}

function withdrawalRequest({ organizationId }: ScheduleWithdrawalOptions) {
  const headers = workspaceHeaders(workspaceScopeOf(organizationId));
  return {
    withdrawalControl: true,
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  } as const;
}

export async function fetchSchedulePage(
  offset: number,
  options: ScheduleWithdrawalOptions = {},
): Promise<Schedule[]> {
  assertSchedulesAvailable();
  const query = new URLSearchParams({
    limit: String(MANAGED_CLOUD_SCHEDULES_MAX_PAGE_SIZE),
    offset: String(offset),
  });
  const path = `${MANAGED_CLOUD_SCHEDULES_PATH}?${query.toString()}`;
  const value = options.withdrawalControl
    ? await api.get<unknown>(path, withdrawalRequest(options))
    : await api.get<unknown>(path);
  const data = parseResponse(
    ManagedCloudScheduleListResponseSchema,
    value,
    'Schedules returned an invalid response.',
  );
  return data.schedules.map(mapSchedule);
}

export async function createSchedule(input: CreateScheduleInput): Promise<Schedule> {
  assertSchedulesAvailable();
  assertMobileScheduleRecurrenceSupported(input.recurrence);
  const value = await api.post<unknown>('/api/schedules', input);
  const data = parseResponse(
    ManagedCloudScheduleResponseSchema,
    value,
    'Schedule creation returned an invalid response.',
  );
  return mapSchedule(data.schedule);
}

export async function updateSchedule(
  id: string,
  input: Partial<CreateScheduleInput>,
): Promise<Schedule> {
  assertSchedulesAvailable();
  if (input.recurrence !== undefined) {
    assertMobileScheduleRecurrenceSupported(input.recurrence);
  }
  const value = await api.put<unknown>(managedCloudSchedulePath(id), input);
  const data = parseResponse(
    ManagedCloudScheduleResponseSchema,
    value,
    'Schedule update returned an invalid response.',
  );
  return mapSchedule(data.schedule);
}

export async function deleteSchedule(id: string): Promise<void> {
  assertSchedulesAvailable();
  const value = await api.delete<unknown>(managedCloudSchedulePath(id));
  parseResponse(
    ManagedCloudScheduleDeleteResponseSchema,
    value,
    'Schedule deletion returned an invalid response.',
  );
}

export async function toggleSchedule(
  id: string,
  isActive: boolean,
  options: ScheduleWithdrawalOptions = {},
): Promise<Schedule> {
  assertSchedulesAvailable();
  const value = options.withdrawalControl
    ? await api.patch<unknown>(
        managedCloudSchedulePath(id),
        { isActive },
        withdrawalRequest(options),
      )
    : await api.patch<unknown>(managedCloudSchedulePath(id), {
        isActive,
      });
  const data = parseResponse(
    ManagedCloudScheduleResponseSchema,
    value,
    'Schedule status update returned an invalid response.',
  );
  return mapSchedule(data.schedule);
}

export async function fetchScheduleRuns(scheduleId: string): Promise<ScheduleRun[]> {
  assertSchedulesAvailable();
  const value = await api.get<unknown>(managedCloudScheduleRunsPath(scheduleId));
  const data = parseResponse(
    ManagedCloudScheduleRunListResponseSchema,
    value,
    'Schedule run history returned an invalid response.',
  );
  return data.runs.map(mapRun);
}

export async function resolveScheduleRunApproval(
  scheduleId: string,
  runId: string,
  approval: ManagedCloudScheduleRunApproval,
): Promise<ScheduleRun> {
  assertSchedulesAvailable();
  const value = await api.post<unknown>(
    managedCloudScheduleRunApprovalPath(scheduleId, runId),
    approval,
    { timeout: MANAGED_CLOUD_SCHEDULE_RUN_FUNCTION_LIMIT_MS },
  );
  const data = parseResponse(
    ManagedCloudScheduleRunApprovalResponseSchema,
    value,
    'The approval returned an invalid response.',
  );
  return mapRun(data.run);
}

const manualRunKeys = new Map<string, string>();

export async function triggerScheduleNow(
  id: string,
): Promise<{ run: ScheduleRun; replay: boolean }> {
  assertSchedulesAvailable();
  // A lost answer does not say whether the run happened, so the next tap asks for the same one.
  const idempotencyKey = manualRunKeys.get(id) ?? `agi.schedule.mobile.${Crypto.randomUUID()}`;
  manualRunKeys.set(id, idempotencyKey);
  const value = await api.post<unknown>(managedCloudScheduleRunsPath(id), undefined, {
    headers: { 'Idempotency-Key': idempotencyKey },
    timeout: MANAGED_CLOUD_SCHEDULE_RUN_FUNCTION_LIMIT_MS,
  });
  manualRunKeys.delete(id);
  const data = parseResponse(
    ManagedCloudScheduleRunResponseSchema,
    value,
    'Schedule execution returned an invalid response.',
  );
  return { run: mapRun(data.run), replay: data.replay };
}
