// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { getRoutingSlotModel, isFlagshipModel } from '@agiworkforce/types';
import { NO_TRAINING_VOICE_MESSAGE } from '@/lib/server/provider-training-opt-out';
type VoiceSessionScheduleModule = typeof import('../../lib/voice-session-schedule');
type ScanModule0 = typeof import('@/lib/server/provider-training-opt-out');
type ScanModule1 = typeof import('@/lib/csrf');
type ScanModule2 = typeof import('@/lib/rate-limit');
type ScanModule3 = typeof import('@/lib/cors');
type ScanModule4 = typeof import('@/lib/logger');
type ScanModule5 = typeof import('@/lib/api-auth');
type ScanModule6 = typeof import('@/lib/server/rls-db');
type ScanModule7 = typeof import('@/lib/services/entitlement-resolution');
type ScanModule8 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule10 = typeof import('../../lib/voice-session-budget');
type ScanModule11 = typeof import('../../lib/voice-session-store');
type ScanModule12 = typeof import('@/lib/voice/free-voice-allowance');
type ScanModule13 = typeof import('@/lib/services/tier-unit-quota-service');

const mocks = vi.hoisted(() => ({
  csrf: vi.fn(),
  auth: vi.fn(),
  userScopedDb: vi.fn(),
  entitlement: vi.fn(),
  reserveStep: vi.fn(),
  assertTierUnitAllowance: vi.fn(),
  readReservation: vi.fn(),
  getSession: vi.fn(),
  touchSession: vi.fn(),
  readFreeSession: vi.fn(),
  grantFree: vi.fn(),
  fund: vi.fn(),
  scheduleCheck: vi.fn(),
  readClock: vi.fn(),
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
vi.mock('@/lib/voice/free-voice-program', () => ({
  // The Free program's voice admission runs against Postgres in
  // free-usage-program.live.test.ts; these cases cover the allowance itself.
  assertFreeVoiceAdmitted: vi.fn(async () => undefined),
  recordFreeVoiceSpend: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  requireCsrfToken: (...args: unknown[]) => mocks.csrf(...args),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  handleCorsPreflightRequest: vi.fn(() => null),
  getCorsHeaders: vi.fn(() => ({})),
  getSecurityHeaders: vi.fn(() => ({})),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  getClerkAuthUser: (...args: unknown[]) => mocks.auth(...args),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  getUserScopedDb: (...args: unknown[]) => mocks.userScopedDb(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<ScanModule7>()),
  resolveEntitlementBundle: (...args: unknown[]) => mocks.entitlement(...args),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule8>()),
  reserveManagedUsageProviderStep: (...args: unknown[]) => mocks.reserveStep(...args),
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule13>()),
  assertTierUnitAllowance: (...args: unknown[]) => mocks.assertTierUnitAllowance(...args),
}));
vi.mock('@/lib/voice/free-voice-allowance', async (importOriginal) => ({
  ...(await importOriginal<ScanModule12>()),
  readFreeVoiceSession: (...args: unknown[]) => mocks.readFreeSession(...args),
  grantFreeVoiceSeconds: (...args: unknown[]) => mocks.grantFree(...args),
}));
vi.mock('../../lib/voice-session-budget', async (importOriginal) => ({
  ...(await importOriginal<ScanModule10>()),
  readVoiceReservation: (...args: unknown[]) => mocks.readReservation(...args),
}));
vi.mock('../../lib/voice-session-store', async (importOriginal) => ({
  ...(await importOriginal<ScanModule11>()),
  getVoiceSessionByProviderId: (...args: unknown[]) => mocks.getSession(...args),
  touchVoiceSession: (...args: unknown[]) => mocks.touchSession(...args),
  fundVoiceSessionThrough: (...args: unknown[]) => mocks.fund(...args),
  readVoiceSessionFundingClock: (...args: unknown[]) => mocks.readClock(...args),
}));
vi.mock('../../lib/voice-session-schedule', async (importOriginal) => ({
  ...(await importOriginal<VoiceSessionScheduleModule>()),
  scheduleVoiceFundingCheck: (...args: unknown[]) => mocks.scheduleCheck(...args),
}));

const { POST, OPTIONS } = await import('./route');
const { createError } = await import('@/lib/errors');
const { ManagedUsageRequestError } = await import('@/lib/services/managed-usage-request-service');
const { LIVE_VOICE_BLOCK_SECONDS, liveVoiceBlockChargeMicrousd } =
  await import('@/lib/voice/live-voice-billing');
const { FREE_VOICE_SESSION_ALLOWANCE_SECONDS } = await import('@/lib/voice/free-voice-allowance');
const { voiceReservationIdentity } = await import('../../lib/voice-session-budget');

const SESSION_ID = 'live_1';
const LIVE_MODEL = getRoutingSlotModel('voice_live');
const FIVE_HOUR_RESET = '2026-10-10T15:00:00.000Z';
const ALLOWANCE_RESET = '2026-11-01T00:00:00.000Z';
const db = { query: vi.fn() };

function activeSession(status: 'active' | 'closed' = 'active') {
  return {
    id: 'vs_1',
    userId: 'user-1',
    provider: 'openai',
    providerSessionId: SESSION_ID,
    modelId: LIVE_MODEL,
    conversationId: 'conv-1',
    status,
    meteredBackendUsage: [],
    startedAt: new Date(Date.now() - 50_000).toISOString(),
  };
}

function extend(body: unknown): Promise<Response> {
  const request = new NextRequest(`http://localhost/api/voice/live/sessions/${SESSION_ID}/extend`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ sessionId: SESSION_ID }) });
}

