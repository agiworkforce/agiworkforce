import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyCronRequest: vi.fn(),
  query: vi.fn(),
  eraseOrganizationData: vi.fn(),
  recordAuditEvent: vi.fn(async () => undefined),
  startNotice: vi.fn(async (..._args: unknown[]) => undefined),
  startReminders: vi.fn(async (..._args: unknown[]) => 0),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/cron-auth', () => ({ verifyCronRequest: mocks.verifyCronRequest }));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: (...args: unknown[]) => mocks.query(...args) }),
}));
vi.mock('@/lib/server/organization-erasure', () => ({
  eraseOrganizationData: (...args: unknown[]) => mocks.eraseOrganizationData(...args),
}));
type DeletionNoticeModule = typeof import('@/lib/services/workspace-deletion-notice-service');
vi.mock('@/lib/services/workspace-deletion-notice-service', async (importOriginal) => ({
  ...(await importOriginal<DeletionNoticeModule>()),
  startWorkspaceDeletionNotice: mocks.startNotice,
  startWorkspaceDeletionReminders: mocks.startReminders,
}));
vi.mock('@/lib/security-audit', () => ({ recordAuditEvent: mocks.recordAuditEvent }));

import { logger } from '@/lib/logger';
import { GET } from '../route';

function request(): Request {
  return new Request('https://app.test/api/cron/purge-deleted-organizations');
}

function baseReport(organizationId: string, overrides: Record<string, unknown> = {}) {
  return {
    organizationId,
    mediaObjectsDeleted: 0,
    mediaObjectsFailed: 0,
    mediaRowsDeleted: 0,
    tables: {},
    anonymized: {},
    complete: true,
    organizationRetained: false,
    blockedByLegalHold: false,
    ...overrides,
  };
}

type QueryCall = [string, unknown[]];

/** Postgres prints microseconds, so the cron must carry the text through untouched. */
function deadlineOf(id: string): string {
  return `2026-12-01 00:00:00.123456+00 (${id})`;
}

function purgeOptionsFor(id: string) {
  return { expectedDeletionScheduledFor: deadlineOf(id) };
}

function pageQueries(): QueryCall[] {
  return (mocks.query.mock.calls as QueryCall[]).filter(([sql]) => !/^\s*update/i.test(sql));
}

function stampQueries(): QueryCall[] {
  return (mocks.query.mock.calls as QueryCall[]).filter(([sql]) => /^\s*update/i.test(sql));
}

