type OriginalProjectKnowledgeObjectStorageModule =
  typeof import('@/lib/server/project-knowledge-object-storage');
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { JOB_KINDS } from '../job-queues';
type ObjectStorageModule = typeof import('@/lib/server/object-storage');
type ScanModule0 = typeof import('@/lib/device-steps/device-registry');
type ScanModule1 = typeof import('../job-service');
type ScheduleNotificationModule = typeof import('@/lib/services/schedule-notification-service');
type QuietHoursModule = typeof import('@/lib/services/quiet-hours-service');
type PushNotificationModule = typeof import('@/lib/services/push-notification-service');

const mocks = vi.hoisted(() => ({
  loadSchedulePreferences: vi.fn(),
  quietHoursEndFor: vi.fn(),
  resumeDeferredPush: vi.fn(),
  notifyScheduleCompleted: vi.fn(),
  sendScheduleCompletionEmail: vi.fn(),
  drainAuditDestination: vi.fn(),
  eraseScheduledAccount: vi.fn(),
  reEraseTombstonedAccount: vi.fn(),
  deleteProjectKnowledgeObject: vi.fn(),
  deletePrivateObject: vi.fn(),
  recordResearchReportSettledCost: vi.fn(),
  enqueueJob: vi.fn(),
  fireEventTriggerJob: vi.fn(),
  sendRelayRevocation: vi.fn(),
}));

vi.mock('@/lib/device-steps/device-registry', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  sendRelayRevocation: mocks.sendRelayRevocation,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: vi.fn((db: DatabaseAdapter) => db),
}));
vi.mock('@/lib/services/schedule-notification-service', async (importOriginal) => ({
  ...(await importOriginal<ScheduleNotificationModule>()),
  loadSchedulePreferences: mocks.loadSchedulePreferences,
  notifyScheduleCompleted: mocks.notifyScheduleCompleted,
}));
vi.mock('@/lib/services/quiet-hours-service', async (importOriginal) => ({
  ...(await importOriginal<QuietHoursModule>()),
  quietHoursEndFor: mocks.quietHoursEndFor,
}));
vi.mock('@/lib/services/push-notification-service', async (importOriginal) => ({
  ...(await importOriginal<PushNotificationModule>()),
  resumeDeferredPush: mocks.resumeDeferredPush,
}));
vi.mock('@/lib/services/notification-email-service', () => ({
  sendScheduleCompletionEmail: mocks.sendScheduleCompletionEmail,
  sendDataExportReadyEmail: vi.fn(),
  sendWorkspaceDeletionEmail: vi.fn(),
  isNotificationEmailConfigured: vi.fn(() => false),
}));
vi.mock('@/lib/services/audit-streaming-service', () => ({
  drainAuditDestination: mocks.drainAuditDestination,
}));
vi.mock('@/lib/server/scheduled-account-erasure', () => ({
  eraseScheduledAccount: mocks.eraseScheduledAccount,
  reEraseTombstonedAccount: mocks.reEraseTombstonedAccount,
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  deletePrivateObject: mocks.deletePrivateObject,
}));
vi.mock('@/lib/server/project-knowledge-object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalProjectKnowledgeObjectStorageModule>()),
  createProjectKnowledgeCleanupPlan: vi.fn(),
  deleteProjectKnowledgeObject: mocks.deleteProjectKnowledgeObject,
  getProjectKnowledgeObject: vi.fn(),
}));
vi.mock('@/lib/services/research-report-service', () => ({
  recordResearchReportSettledCost: mocks.recordResearchReportSettledCost,
}));
vi.mock('@/lib/triggers/trigger-fire', () => ({ fireEventTriggerJob: mocks.fireEventTriggerJob }));
vi.mock('../job-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, enqueueJob: mocks.enqueueJob };
});

import { QuietHoursUnreadableError } from '@/lib/services/quiet-hours-service';
import { BACKGROUND_JOB_HANDLERS } from '../job-handlers';
import { PermanentJobError, type BackgroundJob } from '../job-service';
import type { TimedJobHandlerContext } from '../job-drain';

