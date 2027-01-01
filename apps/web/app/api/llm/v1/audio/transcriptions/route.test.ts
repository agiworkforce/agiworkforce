// @vitest-environment node

import { createReadStream, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import OpenAI from 'openai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getModelMetadataById, getRoutingSlotModel } from '@agiworkforce/types';
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CorsModule = typeof import('@/lib/cors');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type RequestInitLike = ConstructorParameters<typeof NextRequest>[1];
type LoggerModule = typeof import('@/lib/logger');
type EnvModule = typeof import('@shared/utils/env');
type ApiAuthModule = typeof import('@/lib/api-auth');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type AttemptsModule = typeof import('@/lib/services/managed-usage-attempts');
type TranscriptionModelsModule = typeof import('@/lib/voice/transcription-models');
type PlatformServicesModule = typeof import('@/lib/server/platform-services');

type ScanModule0 = typeof import('@/lib/voice/free-voice-allowance');
type ScanModule1 = typeof import('@/lib/services/cogs-ledger-service');
type ScanModule2 = typeof import('@/app/api/voice/live/sessions/lib/voice-session-reconcile');

const TRANSCRIPTION_MODEL = getModelMetadataById(getRoutingSlotModel('voice_transcription'))!;
const CONSOLE_MODEL = { ...TRANSCRIPTION_MODEL, id: 'console-speech-fixture' };

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  finalize: vi.fn(),
  providerStarted: vi.fn(),
  clientDelivered: vi.fn(),
  getSubscription: vi.fn(),
  userScopedDb: vi.fn(),
  attempts: vi.fn(),
  fetch: vi.fn(),
  assertTierUnitAllowance: vi.fn(),
  grantFree: vi.fn(),
  sweep: vi.fn(),
  settleFree: vi.fn(),
  settleDictation: vi.fn(),
  providerCost: vi.fn(),
  chosenModel: vi.fn<() => string | null>(() => null),
}));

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
vi.mock('@/lib/voice/transcription-models', async (importOriginal) => {
  const actual = await importOriginal<TranscriptionModelsModule>();
  return {
    ...actual,
    servedTranscriptionModel: (id: string | null) =>
      id === CONSOLE_MODEL.id ? CONSOLE_MODEL : actual.servedTranscriptionModel(id),
  };
});
vi.mock('@/lib/server/platform-services', async (importOriginal) => ({
  ...(await importOriginal<PlatformServicesModule>()),
  chosenMediaModel: async () => mocks.chosenModel(),
}));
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

  requireEnv: vi.fn(() => 'sk-test-openai-key'),
  getOptionalEnv: vi.fn(() => undefined),
}));
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
vi.mock('@/lib/developer-api/project-spend', async (importOriginal) => ({
  ...(await importOriginal()),
  developerProjectSpendRefusal: async () => null,
}));
vi.mock('@/lib/services/managed-usage-attempts', async (importOriginal) => ({
  ...(await importOriginal<AttemptsModule>()),
  readManagedUsageAttempts: mocks.attempts,
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: (...args: unknown[]) => mocks.userScopedDb(...args),
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: (...args: unknown[]) => mocks.getSubscription(...args) },
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    assertTierUnitAllowance: (...args: unknown[]) => mocks.assertTierUnitAllowance(...args),
  };
});
vi.mock('@/lib/voice/free-voice-allowance', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  grantFreeVoiceSeconds: (...args: unknown[]) => mocks.grantFree(...args),
  settleFreeVoiceSeconds: (...args: unknown[]) => mocks.settleFree(...args),
  settleFreeDictationSeconds: (...args: unknown[]) => mocks.settleDictation(...args),
}));
vi.mock('@/app/api/voice/live/sessions/lib/voice-session-reconcile', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  settleAbandonedVoiceSessions: (...args: unknown[]) => mocks.sweep(...args),
}));
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  recordSettledProviderCost: (...args: unknown[]) => mocks.providerCost(...args),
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

import { getClerkAuthUser } from '@/lib/api-auth';
import { logger } from '@/lib/logger';

const {
  POST,
  appendTranscriptionKeywords,
  audioMimeEssence,
  audioMinuteCostMicrousd,
  estimateAudioSeconds,
  estimateTranscriptionCostCents,
  estimateTranscriptionCostMicrousd,
  readTranscriptionKeywords,
  reserveTranscriptionCostMicrousd,
  settleTranscription,
  settleTranscriptionTokens,
} = await import('./route');

const RECORDER_WEBM_TYPE = 'audio/webm;codecs=opus';
const { webmOpus } = await import('@/lib/voice/__tests__/audio-fixtures');

function transcriptionRequest(
  headers: Record<string, string> = {},
  mimeType = 'audio/webm',
  bytes?: Uint8Array,
  model?: string,
): NextRequest {
  const webmMagic = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]);
  const content = bytes ?? new Uint8Array([...webmMagic, ...new Uint8Array(32)]);
  const body = new FormData();
  body.append('file', new Blob([content.slice().buffer], { type: mimeType }), 'a.webm');
  if (model) body.append('model', model);
  return new NextRequest('http://localhost/api/llm/v1/audio/transcriptions', {
    method: 'POST',
    body,
    headers: { authorization: 'Bearer session-token', ...headers },
  });
}

