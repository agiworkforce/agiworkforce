// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  canAccessModelForSubscriptionTier,
  getModelMetadataById,
  getRoutingSlotModel,
  isFlagshipModel,
  isModelLive,
  listChatModels,
  resolveMaxOutputTokens,
  resolveModelOutputTokenLimit,
} from '@agiworkforce/types';
import {
  buildManagedComputeGateResponse,
  buildModelPolicyGateResponse,
  buildOrganizationPolicyGateResponse,
} from '@/lib/managed-compute-gate';
import {
  describeDelegationTools,
  resolveLiveVoiceDelegationTools,
} from '@/lib/voice/live-voice-tools';
import { WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY } from '@shared/types/toolApprovalPolicy';
import { NO_TRAINING_VOICE_MESSAGE } from '@/lib/server/provider-training-opt-out';
type VoiceSessionScheduleModule = typeof import('./lib/voice-session-schedule');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CorsModule = typeof import('@/lib/cors');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type LoggerModule = typeof import('@/lib/logger');
type EnvModule = typeof import('@shared/utils/env');
type ApiAuthModule = typeof import('@/lib/api-auth');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type ManagedComputeAccessModule = typeof import('@/lib/services/managed-compute-access');

type ScanModule0 = typeof import('@/lib/server/provider-training-opt-out');
type ScanModule1 = typeof import('@/lib/services/entitlement-resolution');
type ScanModule2 = typeof import('./lib/voice-session-budget');
type ScanModule3 = typeof import('@/lib/voice/free-voice-allowance');
type ScanModule4 = typeof import('./lib/voice-session-reconcile');

const LIVE_MODEL = getModelMetadataById(getRoutingSlotModel('voice_live'))!;
const BACKEND_MODEL = getModelMetadataById(getRoutingSlotModel('voice_live_backend'))!;

const mocks = vi.hoisted(() => ({
  admit: vi.fn(
    async (..._args: unknown[]) => ({ admitted: true, limit: 3 }) as Record<string, unknown>,
  ),
  releaseAdmission: vi.fn(async (..._args: unknown[]) => undefined),
  scheduleCheck: vi.fn(async (..._args: unknown[]) => undefined),
  scheduleFinish: vi.fn(async (..._args: unknown[]) => undefined),
  endProvider: vi.fn(async (..._args: unknown[]) => ({
    result: 'closed',
    usageSeconds: 0,
    reason: null,
  })),
  reserve: vi.fn(),
  finalize: vi.fn(),
  providerStarted: vi.fn(),
  clientDelivered: vi.fn(),
  entitlement: vi.fn(),
  assess: vi.fn(),
  userScopedDb: vi.fn(),
  fetch: vi.fn(),
  assertTierUnitAllowance: vi.fn(),
  freeAllowanceSeconds: vi.fn<(planTier: string | null) => number | null>(() => null),
  grantFree: vi.fn(),
  sweep: vi.fn(),
  settleFree: vi.fn(),
  requireEnv: vi.fn(),
  keepsOutOfTraining: vi.fn<(modelId: string) => boolean | null>(() => null),
}));

vi.mock('@/lib/server/provider-training-opt-out', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    modelKeepsInputsOutOfTraining: (modelId: string) =>
      mocks.keepsOutOfTraining(modelId) ?? actual.modelKeepsInputsOutOfTraining(modelId),
  };
});