const db = {} as DatabaseAdapter;

function context(
  payload: Record<string, unknown>,
  overrides: Partial<BackgroundJob> = {},
): TimedJobHandlerContext {
  return {
    db,
    signal: new AbortController().signal,
    isFinalAttempt: false,
    timeoutMs: 25_000,
    job: {
      id: 'job-1',
      queue: 'notifications',
      kind: 'notifications.schedule-completed',
      userId: 'user-1',
      organizationId: null,
      tenantKey: 'user:user-1',
      payload,
      priority: 0,
      status: 'running',
      attempts: 1,
      maxAttempts: 6,
      runAfter: '2026-09-17T00:00:00.000Z',
      leaseExpiresAt: null,
      workerId: 'worker-a',
      idempotencyKey: null,
      lastError: null,
      retryReason: null,
      deadReason: null,
      deadLetteredAt: null,
      cancelRequestedAt: null,
      cancelRequestedBy: null,
      cancelReason: null,
      usage: null,
      originRegion: null,
      createdAt: '2026-09-17T00:00:00.000Z',
      updatedAt: '2026-09-17T00:00:00.000Z',
      ...overrides,
    },
  };
}

const notice = { taskId: 'task-1', taskName: 'Daily brief', status: 'success', runId: 'run-1' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.quietHoursEndFor.mockResolvedValue(null);
  mocks.loadSchedulePreferences.mockResolvedValue({
    push: true,
    email: false,
    email_address: null,
  });
  mocks.notifyScheduleCompleted.mockResolvedValue({ pushed: true, emailed: false });
  mocks.enqueueJob.mockResolvedValue({ id: 'job-2', status: 'queued', created: true });
});

