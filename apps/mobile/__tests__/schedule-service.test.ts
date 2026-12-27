import * as Crypto from 'expo-crypto';
import { requireAutoMode } from '../test-utils/modelFixtures';
import { MANAGED_CLOUD_SCHEDULE_RUN_FUNCTION_LIMIT_MS } from '@agiworkforce/cloud-contracts';
import { api } from '@/services/api';
import {
  createSchedule,
  deleteSchedule,
  fetchScheduleRuns,
  fetchSchedulePage,
  fetchSchedules,
  toggleSchedule,
  resolveScheduleRunApproval,
  triggerScheduleNow,
  updateSchedule,
} from '@/src/features/schedules/service';

jest.mock('@/lib/v1FeatureFlags', () => ({ FEATURES: { schedules: true } }));
jest.mock('@/services/api', () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => '12345678-abcd-4abc-8abc-1234567890ab'),
}));

const apiMock = api as jest.Mocked<typeof api>;
const AUTO_MODEL_ID = requireAutoMode().id;

const serverSchedule = {
  id: 'schedule-1',
  userId: 'user-1',
  name: 'Morning brief',
  description: null,
  scheduleType: 'cron' as const,
  cronExpression: '0 9 * * 1-5',
  executeAt: null,
  intervalMs: null,
  timezone: 'America/Chicago',
  isEnabled: true,
  expiresAt: null,
  maxExecutions: null,
  executionCount: 3,
  actionType: 'agent' as const,
  actionConfig: null,
  prompt: 'Summarize my priorities.',
  model: AUTO_MODEL_ID,
  status: 'active' as const,
  lastExecutedAt: '2026-07-17T14:00:00.000Z',
  nextExecutionAt: '2026-07-18T14:00:00.000Z',
  lastError: null,
  metadata: {
    productRecurrence: 'weekly',
    timeOfDay: '09:00',
    daysOfWeek: [1, 2, 3, 4, 5],
  },
  createdAt: '2026-07-01T12:00:00.000Z',
  updatedAt: '2026-07-17T14:00:01.000Z',
};

const scheduleInput = {
  name: 'Morning brief',
  prompt: 'Summarize my priorities.',
  model: AUTO_MODEL_ID,
  recurrence: 'weekly' as const,
  scheduledAt: null,
  daysOfWeek: [1, 2, 3, 4, 5],
  timeOfDay: '09:00',
  timezone: 'America/Chicago',
  isActive: true,
};

const serverRun = {
  id: 'run-1',
  taskId: serverSchedule.id,
  status: 'timeout' as const,
  triggerSource: 'manual' as const,
  scheduledFor: null,
  startedAt: '2026-07-17T14:00:00.000Z',
  completedAt: '2026-07-17T14:00:40.000Z',
  durationMs: 40_000,
  result: { text: 'Partial result', model: AUTO_MODEL_ID },
  error: 'private provider token and execution details',
  idempotencyKey: 'request-12345678',
  leaseExpiresAt: null,
  attemptCount: 1,
};

