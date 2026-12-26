import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as LoggerModule from '@/lib/logger';

const mocks = vi.hoisted(() => ({
  enqueueJob: vi.fn(),
  recordNotification: vi.fn(),
  sendEmail: vi.fn(),
}));

type JobServiceModule = typeof import('@/lib/jobs/job-service');
type NotificationServiceModule = typeof import('../notification-service');
type NotificationEmailModule = typeof import('../notification-email-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<typeof LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<JobServiceModule>()),
  enqueueJob: (...args: unknown[]) => mocks.enqueueJob(...args),
}));
vi.mock('../notification-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationServiceModule>()),
  recordNotification: (...args: unknown[]) => mocks.recordNotification(...args),
}));
vi.mock('../notification-email-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationEmailModule>()),
  sendWorkspaceDeletionEmail: (...args: unknown[]) => mocks.sendEmail(...args),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { BackgroundJob } from '@/lib/jobs/job-service';
import type { JobHandlerContext } from '@/lib/jobs/job-drain';
import {
  deliverWorkspaceDeletionNotice,
  startWorkspaceDeletionNotice,
} from '../workspace-deletion-notice-service';

const ORG = '11111111-1111-4111-8111-111111111111';
const AT = '2027-01-09T10:00:00.000Z';
const query = vi.fn();
const db = { query } as unknown as DatabaseAdapter;

function context(payload: Record<string, unknown> = {}): JobHandlerContext {
  return {
    db,
    signal: new AbortController().signal,
    isFinalAttempt: false,
    job: {
      organizationId: ORG,
      userId: null,
      payload: { phase: 'scheduled', at: AT, actorId: 'owner', after: null, ...payload },
    } as unknown as BackgroundJob,
  };
}

function serve(members: number, name: string | null = 'Acme') {
  query.mockImplementation(async (sql: string) =>
    sql.includes('organization_members')
      ? Array.from({ length: members }, (_, index) => ({
          user_id: `member-${String(index).padStart(3, '0')}`,
          email: `member-${index}@example.com`,
        }))
      : name
        ? [{ name }]
        : [],
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enqueueJob.mockResolvedValue({ created: true });
  mocks.recordNotification.mockResolvedValue({ recorded: true, failed: false });
  mocks.sendEmail.mockResolvedValue({ delivered: true });
});

describe('startWorkspaceDeletionNotice', () => {
  it('queues one job per workspace, phase and date', async () => {
    await startWorkspaceDeletionNotice(db, {
      organizationId: ORG,
      phase: 'scheduled',
      at: new Date(AT),
      actorId: 'owner',
    });

    expect(mocks.enqueueJob).toHaveBeenCalledWith(db, {
      kind: 'notifications.workspace-deletion',
      organizationId: ORG,
      idempotencyKey: `workspace-deletion:${ORG}:scheduled:${AT}`,
      payload: { phase: 'scheduled', at: AT, actorId: 'owner', after: null },
    });
  });

  it('never undoes the change it announces when the queue is down', async () => {
    mocks.enqueueJob.mockRejectedValue(new Error('queue down'));

    await expect(
      startWorkspaceDeletionNotice(db, {
        organizationId: ORG,
        phase: 'cancelled',
        at: new Date(AT),
      }),
    ).resolves.toBeUndefined();
  });
});

describe('deliverWorkspaceDeletionNotice', () => {
  it('tells each member in the app and by email the date and how to keep a copy', async () => {
    serve(2);

    expect(await deliverWorkspaceDeletionNotice(context())).toMatchObject({ told: 2 });

    expect(mocks.recordNotification).toHaveBeenCalledTimes(2);
    expect(mocks.recordNotification.mock.calls[0]?.[1]).toMatchObject({
      userId: 'member-000',
      title: 'Acme is scheduled for deletion',
      message: expect.stringMatching(/January 9, 2027.*export your data in Settings > Privacy/),
      target: { kind: 'settings', id: 'privacy' },
    });
    expect(mocks.sendEmail.mock.calls.map(([mail]) => mail.to)).toEqual([
      'member-0@example.com',
      'member-1@example.com',
    ]);
    expect(mocks.sendEmail.mock.calls[0]?.[0].exportUrl).toMatch(/^https?:.*settings=privacy/);
  });

  it('says nothing once the schedule it names is gone', async () => {
    serve(2, null);

    expect(await deliverWorkspaceDeletionNotice(context())).toEqual({
      skipped: 'schedule_changed',
    });
    expect(mocks.recordNotification).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('hands the members past one page to another job', async () => {
    serve(21);

    expect(await deliverWorkspaceDeletionNotice(context())).toMatchObject({ told: 20 });

    expect(mocks.enqueueJob).toHaveBeenCalledTimes(1);
    expect(mocks.enqueueJob.mock.calls[0]?.[1]).toMatchObject({
      payload: { phase: 'scheduled', at: AT, actorId: 'owner', after: 'member-019' },
    });
  });

  it('runs again for a member whose email could not leave, without holding the next page', async () => {
    serve(21);
    mocks.sendEmail.mockResolvedValueOnce({
      delivered: false,
      reason: 'network',
      detail: 'reset',
      retryable: true,
    });

    await expect(deliverWorkspaceDeletionNotice(context())).rejects.toThrow(/did not reach 1/);
    expect(mocks.enqueueJob).toHaveBeenCalledTimes(1);

    const [firstKey] = mocks.sendEmail.mock.calls.map(([mail]) => mail.idempotencyKey);
    mocks.sendEmail.mockClear();
    await deliverWorkspaceDeletionNotice(context());
    expect(mocks.sendEmail.mock.calls[0]?.[0].idempotencyKey).toBe(firstKey);
  });
});