describe('notifications.schedule-completed', () => {
  const handler = BACKGROUND_JOB_HANDLERS['notifications.schedule-completed']!;

  it('records the in-app notice and leaves the email to its own job', async () => {
    mocks.loadSchedulePreferences.mockResolvedValue({
      push: true,
      email: true,
      email_address: 'user@example.test',
    });

    await expect(handler(context(notice))).resolves.toEqual({ pushed: true, emailQueued: true });
    expect(mocks.enqueueJob).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        kind: 'email.schedule-completed',
        idempotencyKey: 'schedule-email:run-1',
      }),
    );
    expect(mocks.notifyScheduleCompleted).toHaveBeenCalledWith(db, expect.anything(), {
      email: false,
      preferences: { push: true, email: true, email_address: 'user@example.test' },
    });
  });

  it('retries instead of settling when the preferences cannot be read', async () => {
    mocks.loadSchedulePreferences.mockRejectedValue(new Error('db down'));

    const failure = await handler(context(notice)).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(PermanentJobError);
    expect(mocks.enqueueJob).not.toHaveBeenCalled();
    expect(mocks.notifyScheduleCompleted).not.toHaveBeenCalled();
  });

  it.each([
    ['awaiting_approval', 'agent_approval_needed'],
    ['failed', 'agent_failed'],
    ['success', undefined],
  ] as const)('judges the %s email against quiet hours as %s', async (status, expected) => {
    mocks.loadSchedulePreferences.mockResolvedValue({
      push: true,
      email: true,
      email_address: 'user@example.test',
    });

    await handler(context({ ...notice, status }));

    expect(mocks.quietHoursEndFor).toHaveBeenCalledWith(db, 'user-1', expect.any(Date), expected);
  });

  it('queues the email for its own quiet-hours check when the setting cannot be read', async () => {
    mocks.loadSchedulePreferences.mockResolvedValue({
      push: true,
      email: true,
      email_address: 'user@example.test',
    });
    mocks.quietHoursEndFor.mockRejectedValue(new QuietHoursUnreadableError());

    await expect(handler(context(notice))).resolves.toEqual({ pushed: true, emailQueued: true });
    expect(mocks.enqueueJob).toHaveBeenCalledExactlyOnceWith(
      db,
      expect.objectContaining({
        kind: 'email.schedule-completed',
        idempotencyKey: 'schedule-email:run-1',
      }),
    );
    expect(mocks.enqueueJob.mock.calls[0]![1]).not.toHaveProperty('runAfter');
  });

  it('queues no email for an account that did not ask for one', async () => {
    await expect(handler(context(notice))).resolves.toEqual({ pushed: true, emailQueued: false });
    expect(mocks.enqueueJob).not.toHaveBeenCalled();
  });

  it('refuses a payload that names no run instead of retrying it', async () => {
    await expect(handler(context({ taskId: 'task-1' }))).rejects.toBeInstanceOf(PermanentJobError);
  });

  // WEB-SCHEDULE-CANCELLATION-NOTIFICATION-01
  it.each([
    ['paused', 'credit_cap_reached', 'schedule-email:run-1:paused'],
    ['skipped', 'secret_handling_blocked', 'schedule-email:run-1'],
    // A schedule past the plan's allowance is skipped and paused by schedule-service.
    ['skipped', 'plan_schedule_limit', 'schedule-email:run-1'],
    ['skipped', 'missed_by_over_a_day', 'schedule-email:run-1'],
  ] as const)(
    'tells the person a schedule was %s, as a failure, with its own email',
    async (status, reason, emailKey) => {
      mocks.loadSchedulePreferences.mockResolvedValue({
        push: true,
        email: true,
        email_address: 'user@example.test',
      });

      await expect(handler(context({ ...notice, status, reason }))).resolves.toEqual({
        pushed: true,
        emailQueued: true,
      });
      expect(mocks.quietHoursEndFor).toHaveBeenCalledWith(
        db,
        'user-1',
        expect.any(Date),
        'agent_failed',
      );
      expect(mocks.enqueueJob).toHaveBeenCalledExactlyOnceWith(
        db,
        expect.objectContaining({
          kind: 'email.schedule-completed',
          idempotencyKey: emailKey,
          payload: expect.objectContaining({ status, reason }),
        }),
      );
      expect(mocks.notifyScheduleCompleted).toHaveBeenCalledWith(
        db,
        expect.objectContaining({ status, reason }),
        expect.anything(),
      );
    },
  );

  it('refuses a pause or skip that does not say why', async () => {
    await expect(handler(context({ ...notice, status: 'paused' }))).rejects.toBeInstanceOf(
      PermanentJobError,
    );
    await expect(
      handler(context({ ...notice, status: 'skipped', reason: 'credit_cap_reached' })),
    ).rejects.toBeInstanceOf(PermanentJobError);
  });
});