describe('mobile schedule service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('maps canonical schedule tasks into the mobile presentation model', async () => {
    apiMock.get.mockResolvedValueOnce({
      schedules: [serverSchedule],
      pagination: { limit: 50, offset: 0 },
    });

    await expect(fetchSchedules()).resolves.toEqual([
      {
        id: 'schedule-1',
        name: 'Morning brief',
        prompt: 'Summarize my priorities.',
        model: AUTO_MODEL_ID,
        recurrence: 'weekly',
        cronExpression: '0 9 * * 1-5',
        scheduledAt: null,
        daysOfWeek: [1, 2, 3, 4, 5],
        dayOfMonth: undefined,
        timeOfDay: '09:00',
        timezone: 'America/Chicago',
        isActive: true,
        status: 'active',
        actionType: 'agent',
        agentId: null,
        connectors: null,
        lastRunAt: '2026-07-17T14:00:00.000Z',
        nextRunAt: '2026-07-18T14:00:00.000Z',
        lastRunStatus: 'success',
        pausedReason: null,
        projectId: null,
        createdAt: '2026-07-01T12:00:00.000Z',
        updatedAt: '2026-07-17T14:00:01.000Z',
      },
    ]);
  });

  it('preserves terminal lifecycle fields for action availability', async () => {
    apiMock.get.mockResolvedValueOnce({
      schedules: [{ ...serverSchedule, status: 'completed', isEnabled: false }],
      pagination: { limit: 50, offset: 0 },
    });
    await expect(fetchSchedules()).resolves.toMatchObject([
      { status: 'completed', actionType: 'agent', isActive: false },
    ]);
  });

  it('rejects malformed server tasks instead of caching incomplete data', async () => {
    apiMock.get.mockResolvedValueOnce({
      schedules: [{ ...serverSchedule, prompt: undefined }],
      pagination: { limit: 50, offset: 0 },
    });

    await expect(fetchSchedules()).rejects.toThrow('Schedules returned an invalid response');
  });

  it('maps create and update responses while preserving canonical request bodies', async () => {
    apiMock.post.mockResolvedValueOnce({ schedule: serverSchedule });
    apiMock.put.mockResolvedValueOnce({ schedule: { ...serverSchedule, name: 'Updated brief' } });

    await expect(createSchedule(scheduleInput)).resolves.toMatchObject({ id: 'schedule-1' });
    await expect(updateSchedule('schedule/1', { name: 'Updated brief' })).resolves.toMatchObject({
      name: 'Updated brief',
    });

    expect(apiMock.post).toHaveBeenCalledWith('/api/schedules', scheduleInput);
    expect(apiMock.put).toHaveBeenCalledWith('/api/schedules/schedule%2F1', {
      name: 'Updated brief',
    });
  });

  it.each(['custom', 'interval'] as const)(
    'rejects unsupported %s cadence before contacting Cloud',
    async (recurrence) => {
      await expect(createSchedule({ ...scheduleInput, recurrence })).rejects.toThrow(
        'Mobile schedules support Once, Daily, Weekly, or Monthly',
      );
      await expect(updateSchedule('schedule-1', { recurrence })).rejects.toThrow(
        'Mobile schedules support Once, Daily, Weekly, or Monthly',
      );

      expect(apiMock.post).not.toHaveBeenCalled();
      expect(apiMock.put).not.toHaveBeenCalled();
    },
  );

  it('uses the dedicated PATCH endpoint for activation changes', async () => {
    apiMock.patch.mockResolvedValueOnce({ schedule: { ...serverSchedule, isEnabled: false } });

    await expect(toggleSchedule('schedule/1', false)).resolves.toMatchObject({
      isActive: false,
    });
    expect(apiMock.patch).toHaveBeenCalledWith('/api/schedules/schedule%2F1', {
      isActive: false,
    });
  });

  it('marks only the withdrawal pause as a withdrawal control', async () => {
    apiMock.get.mockResolvedValueOnce({
      schedules: [serverSchedule],
      pagination: { limit: 100, offset: 0 },
    });
    apiMock.patch.mockResolvedValueOnce({ schedule: { ...serverSchedule, isEnabled: false } });

    await fetchSchedulePage(0, { withdrawalControl: true });
    await toggleSchedule('schedule-1', false, { withdrawalControl: true });

    expect(apiMock.get).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/schedules\?/), {
      withdrawalControl: true,
    });
    expect(apiMock.patch).toHaveBeenCalledWith(
      '/api/schedules/schedule-1',
      { isActive: false },
      { withdrawalControl: true },
    );
  });

  it('requires a confirmed schedule deletion response', async () => {
    apiMock.delete.mockResolvedValueOnce({ success: true });
    await expect(deleteSchedule('schedule/1')).resolves.toBeUndefined();
    expect(apiMock.delete).toHaveBeenCalledWith('/api/schedules/schedule%2F1');

    apiMock.delete.mockResolvedValueOnce({ success: false });
    await expect(deleteSchedule('schedule/1')).rejects.toThrow(
      'Schedule deletion returned an invalid response.',
    );
  });

  it('maps terminal run states and extracts user-facing result text', async () => {
    apiMock.get.mockResolvedValueOnce({
      runs: [serverRun],
      pagination: { limit: 20, offset: 0 },
    });

    await expect(fetchScheduleRuns('schedule/1')).resolves.toEqual([
      {
        id: 'run-1',
        scheduleId: 'schedule-1',
        status: 'timeout',
        startedAt: '2026-07-17T14:00:00.000Z',
        completedAt: '2026-07-17T14:00:40.000Z',
        result: 'Partial result',
        error: 'This run exceeded its time limit. Try again.',
        pendingApproval: null,
        timingNote: null,
      },
    ]);
    expect(apiMock.get).toHaveBeenCalledWith('/api/schedules/schedule%2F1/runs');
  });

  it('does not expose a failed run’s provider diagnostics', async () => {
    apiMock.get.mockResolvedValueOnce({
      runs: [{ ...serverRun, status: 'failed' }],
      pagination: { limit: 20, offset: 0 },
    });

    await expect(fetchScheduleRuns(serverSchedule.id)).resolves.toMatchObject([
      { status: 'failed', error: 'This run could not finish. Try again.' },
    ]);
  });

  it('sends a retry-safe idempotency key when triggering a manual run', async () => {
    apiMock.post.mockResolvedValueOnce({ run: { ...serverRun, status: 'success' }, replay: false });

    await expect(triggerScheduleNow('schedule/1')).resolves.toMatchObject({
      run: { status: 'success' },
      replay: false,
    });
    expect(Crypto.randomUUID).toHaveBeenCalledTimes(1);
    expect(apiMock.post).toHaveBeenCalledWith('/api/schedules/schedule%2F1/runs', undefined, {
      headers: {
        'Idempotency-Key': 'agi.schedule.mobile.12345678-abcd-4abc-8abc-1234567890ab',
      },
      timeout: MANAGED_CLOUD_SCHEDULE_RUN_FUNCTION_LIMIT_MS,
    });
  });

  it('sends the same key again until the server answers, then a new one', async () => {
    const randomUUID = Crypto.randomUUID as jest.Mock;
    randomUUID.mockReturnValueOnce('first').mockReturnValueOnce('second');
    apiMock.post
      .mockRejectedValueOnce(new Error('Network request failed'))
      .mockResolvedValueOnce({ run: { ...serverRun, status: 'success' }, replay: true })
      .mockResolvedValueOnce({ run: { ...serverRun, status: 'success' }, replay: false });

    await expect(triggerScheduleNow('schedule-2')).rejects.toThrow('Network request failed');
    await triggerScheduleNow('schedule-2');
    await triggerScheduleNow('schedule-2');

    const keys = apiMock.post.mock.calls
      .slice(-3)
      .map(([, , options]) => options?.headers?.['Idempotency-Key']);
    expect(keys).toEqual([
      'agi.schedule.mobile.first',
      'agi.schedule.mobile.first',
      'agi.schedule.mobile.second',
    ]);
  });

  it('waits as long as the server may run when resolving an approval', async () => {
    apiMock.post.mockResolvedValueOnce({ run: { ...serverRun, status: 'success' } });

    await resolveScheduleRunApproval('schedule/1', 'run/1', {
      decision: 'approve',
      toolCallIds: ['call-1'],
    });

    expect(apiMock.post).toHaveBeenCalledWith(
      '/api/schedules/schedule%2F1/runs/run%2F1/approval',
      { decision: 'approve', toolCallIds: ['call-1'] },
      { timeout: MANAGED_CLOUD_SCHEDULE_RUN_FUNCTION_LIMIT_MS },
    );
  });
});