function providerReturns(payload: unknown) {
  mocks.fetch.mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(payload),
    headers: new Headers({ 'content-type': 'application/json' }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.userScopedDb.mockResolvedValue({
    db: { query: vi.fn() },
    userId: 'user-1',
    organizationId: null,
  });
  mocks.getSubscription.mockResolvedValue({ plan_tier: 'premium', status: 'active' });
  mocks.assertTierUnitAllowance.mockResolvedValue({
    unit: 'transcription_seconds',
    hardLimit: null,
    softLimit: null,
    consumed: 0,
    requested: 0,
    softLimitReached: false,
  });
  mocks.reserve.mockImplementation(
    async (input: { estimatedCostMicrousd: number; estimatedCostCents: number }) => ({
      db: { query: vi.fn() },
      userId: 'user-1',
      idempotencyKey: 'key-1',
      requestHash: 'hash-1',
      leaseToken: 'lease-1',
      estimatedCostMicrousd: input.estimatedCostMicrousd,
      estimatedCostCents: input.estimatedCostCents,
    }),
  );
  mocks.finalize.mockResolvedValue({ requestStatus: 'completed', operationResult: 'finalized' });
  mocks.providerStarted.mockResolvedValue(undefined);
  mocks.clientDelivered.mockResolvedValue(undefined);
  mocks.grantFree.mockResolvedValue({ granted: true, grantedSeconds: 1, fresh: true });
  mocks.settleFree.mockResolvedValue(1);
  mocks.settleDictation.mockResolvedValue(1);
  mocks.providerCost.mockResolvedValue(undefined);
  mocks.sweep.mockResolvedValue(0);
  vi.stubGlobal('fetch', mocks.fetch);
});

