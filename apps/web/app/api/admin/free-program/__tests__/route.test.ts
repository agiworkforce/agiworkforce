import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn(async () => null),
}));

const mocks = vi.hoisted(() => ({
  logSecurityEvent: vi.fn(async (..._args: unknown[]) => undefined),
  recordAuditEvent: vi.fn(async (..._args: unknown[]) => undefined),
  query: vi.fn(),
  execute: vi.fn(async (..._args: unknown[]) => 1),
  lastChanges: vi.fn(async (..._args: unknown[]) => new Map()),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  resolveStaffContext: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordAuditEvent: (...args: unknown[]) => mocks.recordAuditEvent(...args),
  logSecurityEvent: (...args: unknown[]) => mocks.logSecurityEvent(...args),
  logRateLimitExceeded: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => ({ query: mocks.query, execute: mocks.execute }),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readLastAuditedChanges: (...args: unknown[]) => mocks.lastChanges(...args),
}));

import {
  actAs,
  capabilityOf,
  expectCapabilityGate,
  stepUpHeaders,
  userIdOf,
  type ActorName,
} from '../../__tests__/staff-actors';
import { providerLabels } from '@agiworkforce/types';
import { FREE_PROGRAM_PAUSE_PHRASE } from '@/features/admin/lib/operator-actions';
import { GET, POST } from '../route';

const ROW = {
  cohort_enabled: true,
  cohort_max_accounts: 20,
  cohort_ends_at: '2027-01-31T00:00:00.000Z',
  disabled_providers: [],
  disabled_features: [],
  outside_cohort_mode: null,
  cohort_members: '3',
};

function post(body: unknown, options: { actor?: ActorName; proof?: boolean } = {}): NextRequest {
  const { actor = 'ceo', proof = true } = options;
  return new NextRequest('http://localhost:3000/api/admin/free-program', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(proof ? stepUpHeaders(actor, 'admin.plan_or_pricing_access', 'free_program') : {}),
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  actAs('ceo');
  mocks.query.mockResolvedValue([ROW]);
});