vi.mock('server-only', () => ({}));
type AccountUsageRefusalModule = typeof import('@/lib/services/account-usage-refusal');
// The account wording reads the subscription; its own tests cover it. Here the
// ledger's refusal passes through, so no lookup reaches the network mock.
const accountRefusal = vi.hoisted(() => ({
  wording: vi.fn(async (error: unknown) => ({ error, recovery: null as unknown })),
}));
vi.mock('@/lib/services/account-usage-refusal', async (importOriginal) => ({
  ...(await importOriginal<AccountUsageRefusalModule>()),
  usageRefusalForAccount: accountRefusal.wording,
}));
vi.mock('@/lib/voice/free-voice-program', () => ({
  // The Free program's voice admission runs against Postgres in
  // free-usage-program.live.test.ts; these cases cover the allowance itself.
  assertFreeVoiceAdmitted: vi.fn(async () => undefined),
  recordFreeVoiceSpend: vi.fn(async () => null),
}));
type AdultEligibilityModule = typeof import('@/lib/server/adult-eligibility');
const ageDecision = vi.hoisted(() => ({
  row: { adult_eligibility_outcome: 'eligible', adult_eligibility_minimum_age: 18 } as {
    adult_eligibility_outcome: string | null;
    adult_eligibility_minimum_age: number | null;
  },
  unreadable: false,
  asked: [] as string[],
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => {
  const actual = await importOriginal<AdultEligibilityModule>();
  return {
    ...actual,
    readAdultEligibilityState: async (userId: string) => {
      ageDecision.asked.push(userId);
      if (ageDecision.unreadable) throw new Error('adult eligibility unreadable');
      return actual.adultEligibilityStateOf(ageDecision.row);
    },
  };
});
beforeEach(() => {
  ageDecision.row = { adult_eligibility_outcome: 'eligible', adult_eligibility_minimum_age: 18 };
  ageDecision.unreadable = false;
  ageDecision.asked = [];
});
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/feature-flags/capability-gate', () => ({
  readKillSwitchGate: vi.fn(async () => ({
    capabilityAllowed: () => true,
    modelAllowed: () => true,
    providerAllowed: () => true,
    tenantLockedDown: false,
    closedCapabilities: [],
  })),
  assertCapabilityAvailable: vi.fn(async () => undefined),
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
vi.mock('@/lib/server/managed-cloud-routing/route-gate', async () => {
  // The route gate adds managed admission to the model policy; its own test covers that half.
  const gate = await import('@/lib/managed-compute-gate');
  return {
    buildManagedRouteGateResponse: (
      ...args: Parameters<typeof gate.buildModelPolicyGateResponse>
    ) => gate.buildModelPolicyGateResponse(...args),
  };
});
vi.mock('@/lib/managed-compute-gate', async () => ({
  ...(await vi.importActual<ManagedComputeGateModule>('@/lib/managed-compute-gate')),

  buildManagedComputeGateResponse: vi.fn(() => null),
  buildOrganizationPolicyGateResponse: vi.fn(async () => null),
  buildModelPolicyGateResponse: vi.fn(async () => null),
  buildSpendLimitGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@shared/utils/env', async () => ({
  ...(await vi.importActual<EnvModule>('@shared/utils/env')),

  requireEnv: (...args: unknown[]) => mocks.requireEnv(...args),
  getOptionalEnv: vi.fn(() => undefined),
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
  ...(await importOriginal<ScanModule1>()),
  resolveEntitlementBundle: (...args: unknown[]) => mocks.entitlement(...args),
}));
vi.mock('./lib/voice-session-budget', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  assessVoiceBudget: (...args: unknown[]) => mocks.assess(...args),
}));
vi.mock('./lib/voice-session-admission', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  admitLiveVoiceSession: (...args: unknown[]) => mocks.admit(...args),
  releaseLiveVoiceAdmission: (...args: unknown[]) => mocks.releaseAdmission(...args),
}));
vi.mock('./lib/voice-session-schedule', async (importOriginal) => ({
  ...(await importOriginal<VoiceSessionScheduleModule>()),
  scheduleVoiceFundingCheck: (...args: unknown[]) => mocks.scheduleCheck(...args),
  scheduleVoiceSessionFinish: (...args: unknown[]) => mocks.scheduleFinish(...args),
}));
vi.mock('@/lib/voice/live-voice-provider-session', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  endProviderLiveSession: (...args: unknown[]) => mocks.endProvider(...args),
}));
vi.mock('@/lib/voice/free-voice-allowance', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  freeVoiceAllowanceSeconds: (planTier: string | null) => mocks.freeAllowanceSeconds(planTier),
  grantFreeVoiceSeconds: (...args: unknown[]) => mocks.grantFree(...args),
  settleFreeVoiceSeconds: (...args: unknown[]) => mocks.settleFree(...args),
}));
vi.mock('./lib/voice-session-reconcile', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  settleAbandonedVoiceSessions: (...args: unknown[]) => mocks.sweep(...args),
}));
vi.mock('@/lib/services/managed-compute-access', async () => ({
  ...(await vi.importActual<ManagedComputeAccessModule>('@/lib/services/managed-compute-access')),

  evaluateManagedComputeSubscriptionAccess: vi.fn(async () => ({ allowed: true })),
  buildManagedComputeAccessGateResponse: vi.fn(() => null),
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    assertTierUnitAllowance: (...args: unknown[]) => mocks.assertTierUnitAllowance(...args),
  };
});
vi.mock('@/lib/voice/live-voice-tools', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveLiveVoiceFunctionTools: vi.fn(async () => ({ tools: [], names: [] })),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    reserveManagedUsageRequest: (...args: unknown[]) => mocks.reserve(...args),
    finalizeManagedUsageRequest: (...args: unknown[]) => mocks.finalize(...args),
    markManagedUsageProviderStarted: (...args: unknown[]) => mocks.providerStarted(...args),
    markManagedUsageClientDelivered: (...args: unknown[]) => mocks.clientDelivered(...args),
  };
});

const { POST } = await import('./route');
const { LIVE_VOICE_BLOCK_SECONDS, LIVE_VOICE_LEASE_SECONDS, liveVoiceBlockChargeMicrousd } =
  await import('@/lib/voice/live-voice-billing');
const { voiceReservationIdentity } = await import('./lib/voice-session-budget');
const { ManagedUsageRequestError } = await import('@/lib/services/managed-usage-request-service');

async function errorCode(response: Response): Promise<string | undefined> {
  const body = (await response.json()) as { error?: { code?: string } };
  return body.error?.code;
}

const OFFER = 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n';
const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
const FIVE_HOUR_RESET = '2026-10-10T15:00:00.000Z';
const ALLOWANCE_RESET = '2026-11-01T00:00:00.000Z';
const FREE_ALLOWANCE_SECONDS = 600;
const PAID_BLOCK = liveVoiceBlockChargeMicrousd(LIVE_MODEL.id, BACKEND_MODEL.id)!;

function sessionDb(overrides: { insertedId?: string | null } = {}) {
  return {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('to_regclass')) return [{ ready: true }];
      if (sql.includes('insert into public.voice_sessions')) {
        return overrides.insertedId === null ? [] : [{ id: overrides.insertedId ?? 'vs_1' }];
      }
      return [];
    }),
  };
}

function withSessionStore(overrides: { insertedId?: string | null } = {}): void {
  mocks.userScopedDb.mockResolvedValue({
    db: sessionDb(overrides),
    userId: 'user-1',
    organizationId: null,
  });
}

function budget(planFundsBlock = true): void {
  mocks.assess.mockResolvedValue({
    planFundsBlock,
    resetsAt: { rolling_five_hour_limit_reached: FIVE_HOUR_RESET },
  });
}

function reservedCalls(): Array<Record<string, unknown>> {
  return mocks.reserve.mock.calls.map((call) => call[0] as Record<string, unknown>);
}

