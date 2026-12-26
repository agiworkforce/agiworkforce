import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chargeMicrousdForProviderCost,
  getModelMetadataById,
  getRoutingSlotModel,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule1 = typeof import('@/lib/voice/live-voice-backend-cost');
type ScanModule2 = typeof import('@/lib/server/claimed-user-scope-db');
type ScanModule3 = typeof import('@/lib/voice/free-voice-allowance');
type ScanModule4 = typeof import('@/lib/services/cogs-ledger-service');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  finalize: vi.fn(),
  backendCost: vi.fn(),
  claimed: vi.fn(),
  settleFree: vi.fn(),
  providerCost: vi.fn(),
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  finalizeManagedUsageRequest: (...args: unknown[]) => mocks.finalize(...args),
}));
vi.mock('@/lib/voice/live-voice-backend-cost', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  recordLiveVoiceBackendCost: (...args: unknown[]) => mocks.backendCost(...args),
}));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  createClaimedUserScopedDb: (...args: unknown[]) => mocks.claimed(...args),
}));
vi.mock('@/lib/voice/free-voice-allowance', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  settleFreeVoiceSeconds: (...args: unknown[]) => mocks.settleFree(...args),
}));
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  recordSettledProviderCost: (...args: unknown[]) => mocks.providerCost(...args),
}));

import {
  liveSessionChargeMicrousd,
  liveSessionProviderCostMicrousd,
  liveVoiceBackendAllowanceMicrousd,
  liveVoiceBlockChargeMicrousd,
  LIVE_VOICE_BLOCK_SECONDS,
} from '@/lib/voice/live-voice-billing';
import { priceLiveVoiceBackend } from '@/lib/voice/live-voice-backend-cost';
import { voiceReservationIdentity } from '../voice-session-budget';
import { settleVoiceSession } from '../voice-session-settlement';
import type { VoiceSessionRecord } from '../voice-session-store';

const LIVE_MODEL = getRoutingSlotModel('voice_live');
const BACKEND = getRoutingSlotModel('voice_live_backend');
const BLOCK = liveVoiceBlockChargeMicrousd(LIVE_MODEL, BACKEND)!;

function record(
  spanSeconds: number,
  overrides: Partial<VoiceSessionRecord> = {},
): VoiceSessionRecord {
  const startedAt = Date.parse('2026-10-10T10:00:00.000Z');
  return {
    id: 'vs_1',
    userId: 'user-1',
    organizationId: null,
    conversationId: 'conv-1',
    provider: 'openai',
    providerSessionId: 'live_1',
    modelId: LIVE_MODEL,
    surface: 'web',
    voice: 'marin',
    language: null,
    pace: 1,
    activeTools: [],
    lastTurnId: null,
    status: 'closed',
    closeReason: 'close_requested',
    startedAt: new Date(startedAt).toISOString(),
    lastSeenAt: new Date(startedAt).toISOString(),
    closedAt: new Date(startedAt + spanSeconds * 1_000).toISOString(),
    fundedSeconds: null,
    providerEndedAt: null,
    providerEndResult: null,
    providerUsageSeconds: null,
    providerActiveSeconds: null,
    providerStandbySeconds: null,
    providerEndAttempts: 0,
    billedSeconds: null,
    settledAt: null,
    backendModelId: null,
    backendPriceModelId: null,
    meteredBackendUsage: [],
    backendReplyOpen: false,
    ...overrides,
  };
}

function ledgerHolding(reservedMicrousd: number) {
  return {
    query: vi.fn(async (sql: string) =>
      sql.includes('from public.managed_usage_requests request')
        ? [
            {
              reserved_microusd: reservedMicrousd,
              extension_status: null,
              extension_microusd: null,
            },
          ]
        : [],
    ),
  };
}

function finalized(): Record<string, unknown> {
  return mocks.finalize.mock.calls.at(-1)![0] as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.finalize.mockResolvedValue({});
  mocks.backendCost.mockResolvedValue(undefined);
  mocks.settleFree.mockResolvedValue(null);
  mocks.providerCost.mockResolvedValue(undefined);
});