async function errorBody(response: Response): Promise<Record<string, unknown>> {
  return ((await response.json()) as { error: Record<string, unknown> }).error;
}

/** A tab asks fifteen seconds before its minute ends: the next minute and the grace are still ahead. */
const HONEST_REMAINING_MS = 85_000;

function clockWith(remainingMs: number) {
  return { status: 'active', fundedSeconds: 60, deadlineMs: Date.now() + remainingMs, remainingMs };
}

function stepCalls(): Array<Record<string, unknown>> {
  return mocks.reserveStep.mock.calls.map((call) => call[0] as Record<string, unknown>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.keepsOutOfTraining.mockReturnValue(null);
  mocks.csrf.mockResolvedValue(null);
  mocks.auth.mockResolvedValue({ userId: 'user-1' });
  mocks.userScopedDb.mockResolvedValue({ db, userId: 'user-1', organizationId: null });
  mocks.entitlement.mockResolvedValue({ plan: 'premium', catalogVersion: 3 });
  mocks.readFreeSession.mockResolvedValue(null);
  mocks.grantFree.mockResolvedValue({ granted: true, grantedSeconds: 120, fresh: true });
  mocks.getSession.mockResolvedValue(activeSession());
  mocks.touchSession.mockResolvedValue(activeSession());
  mocks.readReservation.mockResolvedValue({
    reservedMicrousd: 60_000,
    extensionStatus: null,
    extensionMicrousd: null,
  });
  mocks.reserveStep.mockResolvedValue({ operationResult: 'extended' });
  mocks.assertTierUnitAllowance.mockResolvedValue({});
  mocks.fund.mockResolvedValue(null);
  mocks.scheduleCheck.mockResolvedValue(undefined);
  mocks.readClock.mockResolvedValue(clockWith(HONEST_REMAINING_MS));
});