describe('Free program admin route', () => {
  it('answers not found to anyone who is not a platform operator', async () => {
    actAs('nobody');
    const response = await GET(new NextRequest('http://localhost:3000/api/admin/free-program'));
    expect(response.status).toBe(404);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('refuses to pause the cohort without the typed phrase, and writes nothing', async () => {
    const response = await POST(post({ action: 'set', settings: { cohortEnabled: false } }));
    expect(response.status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('refuses to switch a provider off for Free without the typed phrase', async () => {
    const response = await POST(
      post({ action: 'set', settings: { disabledProviders: [Object.keys(providerLabels)[0]] } }),
    );
    expect(response.status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('refuses a provider id the catalog does not know, since it would pause nothing', async () => {
    const response = await POST(
      post({
        action: 'set',
        settings: { disabledProviders: ['not-a-provider'] },
        confirm: FREE_PROGRAM_PAUSE_PHRASE,
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('changes the cohort size without a phrase, since that only stops new enrolments', async () => {
    const response = await POST(post({ action: 'set', settings: { cohortMaxAccounts: 30 } }));
    expect(response.status).toBe(200);
    expect(mocks.execute.mock.calls[0]?.[1]).toEqual([30]);
  });

  it('pauses the cohort behind the phrase and audits the old and the new value', async () => {
    const response = await POST(
      post({
        action: 'set',
        settings: { cohortEnabled: false },
        confirm: FREE_PROGRAM_PAUSE_PHRASE,
      }),
    );

    expect(response.status).toBe(200);
    const [sql, params] = mocks.execute.mock.calls[0] ?? [];
    expect(String(sql)).toMatch(/update public\.free_usage_controls set cohort_enabled = \$1/);
    expect(params).toEqual([false]);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('ceo'),
        eventType: 'admin_policy_changed',
        detail: expect.objectContaining({
          resourceId: 'free_program',
          changedKeys: ['cohortEnabled'],
          changesBefore: ['cohortEnabled=true'],
          changesAfter: ['cohortEnabled=false'],
        }),
      }),
    );
  });

  it('refuses a field it does not write, such as the provisional allowance, and writes nothing', async () => {
    const response = await POST(
      post({ action: 'set', settings: { provisionalMonthlyMicrousd: 1_000_000 } }),
    );
    expect(response.status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('refuses a feature the table does not know', async () => {
    const response = await POST(
      post({ action: 'set', settings: { disabledFeatures: ['teleport'] } }),
    );
    expect(response.status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('rolls back to the values the last change replaced', async () => {
    mocks.query.mockResolvedValue([{ ...ROW, cohort_enabled: false, cohort_max_accounts: 50 }]);
    mocks.lastChanges.mockResolvedValue(
      new Map([
        [
          'free_program',
          {
            actorId: 'operator_1',
            actorLabel: 'ops@example.com',
            at: '2026-11-30T10:00:00.000Z',
            status: 'set',
            before: ['cohortEnabled=true', 'cohortMaxAccounts=20'],
            after: ['cohortEnabled=false', 'cohortMaxAccounts=50'],
          },
        ],
      ]),
    );

    const response = await POST(post({ action: 'rollback' }));

    expect(response.status).toBe(200);
    expect(mocks.execute.mock.calls[0]?.[1]).toEqual([true, 20]);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ detail: expect.objectContaining({ status: 'rolled_back' }) }),
    );
  });
});

describe('Free program admin route by staff role', () => {
  const PAUSE = {
    action: 'set',
    settings: { cohortEnabled: false },
    confirm: FREE_PROGRAM_PAUSE_PHRASE,
  };

  it('opens for the CEO and Finance and 404s for everyone else', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/free-program'), () =>
      GET(new NextRequest('http://localhost:3000/api/admin/free-program')),
    );
    await expectCapabilityGate(capabilityOf('POST', 'admin/free-program'), () =>
      POST(post({ bad: true }, { proof: false })),
    );
  });

  it("lets Finance read the programme but not change it: those controls are the CEO's", async () => {
    mocks.query.mockResolvedValue([ROW]);
    actAs('finance');
    expect(
      (await GET(new NextRequest('http://localhost:3000/api/admin/free-program'))).status,
    ).toBe(200);

    const response = await POST(post(PAUSE, { actor: 'finance' }));

    expect(response.status).toBe(404);
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('lets the CEO change the programme and records the role, before and after', async () => {
    mocks.query
      .mockResolvedValueOnce([ROW])
      .mockResolvedValueOnce([ROW])
      .mockResolvedValue([{ ...ROW, cohort_enabled: false }]);

    const response = await POST(post(PAUSE));

    expect(response.status).toBe(200);
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('ceo'),
        details: expect.objectContaining({
          action: 'free_program_set',
          actorRole: 'platform_admin',
          target: 'free_program',
          before: ['cohortEnabled=true'],
          after: ['cohortEnabled=false'],
        }),
      }),
      { required: true },
    );
  });

  it('keeps Support, Finance, Operations, Engineering and the Analyst out, and writes nothing', async () => {
    for (const actor of ['support', 'finance', 'operations', 'engineering', 'analyst'] as const) {
      actAs(actor);
      expect((await POST(post(PAUSE, { actor }))).status, actor).toBe(404);
    }
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('refuses a change without a fresh proof, and a proof for another target', async () => {
    const bare = await POST(post(PAUSE, { proof: false }));
    expect(bare.status).toBe(403);
    expect(await bare.json()).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });

    const wrong = new NextRequest('http://localhost:3000/api/admin/free-program', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...stepUpHeaders('ceo', 'admin.plan_or_pricing_access', 'upgrade_access'),
      },
      body: JSON.stringify(PAUSE),
    });
    expect((await POST(wrong)).status).toBe(403);
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });
});
