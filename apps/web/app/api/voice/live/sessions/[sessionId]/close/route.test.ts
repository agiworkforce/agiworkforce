// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { chargeMicrousdForProviderCost, getRoutingSlotModel } from '@agiworkforce/types';
type NextServerModule = typeof import('next/server');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ClaimedScopeModule = typeof import('@/lib/server/claimed-user-scope-db');
type JobServiceModule = typeof import('@/lib/jobs/job-service');
type ProviderSessionModule = typeof import('@/lib/voice/live-voice-provider-session');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CorsModule = typeof import('@/lib/cors');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const mocks = vi.hoisted(() => ({
  finalize: vi.fn(),
  backendCost: vi.fn(),
  userScopedDb: vi.fn(),
  neonDb: vi.fn(),
  plan: vi.fn(async () => 'premium'),
  settleFree: vi.fn(),
  providerCost: vi.fn(),
  enqueue: vi.fn(async (..._args: unknown[]) => undefined),
  endAtProvider: vi.fn(),
  /** What the route leaves running after it has answered. */
  afterTasks: [] as Array<() => unknown>,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/cors', async () => ({
  ...(await vi.importActual<CorsModule>('@/lib/cors')),

  handleCorsPreflightRequest: vi.fn(() => null),
  getCorsHeaders: vi.fn(() => ({})),
  getSecurityHeaders: vi.fn(() => ({})),
}));
vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: (...args: unknown[]) => mocks.userScopedDb(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveEntitlementBundle: vi.fn(async () => ({ plan: await mocks.plan() })),
}));
vi.mock('@/lib/voice/live-voice-backend-cost', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordLiveVoiceBackendCost: (...args: unknown[]) => mocks.backendCost(...args),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  finalizeManagedUsageRequest: (...args: unknown[]) => mocks.finalize(...args),
}));
vi.mock('@/lib/voice/free-voice-allowance', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  settleFreeVoiceSeconds: (...args: unknown[]) => mocks.settleFree(...args),
}));
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordSettledProviderCost: (...args: unknown[]) => mocks.providerCost(...args),
}));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: (task: () => unknown) => {
    mocks.afterTasks.push(task);
  },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => mocks.neonDb(),
}));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ClaimedScopeModule>()),
  createClaimedUserScopedDb: (db: unknown) => db,
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<JobServiceModule>()),
  enqueueJob: (...args: unknown[]) => mocks.enqueue(...args),
}));
vi.mock('@/lib/voice/live-voice-provider-session', async (importOriginal) => ({
  ...(await importOriginal<ProviderSessionModule>()),
  liveVoiceProviderApiKey: () => 'sk-test',
  endProviderLiveSession: (...args: unknown[]) => mocks.endAtProvider(...args),
}));

const { POST } = await import('./route');
const {
  liveSessionChargeMicrousd,
  liveVoiceBackendAllowanceMicrousd,
  liveVoiceBlockChargeMicrousd,
} = await import('@/lib/voice/live-voice-billing');
const { priceLiveVoiceBackend } = await import('@/lib/voice/live-voice-backend-cost');
const { voiceReservationIdentity } = await import('../../lib/voice-session-budget');

const SESSION_ID = 'live_1';
const LIVE_MODEL = getRoutingSlotModel('voice_live');
const PAID_BACKEND = getRoutingSlotModel('voice_live_backend');
const BLOCK = liveVoiceBlockChargeMicrousd(LIVE_MODEL, PAID_BACKEND)!;

interface StoredSession {
  started_at: string;
  closed_at: string | null;
  status: 'active' | 'closed';
  backend_price_model_id?: string;
  /** What a settlement stored; absent until one has run. */
  billed_seconds?: number;
}

function sessionRow(session: StoredSession): Record<string, unknown> {
  return {
    id: 'vs_1',
    user_id: 'user-1',
    organization_id: null,
    conversation_id: 'conv-1',
    provider: 'openai',
    provider_session_id: SESSION_ID,
    model_id: LIVE_MODEL,
    surface: 'web',
    voice: 'marin',
    language: null,
    pace: 1,
    active_tools: [],
    last_turn_id: null,
    status: session.status,
    close_reason: null,
    started_at: session.started_at,
    last_seen_at: session.started_at,
    closed_at: session.closed_at,
    backend_model_id: session.backend_price_model_id ?? null,
    backend_price_model_id: session.backend_price_model_id ?? null,
    provider_ended_at: null,
    billed_seconds: session.billed_seconds ?? null,
    settled_at: session.billed_seconds === undefined ? null : session.closed_at,
  };
}