describe('POST /api/voice/live/sessions/[sessionId]/extend', () => {
  it('reserves the next one-minute block at its real price against the shared budget', async () => {
    const response = await extend({ block: 2 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ceilingSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS });
    const [initial, step] = stepCalls();
    expect(initial).toMatchObject({ operationKey: 'provider:1', estimatedCostMicrousd: 0 });
    expect(step).toMatchObject({
      operationKey: 'provider:2',
      estimatedCostMicrousd: liveVoiceBlockChargeMicrousd(
        LIVE_MODEL,
        getRoutingSlotModel('voice_live_backend'),
      ),
      planTier: 'premium',
      // The delegated backend model is proprietary, so a block draws on the proprietary share.
      isFlagship: isFlagshipModel(getRoutingSlotModel('voice_live_backend')),
    });
    expect(isFlagshipModel(getRoutingSlotModel('voice_live_backend'))).toBe(true);
    expect(step?.['reservation']).toMatchObject({
      ...voiceReservationIdentity('vs_1'),
      userId: 'user-1',
      quotaFeature: 'voice_live',
    });
    expect(mocks.touchSession).toHaveBeenCalled();
    expect(mocks.fund).toHaveBeenCalledWith(
      expect.objectContaining({
        voiceSessionId: 'vs_1',
        fundedSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS,
      }),
    );
    expect(mocks.scheduleCheck).toHaveBeenCalledWith(
      expect.objectContaining({ fundedSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS }),
    );
    expect(mocks.fund.mock.invocationCallOrder[0]!).toBeGreaterThan(
      mocks.reserveStep.mock.invocationCallOrder.at(-1)!,
    );
  });

  it('tells the usage windows what the backend spent above its allowance before the next block', async () => {
    const backendModel = getRoutingSlotModel('voice_live_backend');
    const metered = [
      {
        backendModelId: backendModel,
        inputTokens: 60_000,
        outputTokens: 2_000,
        cachedTokens: 0,
        webSearchCalls: 0,
      },
    ];
    mocks.getSession.mockResolvedValue({ ...activeSession(), meteredBackendUsage: metered });

    await extend({ block: 2 });

    const block = liveVoiceBlockChargeMicrousd(LIVE_MODEL, backendModel)!;
    const step = stepCalls().at(-1)!;
    expect(step['estimatedCostMicrousd']).toBe(block);
    expect(step['observedCostMicrousd']).toBeGreaterThan(block);
  });

  it('refuses the next block while the server could not listen to the call until it ends', async () => {
    mocks.readClock.mockResolvedValue(clockWith(130_000));

    const response = await extend({ block: 2 });

    expect(response.status).toBe(409);
    expect(await errorBody(response)).toMatchObject({ code: 'voice_block_out_of_order' });
    expect(mocks.readClock).toHaveBeenCalledWith(
      expect.objectContaining({ fundedSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS }),
    );
    expect(mocks.reserveStep).not.toHaveBeenCalled();
    expect(mocks.fund).not.toHaveBeenCalled();
  });

  it('refuses a paid block past the next one before reserving anything (S-F29)', async () => {
    const response = await extend({ block: 1000 });

    expect(response.status).toBe(409);
    expect(await errorBody(response)).toMatchObject({ code: 'voice_block_out_of_order' });
    expect(mocks.readReservation).not.toHaveBeenCalled();
    expect(mocks.reserveStep).not.toHaveBeenCalled();
    expect(mocks.assertTierUnitAllowance).not.toHaveBeenCalled();
    expect(mocks.fund).not.toHaveBeenCalled();
    expect(mocks.scheduleCheck).toHaveBeenCalledWith(
      expect.objectContaining({ fundedSeconds: LIVE_VOICE_BLOCK_SECONDS }),
    );
  });

  it('cannot fund a far block by replaying one that already went through (S-F29)', async () => {
    mocks.readReservation.mockResolvedValue({
      reservedMicrousd: 120_000,
      extensionStatus: 'extended',
      extensionMicrousd: 60_000,
    });

    const response = await extend({ block: 1000 });

    expect(response.status).toBe(409);
    expect(mocks.fund).not.toHaveBeenCalled();
  });

  it('answers a paid block the session already holds without reserving or raising its funding (S-F29)', async () => {
    mocks.getSession.mockResolvedValue({
      ...activeSession(),
      fundedSeconds: 3 * LIVE_VOICE_BLOCK_SECONDS,
    });

    const response = await extend({ block: 2 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ceilingSeconds: 3 * LIVE_VOICE_BLOCK_SECONDS });
    expect(mocks.reserveStep).not.toHaveBeenCalled();
    expect(mocks.fund).toHaveBeenCalledWith(
      expect.objectContaining({ fundedSeconds: 3 * LIVE_VOICE_BLOCK_SECONDS }),
    );
  });

  it('funds the next block after the reservation landed but the funding write did not', async () => {
    mocks.readReservation.mockResolvedValue({
      reservedMicrousd: 120_000,
      extensionStatus: 'extended',
      extensionMicrousd: 60_000,
    });

    const response = await extend({ block: 2 });

    expect(response.status).toBe(200);
    expect(mocks.reserveStep).not.toHaveBeenCalled();
    expect(mocks.fund).toHaveBeenCalledWith(
      expect.objectContaining({ fundedSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS }),
    );
  });

  it('funds nothing new when the block is refused, and still ends the call where its funding runs out', async () => {
    mocks.reserveStep.mockImplementation(async (input: { operationKey: string }) => {
      if (input.operationKey === 'provider:2') {
        throw new ManagedUsageRequestError(
          'The 5-hour window is used.',
          429,
          'session_limit_reached',
        );
      }
      return { operationResult: 'covered', estimatedCostCents: 0 };
    });

    const response = await extend({ block: 2 });

    expect(response.status).toBe(429);
    expect(mocks.fund).not.toHaveBeenCalled();
    expect(mocks.scheduleCheck).toHaveBeenCalledWith(
      expect.objectContaining({ fundedSeconds: LIVE_VOICE_BLOCK_SECONDS }),
    );
  });

  it('checks the monthly voice minutes before it reserves the block', async () => {
    mocks.getSession.mockResolvedValue({
      ...activeSession(),
      fundedSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS,
    });

    await extend({ block: 3 });

    expect(mocks.assertTierUnitAllowance).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        planTier: 'premium',
        unit: 'voice_minutes',
        requestedUnits: 2,
      }),
    );
    expect(mocks.assertTierUnitAllowance.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.reserveStep.mock.invocationCallOrder[0]!,
    );
  });

  it('refuses the block and reserves nothing once the monthly voice minutes are used', async () => {
    mocks.assertTierUnitAllowance.mockRejectedValue(
      new ManagedUsageRequestError(
        "You've used this month's voice allowance. Wait for next month or upgrade.",
        429,
        'voice_minutes_monthly_limit_reached',
      ),
    );

    const response = await extend({ block: 2 });

    expect(response.status).toBe(429);
    expect(await errorBody(response)).toMatchObject({
      code: 'voice_minutes_monthly_limit_reached',
    });
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });

  it('prices a Free session that holds no allowance grant at the free backend', async () => {
    mocks.entitlement.mockResolvedValue({ plan: 'free', catalogVersion: 3 });

    await extend({ block: 2 });

    expect(stepCalls()[1]).toMatchObject({
      estimatedCostMicrousd: liveVoiceBlockChargeMicrousd(
        LIVE_MODEL,
        getRoutingSlotModel('voice_live_backend_free'),
      ),
    });
  });

  it('answers a block that already went through without reserving it again', async () => {
    mocks.readReservation.mockResolvedValue({
      reservedMicrousd: 120_000,
      extensionStatus: 'extended',
      extensionMicrousd: 60_000,
    });

    const response = await extend({ block: 2 });

    expect(await response.json()).toEqual({ ceilingSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS });
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });

  it('refuses the next block with the binding window and its reset when the budget is spent', async () => {
    const refusal = new ManagedUsageRequestError(
      'Your rolling 5-hour usage limit is reached.',
      429,
      'rolling_five_hour_limit_reached',
    );
    refusal.limitContext = { resetsAt: FIVE_HOUR_RESET, alternativeModel: null };
    mocks.reserveStep
      .mockResolvedValueOnce({ operationResult: 'covered' })
      .mockRejectedValueOnce(refusal);

    const response = await extend({ block: 2 });

    expect(response.status).toBe(429);
    expect(await errorBody(response)).toMatchObject({
      code: 'rolling_five_hour_limit_reached',
      resets_at: FIVE_HOUR_RESET,
    });
  });

  it('refuses to extend a session that has ended, was never recorded or holds no reservation', async () => {
    mocks.getSession.mockResolvedValue(activeSession('closed'));
    expect((await extend({ block: 2 })).status).toBe(409);
    mocks.getSession.mockResolvedValue(null);
    expect((await extend({ block: 2 })).status).toBe(409);
    mocks.getSession.mockResolvedValue(activeSession());
    mocks.readReservation.mockResolvedValue(null);
    const unreserved = await extend({ block: 2 });
    expect(unreserved.status).toBe(409);
    expect((await errorBody(unreserved))['code']).toBe('voice_session_unreserved');
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });

  it('rejects a body that names the first block', async () => {
    expect((await extend({ block: 1 })).status).toBe(400);
  });

  it('refuses a caller whose scoped tenant is another user', async () => {
    mocks.userScopedDb.mockResolvedValue({ db, userId: 'user-2', organizationId: null });

    expect((await extend({ block: 2 })).status).toBe(403);
  });

  it('refuses an unauthenticated caller', async () => {
    mocks.auth.mockRejectedValue(createError.unauthorized('Authentication required'));

    expect((await extend({ block: 2 })).status).toBe(401);
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });

  it('returns a CSRF refusal unchanged', async () => {
    mocks.csrf.mockResolvedValue(NextResponse.json({ error: 'csrf' }, { status: 403 }));

    expect((await extend({ block: 2 })).status).toBe(403);
    expect(mocks.auth).not.toHaveBeenCalled();
  });

  it('answers 503 billing_unavailable when the plan cannot be read', async () => {
    mocks.entitlement.mockRejectedValue(new Error('entitlement store down'));

    const response = await extend({ block: 2 });

    expect(response.status).toBe(503);
    expect((await errorBody(response))['code']).toBe('billing_unavailable');
  });

  it('answers a preflight with no body', async () => {
    const response = OPTIONS(
      new NextRequest(`http://localhost/api/voice/live/sessions/${SESSION_ID}/extend`, {
        method: 'OPTIONS',
      }),
    );

    expect(response.status).toBe(204);
  });
});