describe('email.schedule-completed', () => {
  const handler = BACKGROUND_JOB_HANDLERS['email.schedule-completed']!;

  beforeEach(() => {
    mocks.loadSchedulePreferences.mockResolvedValue({
      push: false,
      email: true,
      email_address: 'user@example.test',
    });
  });

  it('sends to the address on the account at send time', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: true,
      providerMessageId: 'm1',
    });

    await expect(handler(context(notice))).resolves.toMatchObject({ delivered: true });
    expect(mocks.sendScheduleCompletionEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'user@example.test', status: 'success' }),
    );
  });

  it('links the email to the task chat when it has one, and to the schedule when not', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: true,
      providerMessageId: 'm2',
    });
    mocks.loadSchedulePreferences.mockResolvedValueOnce({
      push: false,
      email: true,
      email_address: 'user@example.test',
      chatId: '5f2d9c1e-8a4b-4c3d-9e2f-1a2b3c4d5e6f',
    });

    await handler(context(notice));
    expect(mocks.sendScheduleCompletionEmail.mock.calls.at(-1)?.[0]).toMatchObject({
      scheduleUrl: expect.stringMatching(/\/open\/chat\/5f2d9c1e-8a4b-4c3d-9e2f-1a2b3c4d5e6f$/),
    });

    await handler(context(notice));
    expect(mocks.sendScheduleCompletionEmail.mock.calls.at(-1)?.[0]).toMatchObject({
      scheduleUrl: expect.stringMatching(/\/open\/schedule\/[^/]+$/),
    });
  });

  it('passes on that events still start runs, for the approval email', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: true,
      providerMessageId: 'm3',
    });
    mocks.loadSchedulePreferences.mockResolvedValue({
      push: false,
      email: true,
      email_address: 'user@example.test',
      startsOnEvents: true,
    });

    await handler(context({ ...notice, status: 'awaiting_approval' }));

    expect(mocks.sendScheduleCompletionEmail).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'awaiting_approval', startsOnEvents: true }),
    );
  });

  it('does nothing for an account that turned the email off after the run', async () => {
    mocks.loadSchedulePreferences.mockResolvedValue({
      push: false,
      email: false,
      email_address: null,
    });

    await expect(handler(context(notice))).resolves.toEqual({ skipped: 'opted_out' });
    expect(mocks.sendScheduleCompletionEmail).not.toHaveBeenCalled();
  });

  it('retries instead of recording an opt-out when the preferences cannot be read', async () => {
    mocks.loadSchedulePreferences.mockRejectedValue(new Error('db down'));

    const failure = await handler(context(notice)).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(PermanentJobError);
    expect(mocks.sendScheduleCompletionEmail).not.toHaveBeenCalled();
  });

  it('defers again when quiet hours changed after the original email was queued', async () => {
    const until = new Date('2026-10-17T13:00:00.000Z');
    mocks.quietHoursEndFor.mockResolvedValue(until);
    await expect(handler(context(notice))).resolves.toEqual({ deferredUntil: until.toISOString() });
    expect(mocks.enqueueJob).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        kind: 'email.schedule-completed',
        runAfter: until,
        idempotencyKey: `schedule-email:run-1:quiet:${until.toISOString()}`,
      }),
    );
    expect(mocks.sendScheduleCompletionEmail).not.toHaveBeenCalled();
  });

  it('retries instead of sending when quiet hours cannot be read, then sends once after recovery', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: true,
      providerMessageId: 'm',
    });
    mocks.quietHoursEndFor.mockRejectedValueOnce(new QuietHoursUnreadableError());

    const failure = await handler(context(notice)).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(QuietHoursUnreadableError);
    expect(mocks.sendScheduleCompletionEmail).not.toHaveBeenCalled();
    expect(mocks.enqueueJob).not.toHaveBeenCalled();

    await expect(handler(context(notice))).resolves.toMatchObject({ delivered: true });
    expect(mocks.sendScheduleCompletionEmail).toHaveBeenCalledTimes(1);
  });

  it('still sends an urgent failure email when the setting cannot be read', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: true,
      providerMessageId: 'm',
    });
    mocks.quietHoursEndFor.mockImplementation(
      async (_db: unknown, _user: unknown, _now: unknown, type?: string) => {
        if (type === undefined) throw new QuietHoursUnreadableError();
        return null;
      },
    );

    await expect(handler(context({ ...notice, status: 'failed' }))).resolves.toMatchObject({
      delivered: true,
    });
    await expect(handler(context(notice)).catch((error: unknown) => error)).resolves.toBeInstanceOf(
      QuietHoursUnreadableError,
    );
  });

  it('stops retrying on the last attempt without sending, leaving the notice in the feed', async () => {
    mocks.quietHoursEndFor.mockRejectedValue(new QuietHoursUnreadableError());

    await expect(handler({ ...context(notice), isFinalAttempt: true })).resolves.toEqual({
      skipped: 'quiet_hours_unreadable',
    });
    expect(mocks.sendScheduleCompletionEmail).not.toHaveBeenCalled();
    expect(mocks.enqueueJob).not.toHaveBeenCalled();
  });

  it('re-checks quiet hours at send time against the notice status', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: true,
      providerMessageId: 'm',
    });

    await handler(context({ ...notice, status: 'timeout' }));

    expect(mocks.quietHoursEndFor).toHaveBeenCalledWith(
      db,
      'user-1',
      expect.any(Date),
      'agent_failed',
    );
  });

  it('keeps provider idempotency tied to the run, not the deferred queue attempt', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: true,
      providerMessageId: 'owned',
    });
    await handler(context(notice));
    expect(mocks.sendScheduleCompletionEmail).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'schedule-email:run-1' }),
    );
    expect(mocks.loadSchedulePreferences).toHaveBeenCalledWith(
      db,
      'user-1',
      expect.objectContaining({ taskId: 'task-1', status: 'success' }),
    );
  });

  it('settles quietly when no email provider is configured', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: false,
      reason: 'not_configured',
      detail: 'RESEND_API_KEY is required',
    });

    await expect(handler(context(notice))).resolves.toEqual({ skipped: 'not_configured' });
  });

  it('retries a transient provider failure and gives up on a refusal', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: false,
      reason: 'timeout',
      detail: 'the provider timed out',
    });
    await expect(handler(context(notice))).rejects.not.toBeInstanceOf(PermanentJobError);

    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: false,
      reason: 'invalid_recipient',
      detail: 'not a mailbox',
    });
    await expect(handler(context(notice))).rejects.toBeInstanceOf(PermanentJobError);
  });

  it('keeps a rate-limited or unavailable provider response on the retry budget', async () => {
    for (const status of [429, 503]) {
      mocks.sendScheduleCompletionEmail.mockResolvedValue({
        delivered: false,
        reason: 'rejected',
        detail: `${status} try later`,
        status,
        retryable: true,
      });
      const failure = await handler(context(notice)).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(Error);
      expect(failure).not.toBeInstanceOf(PermanentJobError);
    }
  });

  it('gives up on a provider refusal that no retry can change', async () => {
    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: false,
      reason: 'rejected',
      detail: '422 invalid parameter',
      status: 422,
      retryable: false,
    });
    await expect(handler(context(notice))).rejects.toBeInstanceOf(PermanentJobError);

    mocks.sendScheduleCompletionEmail.mockResolvedValue({
      delivered: false,
      reason: 'rejected',
      detail: 'idempotency key must be 1-256 visible ASCII characters',
    });
    await expect(handler(context(notice))).rejects.toBeInstanceOf(PermanentJobError);
  });
});