function scopeWith(session: StoredSession | null, reservedMicrousd = 5 * BLOCK) {
  const db = {
    query: async (sql: string) => {
      if (sql.includes('to_regclass')) return [{ ready: true }];
      if (sql.includes('from public.managed_usage_requests request')) {
        return [
          { reserved_microusd: reservedMicrousd, extension_status: null, extension_microusd: null },
        ];
      }
      if (!session || sql.includes("close_reason = 'funded_time_ended'")) return [];
      if (sql.trimStart().startsWith('select')) return [sessionRow(session)];
      if (sql.includes('provider_ended_at = now()')) return [sessionRow(session)];
      if (session.status === 'closed') return [];
      session.status = 'closed';
      session.closed_at = new Date().toISOString();
      return [sessionRow(session)];
    },
  };
  mocks.neonDb.mockReturnValue(db);
  mocks.userScopedDb.mockResolvedValue({ db, userId: 'user-1', organizationId: null });
}

function close(body: Record<string, unknown>): Promise<Response> {
  const request = new NextRequest(`http://localhost/api/voice/live/sessions/${SESSION_ID}/close`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ sessionId: SESSION_ID }) });
}

/** Runs what the route left running after its answer. */
async function finish(): Promise<void> {
  await Promise.all(mocks.afterTasks.splice(0).map((task) => task()));
}

function finalized(): Record<string, unknown> {
  return mocks.finalize.mock.calls.at(-1)![0] as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.afterTasks.length = 0;
  mocks.endAtProvider.mockResolvedValue({ result: 'not_found' });
  mocks.finalize.mockResolvedValue({});
  mocks.backendCost.mockResolvedValue(undefined);
  mocks.settleFree.mockResolvedValue(null);
  mocks.providerCost.mockResolvedValue(undefined);
});