describe('settleVoiceSession', () => {
  it('settles the minutes the record spans and the reported backend tokens, named by the record', async () => {
    const db = ledgerHolding(10 * BLOCK);
    const backend = { inputTokens: 40_000, outputTokens: 2_000 };

    const settlement = await settleVoiceSession({
      db: db as never,
      record: record(150),
      backendModelId: BACKEND,
      reason: 'close_requested',
      backend,
    });

    const backendCost = priceLiveVoiceBackend({
      provider: 'openai',
      backendModel: BACKEND,
      reported: backend,
    });
    expect(backendCost.totalMicrousd).toBeGreaterThan(
      liveVoiceBackendAllowanceMicrousd(150, BACKEND),
    );
    expect(settlement.billedSeconds).toBe(150);
    expect(settlement.actualCostMicrousd).toBe(
      liveSessionChargeMicrousd(150, LIVE_MODEL)! +
        chargeMicrousdForProviderCost(backendCost.totalMicrousd),
    );
    expect(finalized()).toMatchObject({
      ...voiceReservationIdentity('vs_1'),
      userId: 'user-1',
      outcome: 'completed',
      actualCostMicrousd: settlement.actualCostMicrousd,
      estimatedCostMicrousd: 10 * BLOCK,
      usage: expect.objectContaining({ operation: 'voice_live_session', billedSeconds: 150 }),
    });
    expect(mocks.backendCost).toHaveBeenCalledWith(
      expect.objectContaining({ backendModel: BACKEND, reported: [backend] }),
    );
  });

  it('bills the backend allowance when the tab reports less backend use than it (S-F88)', async () => {
    const settlement = await settleVoiceSession({
      db: ledgerHolding(3 * BLOCK) as never,
      record: record(150),
      backendModelId: BACKEND,
      reason: 'close_requested',
      backend: {},
    });

    expect(liveVoiceBackendAllowanceMicrousd(150, BACKEND)).toBeGreaterThan(0);
    expect(settlement.actualCostMicrousd).toBe(
      liveSessionChargeMicrousd(150, LIVE_MODEL)! +
        chargeMicrousdForProviderCost(liveVoiceBackendAllowanceMicrousd(150, BACKEND)),
    );
  });

  it('never bills past the blocks the session reserved', async () => {
    const settlement = await settleVoiceSession({
      db: ledgerHolding(2 * BLOCK) as never,
      record: record(600),
      backendModelId: BACKEND,
      reason: 'close_requested',
      backend: { inputTokens: 9_000_000, outputTokens: 9_000_000 },
    });

    expect(settlement.billedSeconds).toBe(2 * LIVE_VOICE_BLOCK_SECONDS);
    expect(settlement.actualCostMicrousd).toBe(2 * BLOCK);
  });
});

