import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/services/cloud-code-session-service');

const {
  mockGetUserScopedDb,
  mockCsrf,
  mockRateLimit,
  mockE2bReady,
  mockGetSession,
  mockExecute,
  mockExecutePersisted,
} = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockCsrf: vi.fn(),
  mockRateLimit: vi.fn(),
  mockE2bReady: vi.fn(),
  mockGetSession: vi.fn(),
  mockExecute: vi.fn(),
  mockExecutePersisted: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mockRateLimit }));
const mockRecordAuditEvent = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordAuditEvent: mockRecordAuditEvent,
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: mockCsrf }));
vi.mock('@/lib/e2b/gate', () => ({ e2bProvisioningReady: mockE2bReady }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mockGetUserScopedDb }));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: vi.fn(async () => ({ plan_tier: 'premium', status: 'active' })),
  },
}));
vi.mock('@/lib/services/provider-adapter-service', () => ({
  resolveProviderFromModel: vi.fn(() => 'anthropic'),
}));
vi.mock('@/lib/services/cloud-code-agent-service', () => ({
  executePersistedAgentTurn: mockExecutePersisted,
  executeDetachedAgentTurn: mockExecute,
}));
vi.mock('@/lib/services/cloud-code-session-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, getCloudCodeSession: mockGetSession };
});
type ManagedComputeAccessOriginalModule = typeof import('@/lib/services/managed-compute-access');
type EvaluateManagedComputeAccess =
  ManagedComputeAccessOriginalModule['evaluateManagedComputeAccess'];
const accessMocks = vi.hoisted(() => ({
  evaluate: vi.fn(),
  actual: null as null | EvaluateManagedComputeAccess,
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => {
  const actual = await importOriginal<ManagedComputeAccessOriginalModule>();
  accessMocks.actual = actual.evaluateManagedComputeAccess;
  return { ...actual, evaluateManagedComputeAccess: accessMocks.evaluate };
});

import { GET, POST } from './route';

const TURN_ID = '11111111-1111-4111-8111-111111111111';
const SESSION_ID = '22222222-2222-4222-8222-222222222222';
const STEP_INDEX = 4;
const COMMAND = 'rm -rf build';

function fakeDb(options: {
  turnState?: string;
  approvalState?: 'pending' | 'approved' | 'rejected' | 'expired';
  approvalExpired?: boolean;
  failTurnAfterSweep?: boolean;
}) {
  const approval = {
    state: options.approvalState ?? ('pending' as string),
    expired: options.approvalExpired ?? false,
  };
  const turn = { state: options.turnState ?? 'awaiting_approval' };

  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    const text = sql.replace(/\s+/g, ' ').trim();
    const asks = (predicate: string) => text.includes(predicate);

    if (text.startsWith('update cloud_code_agent_approvals a')) {
      const pending = !asks("and a.state = 'pending'") || approval.state === 'pending';
      const byExpiry = asks('a.expires_at <= now()') && approval.expired;
      const byTurn = asks("t.state <> 'awaiting_approval'") && turn.state !== 'awaiting_approval';
      const anyStalenessTest =
        asks('a.expires_at <= now()') || asks("t.state <> 'awaiting_approval'");
      if (pending && (!anyStalenessTest || byExpiry || byTurn)) approval.state = 'expired';
      if (options.failTurnAfterSweep) turn.state = 'failed';
      return [];
    }

    if (text.startsWith('select a.turn_id')) {
      if (asks("and a.state = 'pending'") && approval.state !== 'pending') return [];
      if (asks("and t.state = 'awaiting_approval'") && turn.state !== 'awaiting_approval')
        return [];
      return [
        {
          turn_id: TURN_ID,
          step_index: STEP_INDEX,
          command: COMMAND,
          reason: 'Destructive command',
          goal: 'Fix the failing test',
          expires_at: '2026-08-09T00:30:00.000Z',
          created_at: '2026-08-09T00:00:00.000Z',
        },
      ];
    }

    if (text.startsWith('select id, goal, model, provider, state')) {
      return [
        {
          id: TURN_ID,
          goal: 'Fix the failing test',
          model: 'fixture-model',
          provider: 'anthropic',
          state: turn.state,
        },
      ];
    }

    if (text.startsWith("update cloud_code_agent_approvals set state = 'expired'")) {
      if (asks("and state = 'pending'") && approval.state !== 'pending') return [];
      approval.state = 'expired';
      return [];
    }

    if (text.startsWith('update cloud_code_agent_approvals set state = $3')) {
      if (asks("and state = 'pending'") && approval.state !== 'pending') return [];
      if (asks('and expires_at > now()') && approval.expired) return [];
      approval.state = String(params?.[2] ?? 'decided');
      return [{ command: COMMAND, tool_name: 'run_command', tool_args: {} }];
    }

    if (text.startsWith('select state, expires_at <= now() as is_expired')) {
      return [{ state: approval.state, is_expired: approval.expired }];
    }

    if (text.startsWith("update cloud_code_agent_turns set state = 'running'")) {
      if (asks("and state = 'awaiting_approval'") && turn.state !== 'awaiting_approval') return [];
      turn.state = 'running';
      return [{ id: TURN_ID }];
    }

    return [];
  });

  return { db: { query }, approval, turn, query };
}