function request(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/voice/live/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/voice/live/sessions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.requireEnv.mockReturnValue('sk-test-openai-key');
    withSessionStore();
    mocks.entitlement.mockResolvedValue({
      plan: 'premium',
      catalogVersion: null,
      subscription: null,
    });
    budget();
    mocks.reserve.mockImplementation(async (input: Record<string, unknown>) => ({
      ...input,
      estimatedCostCents: 0,
    }));
    mocks.finalize.mockResolvedValue({});
    mocks.providerStarted.mockResolvedValue(undefined);
    mocks.keepsOutOfTraining.mockReturnValue(null);
    mocks.freeAllowanceSeconds.mockReturnValue(null);
    mocks.grantFree.mockResolvedValue({ granted: true, grantedSeconds: 60, fresh: true });
    mocks.settleFree.mockResolvedValue(0);
    mocks.sweep.mockResolvedValue(0);
    mocks.assertTierUnitAllowance.mockResolvedValue({});
  });

  it('asks for its caller without an API key scope, so every API key is refused', async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ session: { id: 'live_1' }, transport: { type: 'webrtc', sdp: 'answer' } }),
        { status: 201 },
      ),
    );

    await POST(request({ sdp: OFFER, voice: 'quartz', conversationId: CONVERSATION_ID }));

    const { getClerkAuthUser } = await import('@/lib/api-auth');
    const calls = vi.mocked(getClerkAuthUser).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]?.apiKeyScope).toBeUndefined();
  });

  it('creates the session server-side with the live model, webrtc transport and delegation', async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ session: { id: 'live_1' }, transport: { type: 'webrtc', sdp: 'answer' } }),
        { status: 201 },
      ),
    );

    const response = await POST(
      request({ sdp: OFFER, voice: 'quartz', conversationId: CONVERSATION_ID }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      sessionId: string;
      sdp: string;
      settlement: Record<string, unknown>;
    };
    expect(body.sessionId).toBe('live_1');
    expect(body.sdp).toBe('answer');
    expect(body.settlement).toEqual({ ceilingSeconds: LIVE_VOICE_BLOCK_SECONDS });
    // The live model is open or unlisted, but the session delegates to a proprietary backend model,
    // so it draws on the proprietary share (5d8777da90).
    expect(isFlagshipModel(LIVE_MODEL.id)).toBe(false);
    expect(isFlagshipModel(BACKEND_MODEL.id)).toBe(true);
    const [reserved] = reservedCalls();
    expect(reserved).toMatchObject({
      userId: 'user-1',
      model: LIVE_MODEL.id,
      estimatedCostMicrousd: PAID_BLOCK,
      leaseSeconds: LIVE_VOICE_LEASE_SECONDS,
      planTier: 'premium',
      isFlagship: true,
      quotaFeature: 'voice_live',
      conversationId: CONVERSATION_ID,
    });
    const insert = (
      (await mocks.userScopedDb.mock.results[0]!.value) as {
        db: { query: { mock: { calls: [string, unknown[]][] } } };
      }
    ).db.query.mock.calls.find(([sql]) => sql.includes('insert into public.voice_sessions'));
    expect(reserved).toMatchObject(voiceReservationIdentity(String(insert?.[1]?.[11])));
    expect(mocks.providerStarted).toHaveBeenCalledTimes(1);
    expect(insert?.[1]?.[12]).toBe(LIVE_VOICE_BLOCK_SECONDS);
    expect(mocks.scheduleCheck).toHaveBeenCalledWith(
      expect.objectContaining({ fundedSeconds: LIVE_VOICE_BLOCK_SECONDS }),
    );
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.sweep).toHaveBeenCalledTimes(1);
    expect(mocks.reserve.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.sweep.mock.invocationCallOrder[0]!,
    );

    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/live/sessions');
    expect((init.headers as Record<string, string>)['Authorization']).toBe(
      'Bearer sk-test-openai-key',
    );
    const sent = JSON.parse(String(init.body)) as {
      session: {
        model: string;
        audio: { output: { voice: string } };
        delegation: {
          type: string;
          responses: { model: string; tools: { type: string }[]; max_output_tokens: number };
        };
      };
      transport: { type: string; sdp: string };
    };
    expect(sent.session.model).toBe(LIVE_MODEL.apiModelId ?? LIVE_MODEL.id);
    expect(sent.session.audio.output.voice).toBe('quartz');
    expect(sent.session.delegation.type).toBe('responses');
    expect(sent.session.delegation.responses.model).toBe(
      BACKEND_MODEL.apiModelId ?? BACKEND_MODEL.id,
    );
    // One reply cannot write to the model's own limit before the server sees its cost.
    expect(sent.session.delegation.responses.max_output_tokens).toBeGreaterThanOrEqual(
      resolveMaxOutputTokens(BACKEND_MODEL.id),
    );
    expect(sent.session.delegation.responses.max_output_tokens).toBeLessThan(
      resolveModelOutputTokenLimit(BACKEND_MODEL.id),
    );
    // Tied to the resolver, not to a copy of its answer: the delegated turn runs
    // inside the provider, so a tool shape written out here would drift from the
    // one the chat path sends and take the whole session down with it.
    expect(sent.session.delegation.responses.tools).toEqual(
      resolveLiveVoiceDelegationTools(BACKEND_MODEL, WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY)
        .tools,
    );
    expect(sent.session.delegation.responses.tools.length).toBeGreaterThan(0);
    expect(sent.transport).toEqual({ type: 'webrtc', sdp: OFFER });
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('sets the backend reasoning by plan and keeps session.update off the browser data channel', async () => {
    mocks.fetch.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            session: { id: 'live_r' },
            transport: { type: 'webrtc', sdp: 'answer' },
          }),
          { status: 201 },
        ),
    );

    const paid = await POST(
      request({ sdp: OFFER, conversationId: CONVERSATION_ID, reasoning: 'thinking' }),
    );
    expect(((await paid.json()) as { settings: { reasoning: string } }).settings.reasoning).toBe(
      'thinking',
    );
    mocks.entitlement.mockResolvedValue({ plan: 'free', catalogVersion: null, subscription: null });
    mocks.freeAllowanceSeconds.mockReturnValue(FREE_ALLOWANCE_SECONDS);
    const free = await POST(
      request({ sdp: OFFER, conversationId: CONVERSATION_ID, reasoning: 'thinking' }),
    );
    expect(((await free.json()) as { settings: { reasoning: string } }).settings.reasoning).toBe(
      'instant',
    );

    const sent = mocks.fetch.mock.calls.map(
      (call) =>
        JSON.parse(String((call as [string, RequestInit])[1].body)) as {
          session: {
            delegation: { responses: { reasoning?: { effort: string } } };
            client: { data_channel: { allowed_client_events: string[] } };
          };
        },
    );
    const [paidEffort, freeEffort] = sent.map(
      (body) => body.session.delegation.responses.reasoning?.effort,
    );
    expect(paidEffort).toBeDefined();
    expect(freeEffort).toBeDefined();
    expect(paidEffort).not.toBe(freeEffort);
    for (const body of sent) {
      const allowed = body.session.client.data_channel.allowed_client_events;
      expect(allowed).not.toContain('session.update');
      expect(allowed).toEqual(
        expect.arrayContaining([
          'session.close',
          'response.item.create',
          'session.commentary.append',
        ]),
      );
    }
  });

  describe('adult eligibility', () => {
    const LEGACY_MINIMUM_AGE = 13;

    function expectNoSessionStarted() {
      expect(mocks.reserve).not.toHaveBeenCalled();
      expect(mocks.providerStarted).not.toHaveBeenCalled();
      expect(mocks.grantFree).not.toHaveBeenCalled();
      expect(mocks.fetch).not.toHaveBeenCalled();
      expect(mocks.userScopedDb).not.toHaveBeenCalled();
    }

    it.each([
      ['has never been asked its age', null, null],
      ['was admitted under the earlier 13 and over rule', 'eligible', LEGACY_MINIMUM_AGE],
    ])('refuses a signed-in client that %s, starting no session', async (_l, o, m) => {
      ageDecision.row = { adult_eligibility_outcome: o, adult_eligibility_minimum_age: m };

      const response = await POST(
        request({ sdp: OFFER, voice: 'quartz', conversationId: CONVERSATION_ID }),
      );

      expect(response.status).toBe(403);
      const body = (await response.json()) as {
        error: { code: string };
        review_url: string;
      };
      expect(body.error.code).toBe('age_confirmation_required');
      expect(body.review_url).toBe('http://localhost/login/complete?redirectTo=%2Fchat');
      expect(ageDecision.asked).toEqual(['user-1']);
      expectNoSessionStarted();
    });

    it('refuses an account that declared an age under the minimum', async () => {
      ageDecision.row = {
        adult_eligibility_outcome: 'ineligible',
        adult_eligibility_minimum_age: 18,
      };

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).toBe(403);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        'age_ineligible',
      );
      expectNoSessionStarted();
    });

    it('refuses with 503 when the decision cannot be read', async () => {
      ageDecision.unreadable = true;

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).toBe(503);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        'age_eligibility_unavailable',
      );
      expectNoSessionStarted();
    });
  });

  describe('on the Free monthly voice allowance', () => {
    beforeEach(() => {
      mocks.entitlement.mockResolvedValue({
        plan: 'free',
        catalogVersion: null,
        subscription: null,
      });
      mocks.freeAllowanceSeconds.mockReturnValue(FREE_ALLOWANCE_SECONDS);
    });

    function providerAnswers(id: string): void {
      mocks.fetch.mockResolvedValue(
        new Response(
          JSON.stringify({ session: { id }, transport: { type: 'webrtc', sdp: 'answer' } }),
          { status: 201 },
        ),
      );
    }

    it('grants the first minute to the recorded session and touches no usage ledger', async () => {
      providerAnswers('live_f');

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).toBe(201);
      expect(((await response.json()) as { settlement: unknown }).settlement).toEqual({
        ceilingSeconds: LIVE_VOICE_BLOCK_SECONDS,
      });
      expect(mocks.freeAllowanceSeconds).toHaveBeenCalledWith('free');
      const scoped = (await mocks.userScopedDb.mock.results[0]!.value) as {
        db: { query: { mock: { calls: [string, unknown[]][] } } };
      };
      const insert = scoped.db.query.mock.calls.find(([sql]) =>
        sql.includes('insert into public.voice_sessions'),
      );
      expect(mocks.grantFree).toHaveBeenCalledTimes(1);
      expect(mocks.grantFree).toHaveBeenCalledWith({
        db: scoped.db,
        userId: 'user-1',
        sessionId: String(insert?.[1]?.[11]),
        use: 'live',
        grantKey: 'provider:1',
        seconds: LIVE_VOICE_BLOCK_SECONDS,
        limitSeconds: FREE_ALLOWANCE_SECONDS,
      });
      expect(mocks.assess).not.toHaveBeenCalled();
      expect(mocks.reserve).not.toHaveBeenCalled();
      expect(mocks.providerStarted).not.toHaveBeenCalled();
      expect(mocks.finalize).not.toHaveBeenCalled();
      expect(mocks.settleFree).not.toHaveBeenCalled();
    });

    it('settles abandoned calls before the allowance is read, each at the backend it recorded', async () => {
      providerAnswers('live_s');

      await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(mocks.sweep.mock.invocationCallOrder[0]!).toBeLessThan(
        mocks.grantFree.mock.invocationCallOrder[0]!,
      );
      const sweep = mocks.sweep.mock.calls[0]![0] as {
        userId: string;
        backendModelFor: (record: { backendPriceModelId: string | null }) => Promise<string>;
      };
      expect(sweep.userId).toBe('user-1');
      expect(await sweep.backendModelFor({ backendPriceModelId: null })).toBe(
        getRoutingSlotModel('voice_live_backend_free'),
      );
      expect(await sweep.backendModelFor({ backendPriceModelId: BACKEND_MODEL.id })).toBe(
        BACKEND_MODEL.id,
      );
    });

    it('still grants when the sweep of abandoned calls fails', async () => {
      providerAnswers('live_s2');
      mocks.sweep.mockRejectedValue(new Error('sweep failed'));

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).toBe(201);
      expect(mocks.grantFree).toHaveBeenCalledTimes(1);
    });

    it('refuses with the month reset once the allowance is used and calls no provider', async () => {
      mocks.grantFree.mockResolvedValue({
        granted: false,
        reason: 'allowance_used',
        resetsAt: ALLOWANCE_RESET,
      });

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).toBe(429);
      const body = (await response.json()) as { error: { code: string; resets_at: string } };
      expect(body.error.code).toBe('voice_minutes_monthly_limit_reached');
      expect(body.error.resets_at).toBe(ALLOWANCE_RESET);
      expect(mocks.fetch).not.toHaveBeenCalled();
      expect(mocks.reserve).not.toHaveBeenCalled();
      expect(mocks.assess).not.toHaveBeenCalled();
    });

    it('settles the grant at zero seconds and finalizes nothing when the provider refuses', async () => {
      mocks.fetch.mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: 'model_not_found', message: 'The model does not exist' },
          }),
          { status: 404 },
        ),
      );

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).toBe(403);
      expect(mocks.settleFree).toHaveBeenCalledTimes(1);
      expect(mocks.settleFree).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', usedSeconds: 0 }),
      );
      expect(mocks.finalize).not.toHaveBeenCalled();
      expect(mocks.providerStarted).not.toHaveBeenCalled();
    });

    it('settles the grant at zero seconds when the store could not record the session', async () => {
      providerAnswers('live_3');
      mocks.userScopedDb.mockResolvedValue({
        db: {
          query: async (sql: string) => {
            if (sql.includes('to_regclass')) return [{ ready: true }];
            return [];
          },
        },
        userId: 'user-1',
        organizationId: null,
      });

      const response = await POST(request({ sdp: OFFER, conversationId: 'conv-1' }));

      expect(response.status).toBe(503);
      expect(mocks.settleFree).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', usedSeconds: 0 }),
      );
      expect(mocks.finalize).not.toHaveBeenCalled();
    });

    it('answers 503 billing_unavailable when the grant cannot be written', async () => {
      mocks.grantFree.mockRejectedValue(new Error('usage store down'));

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).toBe(503);
      expect(await errorCode(response)).toBe('billing_unavailable');
      expect(mocks.fetch).not.toHaveBeenCalled();
    });
  });

  it('records the reserved minute for the monthly allowance and checks it first', async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ session: { id: 'live_1' }, transport: { type: 'webrtc', sdp: 'answer' } }),
        { status: 201 },
      ),
    );

    await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

    expect(mocks.assertTierUnitAllowance).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', planTier: 'premium', unit: 'voice_minutes' }),
    );
    expect(mocks.assertTierUnitAllowance.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.reserve.mock.invocationCallOrder[0]!,
    );
    expect(reservedCalls()[0]).toMatchObject({
      reservedUsage: { operation: 'voice_live_session', billedSeconds: LIVE_VOICE_BLOCK_SECONDS },
    });
  });

  it('refuses a Premium session once the monthly voice minutes are used and reserves nothing', async () => {
    mocks.assertTierUnitAllowance.mockRejectedValue(
      new ManagedUsageRequestError(
        "You've used this month's voice allowance. Wait for next month or upgrade.",
        429,
        'voice_minutes_monthly_limit_reached',
      ),
    );

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

    expect(response.status).toBe(429);
    expect(await errorCode(response)).toBe('voice_minutes_monthly_limit_reached');
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('refuses a plan whose budget cannot fund a single block in plain words', async () => {
    budget(false);

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

    expect(response.status).toBe(402);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('voice_usage_not_in_plan');
    expect(body.error.message).toMatch(/continue in text/);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('refuses with the binding window and its reset when the shared budget is spent', async () => {
    mocks.reserve.mockRejectedValue(
      new ManagedUsageRequestError(
        'Your rolling 5-hour usage limit is reached.',
        429,
        'rolling_five_hour_limit_reached',
      ),
    );

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: { code: string; resets_at: string } };
    expect(body.error.code).toBe('rolling_five_hour_limit_reached');
    expect(body.error.resets_at).toBe(FIVE_HOUR_RESET);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('words the spent-budget refusal for the account and carries its recovery', async () => {
    mocks.reserve.mockRejectedValue(
      new ManagedUsageRequestError(
        '5-hour limit reached. Wait for the reset.',
        429,
        'rolling_five_hour_limit_reached',
      ),
    );
    accountRefusal.wording.mockImplementationOnce(async () => ({
      error: new ManagedUsageRequestError(
        'Worded for this account.',
        429,
        'rolling_five_hour_limit_reached',
      ),
      recovery: { action: 'upgrade', href: '/pricing' },
    }));

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

    const body = (await response.json()) as { error: { message: string; recovery: unknown } };
    expect(body.error.message).toBe('Worded for this account.');
    expect(body.error.recovery).toEqual({ action: 'upgrade', href: '/pricing' });
  });

  describe('the delegate picked in the voice model picker', () => {
    const TOP = 'max';
    const picked = listChatModels().find(
      (model) =>
        isModelLive(model) &&
        String(model.provider) === String(BACKEND_MODEL.provider) &&
        model.capabilities.tools &&
        model.id !== BACKEND_MODEL.id &&
        canAccessModelForSubscriptionTier(model.id, TOP),
    )!;
    const answered = () =>
      mocks.fetch.mockResolvedValue(
        new Response(
          JSON.stringify({ session: { id: 'live_pick' }, transport: { type: 'webrtc', sdp: 'a' } }),
          { status: 201 },
        ),
      );
    const insertParams = async () =>
      (
        (await mocks.userScopedDb.mock.results[0]!.value) as {
          db: { query: { mock: { calls: [string, unknown[]][] } } };
        }
      ).db.query.mock.calls.find(([sql]) => sql.includes('insert into public.voice_sessions'))?.[1];

    beforeEach(() => {
      mocks.entitlement.mockResolvedValue({ plan: TOP, catalogVersion: null, subscription: null });
    });

    it('delegates to it after the managed compute, organization and model policy gates', async () => {
      answered();
      const response = await POST(
        request({ sdp: OFFER, conversationId: CONVERSATION_ID, backendModel: picked.id }),
      );

      expect(response.status).toBe(201);
      const sent = JSON.parse(
        String((mocks.fetch.mock.calls[0] as [string, RequestInit])[1].body),
      ) as { session: { delegation: { responses: { model: string } } } };
      expect(sent.session.delegation.responses.model).toBe(picked.apiModelId ?? picked.id);
      for (const gate of [buildManagedComputeGateResponse, buildOrganizationPolicyGateResponse]) {
        expect(
          vi.mocked(gate).mock.calls.some((call) => JSON.stringify(call).includes(picked.id)),
        ).toBe(true);
      }
      expect(vi.mocked(buildModelPolicyGateResponse)).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        { provider: String(picked.provider), modelId: picked.id },
        expect.anything(),
      );
      expect((await insertParams())?.[13]).toBe(picked.id);
      const body = (await response.json()) as { settings: { backendModel: string } };
      expect(body.settings.backendModel).toBe(picked.id);
    });

    it('starts no session when the workspace refuses the picked model', async () => {
      answered();
      vi.mocked(buildModelPolicyGateResponse).mockImplementation(async (_user, _req, target) =>
        target.modelId === picked.id
          ? (new Response(null, { status: 403 }) as unknown as Awaited<
              ReturnType<typeof buildModelPolicyGateResponse>
            >)
          : null,
      );
      try {
        const response = await POST(
          request({ sdp: OFFER, conversationId: CONVERSATION_ID, backendModel: picked.id }),
        );
        expect(response.status).toBe(403);
        expect(mocks.fetch).not.toHaveBeenCalled();
      } finally {
        vi.mocked(buildModelPolicyGateResponse).mockImplementation(async () => null);
      }
    });

    it('reserves the first block at the picked model rather than the plan default', async () => {
      answered();
      await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID, backendModel: picked.id }));
      const reserved = mocks.reserve.mock.calls[0]![0] as { estimatedCostMicrousd: number };
      expect(reserved.estimatedCostMicrousd).toBe(
        liveVoiceBlockChargeMicrousd(LIVE_MODEL.id, picked.id),
      );
    });
  });

  it('delegates a free plan session to the free backend slot rather than the paid one', async () => {
    mocks.entitlement.mockResolvedValue({ plan: 'free', catalogVersion: null, subscription: null });
    mocks.freeAllowanceSeconds.mockReturnValue(FREE_ALLOWANCE_SECONDS);
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          session: { id: 'live_free' },
          transport: { type: 'webrtc', sdp: 'answer' },
        }),
        { status: 201 },
      ),
    );

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

    expect(response.status).toBe(201);
    const freeBackend = getModelMetadataById(getRoutingSlotModel('voice_live_backend_free'))!;
    const sent = JSON.parse(
      String((mocks.fetch.mock.calls[0] as [string, RequestInit])[1].body),
    ) as { session: { delegation: { responses: { model: string } } } };
    expect(sent.session.delegation.responses.model).toBe(freeBackend.apiModelId ?? freeBackend.id);
    expect(sent.session.delegation.responses.model).not.toBe(
      BACKEND_MODEL.apiModelId ?? BACKEND_MODEL.id,
    );
  });

  it('applies the requested pace and language and records the session against the conversation', async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ session: { id: 'live_2' }, transport: { type: 'webrtc', sdp: 'answer' } }),
        { status: 201 },
      ),
    );
    const rows: Array<[string, unknown[]]> = [];
    mocks.userScopedDb.mockResolvedValue({
      db: {
        query: async (sql: string, params: unknown[] = []) => {
          rows.push([sql, params]);
          if (sql.includes('to_regclass')) return [{ ready: true }];
          if (sql.includes('insert into public.voice_sessions')) return [{ id: 'vs_1' }];
          return [];
        },
      },
      userId: 'user-1',
      organizationId: null,
    });

    const response = await POST(
      request({
        sdp: OFFER,
        voice: 'quartz',
        conversationId: 'conv-1',
        language: 'es',
        pace: 1.25,
      }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      settings: { voice: string; language: string | null; pace: number };
    };
    expect(body.settings).toEqual({
      voice: 'quartz',
      language: 'es',
      pace: 1.25,
      reasoning: 'instant',
      backendModel: BACKEND_MODEL.id,
      idleEndSeconds: 300,
    });

    const sent = JSON.parse(
      String((mocks.fetch.mock.calls[0] as [string, RequestInit])[1].body),
    ) as {
      session: {
        instructions: string;
        audio: Record<string, unknown>;
      };
    };
    expect(sent.session.audio).toEqual({ output: { voice: 'quartz' } });
    // Quiet time bills at GPT-Live's standby rate rather than the active one.
    expect(sent.session).toMatchObject({ wake_policy: { type: 'speech' }, idle_timeout_s: 10 });
    expect(sent.session.instructions).toContain('Speak and transcribe in es.');
    expect(sent.session.instructions).toContain(
      'Speak at about 1.25 times your natural speaking pace.',
    );

    const insert = rows.find(([sql]) => sql.includes('insert into public.voice_sessions'));
    expect(insert?.[1]).toEqual(
      expect.arrayContaining(['user-1', 'conv-1', 'live_2', 'web', 'quartz', 'es', 1.25]),
    );
    // The tools the delegation was offered are what a later audit reads back,
    // so the record carries the resolver's answer rather than an empty list.
    const offeredTools = describeDelegationTools(
      resolveLiveVoiceDelegationTools(BACKEND_MODEL, WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY)
        .tools,
    );
    expect(offeredTools.length).toBeGreaterThan(0);
    expect(JSON.parse(String(insert?.[1]?.[10]))).toEqual(offeredTools);
  });

  it('refuses a start past the plan concurrency ceiling before reserving or opening anything', async () => {
    mocks.admit.mockResolvedValueOnce({ admitted: false, limit: 1, active: 1 });

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('concurrent_voice_limit_reached');
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('frees the admission of a start whose session could not be recorded', async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ session: { id: 'live_4' }, transport: { type: 'webrtc', sdp: 'answer' } }),
        { status: 201 },
      ),
    );
    mocks.userScopedDb.mockResolvedValue({
      db: {
        query: async (sql: string) => (sql.includes('to_regclass') ? [{ ready: true }] : []),
      },
      userId: 'user-1',
      organizationId: null,
    });

    const response = await POST(request({ sdp: OFFER, conversationId: 'conv-1' }));

    expect(response.status).toBe(503);
    expect(mocks.admit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        conversationId: 'conv-1',
        planTier: expect.any(String),
      }),
    );
    expect(mocks.releaseAdmission).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        voiceSessionId: (mocks.admit.mock.calls.at(-1)![0] as { voiceSessionId: string })
          .voiceSessionId,
      }),
    );
  });

  it('refuses a session the store could not record and charges nothing for it', async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ session: { id: 'live_3' }, transport: { type: 'webrtc', sdp: 'answer' } }),
        { status: 201 },
      ),
    );
    mocks.userScopedDb.mockResolvedValue({
      db: {
        query: async (sql: string) => {
          if (sql.includes('to_regclass')) return [{ ready: true }];
          if (sql.includes('insert into public.voice_sessions')) return [];
          return [];
        },
      },
      userId: 'user-1',
      organizationId: null,
    });

    const response = await POST(request({ sdp: OFFER, conversationId: 'conv-1' }));

    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('voice_session_not_recorded');
    expect(body.error.message).toContain('nothing was charged');
    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
    );
    // Nothing on our side could end or bill it later, so the provider session ends now.
    expect(mocks.endProvider).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'openai', providerSessionId: 'live_3' }),
    );
    expect(mocks.scheduleCheck).not.toHaveBeenCalled();
  });

  it('answers 503 billing_unavailable when the reservation fails for another reason', async () => {
    mocks.reserve.mockRejectedValue(new Error('ledger unreachable'));

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('billing_unavailable');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  describe('with Only use models that do not train on your chats', () => {
    function optOutDb(optedOut: boolean | 'unreadable') {
      const query = vi.fn(async (sql: string, _params?: unknown[]) => {
        if (sql.includes('to_regclass')) return [{ ready: true }];
        if (sql.includes('from public.user_settings')) {
          if (optedOut === 'unreadable') throw new Error('settings unreadable');
          return [{ opted_out: optedOut }];
        }
        if (sql.includes('insert into public.voice_sessions')) return [{ id: 'vs_1' }];
        return [];
      });
      mocks.userScopedDb.mockResolvedValue({
        db: { query },
        userId: 'user-1',
        organizationId: null,
      });
    }

    it.each([true, 'unreadable'] as const)(
      'refuses a voice model that may train and reserves nothing (setting %s)',
      async (optedOut) => {
        mocks.keepsOutOfTraining.mockImplementation((modelId) => modelId !== BACKEND_MODEL.id);
        optOutDb(optedOut);

        const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

        expect(response.status).toBe(403);
        const body = (await response.json()) as { error?: { code?: string; message?: string } };
        expect(body.error?.code).toBe('model_may_train');
        expect(body.error?.message).toBe(NO_TRAINING_VOICE_MESSAGE);
        expect(mocks.reserve).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
      },
    );

    it('starts when both voice models keep inputs out of training', async () => {
      mocks.keepsOutOfTraining.mockReturnValue(true);
      optOutDb(true);

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).not.toBe(403);
      expect(mocks.reserve).toHaveBeenCalled();
    });

    it('starts a voice model that may train when the setting is off', async () => {
      mocks.keepsOutOfTraining.mockReturnValue(false);
      optOutDb(false);

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).not.toBe(403);
      expect(mocks.reserve).toHaveBeenCalled();
    });
  });

  describe('in a chat that holds Google user data', () => {
    function googleDb(evidence: 'marked' | 'history') {
      const query = vi.fn(async (sql: string, _params?: unknown[]) => {
        if (sql.includes('to_regclass')) return [{ ready: true }];
        if (sql.includes('google_user_data_at is not null as marked')) {
          return [{ marked: evidence === 'marked', project_id: null }];
        }
        if (sql.includes('from public.web_messages m')) {
          return [{ metadata: { tools: [{ name: 'mcp__gmail__search_threads' }] } }];
        }
        return [];
      });
      mocks.userScopedDb.mockResolvedValue({
        db: { query },
        userId: 'user-1',
        organizationId: null,
      });
      return query;
    }

    it.each(['marked', 'history'] as const)(
      'refuses to start when the voice models may train (%s) and reserves nothing',
      async (evidence) => {
        mocks.keepsOutOfTraining.mockReturnValue(false);
        const query = googleDb(evidence);

        const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

        expect(response.status).toBe(403);
        expect(await errorCode(response)).toBe('model_may_train');
        expect(mocks.reserve).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
        if (evidence === 'history') {
          expect(
            query.mock.calls.some(([sql]) => sql.includes('set google_user_data_at = now()')),
          ).toBe(true);
        }
      },
    );

    it('starts when both voice models keep inputs out of training', async () => {
      mocks.keepsOutOfTraining.mockReturnValue(true);
      googleDb('marked');

      const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));

      expect(response.status).not.toBe(403);
      expect(mocks.reserve).toHaveBeenCalled();
    });
  });

  it('needs a conversation to record the session in before anything is reserved', async () => {
    const response = await POST(request({ sdp: OFFER }));

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('voice_conversation_required');
    expect(mocks.reserve).not.toHaveBeenCalled();
  });

  it('answers 503 with a configuration code when the provider key is missing', async () => {
    mocks.requireEnv.mockImplementation(() => {
      throw new Error('FATAL: OPENAI_API_KEY environment variable is required but not set.');
    });

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('live_voice_not_configured');
    expect(body.error.message).toBe('Live voice is not configured on this server.');
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('surfaces a provider access refusal and releases the reservation', async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'model_not_found',
            message: 'The model does not exist',
            type: 'invalid_request_error',
          },
        }),
        { status: 404 },
      ),
    );

    const response = await POST(request({ sdp: OFFER, conversationId: CONVERSATION_ID }));
    expect(response.status).toBe(403);
    const body = (await response.json()) as {
      error: { code: string; upstreamCode: string; upstreamStatus: number };
    };
    expect(body.error.code).toBe('live_voice_access_denied');
    expect(body.error.upstreamCode).toBe('model_not_found');
    expect(body.error.upstreamStatus).toBe(404);
    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
    );
  });

  it('carries the conversation the call continues into both instruction slots', async () => {
    const conversationId = '11111111-1111-4111-8111-111111111111';
    mocks.userScopedDb.mockResolvedValue({
      db: {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('to_regclass')) return [{ ready: true }];
          if (sql.includes('insert into public.voice_sessions')) return [{ id: 'vs_2' }];
          if (sql.includes('from web_conversations')) {
            return [
              {
                id: conversationId,
                project_id: null,
                is_temporary: false,
                active_leaf_message_id: null,
              },
            ];
          }
          if (sql.includes('from web_messages')) {
            return [
              { role: 'assistant', content: 'The rollout lands on Thursday.' },
              { role: 'user', content: 'When does the rollout land?' },
            ];
          }
          return [];
        }),
      },
      userId: 'user-1',
      organizationId: null,
    });
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ session: { id: 'live_2' }, transport: { type: 'webrtc', sdp: 'answer' } }),
        { status: 201 },
      ),
    );

    const response = await POST(request({ sdp: OFFER, conversationId }));
    expect(response.status).toBe(201);

    const [, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as {
      session: { instructions: string; delegation: { responses: { instructions: string } } };
    };
    expect(sent.session.instructions).toContain('When does the rollout land?');
    expect(sent.session.instructions).toContain('The rollout lands on Thursday.');
    expect(sent.session.delegation.responses.instructions).toContain('When does the rollout land?');
  });

  it('keeps saved memories out of a call whose chat has memory switched off', async () => {
    const conversationId = '11111111-1111-4111-8111-111111111111';
    mocks.userScopedDb.mockResolvedValue({
      db: {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('to_regclass')) return [{ ready: true }];
          if (sql.includes('insert into public.voice_sessions')) return [{ id: 'vs_4' }];
          if (sql.includes('from web_conversations')) {
            return [
              {
                id: conversationId,
                project_id: null,
                is_temporary: false,
                active_leaf_message_id: null,
              },
            ];
          }
          if (sql.includes("settings -> 'capabilities'")) {
            return [{ capabilities: { memory: true } }];
          }
          if (sql.includes('from user_memories')) {
            return [{ content: 'Prefers metric units.', category: 'preference', pinned: true }];
          }
          return [];
        }),
      },
      userId: 'user-1',
      organizationId: null,
    });
    mocks.fetch.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            session: { id: 'live_4' },
            transport: { type: 'webrtc', sdp: 'answer' },
          }),
          { status: 201 },
        ),
    );

    const instructionsFor = async (body: Record<string, unknown>) => {
      mocks.fetch.mockClear();
      const response = await POST(request({ sdp: OFFER, conversationId, ...body }));
      expect(response.status).toBe(201);
      const [, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
      const sent = JSON.parse(String(init.body)) as {
        session: { instructions: string; delegation: { responses: { instructions: string } } };
      };
      return `${sent.session.instructions}\n${sent.session.delegation.responses.instructions}`;
    };

    await expect(instructionsFor({})).resolves.toContain('Prefers metric units.');
    await expect(instructionsFor({ memoryEnabled: false })).resolves.not.toContain(
      'Prefers metric units.',
    );
  });

  it('starts the session without prior context when the context read fails', async () => {
    mocks.userScopedDb.mockResolvedValue({
      db: {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('to_regclass')) return [{ ready: true }];
          if (sql.includes('insert into public.voice_sessions')) return [{ id: 'vs_3' }];
          if (sql.includes('public.voice_sessions')) return [];
          throw new Error('context read failed');
        }),
      },
      userId: 'user-1',
      organizationId: null,
    });
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ session: { id: 'live_3' }, transport: { type: 'webrtc', sdp: 'answer' } }),
        { status: 201 },
      ),
    );

    const response = await POST(
      request({ sdp: OFFER, conversationId: '11111111-1111-4111-8111-111111111111' }),
    );
    expect(response.status).toBe(201);
    const [, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as { session: { instructions: string } };
    expect(sent.session.instructions).not.toContain('conversation_so_far');
  });

  it('rejects a body without an offer before any reservation', async () => {
    const response = await POST(request({ voice: 'marin', conversationId: CONVERSATION_ID }));
    expect(response.status).toBe(400);
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
});