describe('POST /api/voice/live/sessions/[sessionId]/close', () => {
  it('settles nothing before the provider has ended the call and said what its last reply used', async () => {
    scopeWith({ started_at: new Date().toISOString(), closed_at: null, status: 'active' });
    let providerEnds: (end: { result: 'closed'; usageSeconds: number }) => void = () => {};
    mocks.endAtProvider.mockReturnValue(new Promise((resolve) => (providerEnds = resolve)));

    const response = await close({ seconds: 5 });

    expect(await response.json()).toEqual({ billedSeconds: null });
    const finishing = finish();
    await vi.waitFor(() => expect(mocks.endAtProvider).toHaveBeenCalled());
    expect(mocks.finalize).not.toHaveBeenCalled();

    providerEnds({ result: 'closed', usageSeconds: 5 });
    await finishing;
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
  });

  it('settles the record span and the backend tokens at the plan backend, from the shared budget', async () => {
    scopeWith({
      started_at: new Date(Date.now() - 130_000).toISOString(),
      closed_at: null,
      status: 'active',
    });
    const report = {
      inputTokens: 20_000,
      outputTokens: 1_000,
      cachedTokens: 700,
      webSearchCalls: 1,
    };

    const response = await close({ seconds: 0, backend: { ...report, model: 'a-cheaper-model' } });

    expect(response.status).toBe(200);
    await finish();
    const { billedSeconds } = finalized()['usage'] as { billedSeconds: number };
    expect(billedSeconds).toBeGreaterThanOrEqual(130);
    const backend = priceLiveVoiceBackend({
      provider: 'openai',
      backendModel: PAID_BACKEND,
      reported: report,
    });
    expect(backend.totalMicrousd).toBeGreaterThan(
      liveVoiceBackendAllowanceMicrousd(billedSeconds, PAID_BACKEND),
    );
    expect(finalized()).toMatchObject({
      ...voiceReservationIdentity('vs_1'),
      outcome: 'completed',
      actualCostMicrousd:
        liveSessionChargeMicrousd(billedSeconds, LIVE_MODEL)! +
        chargeMicrousdForProviderCost(backend.totalMicrousd),
      usage: expect.objectContaining({ operation: 'voice_live_session', billedSeconds }),
    });
    expect(mocks.backendCost).toHaveBeenCalledWith(
      expect.objectContaining({ backendModel: PAID_BACKEND, reported: [report] }),
    );
    // The tab saying it hung up is not trusted: the server ends the provider
    // session itself, with a queued job behind it.
    expect(mocks.enqueue).toHaveBeenCalledTimes(1);
    expect(mocks.endAtProvider).toHaveBeenCalledTimes(1);
  });

  it('settles the backend tokens at the backend the session recorded, not the plan default', async () => {
    const recorded = getRoutingSlotModel('voice_live_backend_free');
    expect(recorded).not.toBe(PAID_BACKEND);
    scopeWith({
      started_at: new Date(Date.now() - 30_000).toISOString(),
      closed_at: null,
      status: 'active',
      backend_price_model_id: recorded,
    });
    const report = { inputTokens: 1_300, outputTokens: 250, cachedTokens: 0, webSearchCalls: 0 };

    await close({ seconds: 0, backend: report });
    await finish();

    expect(mocks.backendCost).toHaveBeenCalledWith(
      expect.objectContaining({ backendModel: recorded, reported: [report] }),
    );
  });

  it('prices a Free session that holds no allowance grant against the free backend', async () => {
    scopeWith({ started_at: new Date().toISOString(), closed_at: null, status: 'active' });
    mocks.plan.mockResolvedValueOnce('free');

    await close({ seconds: 5, backend: { inputTokens: 1_000, outputTokens: 200 } });
    await finish();

    expect(mocks.backendCost).toHaveBeenCalledWith(
      expect.objectContaining({ backendModel: getRoutingSlotModel('voice_live_backend_free') }),
    );
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
  });

  it('settles a Free allowance session at the free backend with nothing charged to the ledger', async () => {
    scopeWith({
      started_at: new Date(Date.now() - 45_000).toISOString(),
      closed_at: null,
      status: 'active',
    });
    mocks.plan.mockResolvedValueOnce('free');
    mocks.settleFree.mockResolvedValue(45);

    const response = await close({
      seconds: 45,
      backend: { inputTokens: 1_000, outputTokens: 200 },
    });

    expect(response.status).toBe(200);
    await finish();
    expect(mocks.settleFree).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', sessionId: 'vs_1' }),
    );
    expect(mocks.finalize).not.toHaveBeenCalled();
    expect(mocks.providerCost.mock.calls[0]![0]).toMatchObject({
      customerCanonicalMicrousd: 0,
      usage: expect.objectContaining({ funding: 'free_voice_allowance', billedSeconds: 45 }),
    });
    expect(mocks.backendCost).toHaveBeenCalledWith(
      expect.objectContaining({ backendModel: getRoutingSlotModel('voice_live_backend_free') }),
    );
  });

  it('answers a repeat close with the seconds its settlement billed and settles nothing twice', async () => {
    // The span is 60 seconds; the settlement billed 45, as a Free allowance that ran out does.
    const now = Date.now();
    scopeWith({
      started_at: new Date(now - 120_000).toISOString(),
      closed_at: new Date(now - 60_000).toISOString(),
      status: 'closed',
      billed_seconds: 45,
    });

    const response = await close({ seconds: 60 });

    expect(response.status).toBe(200);
    expect(((await response.json()) as { billedSeconds: number }).billedSeconds).toBe(45);
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('answers no figure for a session another path closed and has not settled yet', async () => {
    const now = Date.now();
    scopeWith({
      started_at: new Date(now - 120_000).toISOString(),
      closed_at: new Date(now - 60_000).toISOString(),
      status: 'closed',
    });

    const response = await close({ seconds: 60 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ billedSeconds: null });
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('answers what was settled when another path closed the session between its read and its close', async () => {
    // Read open, then the lease sweep closed it at its last check-in ten minutes back and billed 30.
    const now = Date.now();
    const started = new Date(now - 15 * 60_000).toISOString();
    const reads = [
      sessionRow({ started_at: started, closed_at: null, status: 'active' }),
      sessionRow({
        started_at: started,
        closed_at: new Date(now - 10 * 60_000 - 30_000).toISOString(),
        status: 'closed',
        billed_seconds: 30,
      }),
    ];
    const db = {
      query: async (sql: string) => {
        if (sql.trimStart().startsWith('select')) return [reads.shift() ?? reads.at(-1)];
        return [];
      },
    };
    mocks.userScopedDb.mockResolvedValue({ db, userId: 'user-1', organizationId: null });

    const response = await close({ seconds: 900 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ billedSeconds: 30 });
    expect(reads).toHaveLength(0);
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('answers no figure when the second read of a session another path closed fails', async () => {
    const now = Date.now();
    let selects = 0;
    const db = {
      query: async (sql: string) => {
        if (!sql.trimStart().startsWith('select')) return [];
        selects += 1;
        if (selects > 1) throw new Error('read failed');
        return [
          sessionRow({
            started_at: new Date(now - 60_000).toISOString(),
            closed_at: null,
            status: 'active',
          }),
        ];
      },
    };
    mocks.userScopedDb.mockResolvedValue({ db, userId: 'user-1', organizationId: null });

    const response = await close({ seconds: 60 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ billedSeconds: null });
    expect(selects).toBe(2);
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('closes nothing for a session id the server never started', async () => {
    scopeWith(null);

    expect((await close({ seconds: 5 })).status).toBe(404);
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('refuses a close that carries no usage report at all', async () => {
    scopeWith({ started_at: new Date().toISOString(), closed_at: null, status: 'active' });

    expect((await close({})).status).toBe(400);
    expect(mocks.finalize).not.toHaveBeenCalled();
  });
});