describe('webhooks.audit-stream-delivery', () => {
  const handler = BACKGROUND_JOB_HANDLERS['webhooks.audit-stream-delivery']!;
  const organizationId = '11111111-1111-4111-8111-111111111111';

  it('delivers to the workspace destination and reports what went', async () => {
    mocks.drainAuditDestination.mockResolvedValue({
      organizationId,
      delivered: 12,
      status: 'delivered',
      error: null,
    });

    await expect(
      handler(context({ organizationId }, { queue: 'webhooks', organizationId, userId: null })),
    ).resolves.toMatchObject({ delivered: 12, status: 'delivered' });
  });

  it('throws on a failed delivery so the queue backs off instead of dropping events', async () => {
    mocks.drainAuditDestination.mockResolvedValue({
      organizationId,
      delivered: 0,
      status: 'failed',
      error: 'endpoint answered 500',
    });

    await expect(
      handler(context({ organizationId }, { queue: 'webhooks', organizationId, userId: null })),
    ).rejects.toThrow('endpoint answered 500');
  });

  it('refuses a job with no workspace instead of retrying it', async () => {
    await expect(
      handler(context({}, { queue: 'webhooks', organizationId: null, userId: null })),
    ).rejects.toBeInstanceOf(PermanentJobError);
  });
});

describe('data-deletion.scheduled-account-erasure', () => {
  const handler = BACKGROUND_JOB_HANDLERS['data-deletion.scheduled-account-erasure']!;

  it('erases a due account and reports the outcome', async () => {
    mocks.eraseScheduledAccount.mockResolvedValue({ status: 'purged', resurrected: false });

    await expect(
      handler(context({ subjectUserId: 'user-9', mode: 'scheduled' }, { queue: 'data-deletion' })),
    ).resolves.toMatchObject({ status: 'purged', mode: 'scheduled' });
    expect(mocks.eraseScheduledAccount).toHaveBeenCalledWith('user-9');
  });

  it('re-erases a tombstoned subject on the resweep', async () => {
    mocks.reEraseTombstonedAccount.mockResolvedValue({ status: 'purged', resurrected: true });

    await expect(
      handler(context({ subjectUserId: 'ghost-1', mode: 'resweep' }, { queue: 'data-deletion' })),
    ).resolves.toMatchObject({ resurrected: true });
  });

  it('names the stage that refused so the dead letter says where it stopped', async () => {
    mocks.eraseScheduledAccount.mockResolvedValue({
      status: 'failed',
      stage: 'identity',
      detail: 'clerk is down',
    });

    await expect(
      handler(context({ subjectUserId: 'user-9' }, { queue: 'data-deletion' })),
    ).rejects.toThrow(/identity stage: clerk is down/);
  });
});