describe('settleVoiceSession with what the server metered', () => {
  const reply = {
    inputTokens: 60_000,
    outputTokens: 2_000,
    cachedTokens: 0,
    webSearchCalls: 4,
  };
  const metered = [{ backendModelId: BACKEND, ...reply }];
  const costOf = (backendModel: string, reported: typeof reply) =>
    priceLiveVoiceBackend({ provider: 'openai', backendModel, reported }).totalMicrousd;
  const meteredCost = costOf(BACKEND, reply);

  it('charges and records backend use the tab left out of its report', async () => {
    const settlement = await settleVoiceSession({
      db: ledgerHolding(BLOCK) as never,
      record: record(60, { fundedSeconds: 60, meteredBackendUsage: metered }),
      backendModelId: BACKEND,
      reason: 'close_requested',
      backend: {},
    });

    const used =
      liveSessionChargeMicrousd(60, LIVE_MODEL)! + chargeMicrousdForProviderCost(meteredCost);
    expect(used).toBeGreaterThan(BLOCK);
    expect(settlement.actualCostMicrousd).toBe(used);
    expect(finalized()).toMatchObject({
      actualCostMicrousd: used,
      usage: expect.objectContaining({ backendCostMicrousd: meteredCost }),
    });
    expect(mocks.backendCost).toHaveBeenCalledWith(expect.objectContaining({ reported: [reply] }));
  });

  it('reads a hold that grew for the backend as money, not as more funded minutes', async () => {
    const settlement = await settleVoiceSession({
      db: ledgerHolding(4 * BLOCK) as never,
      record: record(70, { fundedSeconds: 60, meteredBackendUsage: metered }),
      backendModelId: BACKEND,
      reason: 'funded_time_ended',
    });

    expect(settlement.billedSeconds).toBe(60);
  });

  it('never lets a report above the server count charge past the hold', async () => {
    const settlement = await settleVoiceSession({
      db: ledgerHolding(BLOCK) as never,
      record: record(60, {
        fundedSeconds: 60,
        meteredBackendUsage: [
          {
            backendModelId: BACKEND,
            ...reply,
            inputTokens: 100,
            outputTokens: 10,
            webSearchCalls: 0,
          },
        ],
      }),
      backendModelId: BACKEND,
      reason: 'close_requested',
      backend: { inputTokens: 9_000_000, outputTokens: 9_000_000 },
    });

    expect(settlement.actualCostMicrousd).toBe(BLOCK);
  });

  it('charges input the provider served from its cache at the cached rate', async () => {
    const usage = { ...reply, cachedTokens: 55_000, inputTokens: 200_000, outputTokens: 8_000 };
    const settle = async (cachedTokens: number) =>
      (
        await settleVoiceSession({
          db: ledgerHolding(BLOCK) as never,
          record: record(60, {
            fundedSeconds: 60,
            meteredBackendUsage: [{ backendModelId: BACKEND, ...usage, cachedTokens }],
          }),
          backendModelId: BACKEND,
          reason: 'close_requested',
        })
      ).actualCostMicrousd;

    const { inputCost, cached_input: cachedInputCost } = getModelMetadataById(BACKEND)!;
    expect(cachedInputCost).toBeLessThan(inputCost!);
    // Dollars per million tokens and microUSD per token are the same number.
    expect((await settle(0)) - (await settle(100_000))).toBeCloseTo(
      chargeMicrousdForProviderCost(100_000 * (inputCost! - cachedInputCost!)),
      -1,
    );
  });

  it('prices each reply on its own, so a long call is not read as one long prompt', async () => {
    const [tier] = getModelMetadataById(BACKEND)!.inputTokenPricingTiers!;
    const each = { ...reply, inputTokens: Math.ceil(tier!.thresholdTokens / 2) + 1 };
    const settlement = await settleVoiceSession({
      db: ledgerHolding(BLOCK) as never,
      record: record(60, {
        fundedSeconds: 60,
        meteredBackendUsage: [
          { backendModelId: BACKEND, ...each },
          { backendModelId: BACKEND, ...each },
        ],
      }),
      backendModelId: BACKEND,
      reason: 'close_requested',
    });

    expect(settlement.actualCostMicrousd).toBe(
      liveSessionChargeMicrousd(60, LIVE_MODEL)! +
        chargeMicrousdForProviderCost(2 * costOf(BACKEND, each)),
    );
  });

  it('charges and records each model for its own replies after a switch', async () => {
    const cheaper = getRoutingSlotModel('voice_live_backend_free');
    const onCheaper = { ...reply, inputTokens: 200_000 };
    expect(costOf(cheaper, onCheaper)).toBeLessThan(costOf(BACKEND, onCheaper));

    const settlement = await settleVoiceSession({
      db: ledgerHolding(BLOCK) as never,
      record: record(60, {
        fundedSeconds: 60,
        meteredBackendUsage: [
          { backendModelId: cheaper, ...onCheaper },
          { backendModelId: BACKEND, ...reply },
        ],
      }),
      backendModelId: BACKEND,
      reason: 'close_requested',
      // The tab saw the same replies and cannot say which model ran them.
      backend: {
        inputTokens: onCheaper.inputTokens + reply.inputTokens,
        outputTokens: onCheaper.outputTokens + reply.outputTokens,
        cachedTokens: 0,
        webSearchCalls: onCheaper.webSearchCalls + reply.webSearchCalls,
      },
    });

    expect(settlement.actualCostMicrousd).toBe(
      liveSessionChargeMicrousd(60, LIVE_MODEL)! +
        chargeMicrousdForProviderCost(costOf(cheaper, onCheaper) + costOf(BACKEND, reply)),
    );
    expect(mocks.backendCost.mock.calls.map(([call]) => call)).toEqual([
      expect.objectContaining({ backendModel: cheaper, reported: [onCheaper] }),
      expect.objectContaining({ backendModel: BACKEND, reported: [reply] }),
    ]);
  });
});