describe('POST /api/llm/v1/audio/transcriptions, managed usage accounting', () => {
  it('reserves credits before any provider spend', async () => {
    providerReturns({ text: 'hello' });

    const response = await POST(transcriptionRequest());

    expect(response.status).toBe(200);
    expect(mocks.reserve).toHaveBeenCalledTimes(1);
    expect(mocks.reserve.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.fetch.mock.invocationCallOrder[0]!,
    );
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.sweep).not.toHaveBeenCalled();
    expect(mocks.settleFree).not.toHaveBeenCalled();
    expect(mocks.providerCost).not.toHaveBeenCalled();
    expect(mocks.reserve.mock.calls[0]![0]).toMatchObject({
      userId: 'user-1',
      provider: TRANSCRIPTION_MODEL.provider,
      model: TRANSCRIPTION_MODEL.id,
      planTier: 'premium',
    });
    expect(
      (mocks.reserve.mock.calls[0]![0] as { estimatedCostMicrousd: number }).estimatedCostMicrousd,
    ).toBeGreaterThan(0);
  });

  it('runs the model of the founder’s console for an app, which names only the usual one', async () => {
    providerReturns({ text: 'hello' });
    mocks.chosenModel.mockReturnValue(CONSOLE_MODEL.id);

    await POST(transcriptionRequest({}, 'audio/webm', undefined, TRANSCRIPTION_MODEL.id));
    expect(mocks.reserve.mock.lastCall![0]).toMatchObject({ model: CONSOLE_MODEL.id });

    await POST(transcriptionRequest());
    expect(mocks.reserve.mock.lastCall![0]).toMatchObject({ model: CONSOLE_MODEL.id });
  });

  it('keeps the model a developer names, and the usual one when the chosen one cannot run', async () => {
    providerReturns({ text: 'hello' });
    mocks.chosenModel.mockReturnValue(CONSOLE_MODEL.id);
    await POST(
      transcriptionRequest(
        { authorization: 'Bearer sk_live_abc123' },
        'audio/webm',
        undefined,
        TRANSCRIPTION_MODEL.id,
      ),
    );
    expect(mocks.reserve.mock.lastCall![0]).toMatchObject({ model: TRANSCRIPTION_MODEL.id });

    mocks.chosenModel.mockReturnValue('no-such-model');
    await POST(transcriptionRequest());
    expect(mocks.reserve.mock.lastCall![0]).toMatchObject({ model: TRANSCRIPTION_MODEL.id });
  });

  it('records the estimated audio seconds on the outstanding reservation for the monthly allowance', async () => {
    providerReturns({ text: 'hello' });

    await POST(transcriptionRequest());

    const { reservedUsage } = mocks.reserve.mock.calls[0]![0] as {
      reservedUsage: { operation: string; estimatedAudioSeconds: number };
    };
    expect(reservedUsage.operation).toBe('transcription');
    expect(reservedUsage.estimatedAudioSeconds).toBeGreaterThan(0);
  });

  it('settles the reservation from the provider-reported token usage', async () => {
    providerReturns({
      text: 'hello',
      usage: { type: 'tokens', input_tokens: 400_000, output_tokens: 100_000 },
    });

    await POST(transcriptionRequest());

    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    expect(mocks.finalize.mock.calls[0]![0]).toMatchObject({
      outcome: 'completed',
      actualCostMicrousd: estimateTranscriptionCostMicrousd(TRANSCRIPTION_MODEL, 400_000, 100_000),
      usage: {
        operation: 'transcription',
        model: TRANSCRIPTION_MODEL.id,
        inputTokens: 400_000,
        outputTokens: 100_000,
        usageSource: 'provider_tokens',
      },
    });
    expect(mocks.clientDelivered).toHaveBeenCalledTimes(1);
  });

  it('voids the reservation when the provider rejects the audio', async () => {
    mocks.fetch.mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => 'Invalid audio format',
      headers: new Headers({ 'content-type': 'application/json' }),
    });

    const response = await POST(transcriptionRequest());

    expect(response.status).toBe(400);
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    expect(mocks.finalize.mock.calls[0]![0]).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
      usage: { operation: 'transcription', reason: 'provider_failed' },
    });
  });

  it('voids the reservation when the provider call throws', async () => {
    mocks.fetch.mockRejectedValue(new Error('socket hang up'));

    await expect(POST(transcriptionRequest())).resolves.toBeDefined();

    expect(mocks.finalize.mock.calls[0]![0]).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
      usage: { reason: 'provider_unreachable' },
    });
  });

  it('spends nothing at the provider when the reservation is declined', async () => {
    const { ManagedUsageRequestError } =
      await import('@/lib/services/managed-usage-request-service');
    mocks.reserve.mockRejectedValue(
      new ManagedUsageRequestError('no credits', 402, 'insufficient_credits'),
    );

    const response = await POST(transcriptionRequest());

    expect(response.status).toBe(402);
    expect(mocks.fetch).not.toHaveBeenCalled();
    const body = (await response.json()) as { error: { code: string; type: string } };
    expect(body.error.code).toBe('insufficient_credits');
    expect(body.error.type).toBe('insufficient_quota');
  });

  it('words a declined reservation for the account and carries its recovery', async () => {
    const { ManagedUsageRequestError } =
      await import('@/lib/services/managed-usage-request-service');
    mocks.reserve.mockRejectedValue(
      new ManagedUsageRequestError(
        'Plan usage is used up. Wait for the reset.',
        402,
        'insufficient_credits',
      ),
    );
    accountRefusal.wording.mockImplementationOnce(async () => ({
      error: new ManagedUsageRequestError('Worded for this account.', 402, 'insufficient_credits'),
      recovery: { action: 'top_up', href: '/settings/billing' },
    }));

    const response = await POST(transcriptionRequest());

    const body = (await response.json()) as { error: { message: string; recovery: unknown } };
    expect(body.error.message).toBe('Worded for this account.');
    expect(body.error.recovery).toEqual({ action: 'top_up', href: '/settings/billing' });
  });

  it('bills and transcribes for a developer API key, not just a session', async () => {
    providerReturns({ text: 'hello' });

    const response = await POST(transcriptionRequest({ authorization: 'Bearer sk_live_abc123' }));

    expect(response.status).toBe(200);
    expect(mocks.reserve).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it('honours a caller-supplied Idempotency-Key and rejects a malformed one', async () => {
    providerReturns({ text: 'hello' });

    await POST(transcriptionRequest({ 'Idempotency-Key': 'agi.transcription.web.abc123' }));
    expect(mocks.reserve.mock.calls[0]![0]).toMatchObject({
      idempotencyKey: 'agi.transcription.web.abc123',
    });

    vi.clearAllMocks();
    const response = await POST(transcriptionRequest({ 'Idempotency-Key': 'short' }));
    expect(response.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe('POST /api/llm/v1/audio/transcriptions, on the Free monthly voice allowance', () => {
  const IDEMPOTENCY_KEY = 'agi.transcription.web.abc123';
  const ALLOWANCE_RESET = '2026-11-01T00:00:00.000Z';

  function isProviderCall(call: unknown[]): boolean {
    return String(call[0]).includes('audio/transcriptions');
  }

  function providerCalls(): unknown[][] {
    return mocks.fetch.mock.calls.filter(isProviderCall);
  }

  beforeEach(() => {
    mocks.getSubscription.mockResolvedValue({ plan_tier: 'free', status: 'active' });
  });

  it('grants the estimated seconds, settles them and records the cost with nothing charged', async () => {
    providerReturns({
      text: 'hello',
      usage: { type: 'tokens', input_tokens: 400, output_tokens: 100 },
    });

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(200);
    expect(mocks.grantFree).toHaveBeenCalledTimes(1);
    const grant = mocks.grantFree.mock.calls[0]![0] as { seconds: number };
    expect(grant).toMatchObject({
      userId: 'user-1',
      sessionId: IDEMPOTENCY_KEY,
      use: 'dictation',
      grantKey: 'recording',
      limitSeconds: 600,
    });
    expect(grant.seconds).toBeGreaterThan(0);
    expect(mocks.settleFree).not.toHaveBeenCalled();
    expect(mocks.settleDictation).toHaveBeenCalledTimes(1);
    expect(mocks.settleDictation.mock.calls[0]![0]).toMatchObject({
      userId: 'user-1',
      sessionId: IDEMPOTENCY_KEY,
      usedSeconds: grant.seconds,
    });
    expect(mocks.providerCost).toHaveBeenCalledTimes(1);
    expect(mocks.providerCost.mock.calls[0]![0]).toMatchObject({
      userId: 'user-1',
      provider: String(TRANSCRIPTION_MODEL.provider),
      model: TRANSCRIPTION_MODEL.id,
      customerCanonicalMicrousd: 0,
      sourceRef: `free_voice_allowance:user-1:${IDEMPOTENCY_KEY}`,
      usage: expect.objectContaining({
        operation: 'transcription',
        funding: 'free_voice_allowance',
        estimatedAudioSeconds: grant.seconds,
        inputTokens: 400,
        outputTokens: 100,
      }),
    });
    const cost = mocks.providerCost.mock.calls[0]![0] as {
      actualCostCents: number;
      providerEstimatedCostMicrousd: number;
    };
    expect(cost.providerEstimatedCostMicrousd).toBeGreaterThan(0);
    expect(cost.providerEstimatedCostMicrousd).toBeLessThan(10_000);
    expect(cost.providerEstimatedCostMicrousd % 10_000).not.toBe(0);
    expect(cost.actualCostCents).toBe(Math.round(cost.providerEstimatedCostMicrousd / 10_000));
    expect(mocks.assertTierUnitAllowance).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.providerStarted).not.toHaveBeenCalled();
    expect(mocks.finalize).not.toHaveBeenCalled();
    expect(mocks.clientDelivered).not.toHaveBeenCalled();
  });

  it('settles a low-bitrate recording at the provider-reported duration when it outruns the size estimate', async () => {
    const providerSeconds = 1_500.2;
    providerReturns({ text: 'hello', usage: { type: 'duration', seconds: providerSeconds } });

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(200);
    const grant = mocks.grantFree.mock.calls[0]![0] as { seconds: number };
    expect(grant.seconds).toBeLessThan(providerSeconds);
    expect(mocks.settleFree).not.toHaveBeenCalled();
    expect(mocks.settleDictation).toHaveBeenCalledTimes(1);
    expect(mocks.settleDictation.mock.calls[0]![0]).toMatchObject({
      sessionId: IDEMPOTENCY_KEY,
      usedSeconds: Math.ceil(providerSeconds),
    });
  });

  it.each([
    ['a low-bitrate', 15],
    ['an honest 32 kb/s', 80],
  ])(
    'counts %s Opus recording on a token-billed model at its decoded length',
    async (_, packetBytes) => {
      const recording = webmOpus({ packets: 3_000, packetBytes });
      providerReturns({
        text: 'hello',
        usage: { type: 'tokens', input_tokens: 400, output_tokens: 100 },
      });

      const response = await POST(
        transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }, RECORDER_WEBM_TYPE, recording),
      );

      expect(response.status).toBe(200);
      expect(mocks.grantFree.mock.calls[0]![0]).toMatchObject({ seconds: 60 });
      expect(mocks.settleDictation.mock.calls[0]![0]).toMatchObject({ usedSeconds: 60 });
    },
  );

  it('counts an unreadable recording at the lowest Opus rate', async () => {
    const lowBitrateOpus = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Uint8Array(59_996)]);
    const opusFloorSeconds = Math.ceil(lowBitrateOpus.length / 750);
    providerReturns({
      text: 'hello',
      usage: { type: 'tokens', input_tokens: 400, output_tokens: 100 },
    });

    const response = await POST(
      transcriptionRequest(
        { 'Idempotency-Key': IDEMPOTENCY_KEY },
        RECORDER_WEBM_TYPE,
        lowBitrateOpus,
      ),
    );

    expect(response.status).toBe(200);
    expect(opusFloorSeconds).toBeGreaterThan(
      estimateAudioSeconds(lowBitrateOpus.length, 'audio/webm'),
    );
    expect(mocks.grantFree.mock.calls[0]![0]).toMatchObject({ seconds: opusFloorSeconds });
    expect(mocks.settleDictation.mock.calls[0]![0]).toMatchObject({
      usedSeconds: opusFloorSeconds,
    });
  });

  it('keeps the paid reservation on the cost estimate, not the free allowance floor', async () => {
    mocks.getSubscription.mockResolvedValue({ plan_tier: 'premium', status: 'active' });
    const bytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Uint8Array(59_996)]);
    providerReturns({ text: 'hello' });

    const response = await POST(transcriptionRequest({}, RECORDER_WEBM_TYPE, bytes));

    expect(response.status).toBe(200);
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.reserve.mock.calls[0]![0]).toMatchObject({
      reservedUsage: { estimatedAudioSeconds: estimateAudioSeconds(bytes.length, 'audio/webm') },
    });
  });

  it('keeps the size estimate when the provider-reported duration is shorter', async () => {
    const bytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Uint8Array(20_000)]);
    providerReturns({ text: 'hello', usage: { type: 'duration', seconds: 1 } });

    const response = await POST(
      transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }, 'audio/webm', bytes),
    );

    expect(response.status).toBe(200);
    const grant = mocks.grantFree.mock.calls[0]![0] as { seconds: number };
    expect(grant.seconds).toBeGreaterThan(1);
    expect(mocks.settleDictation.mock.calls[0]![0]).toMatchObject({ usedSeconds: grant.seconds });
  });

  it('settles on the size estimate when the provider reports no usage', async () => {
    providerReturns({ text: 'hello' });

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(200);
    const grant = mocks.grantFree.mock.calls[0]![0] as { seconds: number };
    expect(mocks.settleDictation.mock.calls[0]![0]).toMatchObject({ usedSeconds: grant.seconds });
  });

  it('refuses a developer API key on the Free plan before any grant or provider spend', async () => {
    providerReturns({ text: 'hello' });

    const response = await POST(
      transcriptionRequest({
        authorization: 'Bearer sk_live_abc123',
        'Idempotency-Key': IDEMPOTENCY_KEY,
      }),
    );

    expect(response.status).toBe(403);
    const body = (await response.json()) as {
      error: { code: string; requiredTier: string; type: string };
    };
    expect(body.error).toMatchObject({
      code: 'managed_api_plan_required',
      requiredTier: 'premium',
      type: 'invalid_request_error',
    });
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.sweep).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(providerCalls()).toHaveLength(0);
  });

  it('settles abandoned calls before the allowance is granted, on the plan backend', async () => {
    providerReturns({ text: 'hello' });

    await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(mocks.sweep).toHaveBeenCalledTimes(1);
    expect(mocks.sweep.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.grantFree.mock.invocationCallOrder[0]!,
    );
    const sweep = mocks.sweep.mock.calls[0]![0] as {
      userId: string;
      backendModelFor: () => Promise<string>;
    };
    expect(sweep.userId).toBe('user-1');
    expect(await sweep.backendModelFor()).toBe(getRoutingSlotModel('voice_live_backend_free'));
  });

  it('still grants when the sweep of abandoned calls fails', async () => {
    providerReturns({ text: 'hello' });
    mocks.sweep.mockRejectedValue(new Error('sweep failed'));

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(200);
    expect(mocks.grantFree).toHaveBeenCalledTimes(1);
  });

  it('grants before the provider is called', async () => {
    providerReturns({ text: 'hello' });

    await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    const providerCallIndex = mocks.fetch.mock.calls.findIndex(isProviderCall);
    expect(providerCalls()).toHaveLength(1);
    expect(mocks.grantFree.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.fetch.mock.invocationCallOrder[providerCallIndex]!,
    );
  });

  it('refuses with the month reset once the allowance is used and calls no provider', async () => {
    mocks.grantFree.mockResolvedValue({
      granted: false,
      reason: 'allowance_used',
      resetsAt: ALLOWANCE_RESET,
    });

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('voice_minutes_monthly_limit_reached');
    expect(providerCalls()).toHaveLength(0);
    expect(mocks.settleFree).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
  });

  it('answers a recording that was already transcribed as a replay and calls no provider', async () => {
    mocks.grantFree.mockResolvedValue({
      granted: false,
      reason: 'session_settled',
      resetsAt: ALLOWANCE_RESET,
    });

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'idempotency_replay',
    );
    expect(providerCalls()).toHaveLength(0);
  });

  it('answers a recording already being transcribed as in progress and calls no provider', async () => {
    mocks.grantFree.mockResolvedValue({ granted: true, grantedSeconds: 1, fresh: false });

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'idempotency_in_progress',
    );
    expect(providerCalls()).toHaveLength(0);
    expect(mocks.settleFree).not.toHaveBeenCalled();
  });

  it('settles the grant at zero seconds when the provider rejects the audio', async () => {
    mocks.fetch.mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => 'Invalid audio format',
      headers: new Headers({ 'content-type': 'application/json' }),
    });

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(400);
    expect(mocks.settleFree).toHaveBeenCalledTimes(1);
    expect(mocks.settleFree.mock.calls[0]![0]).toMatchObject({
      sessionId: IDEMPOTENCY_KEY,
      usedSeconds: 0,
    });
    expect(mocks.providerCost).not.toHaveBeenCalled();
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('settles the grant at zero seconds when the provider call throws', async () => {
    mocks.fetch.mockRejectedValue(new Error('socket hang up'));

    await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(mocks.settleFree).toHaveBeenCalledTimes(1);
    expect(mocks.settleFree.mock.calls[0]![0]).toMatchObject({ usedSeconds: 0 });
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('answers 503 when the grant cannot be written and calls no provider', async () => {
    mocks.grantFree.mockRejectedValue(new Error('usage store down'));

    const response = await POST(transcriptionRequest({ 'Idempotency-Key': IDEMPOTENCY_KEY }));

    expect(response.status).toBe(503);
    expect(providerCalls()).toHaveLength(0);
  });
});