describe('file-processing and research settlement', () => {
  it('deletes the uploaded object the request could not', async () => {
    const handler = BACKGROUND_JOB_HANDLERS['file-processing.purge-upload-object']!;

    const objectKey = 'knowledge-files/projects/p1/notes.txt';

    await expect(
      handler(context({ objectKey, projectId: 'p1' }, { queue: 'file-processing' })),
    ).resolves.toMatchObject({ deleted: true });
    expect(mocks.deleteProjectKnowledgeObject).toHaveBeenCalledWith(objectKey);
  });

  it.each([
    ['a stored file', 'knowledge-files/projects/p1/sealed/notes.txt'],
    ['an upload of another project', 'knowledge-files/projects/p2/notes.txt'],
    ['a file outside projects', 'chat-attachments/user-1/photo.png'],
    ['a path that climbs', 'knowledge-files/projects/p1/..'],
  ])('refuses to delete %s and does not retry', async (_name, objectKey) => {
    const handler = BACKGROUND_JOB_HANDLERS['file-processing.purge-upload-object']!;

    await expect(
      handler(context({ objectKey, projectId: 'p1' }, { queue: 'file-processing' })),
    ).rejects.toBeInstanceOf(PermanentJobError);
    expect(mocks.deleteProjectKnowledgeObject).not.toHaveBeenCalled();
  });

  it('deletes a chat file from the bucket chat files are in', async () => {
    const handler = BACKGROUND_JOB_HANDLERS['file-processing.purge-upload-object']!;
    mocks.deleteProjectKnowledgeObject.mockClear();

    await handler(
      context({ objectKey: 'chat-attachments/u1/file.sealed' }, { queue: 'file-processing' }),
    );

    expect(mocks.deletePrivateObject).toHaveBeenCalledWith('chat-attachments/u1/file.sealed');
    expect(mocks.deleteProjectKnowledgeObject).not.toHaveBeenCalled();
  });

  it('writes the settled research cost onto the report it paid for', async () => {
    const handler = BACKGROUND_JOB_HANDLERS['research.settle-report-cost']!;

    await expect(
      handler(context({ requestId: 'req-1', settledCostMicrousd: 1234 }, { queue: 'research' })),
    ).resolves.toMatchObject({ requestId: 'req-1' });
    expect(mocks.recordResearchReportSettledCost).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      requestId: 'req-1',
      settledCostMicrousd: 1234,
    });
  });

  it('refuses a settlement with no cost rather than retrying it forever', async () => {
    const handler = BACKGROUND_JOB_HANDLERS['research.settle-report-cost']!;

    await expect(
      handler(context({ requestId: 'req-1' }, { queue: 'research' })),
    ).rejects.toBeInstanceOf(PermanentJobError);
  });
});