describe('a session running on the Free monthly voice allowance', () => {
  beforeEach(() => {
    mocks.entitlement.mockResolvedValue({ plan: 'free', catalogVersion: 3 });
    mocks.readFreeSession.mockResolvedValue({ grantedSeconds: 60, settledSeconds: null });
    mocks.readReservation.mockResolvedValue(null);
  });

  it('grants the next minute from the allowance and reserves nothing in the ledger', async () => {
    const response = await extend({ block: 2 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ceilingSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS });
    expect(mocks.readFreeSession).toHaveBeenCalledWith(db, 'user-1', 'vs_1');
    expect(mocks.grantFree).toHaveBeenCalledTimes(1);
    expect(mocks.grantFree).toHaveBeenCalledWith({
      db,
      userId: 'user-1',
      sessionId: 'vs_1',
      use: 'live',
      grantKey: 'provider:2',
      seconds: LIVE_VOICE_BLOCK_SECONDS,
      limitSeconds: FREE_VOICE_SESSION_ALLOWANCE_SECONDS,
    });
    expect(mocks.reserveStep).not.toHaveBeenCalled();
    expect(mocks.touchSession).toHaveBeenCalled();
  });

  it('refuses the next minute while the server could not listen to the call until it ends', async () => {
    mocks.readClock.mockResolvedValue(clockWith(130_000));

    const response = await extend({ block: 2 });

    expect(response.status).toBe(409);
    expect((await errorBody(response))['code']).toBe('voice_block_out_of_order');
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.fund).not.toHaveBeenCalled();
  });

  it('answers a block already granted without granting it again', async () => {
    mocks.readFreeSession.mockResolvedValue({ grantedSeconds: 120, settledSeconds: null });

    const response = await extend({ block: 2 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ceilingSeconds: 2 * LIVE_VOICE_BLOCK_SECONDS });
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });

  it('refuses a block two ahead of what the session was granted', async () => {
    const response = await extend({ block: 3 });

    expect(response.status).toBe(409);
    expect((await errorBody(response))['code']).toBe('voice_block_out_of_order');
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });

  it('refuses the next minute with the month reset once the allowance is used', async () => {
    mocks.grantFree.mockResolvedValue({
      granted: false,
      reason: 'allowance_used',
      resetsAt: ALLOWANCE_RESET,
    });

    const response = await extend({ block: 2 });

    expect(response.status).toBe(429);
    expect(await errorBody(response)).toMatchObject({
      code: 'voice_minutes_monthly_limit_reached',
      resets_at: ALLOWANCE_RESET,
    });
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });

  it('refuses to extend a session that was already settled', async () => {
    mocks.grantFree.mockResolvedValue({
      granted: false,
      reason: 'session_settled',
      resetsAt: ALLOWANCE_RESET,
    });

    const response = await extend({ block: 2 });

    expect(response.status).toBe(409);
    expect((await errorBody(response))['code']).toBe('voice_session_closed');
  });

  it('answers 503 rather than reporting the session ended when its record cannot be read', async () => {
    mocks.getSession.mockRejectedValue(new Error('connection reset'));

    const response = await extend({ block: 2 });

    expect(response.status).toBe(503);
    expect((await errorBody(response))['code']).toBe('voice_session_unreadable');
  });

  it('answers 503 billing_unavailable when the grant cannot be written', async () => {
    mocks.grantFree.mockRejectedValue(new Error('usage store down'));

    const response = await extend({ block: 2 });

    expect(response.status).toBe(503);
    expect((await errorBody(response))['code']).toBe('billing_unavailable');
  });

  it('answers 503 billing_unavailable when the allowance cannot be read', async () => {
    mocks.readFreeSession.mockRejectedValue(new Error('usage store down'));

    const response = await extend({ block: 2 });

    expect(response.status).toBe(503);
    expect((await errorBody(response))['code']).toBe('billing_unavailable');
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });
});