function queueOf(ids: string[], alreadyAttempted: string[] = []): void {
  const stamped = new Set(alreadyAttempted);
  mocks.query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (/^\s*update/i.test(sql)) {
      stamped.add(params[0] as string);
      return [];
    }
    const attemptedThisRun = params[0] as string[];
    return ids
      .filter((id) => !attemptedThisRun.includes(id))
      .map((id, index) => ({ id, index }))
      .sort((a, b) => Number(stamped.has(a.id)) - Number(stamped.has(b.id)) || a.index - b.index)
      .slice(0, 25)
      .map(({ id }) => ({ id, deletion_scheduled_for: deadlineOf(id) }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyCronRequest.mockReturnValue(true);
});

describe('GET /api/cron/purge-deleted-organizations', () => {
  it('rejects a request without the cron secret', async () => {
    mocks.verifyCronRequest.mockReturnValue(false);
    const res = await GET(request() as never);
    expect(res.status).toBe(401);
  });

  it('fails loudly instead of reporting nothing due when the deletion columns are missing', async () => {
    mocks.query.mockImplementation(async () => {
      throw Object.assign(new Error('column does not exist'), { code: '42703' });
    });
    const res = await GET(request() as never);
    expect(res.status).toBe(500);
    expect(mocks.eraseOrganizationData).not.toHaveBeenCalled();
  });

  it('purges every due workspace and records the completion audit event', async () => {
    mocks.query.mockResolvedValue([{ id: 'org-1' }, { id: 'org-2' }]);
    mocks.eraseOrganizationData.mockImplementation(async (id: string) => baseReport(id));

    const res = await GET(request() as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { purged: number; held: number; failed: number };
    expect(body.purged).toBe(2);
    expect(body.held).toBe(0);
    expect(body.failed).toBe(0);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'organization_deletion_completed', userId: null }),
    );
  });

  it('leaves a legal-hold-blocked workspace scheduled and reports the block in the audit log', async () => {
    mocks.query.mockResolvedValue([{ id: 'org-held' }]);
    mocks.eraseOrganizationData.mockResolvedValue(
      baseReport('org-held', {
        complete: false,
        organizationRetained: true,
        blockedByLegalHold: true,
      }),
    );

    const res = await GET(request() as never);
    const body = (await res.json()) as { purged: number; held: number; failed: number };
    expect(body.purged).toBe(0);
    expect(body.held).toBe(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'organization_deletion_blocked',
        organizationId: 'org-held',
        detail: expect.objectContaining({ reason: 'legal_hold' }),
      }),
    );
  });

  it('reports a workspace kept because its plan was bought again, and does not call it a failure', async () => {
    mocks.query.mockResolvedValue([{ id: 'org-paid' }]);
    mocks.eraseOrganizationData.mockResolvedValue(
      baseReport('org-paid', {
        complete: false,
        organizationRetained: true,
        blockedByLivePlan: true,
      }),
    );

    const res = await GET(request() as never);
    const body = (await res.json()) as { purged: number; kept: number; failed: number };
    expect(body).toMatchObject({ purged: 0, kept: 1, failed: 0 });
    expect(logger.error).toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'organization_deletion_blocked',
        organizationId: 'org-paid',
        detail: expect.objectContaining({ reason: 'live_plan' }),
      }),
    );
    expect(mocks.startNotice).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ organizationId: 'org-paid', phase: 'cancelled' }),
    );
  });

  it('reminds the members of workspaces whose erasure is close, on every run', async () => {
    mocks.query.mockResolvedValue([]);
    mocks.startReminders.mockResolvedValueOnce(2);

    const res = await GET(request() as never);

    expect(await res.json()).toMatchObject({ purged: 0, reminders: 2 });
    expect(mocks.startNotice).not.toHaveBeenCalled();
  });

  it('hands erasure the exact deadline it selected, so a changed schedule can be refused', async () => {
    mocks.query.mockResolvedValue([
      { id: 'org-1', deletion_scheduled_for: '2026-12-01 00:00:00.123456+00' },
    ]);
    mocks.eraseOrganizationData.mockImplementation(async (id: string) => baseReport(id));

    await GET(request() as never);

    expect(mocks.eraseOrganizationData).toHaveBeenCalledExactlyOnceWith('org-1', {
      expectedDeletionScheduledFor: '2026-12-01 00:00:00.123456+00',
    });
    expect(String(mocks.query.mock.calls[0]?.[0])).toContain(
      'deletion_scheduled_for::text as deletion_scheduled_for',
    );
  });

  it('reports a workspace whose schedule changed as rescheduled, not purged, failed or audited as blocked', async () => {
    mocks.query.mockResolvedValue([
      { id: 'org-moved', deletion_scheduled_for: '2026-12-01 00:00:00+00' },
    ]);
    mocks.eraseOrganizationData.mockResolvedValue(
      baseReport('org-moved', {
        complete: false,
        organizationRetained: true,
        scheduleChanged: true,
      }),
    );

    const res = await GET(request() as never);
    const body = (await res.json()) as Record<string, number>;

    expect(body).toMatchObject({ purged: 0, held: 0, failed: 0, rescheduled: 1 });
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('leaves an incompletely erased workspace for retry', async () => {
    mocks.query.mockResolvedValue([{ id: 'org-broken' }]);
    mocks.eraseOrganizationData.mockResolvedValue(
      baseReport('org-broken', { complete: false, organizationRetained: true }),
    );

    const res = await GET(request() as never);
    const body = (await res.json()) as { purged: number; failed: number };
    expect(body.purged).toBe(0);
    expect(body.failed).toBe(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'organization_deletion_blocked',
        detail: expect.objectContaining({ reason: 'erasure_incomplete' }),
      }),
    );
  });

  it('counts a rejected erasure as failed and continues with the next due workspace', async () => {
    mocks.query.mockResolvedValue(
      ['org-locked-failed', 'org-next'].map((id) => ({
        id,
        deletion_scheduled_for: deadlineOf(id),
      })),
    );
    mocks.eraseOrganizationData.mockImplementation(async (id: string) => {
      if (id === 'org-locked-failed') throw new Error('lockdown unavailable');
      return baseReport(id);
    });

    const res = await GET(request() as never);
    const body = (await res.json()) as { purged: number; failed: number };

    expect(body.purged).toBe(1);
    expect(body.failed).toBe(1);
    expect(mocks.eraseOrganizationData).toHaveBeenNthCalledWith(
      2,
      'org-next',
      purgeOptionsFor('org-next'),
    );
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'organization_deletion_completed',
        detail: expect.objectContaining({ resourceId: 'org-next' }),
      }),
    );
  });

  it('reaches a healthy workspace queued behind a full page of held ones', async () => {
    const heldIds = Array.from({ length: 25 }, (_, index) => `org-held-${index}`);
    queueOf([...heldIds, 'org-healthy']);
    mocks.eraseOrganizationData.mockImplementation(async (id: string) =>
      id.startsWith('org-held')
        ? baseReport(id, { complete: false, organizationRetained: true, blockedByLegalHold: true })
        : baseReport(id),
    );

    const res = await GET(request() as never);
    const body = (await res.json()) as {
      candidates: number;
      purged: number;
      held: number;
      deferred: number;
    };

    expect(body).toMatchObject({ candidates: 26, purged: 1, held: 25, deferred: 0 });
    expect(pageQueries()[0]?.[1]).toEqual([[]]);
    expect(pageQueries()[1]?.[1]).toEqual([heldIds]);
    expect(mocks.eraseOrganizationData).toHaveBeenLastCalledWith(
      'org-healthy',
      purgeOptionsFor('org-healthy'),
    );
  });

  it('stamps each attempt before erasing and puts the least recently attempted first', async () => {
    queueOf(['org-held-before', 'org-new'], ['org-held-before']);
    mocks.eraseOrganizationData.mockImplementation(async (id: string) =>
      baseReport(id, { complete: false, organizationRetained: true, blockedByLegalHold: true }),
    );

    await GET(request() as never);

    expect(pageQueries()[0]?.[0]).toMatch(
      /order by deletion_last_attempt_at asc nulls first, deletion_scheduled_for asc, id asc/,
    );
    expect(mocks.eraseOrganizationData.mock.calls.map(([id]) => id)).toEqual([
      'org-new',
      'org-held-before',
    ]);
    const stampOrder = stampQueries().map(([, params]) => params[0]);
    expect(stampOrder).toEqual(['org-new', 'org-held-before']);
    const firstStamp =
      mocks.query.mock.invocationCallOrder[mocks.query.mock.calls.indexOf(stampQueries()[0]!)];
    expect(firstStamp).toBeLessThan(mocks.eraseOrganizationData.mock.invocationCallOrder[0]!);
  });

  it('still erases a workspace whose attempt stamp could not be written', async () => {
    mocks.query.mockImplementation(async (sql: string) => {
      if (/^\s*update/i.test(sql)) throw new Error('stamp refused');
      return [{ id: 'org-1' }];
    });
    mocks.eraseOrganizationData.mockImplementation(async (id: string) => baseReport(id));

    const res = await GET(request() as never);
    const body = (await res.json()) as { purged: number };

    expect(body.purged).toBe(1);
  });

  it('stops paging and counts the rest as deferred once the sweep budget is spent', async () => {
    const page = Array.from({ length: 25 }, (_, index) => ({ id: `org-${index}` }));
    mocks.query.mockResolvedValue(page);
    mocks.eraseOrganizationData.mockImplementation(async (id: string) => baseReport(id));
    const now = vi.spyOn(Date, 'now');
    now
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValue(10 * 60_000);

    const res = await GET(request() as never);
    const body = (await res.json()) as { purged: number; deferred: number };
    now.mockRestore();

    expect(body.purged).toBe(1);
    expect(body.deferred).toBe(24);
    expect(pageQueries()).toHaveLength(1);
  });
});