describe('the registry', () => {
  describe('the relay revoke retry', () => {
    const handler = () => BACKGROUND_JOB_HANDLERS['webhooks.signaling-device-revoke']!;
    const payload = {
      deviceId: 'device-1',
      reason: 'unlinked',
      revokedAt: '2026-09-29T10:00:00.000Z',
    };
    const withRegistry = (rows: unknown[]) => ({
      ...context(payload),
      db: { query: vi.fn(async () => rows) } as unknown as DatabaseAdapter,
    });

    it('retries until the signaling relay takes it', async () => {
      mocks.sendRelayRevocation.mockResolvedValueOnce({
        configured: true,
        reachable: false,
        closed: null,
      });
      await expect(handler()(withRegistry([]))).rejects.toThrow(/did not take/);

      mocks.sendRelayRevocation.mockResolvedValueOnce({
        configured: true,
        reachable: true,
        closed: 2,
      });
      await expect(handler()(withRegistry([]))).resolves.toEqual({
        deviceId: 'device-1',
        closed: 2,
      });
      expect(mocks.sendRelayRevocation).toHaveBeenLastCalledWith('device-1', 'unlinked');
    });

    it('leaves a device re-paired since the revocation alone', async () => {
      mocks.sendRelayRevocation.mockClear();
      await expect(
        handler()(
          withRegistry([{ remote_enabled: false, last_seen_at: '2026-09-29T11:00:00.000Z' }]),
        ),
      ).resolves.toMatchObject({ skipped: expect.any(String) });
      await expect(
        handler()(withRegistry([{ remote_enabled: true, last_seen_at: null }])),
      ).resolves.toMatchObject({ skipped: expect.any(String) });
      expect(mocks.sendRelayRevocation).not.toHaveBeenCalled();
    });
  });

  it('registers a handler for every kind a producer can enqueue', () => {
    expect(Object.keys(BACKGROUND_JOB_HANDLERS).sort()).toEqual(Object.keys(JOB_KINDS).sort());
    expect(Object.keys(BACKGROUND_JOB_HANDLERS).sort()).toEqual(
      [
        'data-deletion.project-knowledge-object',
        'data-deletion.scheduled-account-erasure',
        'data-export.build-archive',
        'data-export.expire-archive',
        'email.content-report',
        'email.data-export-ready',
        'email.schedule-completed',
        'event-triggers.fire',
        'file-processing.purge-upload-object',
        'improvement.analyze-report',
        'improvement.notify-reporter',
        'media-generation.image-attempt',
        'mcp-tasks.poll',
        'notifications.deferred-push',
        'notifications.product-update',
        'notifications.workspace-deletion',
        'notifications.schedule-completed',
        'research.settle-report-cost',
        'voice.funding-check',
        'webhooks.audit-stream-delivery',
        'webhooks.developer-delivery',
        'webhooks.identity-account-status',
        'webhooks.signaling-device-revoke',
      ].sort(),
    );
    expect(
      Object.values(BACKGROUND_JOB_HANDLERS).every((handler) => typeof handler === 'function'),
    ).toBe(true);
  });
});

describe('notifications.deferred-push', () => {
  const handler = BACKGROUND_JOB_HANDLERS['notifications.deferred-push']!;
  const payload = {
    message: {
      title: 'Done',
      body: 'x',
      data: { type: 'schedule_run' },
      quietHoursType: 'agent_failed',
    },
    transports: { expo: true, web: false },
  };

  it('hands the stored notice to the quiet-hours check with the attempt position', async () => {
    mocks.resumeDeferredPush.mockResolvedValue({ sent: 1 });

    await expect(handler({ ...context(payload), isFinalAttempt: true })).resolves.toEqual({
      sent: 1,
    });
    expect(mocks.resumeDeferredPush).toHaveBeenCalledExactlyOnceWith(
      'user-1',
      payload.message,
      { expo: true, web: false },
      true,
    );
  });

  it('lets an unreadable setting retry on the job budget', async () => {
    mocks.resumeDeferredPush.mockRejectedValue(new QuietHoursUnreadableError());

    const failure = await handler(context(payload)).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(QuietHoursUnreadableError);
    expect(failure).not.toBeInstanceOf(PermanentJobError);
  });

  it('refuses a payload that carries no notice instead of retrying it', async () => {
    await expect(handler(context({ transports: payload.transports }))).rejects.toBeInstanceOf(
      PermanentJobError,
    );
    await expect(
      handler(context({ message: { title: 'Done' }, transports: payload.transports })),
    ).rejects.toBeInstanceOf(PermanentJobError);
    expect(mocks.resumeDeferredPush).not.toHaveBeenCalled();
  });
});