describe('a session whose chat now holds Google user data', () => {
  it('is not extended while the voice models may train', async () => {
    mocks.keepsOutOfTraining.mockReturnValue(false);
    db.query.mockImplementation(async (sql: string) =>
      sql.includes('as marked') ? [{ marked: true, project_id: null }] : [],
    );

    const response = await extend({ block: 2 });

    expect(response.status).toBe(403);
    expect((await errorBody(response))['code']).toBe('model_may_train');
    expect(mocks.reserveStep).not.toHaveBeenCalled();
  });
});

describe('with Only use models that do not train on your chats', () => {
  function settings(optedOut: boolean | 'unreadable') {
    db.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from public.user_settings')) {
        if (optedOut === 'unreadable') throw new Error('settings unreadable');
        return [{ opted_out: optedOut }];
      }
      return [];
    });
  }

  it.each([true, 'unreadable'] as const)(
    'does not extend a session whose voice model may train (setting %s)',
    async (optedOut) => {
      mocks.keepsOutOfTraining.mockReturnValue(false);
      settings(optedOut);

      const response = await extend({ block: 2 });

      expect(response.status).toBe(403);
      const error = await errorBody(response);
      expect(error['code']).toBe('model_may_train');
      expect(error['message']).toBe(NO_TRAINING_VOICE_MESSAGE);
      expect(mocks.reserveStep).not.toHaveBeenCalled();
    },
  );

  it('extends a session whose voice models keep inputs out of training', async () => {
    mocks.keepsOutOfTraining.mockReturnValue(true);
    settings(true);

    const response = await extend({ block: 2 });

    expect(response.status).toBe(200);
    expect(mocks.reserveStep).toHaveBeenCalled();
  });
});