describe('settleVoiceSession on the Free monthly voice allowance', () => {
  function freeBudgetSpend(): unknown {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => [{ funding_class: null }]);
    mocks.claimed.mockReturnValue({ query });
    return {
      get counted() {
        return query.mock.calls.at(-1)?.[1]?.[2];
      },
    };
  }

  it.each([
    [
      'the backend use the tab reported',
      { inputTokens: 60_000, outputTokens: 2_000, webSearchCalls: 4 },
    ],
    ['the backend allowance when nothing was reported', null],
  ])('counts the call and %s against the Free budget', async (_label, backend) => {
    mocks.settleFree.mockResolvedValue(60);
    const budget = freeBudgetSpend() as { counted: number };

    await settleVoiceSession({
      db: ledgerHolding(0) as never,
      record: record(60),
      backendModelId: BACKEND,
      reason: 'close_requested',
      backend,
    });

    const backendMicrousd = backend
      ? priceLiveVoiceBackend({ provider: 'openai', backendModel: BACKEND, reported: [backend] })
          .totalMicrousd
      : liveVoiceBackendAllowanceMicrousd(60, BACKEND);
    expect(backendMicrousd).toBeGreaterThan(0);
    expect(budget.counted).toBe(liveSessionProviderCostMicrousd(60, LIVE_MODEL)! + backendMicrousd);
  });

  it('bills the seconds the allowance settled, charges the owner nothing and finalizes no ledger row', async () => {
    mocks.settleFree.mockResolvedValue(90);
    const db = ledgerHolding(0);
    const backend = { inputTokens: 4_000, outputTokens: 200 };

    const settlement = await settleVoiceSession({
      db: db as never,
      record: record(90),
      backendModelId: BACKEND,
      reason: 'close_requested',
      reportedSeconds: 88,
      backend,
    });

    expect(settlement).toEqual({ billedSeconds: 90, actualCostMicrousd: 0 });
    expect(mocks.settleFree).toHaveBeenCalledWith({
      db,
      userId: 'user-1',
      sessionId: 'vs_1',
      usedSeconds: 90,
    });
    expect(mocks.finalize).not.toHaveBeenCalled();
    expect(mocks.providerCost).toHaveBeenCalledTimes(1);
    expect(mocks.providerCost.mock.calls[0]![0]).toMatchObject({
      db,
      userId: 'user-1',
      provider: 'openai',
      model: LIVE_MODEL,
      customerCanonicalMicrousd: 0,
      sourceRef: 'free_voice_allowance:user-1:vs_1',
      taskOutcome: 'delivered',
      taskRef: 'vs_1',
      usage: expect.objectContaining({
        operation: 'voice_live_session',
        funding: 'free_voice_allowance',
        billedSeconds: 90,
        sessionSeconds: 90,
        reportedSeconds: 88,
      }),
    });
    const cost = mocks.providerCost.mock.calls[0]![0] as {
      actualCostCents: number;
      providerEstimatedCostMicrousd: number;
      usage: { providerCostMicrousd: number };
    };
    expect(cost.providerEstimatedCostMicrousd).toBe(cost.usage.providerCostMicrousd);
    expect(cost.providerEstimatedCostMicrousd).toBeGreaterThan(0);
    expect(cost.actualCostCents).toBe(Math.round(cost.providerEstimatedCostMicrousd / 10_000));
    expect(mocks.backendCost).toHaveBeenCalledWith(
      expect.objectContaining({ backendModel: BACKEND, reported: [backend] }),
    );
  });

  it('bills the span settled by the allowance rather than the span of the record', async () => {
    mocks.settleFree.mockResolvedValue(60);

    const settlement = await settleVoiceSession({
      db: ledgerHolding(0) as never,
      record: record(150),
      backendModelId: BACKEND,
      reason: 'close_requested',
    });

    expect(settlement).toEqual({ billedSeconds: 60, actualCostMicrousd: 0 });
    expect(mocks.providerCost.mock.calls[0]![0]).toMatchObject({
      usage: expect.objectContaining({ billedSeconds: 60, sessionSeconds: 150 }),
    });
    expect(mocks.backendCost).not.toHaveBeenCalled();
  });

  it('records no provider cost for a session that settled at zero seconds', async () => {
    mocks.settleFree.mockResolvedValue(0);

    const settlement = await settleVoiceSession({
      db: ledgerHolding(0) as never,
      record: record(0),
      backendModelId: BACKEND,
      reason: 'close_requested',
    });

    expect(settlement).toEqual({ billedSeconds: 0, actualCostMicrousd: 0 });
    expect(mocks.providerCost).not.toHaveBeenCalled();
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('leaves a session that holds no grant to the paid ledger, with the backend allowance when the sweep reports nothing (S-F88)', async () => {
    const db = ledgerHolding(3 * BLOCK);

    const settlement = await settleVoiceSession({
      db: db as never,
      record: record(150),
      backendModelId: BACKEND,
      reason: 'close_requested',
    });

    expect(mocks.settleFree).toHaveBeenCalledTimes(1);
    expect(mocks.providerCost).not.toHaveBeenCalled();
    expect(settlement.billedSeconds).toBe(150);
    expect(finalized()).toMatchObject({
      ...voiceReservationIdentity('vs_1'),
      outcome: 'completed',
      actualCostMicrousd:
        liveSessionChargeMicrousd(150, LIVE_MODEL)! +
        chargeMicrousdForProviderCost(liveVoiceBackendAllowanceMicrousd(150, BACKEND)),
    });
  });
});