describe('tenant scope on the reservation', () => {
  it('reserves on the tenant-scoped handle the reservation function requires', async () => {
    providerReturns({ text: 'hello' });
    const scopedQuery = vi.fn();
    mocks.userScopedDb.mockResolvedValue({
      db: { query: scopedQuery },
      userId: 'user-1',
      organizationId: null,
    });

    await POST(transcriptionRequest());

    expect(mocks.userScopedDb).toHaveBeenCalledWith(expect.anything(), {
      apiKeyScope: 'inference:write',
    });
    expect(mocks.reserve.mock.calls[0]![0]).toMatchObject({ db: { query: scopedQuery } });
  });

  it('spends nothing when the scoped handle resolves a different tenant', async () => {
    mocks.userScopedDb.mockResolvedValue({
      db: { query: vi.fn() },
      userId: 'someone-else',
      organizationId: null,
    });

    const response = await POST(transcriptionRequest());

    expect(response.status).toBe(403);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe('accepted audio containers', () => {
  it('accepts the codec-parameterised type a browser MediaRecorder produces', async () => {
    providerReturns({ text: 'hello' });

    const response = await POST(transcriptionRequest({}, RECORDER_WEBM_TYPE));

    expect(response.status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it('puts no malware round trip in front of dictation, only the provider call', async () => {
    vi.stubEnv('UPLOAD_SCAN_WEBHOOK_URL', 'https://scanner.example.test/scan');
    providerReturns({ text: 'hello' });
    try {
      const response = await POST(transcriptionRequest({}, RECORDER_WEBM_TYPE));

      expect(response.status).toBe(200);
      expect(mocks.fetch).toHaveBeenCalledTimes(1);
      const [target] = mocks.fetch.mock.calls[0] as [string | URL | Request];
      expect(String(target)).not.toContain('scanner.example.test');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('still refuses audio whose bytes are an executable, with no scanner configured', async () => {
    const executable = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);

    const response = await POST(transcriptionRequest({}, RECORDER_WEBM_TYPE, executable));

    expect(response.status).toBe(415);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('takes the published TypeScript sample, whose library sends no file type', async () => {
    providerReturns({ text: 'hello' });
    const folder = mkdtempSync(join(tmpdir(), 'transcription-'));
    const recording = join(folder, 'meeting.m4a');
    writeFileSync(
      recording,
      Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A '), Buffer.alloc(32)]),
    );
    try {
      const client = new OpenAI({
        apiKey: 'session-token',
        baseURL: 'http://localhost/api/llm/v1',
        maxRetries: 0,
        dangerouslyAllowBrowser: true,
        fetch: async (url, init) =>
          POST(new NextRequest(String(url), { ...init, duplex: 'half' } as RequestInitLike)),
      });
      const result = await client.audio.transcriptions.create({
        file: createReadStream(recording),
        model: 'auto',
      });
      expect(result.text).toBe('hello');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
    const [, sent] = mocks.fetch.mock.calls[0] as [unknown, { body: FormData }];
    const forwarded = sent.body.get('file') as File;
    expect(forwarded.name).toBe('meeting.m4a');
    expect(forwarded.type).toBe('audio/mp4');
  });

  it('still refuses an undeclared file whose bytes are not audio', async () => {
    const response = await POST(
      transcriptionRequest({}, 'application/octet-stream', new Uint8Array(64)),
    );

    expect(response.status).toBe(415);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('still rejects a container outside the allowlist', async () => {
    const response = await POST(transcriptionRequest({}, 'video/mp2t'));

    expect(response.status).toBe(415);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('reduces a media type to its lowercase essence', () => {
    expect(audioMimeEssence(RECORDER_WEBM_TYPE)).toBe('audio/webm');
    expect(audioMimeEssence('AUDIO/WAV ; charset=binary')).toBe('audio/wav');
    expect(audioMimeEssence('')).toBe('');
  });
});

describe('a model billed by the audio minute', () => {
  const USD_PER_MINUTE = 0.6;
  const MICROUSD_PER_SECOND = 10_000;
  const RECORDED_SECONDS = 6;
  const PACKETS_PER_SECOND = 50;
  const PER_MINUTE_MODEL = { inputCost: 0, outputCost: 0, audioPerMinuteCost: USD_PER_MINUTE };
  const audio = { estimatedSeconds: 90, measuredSeconds: 12.5 };

  beforeEach(() => {
    Object.assign(TRANSCRIPTION_MODEL, {
      audioPerMinuteCost: USD_PER_MINUTE,
      transcriptionLanguageField: 'languages',
    });
  });

  afterEach(() => {
    delete TRANSCRIPTION_MODEL.audioPerMinuteCost;
    delete TRANSCRIPTION_MODEL.transcriptionLanguageField;
  });

  function recording(): Uint8Array {
    return webmOpus({ packets: RECORDED_SECONDS * PACKETS_PER_SECOND, packetBytes: 40 });
  }

  it('prices the length of the recording, rounded up to a microdollar', () => {
    expect(audioMinuteCostMicrousd(USD_PER_MINUTE, 60)).toBe(600_000);
    expect(audioMinuteCostMicrousd(0.0001, 0.1)).toBe(1);
    expect(audioMinuteCostMicrousd(USD_PER_MINUTE, 0)).toBe(0);
  });

  it('settles on the provider length, then the decoded length, then the size bound', () => {
    expect(settleTranscription(PER_MINUTE_MODEL, { usage: { seconds: 30 } }, audio)).toEqual({
      costMicrousd: 30 * MICROUSD_PER_SECOND,
      source: 'provider_duration',
      usage: { billedAudioSeconds: 30 },
    });
    expect(settleTranscription(PER_MINUTE_MODEL, { text: 'hi' }, audio)).toEqual({
      costMicrousd: 12.5 * MICROUSD_PER_SECOND,
      source: 'measured_duration',
      usage: { billedAudioSeconds: 12.5 },
    });
    expect(
      settleTranscription(PER_MINUTE_MODEL, undefined, { ...audio, measuredSeconds: null }),
    ).toEqual({
      costMicrousd: 90 * MICROUSD_PER_SECOND,
      source: 'estimated_duration',
      usage: { billedAudioSeconds: 90 },
    });
  });

  it('never prices one from a token count', () => {
    expect(
      settleTranscription(
        PER_MINUTE_MODEL,
        { usage: { input_tokens: 400_000, output_tokens: 100_000 } },
        audio,
      ).source,
    ).toBe('measured_duration');
  });

  it('reserves the size bound and settles the reported length', async () => {
    providerReturns({ text: 'hello', usage: { type: 'duration', seconds: RECORDED_SECONDS } });
    const bytes = recording();

    const response = await POST(transcriptionRequest({}, RECORDER_WEBM_TYPE, bytes));

    expect(response.status).toBe(200);
    expect(mocks.reserve.mock.calls[0]![0]).toMatchObject({
      estimatedCostMicrousd: audioMinuteCostMicrousd(
        USD_PER_MINUTE,
        estimateAudioSeconds(bytes.length, 'audio/webm'),
      ),
    });
    const settled = mocks.finalize.mock.calls[0]![0];
    expect(settled).toMatchObject({
      outcome: 'completed',
      actualCostMicrousd: RECORDED_SECONDS * MICROUSD_PER_SECOND,
      usage: { billedAudioSeconds: RECORDED_SECONDS, usageSource: 'provider_duration' },
    });
    expect(settled.usage).not.toHaveProperty('inputTokens');
  });

  it('sends a language hint once, under the name the model takes', async () => {
    providerReturns({ text: 'bonjour', usage: { type: 'duration', seconds: 1 } });
    const body = new FormData();
    body.append('file', new Blob([recording().slice().buffer], { type: 'audio/webm' }), 'a.webm');
    body.append('language', 'fr');
    await POST(
      new NextRequest('http://localhost/api/llm/v1/audio/transcriptions', {
        method: 'POST',
        body,
        headers: { authorization: 'Bearer session-token' },
      }),
    );
    const sent = mocks.fetch.mock.calls[0]![1].body as FormData;
    expect(sent.getAll('languages[]')).toEqual(['fr']);
    expect(sent.has('language')).toBe(false);
  });
});

describe('transcription cost model', () => {
  it('bounds duration by the lowest plausible byte rate for the container', () => {
    expect(estimateAudioSeconds(0, 'audio/webm')).toBe(1);
    expect(estimateAudioSeconds(20_000, 'audio/webm')).toBe(10);
    expect(estimateAudioSeconds(80_000, 'audio/wav')).toBe(10);
  });

  it('grants the uncompressed byte rate only when the magic bytes agree with the declared type', () => {
    const wavHead = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
    const mp3Head = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(estimateAudioSeconds(80_000, 'audio/wav', wavHead)).toBe(10);
    expect(estimateAudioSeconds(80_000, 'audio/wav', mp3Head)).toBe(40);
    expect(estimateAudioSeconds(80_000, 'audio/mpeg', wavHead)).toBe(40);
  });

  it('prefers provider tokens, then provider duration, then the size-derived bound', () => {
    expect(
      settleTranscriptionTokens({ usage: { input_tokens: 10, output_tokens: 3 } }, 99),
    ).toEqual({ inputTokens: 10, outputTokens: 3, source: 'provider_tokens' });
    expect(settleTranscriptionTokens({ usage: { type: 'duration', seconds: 2 } }, 99)).toEqual({
      inputTokens: 34,
      outputTokens: 8,
      source: 'provider_duration',
    });
    expect(settleTranscriptionTokens({ text: 'hi' }, 3)).toEqual({
      inputTokens: 51,
      outputTokens: 12,
      source: 'estimated_duration',
    });
  });

  it('never settles a billed request at zero cents', () => {
    expect(estimateTranscriptionCostCents(TRANSCRIPTION_MODEL, 1, 0)).toBe(1);
    // The ledger no longer floors: one token is priced at what it costs.
    expect(estimateTranscriptionCostMicrousd(TRANSCRIPTION_MODEL, 1, 0)).toBeLessThan(10_000);
    expect(estimateTranscriptionCostMicrousd(TRANSCRIPTION_MODEL, 1, 0)).toBeGreaterThan(0);
    expect(estimateTranscriptionCostCents({ inputCost: 0, outputCost: 0 }, 1_000, 1_000)).toBe(0);
  });
});

describe('POST /api/llm/v1/audio/transcriptions, adult eligibility', () => {
  const LEGACY_MINIMUM_AGE = 13;

  function expectNothingReservedOrSent() {
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.providerStarted).not.toHaveBeenCalled();
    expect(mocks.grantFree).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  }

  it.each([
    ['has never been asked its age', null, null],
    ['was admitted under the earlier 13 and over rule', 'eligible', LEGACY_MINIMUM_AGE],
  ])('refuses a signed-in client that %s, reserving and sending nothing', async (_l, o, m) => {
    ageDecision.row = { adult_eligibility_outcome: o, adult_eligibility_minimum_age: m };
    providerReturns({ text: 'hello' });

    const response = await POST(transcriptionRequest());

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string }; review_url: string };
    expect(body.error.code).toBe('age_confirmation_required');
    expect(body.review_url).toBe('http://localhost/login/complete?redirectTo=%2Fchat');
    expect(ageDecision.asked).toEqual(['user-1']);
    expectNothingReservedOrSent();
  });

  it('refuses an account that declared an age under the minimum', async () => {
    ageDecision.row = {
      adult_eligibility_outcome: 'ineligible',
      adult_eligibility_minimum_age: 18,
    };

    const response = await POST(transcriptionRequest());

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'age_ineligible',
    );
    expectNothingReservedOrSent();
  });

  it('refuses with 503 when the decision cannot be read', async () => {
    ageDecision.unreadable = true;

    const response = await POST(transcriptionRequest());

    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'age_eligibility_unavailable',
    );
    expectNothingReservedOrSent();
  });

  it.each([
    ['unconfirmed', null, null, 'age_confirmation_required'],
    ['legacy', 'eligible', LEGACY_MINIMUM_AGE, 'age_confirmation_required'],
    ['ineligible', 'ineligible', 18, 'age_ineligible'],
  ])(
    'refuses a developer API key whose account is %s, reserving and sending nothing',
    async (_l, o, m, code) => {
      ageDecision.row = { adult_eligibility_outcome: o, adult_eligibility_minimum_age: m };
      vi.mocked(getClerkAuthUser).mockResolvedValueOnce({ userId: 'user-1', apiKeyId: 'key-1' });
      providerReturns({ text: 'hello' });

      const response = await POST(transcriptionRequest({ authorization: 'Bearer sk_live_abc123' }));

      expect(response.status).toBe(403);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(code);
      expect(ageDecision.asked).toEqual(['user-1']);
      expectNothingReservedOrSent();
    },
  );

  it('refuses a developer API key with 503 when the decision cannot be read', async () => {
    ageDecision.unreadable = true;
    vi.mocked(getClerkAuthUser).mockResolvedValueOnce({ userId: 'user-1', apiKeyId: 'key-1' });

    const response = await POST(transcriptionRequest({ authorization: 'Bearer sk_live_abc123' }));

    expect(response.status).toBe(503);
    expectNothingReservedOrSent();
  });

  it('serves a developer API key whose account has a current 18 and over decision', async () => {
    vi.mocked(getClerkAuthUser).mockResolvedValueOnce({ userId: 'user-1', apiKeyId: 'key-1' });
    providerReturns({ text: 'hello' });

    const response = await POST(transcriptionRequest({ authorization: 'Bearer sk_live_abc123' }));

    expect(response.status).toBe(200);
    expect(ageDecision.asked).toEqual(['user-1']);
    expect(mocks.reserve).toHaveBeenCalledTimes(1);
  });

  it('runs a new attempt when a developer API key resends a request that failed', async () => {
    vi.mocked(getClerkAuthUser).mockResolvedValueOnce({ userId: 'user-1', apiKeyId: 'key-1' });
    vi.mocked(getClerkAuthUser).mockResolvedValueOnce({ userId: 'user-1', apiKeyId: 'key-1' });
    providerReturns({ text: 'hello' });
    const key = 'my-app:recording-1';
    const released: unknown[] = [];
    mocks.attempts.mockImplementation(async () => released);
    const send = () =>
      POST(
        transcriptionRequest({
          authorization: 'Bearer sk_live_abc123',
          'Idempotency-Key': key,
        }),
      );
    await send();
    const { requestHash } = mocks.reserve.mock.calls[0]![0] as { requestHash: string };
    released.push({
      idempotency_key: key,
      status: 'released',
      request_hash: requestHash,
    });
    providerReturns({ text: 'hello' });
    await send();
    const retried = mocks.reserve.mock.calls[1]![0] as { idempotencyKey: string };
    expect(retried.idempotencyKey).not.toBe(key);
  });
});

describe('POST /api/llm/v1/audio/transcriptions, outside the proxy', () => {
  it('refuses a country where AGI is not offered before any reservation or provider spend', async () => {
    const response = await POST(transcriptionRequest({ 'x-vercel-ip-country': 'IR' }));

    expect(response.status).toBe(451);
    expect(response.headers.get('x-agi-region-block')).toBe('IR');
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'REGION_UNAVAILABLE',
    );
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('refuses an excluded region of Ukraine and serves the rest of it', async () => {
    const refused = await POST(
      transcriptionRequest({ 'x-vercel-ip-country': 'UA', 'x-vercel-ip-country-region': '43' }),
    );
    expect(refused.status).toBe(451);

    providerReturns({ text: 'hello' });
    const served = await POST(
      transcriptionRequest({ 'x-vercel-ip-country': 'UA', 'x-vercel-ip-country-region': '30' }),
    );
    expect(served.status).toBe(200);
  });
});

describe('words to expect in a recording', () => {
  const WORDS = ['Siobhan', 'useEffect'];

  afterEach(() => {
    TRANSCRIPTION_MODEL.transcriptionKeywordsField = 'prompt';
  });

  function withWords(words: readonly string[]): NextRequest {
    const body = new FormData();
    const content = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Uint8Array(32)]);
    body.append('file', new Blob([content.slice().buffer], { type: 'audio/webm' }), 'a.webm');
    for (const word of words) body.append('keywords[]', word);
    return new NextRequest('http://localhost/api/llm/v1/audio/transcriptions', {
      method: 'POST',
      body,
      headers: { authorization: 'Bearer session-token' },
    });
  }

  const forwarded = () => (mocks.fetch.mock.calls[0]![1] as { body: FormData }).body;
  const reserved = (call = 0) =>
    mocks.reserve.mock.calls[call]![0] as { requestHash: string; estimatedCostMicrousd: number };

  it('go as the prompt on the current model, which documents no keyword list', async () => {
    providerReturns({ text: 'hello' });

    expect((await POST(withWords(WORDS))).status).toBe(200);

    expect(forwarded().get('prompt')).toBe('Siobhan, useEffect');
    expect(forwarded().getAll('keywords[]')).toEqual([]);
  });

  it('go as one keyword each on a model that takes a list', async () => {
    TRANSCRIPTION_MODEL.transcriptionKeywordsField = 'keywords';
    providerReturns({ text: 'hello' });

    await POST(withWords(WORDS));

    expect(forwarded().getAll('keywords[]')).toEqual(WORDS);
    expect(forwarded().has('prompt')).toBe(false);
  });

  it('are not sent to a model that takes neither', async () => {
    delete TRANSCRIPTION_MODEL.transcriptionKeywordsField;
    providerReturns({ text: 'hello' });

    expect((await POST(withWords(WORDS))).status).toBe(200);

    expect(forwarded().has('prompt')).toBe(false);
    expect(forwarded().has('keywords[]')).toBe(false);
  });

  it('change the request fingerprint and the reserved cost', async () => {
    providerReturns({ text: 'hello' });
    const many = Array.from({ length: 60 }, (_, index) => `Terminology ${index}`);

    await POST(withWords([]));
    await POST(withWords(WORDS));
    await POST(withWords(many));

    const hashes = [reserved(0), reserved(1), reserved(2)].map((entry) => entry.requestHash);
    expect(new Set(hashes).size).toBe(3);
    expect(reserved(2).estimatedCostMicrousd).toBeGreaterThan(reserved(0).estimatedCostMicrousd);
  });

  it('cost nothing extra on a model billed by the minute, and count when no usage comes back', () => {
    const perMinute = { inputCost: 0, outputCost: 0, audioPerMinuteCost: 0.6 };
    expect(reserveTranscriptionCostMicrousd(perMinute, 60, 500)).toBe(600_000);
    expect(settleTranscriptionTokens(undefined, 10, 500).inputTokens).toBe(
      settleTranscriptionTokens(undefined, 10).inputTokens + 500,
    );
    expect(settleTranscriptionTokens({ usage: { input_tokens: 9 } }, 10, 500).inputTokens).toBe(9);
  });

  it('refuses too many or too long, and leaves out what the provider would reject', async () => {
    const words = (values: readonly string[]) => {
      const form = new FormData();
      for (const value of values) form.append('keywords[]', value);
      return readTranscriptionKeywords(form);
    };
    expect(words(Array(61).fill('word'))).toBeNull();
    expect(words(['x'.repeat(61)])).toBeNull();
    expect(words([' New\nYork ', '', 'Array<string>', 'New York'])).toEqual(['New York']);

    const response = await POST(withWords(Array(61).fill('word')));
    expect(response.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('are never logged, even when the provider quotes them back', async () => {
    mocks.fetch.mockResolvedValue({
      ok: false,
      status: 400,
      text: async () =>
        JSON.stringify({ error: { code: 'invalid_prompt', message: 'Siobhan is not allowed' } }),
      headers: new Headers({ 'content-type': 'application/json' }),
    });

    await POST(withWords(WORDS));

    const logged = JSON.stringify(
      Object.values(logger as unknown as Record<string, { mock?: { calls: unknown[] } }>).flatMap(
        (entry) => entry.mock?.calls ?? [],
      ),
    );
    expect(logged).toContain('invalid_prompt');
    expect(logged).not.toContain('Siobhan');
    expect(JSON.stringify([mocks.reserve.mock.calls, mocks.finalize.mock.calls])).not.toContain(
      'Siobhan',
    );
  });

  it('adds nothing to the form when there are none', () => {
    const form = new FormData();
    expect(appendTranscriptionKeywords(form, { transcriptionKeywordsField: 'prompt' }, [])).toBe(
      '',
    );
    expect([...form.keys()]).toEqual([]);
  });
});