const context = { params: Promise.resolve({ sessionId: SESSION_ID }) };

function getRequest(): NextRequest {
  return new NextRequest(`http://localhost:3000/api/code/sessions/${SESSION_ID}/agent/approvals`, {
    method: 'GET',
  });
}

function postRequest(body: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000/api/code/sessions/${SESSION_ID}/agent/approvals`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  accessMocks.evaluate.mockReset();
  accessMocks.evaluate.mockImplementation((...args: Parameters<EvaluateManagedComputeAccess>) =>
    accessMocks.actual!(...args),
  );
  mockRecordAuditEvent.mockClear();
  mockCsrf.mockResolvedValue(null);
  mockRateLimit.mockResolvedValue(null);
  mockE2bReady.mockReturnValue(true);
  mockGetSession.mockResolvedValue({
    state: 'ready',
    repositoryUrl: null,
    networkAccess: 'none',
    workspacePath: '/workspace',
  });
  mockExecute.mockResolvedValue({
    turnId: TURN_ID,
    stopReason: 'done',
    stepsUsed: 3,
    finalMessage: 'done',
  });
});

function useDb(harness: ReturnType<typeof fakeDb>) {
  mockGetUserScopedDb.mockResolvedValue({
    db: harness.db,
    userId: 'user-1',
    organizationId: null,
  });
}

describe('GET only offers approvals the decide path will actually accept', () => {
  it('still lists a pending approval whose turn is genuinely suspended', async () => {
    const harness = fakeDb({});
    useDb(harness);
    const response = await GET(getRequest(), context);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { approvals: Array<{ turnId: string }> };
    expect(body.approvals).toHaveLength(1);
    expect(body.approvals[0]?.turnId).toBe(TURN_ID);
    expect(harness.approval.state).toBe('pending');
  });

  it('retires a pending approval whose turn already failed, instead of listing it forever', async () => {
    const harness = fakeDb({ turnState: 'failed' });
    useDb(harness);
    const response = await GET(getRequest(), context);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { approvals: unknown[] };
    expect(body.approvals).toHaveLength(0);
    expect(harness.approval.state).toBe('expired');
  });

  it('still hides an approval whose turn fails between the sweep and the read', async () => {
    const harness = fakeDb({ failTurnAfterSweep: true });
    useDb(harness);
    const response = await GET(getRequest(), context);
    const body = (await response.json()) as { approvals: unknown[] };
    expect(harness.approval.state).toBe('pending');
    expect(body.approvals).toHaveLength(0);
  });

  it('still retires an approval that simply expired', async () => {
    const harness = fakeDb({ approvalExpired: true });
    useDb(harness);
    const response = await GET(getRequest(), context);
    const body = (await response.json()) as { approvals: unknown[] };
    expect(body.approvals).toHaveLength(0);
    expect(harness.approval.state).toBe('expired');
  });
});

describe('POST refuses an undecidable approval and does not leave it pending', () => {
  it('409s on a turn that is no longer suspended and retires the orphaned row', async () => {
    const harness = fakeDb({ turnState: 'failed' });
    useDb(harness);
    const response = await POST(
      postRequest({ turnId: TURN_ID, stepIndex: STEP_INDEX, decision: 'approve' }),
      context,
    );
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error?: { message?: string } };
    expect(JSON.stringify(body)).toContain('not waiting for an approval');
    expect(mockRecordAuditEvent).not.toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockExecutePersisted).not.toHaveBeenCalled();
    expect(harness.approval.state).toBe('expired');
  });

  it('approves and resumes when the turn really is suspended', async () => {
    const harness = fakeDb({});
    useDb(harness);
    const response = await POST(
      postRequest({ turnId: TURN_ID, stepIndex: STEP_INDEX, decision: 'approve' }),
      context,
    );
    expect(response.status).toBe(200);
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute.mock.calls[0]?.[0]).toMatchObject({
      turnId: TURN_ID,
      preApproved: { toolName: 'run_command', args: { command: COMMAND }, approved: true },
    });
    expect(mockExecute.mock.calls[0]?.[0]).not.toHaveProperty('signal');
    expect(mockExecutePersisted).not.toHaveBeenCalled();
    expect(harness.turn.state).toBe('running');
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'tool_approval_decided',
        detail: expect.objectContaining({ resourceId: SESSION_ID, status: 'approve' }),
      }),
    );
  });
});

describe('POST answers to the workspace Code switch, as the other Code actions do', () => {
  it('refuses an approval when the workspace has turned Code off, and does not resume the turn', async () => {
    const harness = fakeDb({});
    useDb(harness);
    accessMocks.evaluate.mockImplementationOnce(
      async (_db, _userId, _subscription, _surface, _scope, feature?: string) =>
        feature === 'code'
          ? {
              allowed: false,
              code: 'feature_disabled',
              reason: 'Your workspace administrator has turned off Code.',
            }
          : { allowed: true, code: 'allowed', reason: 'Allowed', organizationId: null },
    );
    const response = await POST(
      postRequest({ turnId: TURN_ID, stepIndex: STEP_INDEX, decision: 'approve' }),
      context,
    );
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'feature_disabled' } });
    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockExecutePersisted).not.toHaveBeenCalled();
    expect(harness.approval.state).toBe('pending');
    expect(harness.turn.state).toBe('awaiting_approval');
  });
});
