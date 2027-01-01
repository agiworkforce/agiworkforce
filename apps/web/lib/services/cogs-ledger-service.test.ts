import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/types');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: vi.fn(async () => []), execute: vi.fn(async () => 1) }),
}));

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  const fixture = {
    id: 'fixture-retail-model',
    provider: 'openai',
    inputCost: 2,
    outputCost: 8,
  };
  return {
    ...actual,
    getModelMetadataById: (id: string) =>
      id === fixture.id ? fixture : actual.getModelMetadataById(id),
  };
});

const FIXTURE_RETAIL_MODEL = 'fixture-retail-model';

import {
  getServedRouteIdFromCostEventMetadata,
  getValueMultiplierFromCostEvent,
  importStripeCogsAdjustments,
  recordCogsAdjustment,
  recordProviderCostEvent,
  recordSettledProviderCost,
  resolveCogsCapability,
  resolveCogsUnits,
  resolveRetailCostCents,
  summarizeCogs,
} from '@/lib/services/cogs-ledger-service';
import {
  LLMCostCalculator,
  setRouteRegistryPricingLookup,
} from '@/lib/services/llm-cost-calculator';
import { listCanonicalModels } from '@agiworkforce/types';
import { getProviderPurchaseRates, getRoutePricingForModel } from '@agiworkforce/model-registry';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  observedProviderUsageLedgerCents,
} from '@/lib/services/managed-usage-accounting-service';

function fakeDb(rows: unknown[] = []) {
  return {
    query: vi.fn(async () => rows),
    execute: vi.fn(async () => 1),
  };
}

/**
 * Columns are read by name, not by position: the ledger's insert list grows,
 * and a positional assertion silently starts checking a different column.
 */
function insertedColumn(db: ReturnType<typeof fakeDb>, name: string): unknown {
  const [sql, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
  const columns = (sql.match(/\(([^)]*)\)\s*values/i)?.[1] ?? '')
    .split(',')
    .map((entry) => entry.trim());
  const index = columns.indexOf(name);
  expect(index).toBeGreaterThanOrEqual(0);
  return params[index];
}

describe('cogs ledger · capability and unit resolution', () => {
  it('meters an image generation per image, not per token', () => {
    const usage = { operation: 'image', provider: 'openai', outputCount: 4 };
    const capability = resolveCogsCapability(usage);
    expect(capability).toBe('image');
    expect(resolveCogsUnits(capability, usage)).toEqual({ unitBasis: 'image', units: 4 });
  });

  it('meters a video per second of output', () => {
    const usage = { operation: 'video', durationSecs: 8 };
    const capability = resolveCogsCapability(usage);
    expect(capability).toBe('video');
    expect(resolveCogsUnits(capability, usage)).toEqual({ unitBasis: 'second', units: 8 });
  });

  it('meters a transcription per minute of audio', () => {
    const usage = { operation: 'transcription', audioSeconds: 90 };
    const capability = resolveCogsCapability(usage);
    expect(capability).toBe('transcription');
    expect(resolveCogsUnits(capability, usage)).toEqual({ unitBasis: 'minute', units: 1.5 });
  });

  it('meters a computer-use turn per request', () => {
    const usage = { quotaFeature: 'computer_use', inputTokens: 10, outputTokens: 5 };
    const capability = resolveCogsCapability(usage);
    expect(capability).toBe('computer_use');
    expect(resolveCogsUnits(capability, usage)).toEqual({ unitBasis: 'request', units: 1 });
  });

  it('falls back to token metering for chat', () => {
    const usage = { inputTokens: 1200, outputTokens: 300 };
    const capability = resolveCogsCapability(usage);
    expect(capability).toBe('chat');
    expect(resolveCogsUnits(capability, usage)).toEqual({ unitBasis: 'token', units: 1500 });
  });
});

describe('cogs ledger · writes', () => {
  it('writes a provider cost event that a settlement retry cannot double count', async () => {
    const db = fakeDb();
    await recordProviderCostEvent(
      {
        userId: 'user-1',
        capability: 'image',
        provider: 'e2b',
        model: 'catalog-model',
        unitBasis: 'image',
        units: 2,
        providerCostCents: 12,
        billedCents: 12,
        sourceRef: 'managed_usage:user-1:key:hash',
        taskOutcome: 'delivered',
      },
      db as never,
    );

    const [sql, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('insert into public.provider_cost_events');
    expect(sql).toContain('on conflict (source_ref) do nothing');
    expect(params.slice(0, 10)).toEqual([
      'user-1',
      'image',
      'e2b',
      'catalog-model',
      'image',
      2,
      12,
      12,
      'managed_usage:user-1:key:hash',
      '{}',
    ]);
    expect(insertedColumn(db, 'organization_id')).toBeNull();
  });

  it.each(['openrouter', 'open_router'])(
    'adds the fee and sales tax of buying %s credits to our cost and leaves the customer charge alone',
    async (provider) => {
      const db = fakeDb();
      const rates = getProviderPurchaseRates('open_router');
      expect(rates.fee).toBeGreaterThan(0);
      expect(rates.salesTax).toBeGreaterThan(0);
      await recordProviderCostEvent(
        {
          userId: 'user-1',
          capability: 'chat',
          provider,
          model: 'catalog-model',
          unitBasis: 'token',
          units: 1_000,
          providerCostCents: 100,
          providerEstimatedCostMicrousd: 1_000_000,
          providerReportedCostMicrousd: 1_000_000,
          customerCanonicalMicrousd: 1_400_000,
          billedCents: 140,
          sourceRef: 'managed_usage:user-1:fee',
          metadata: { servedRouteId: 'open_router/catalog-model' },
        },
        db as never,
      );

      const feeMicrousd = Math.round(1_000_000 * rates.fee);
      const taxMicrousd = Math.round((1_000_000 + feeMicrousd) * rates.salesTax);
      const addedCents = Math.round((feeMicrousd + taxMicrousd) / 10_000);
      expect(insertedColumn(db, 'provider_estimated_cost_microusd')).toBe(
        1_000_000 + feeMicrousd + taxMicrousd,
      );
      expect(insertedColumn(db, 'provider_cost_cents')).toBe(100 + addedCents);
      expect(insertedColumn(db, 'provider_reported_cost_microusd')).toBe(1_000_000);
      expect(insertedColumn(db, 'billed_cents')).toBe(140);
      expect(insertedColumn(db, 'customer_canonical_microusd')).toBe(1_400_000);
      expect(JSON.parse(String(insertedColumn(db, 'metadata')))).toEqual({
        servedRouteId: 'open_router/catalog-model',
        purchaseFeeMicrousd: feeMicrousd,
        purchaseTaxMicrousd: taxMicrousd,
        purchaseAddedCents: addedCents,
      });
    },
  );

  it.each(['openai', 'anthropic', 'google', 'xai', 'perplexity'])(
    'adds sales tax and no credit fee to what %s costs us',
    async (provider) => {
      const db = fakeDb();
      const rates = getProviderPurchaseRates(provider);
      expect(rates.fee).toBe(0);
      expect(rates.salesTax).toBe(getProviderPurchaseRates('open_router').salesTax);
      await recordProviderCostEvent(
        {
          userId: 'user-1',
          capability: 'chat',
          provider,
          unitBasis: 'token',
          units: 1_000,
          providerCostCents: 100,
          providerEstimatedCostMicrousd: 1_000_000,
          billedCents: 100,
          sourceRef: `managed_usage:user-1:${provider}`,
        },
        db as never,
      );
      const taxMicrousd = Math.round(1_000_000 * rates.salesTax);
      expect(insertedColumn(db, 'provider_estimated_cost_microusd')).toBe(1_000_000 + taxMicrousd);
      expect(insertedColumn(db, 'billed_cents')).toBe(100);
      expect(JSON.parse(String(insertedColumn(db, 'metadata')))).toEqual({
        purchaseFeeMicrousd: 0,
        purchaseTaxMicrousd: taxMicrousd,
        purchaseAddedCents: Math.round(taxMicrousd / 10_000),
      });
    },
  );

  it('adds no fee or tax for a provider that charges neither or for a free answer', async () => {
    for (const [provider, costMicrousd] of [
      ['e2b', 1_000_000],
      ['openrouter', 0],
    ] as const) {
      const db = fakeDb();
      await recordProviderCostEvent(
        {
          userId: 'user-1',
          capability: 'chat',
          provider,
          unitBasis: 'token',
          units: 1_000,
          providerCostCents: costMicrousd / 10_000,
          providerEstimatedCostMicrousd: costMicrousd,
          billedCents: 0,
          sourceRef: `managed_usage:user-1:${provider}`,
        },
        db as never,
      );
      expect(insertedColumn(db, 'provider_estimated_cost_microusd')).toBe(costMicrousd);
      expect(insertedColumn(db, 'metadata')).toBe('{}');
    }
  });

  it('writes the given organization id', async () => {
    const db = fakeDb();
    await recordProviderCostEvent(
      {
        userId: 'user-1',
        organizationId: 'org-1',
        capability: 'image',
        provider: 'openai',
        model: 'catalog-model',
        unitBasis: 'image',
        units: 2,
        providerCostCents: 12,
        billedCents: 12,
        sourceRef: 'managed_usage:user-1:key:hash',
        taskOutcome: 'delivered',
      },
      db as never,
    );

    expect(insertedColumn(db, 'organization_id')).toBe('org-1');
  });

  it('keeps the larger amount when a cumulative adjustment is re-imported', async () => {
    const db = fakeDb();
    await recordCogsAdjustment(
      { kind: 'refund', amountCents: 500, sourceRef: 'balance_txn:txn_1' },
      db as never,
    );

    const [sql] = db.execute.mock.calls[0] as unknown as [string];
    expect(sql).toContain('on conflict (kind, source_ref)');
    expect(sql).toContain('greatest(public.cogs_adjustments.amount_cents, excluded.amount_cents)');
  });

  it('never lets a ledger write failure break the settlement it describes', async () => {
    const db = { query: vi.fn(), execute: vi.fn(async () => Promise.reject(new Error('down'))) };

    await expect(
      recordSettledProviderCost({
        userId: 'user-1',
        provider: 'openai',
        model: 'catalog-model',
        actualCostCents: 9,
        sourceRef: 'managed_usage:user-1:key:hash',
        usage: { operation: 'image', outputCount: 1 },
        db: db as never,
      }),
    ).resolves.toBeUndefined();
  });

  it('stores the serving route id in the ledger row metadata when supplied', async () => {
    const db = fakeDb();
    await recordSettledProviderCost({
      userId: 'user-1',
      provider: 'anthropic',
      model: 'served-model',
      routeId: 'open_router/served-model',
      actualCostCents: 9,
      sourceRef: 'managed_usage:user-1:key:hash',
      usage: { inputTokens: 10, outputTokens: 5 },
      db: db as never,
    });

    const [, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
    const metadata = JSON.parse(String(params[9]));
    expect(metadata).toMatchObject({
      inputTokens: 10,
      outputTokens: 5,
      servedRouteId: 'open_router/served-model',
    });
    expect(getServedRouteIdFromCostEventMetadata(metadata)).toBe('open_router/served-model');
  });

  it('leaves ledger metadata untouched when no route id is supplied', async () => {
    const db = fakeDb();
    await recordSettledProviderCost({
      userId: 'user-1',
      provider: 'e2b',
      model: 'catalog-model',
      actualCostCents: 9,
      sourceRef: 'managed_usage:user-1:key:hash',
      usage: { operation: 'image', outputCount: 1 },
      db: db as never,
    });

    const [, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
    const metadata = JSON.parse(String(params[9]));
    expect(metadata).toEqual({ operation: 'image', outputCount: 1 });
    expect(getServedRouteIdFromCostEventMetadata(metadata)).toBeNull();
  });

  it('reads null back for metadata with no served route facts', () => {
    expect(getServedRouteIdFromCostEventMetadata({})).toBeNull();
    expect(getServedRouteIdFromCostEventMetadata(null)).toBeNull();
    expect(getServedRouteIdFromCostEventMetadata(undefined)).toBeNull();
  });

  it('resolves the funding organization itself when the caller does not supply one', async () => {
    const db = fakeDb([{ organization_id: 'org-77' }]);
    await recordSettledProviderCost({
      userId: 'user-1',
      provider: 'openai',
      model: 'catalog-model',
      actualCostCents: 9,
      sourceRef: 'managed_usage:user-1:key:hash',
      usage: { operation: 'image', outputCount: 1 },
      db: db as never,
    });

    const [, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
    expect(params[17]).toBe('org-77');
  });

  it('threads an explicitly supplied funding organization without re-querying', async () => {
    const db = fakeDb();
    await recordSettledProviderCost({
      userId: 'user-1',
      organizationId: 'org-threaded',
      provider: 'openai',
      model: 'catalog-model',
      actualCostCents: 9,
      sourceRef: 'managed_usage:user-1:key:hash',
      usage: { operation: 'image', outputCount: 1 },
      db: db as never,
    });

    expect(db.query).not.toHaveBeenCalled();
    const [, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
    expect(params[17]).toBe('org-threaded');
  });

  it('records a null organization when the caller has no funding organization', async () => {
    const db = fakeDb([]);
    await recordSettledProviderCost({
      userId: 'user-1',
      provider: 'openai',
      model: 'catalog-model',
      actualCostCents: 9,
      sourceRef: 'managed_usage:user-1:key:hash',
      usage: { operation: 'image', outputCount: 1 },
      db: db as never,
    });

    const [, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
    expect(params[17]).toBeNull();
  });

  it('records a null organization rather than failing the settlement when the lookup errors', async () => {
    const db = {
      query: vi.fn(async () => Promise.reject(new Error('connection reset'))),
      execute: vi.fn(async () => 1),
    };
    await recordSettledProviderCost({
      userId: 'user-1',
      provider: 'openai',
      model: 'catalog-model',
      actualCostCents: 9,
      sourceRef: 'managed_usage:user-1:key:hash',
      usage: { operation: 'image', outputCount: 1 },
      db: db as never,
    });

    const [, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
    expect(params[17]).toBeNull();
  });
});

describe('cogs ledger · retail-equivalent cost and value multiplier', () => {
  it('prices token-capability usage at the canonical creator-direct rate', () => {
    expect(
      resolveRetailCostCents({
        capability: 'chat',
        provider: 'openai',
        model: 'not-a-real-catalog-model',
        usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
      }),
    ).toBe(200);
  });

  it('prices usage served through a discounted route at the model list price, not the route price', () => {
    const discounted = listCanonicalModels()
      .flatMap((model) => getRoutePricingForModel(model.id))
      .find((route) => route.discount !== null && route.inputPerMillion && route.outputPerMillion);
    if (!discounted) throw new Error('The registry declares no discounted route to exercise');
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000 };
    const retail = resolveRetailCostCents({
      capability: 'chat',
      provider: discounted.provider,
      model: discounted.modelKey,
      usage,
    });
    const routeCents = LLMCostCalculator.calculateCost(
      discounted.provider,
      discounted.modelKey,
      {
        promptTokens: usage.inputTokens,
        completionTokens: usage.outputTokens,
        totalTokens: 2_000_000,
      },
      undefined,
      discounted.routeId,
    );
    expect(retail).toBe(
      LLMCostCalculator.calculateListCost(discounted.provider, discounted.modelKey, {
        promptTokens: usage.inputTokens,
        completionTokens: usage.outputTokens,
        totalTokens: 2_000_000,
      }),
    );
    expect(retail).toBeGreaterThan(routeCents);
  });

  it('is null for non-token capabilities and for an unknown model', () => {
    expect(
      resolveRetailCostCents({
        capability: 'image',
        provider: 'openai',
        model: 'not-a-real-catalog-model',
        usage: { operation: 'image', outputCount: 2 },
      }),
    ).toBeNull();
    expect(
      resolveRetailCostCents({
        capability: 'chat',
        provider: 'openai',
        model: null,
        usage: { inputTokens: 10, outputTokens: 5 },
      }),
    ).toBeNull();
  });

  it('stores retail cost in the ledger metadata and reports the value multiplier', async () => {
    const db = fakeDb();
    await recordSettledProviderCost({
      userId: 'user-1',
      provider: 'openai',
      model: 'not-a-real-catalog-model',
      actualCostCents: 100,
      sourceRef: 'managed_usage:user-1:key:retail',
      usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
      db: db as never,
    });

    const [, params] = db.execute.mock.calls[0] as unknown as [string, unknown[]];
    const metadata = JSON.parse(String(params[9]));
    expect(metadata.retailCostCents).toBe(200);
    expect(getValueMultiplierFromCostEvent({ metadata, actualCostCents: 100 })).toBe(2);
  });

  it('returns null for a value multiplier with no retail figure or zero actual cost', () => {
    expect(getValueMultiplierFromCostEvent({ metadata: {}, actualCostCents: 100 })).toBeNull();
    expect(
      getValueMultiplierFromCostEvent({ metadata: { retailCostCents: 200 }, actualCostCents: 0 }),
    ).toBeNull();
  });
});

describe('cogs ledger · retail matches the actual cost path in the same units', () => {
  const PRICED_ON = new Date('2026-09-01T00:00:00.000Z');
  const DEFAULT_ROUTE = `openai/${FIXTURE_RETAIL_MODEL}`;
  const CHEAP_ROUTE = `open_router/${FIXTURE_RETAIL_MODEL}`;

  afterEach(() => {
    setRouteRegistryPricingLookup(null);
  });

  it('equals the actual cost, in cents, for a single call on the default route', () => {
    const usage = { inputTokens: 100_000, outputTokens: 20_000 };

    const actualCents = LLMCostCalculator.calculateCost(
      'openai',
      FIXTURE_RETAIL_MODEL,
      {
        promptTokens: usage.inputTokens,
        completionTokens: usage.outputTokens,
        totalTokens: usage.inputTokens + usage.outputTokens,
      },
      PRICED_ON,
      DEFAULT_ROUTE,
    );
    const retailCents = resolveRetailCostCents({
      capability: 'chat',
      provider: 'openai',
      model: FIXTURE_RETAIL_MODEL,
      usage,
      pricedAt: PRICED_ON,
    });

    expect(actualCents).toBe(36); // 0.1M * $2 + 0.02M * $8 = $0.36
    expect(retailCents).toBe(actualCents);
  });

  it('exceeds the actual cost when the serving route is cheaper than the list price', () => {
    setRouteRegistryPricingLookup({
      getRoutePricing: (routeId) =>
        routeId === CHEAP_ROUTE
          ? {
              provider: 'open_router',
              isDefault: false,
              inputPerMillion: 1,
              outputPerMillion: 4,
              cacheReadPerMillion: null,
              cacheWritePerMillion: null,
              cacheWrite1hPerMillion: null,
            }
          : null,
    });
    const usage = { inputTokens: 100_000, outputTokens: 20_000 };

    const actualCents = LLMCostCalculator.calculateCost(
      'open_router',
      FIXTURE_RETAIL_MODEL,
      {
        promptTokens: usage.inputTokens,
        completionTokens: usage.outputTokens,
        totalTokens: usage.inputTokens + usage.outputTokens,
      },
      PRICED_ON,
      CHEAP_ROUTE,
    );
    const retailCents = resolveRetailCostCents({
      capability: 'chat',
      provider: 'open_router',
      model: FIXTURE_RETAIL_MODEL,
      usage,
      pricedAt: PRICED_ON,
    });

    expect(actualCents).toBe(18); // 0.1M * $1 + 0.02M * $4 = $0.18, ungated by the route
    expect(retailCents).toBe(36); // still the $2/$8 list price
    expect(retailCents).toBeGreaterThan(actualCents);
  });

  it('sums per call, matching an agentic turn priced observation by observation', () => {
    const usage = createObservedProviderUsage();
    for (let step = 0; step < 3; step += 1) {
      accumulateObservedProviderUsage(
        usage,
        {
          inputTokens: 20_000,
          outputTokens: 4_000,
          cacheWriteTokens: 6_000,
          cacheWrite1hTokens: 5_000,
        },
        { provider: 'openai', model: FIXTURE_RETAIL_MODEL, routeId: DEFAULT_ROUTE },
      );
    }

    const actualCents = observedProviderUsageLedgerCents(usage, {
      provider: 'openai',
      model: FIXTURE_RETAIL_MODEL,
      routeId: DEFAULT_ROUTE,
    });
    const retailCents = resolveRetailCostCents({
      capability: 'chat',
      provider: 'openai',
      model: FIXTURE_RETAIL_MODEL,
      usage: { ...usage },
      pricedAt: PRICED_ON,
    });

    expect(retailCents).toBe(actualCents);
  });
});

describe('cogs ledger · stripe settlement import', () => {
  function balanceEntry(overrides: Record<string, unknown>) {
    return {
      reference: 'txn',
      type: 'charge',
      occurredAt: new Date('2026-06-02T00:00:00Z'),
      currency: 'usd',
      amountMinorUnits: 0,
      feeMinorUnits: 0,
      chargeReference: null,
      attribution: null,
      ...overrides,
    };
  }

  function writes(db: ReturnType<typeof fakeDb>): unknown[][] {
    return db.execute.mock.calls.map((call) => (call as unknown as [string, unknown[]])[1]);
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('imports processing fees, refunds and chargebacks from the payment ledger', async () => {
    const db = fakeDb();

    const summary = await importStripeCogsAdjustments({
      activity: {
        balanceEntries: [
          balanceEntry({
            reference: 'txn_fee',
            amountMinorUnits: 2000,
            feeMinorUnits: 88,
            chargeReference: 'ch_1',
            attribution: { kind: 'subscription', reference: 'sub_1', ownerReference: 'user_1' },
          }),
          balanceEntry({ reference: 'txn_refund', type: 'refund', amountMinorUnits: -1500 }),
          balanceEntry({
            reference: 'txn_dispute',
            type: 'adjustment',
            amountMinorUnits: -2500,
            feeMinorUnits: 1500,
          }),
        ],
        invoiceDiscounts: [],
      },
      db: db as never,
    });

    expect(summary).toEqual({
      examined: 3,
      feesRecorded: 2,
      feesAttributed: 1,
      adjustmentsRecorded: 2,
      discountsRecorded: 0,
    });
    const kinds = writes(db).map((params) => params[1]);
    expect(kinds).toEqual(['stripe_fee', 'refund', 'stripe_fee', 'chargeback']);
    const attributedFee = writes(db)[0];
    expect(attributedFee?.slice(0, 5)).toEqual([
      'user_1',
      'stripe_fee',
      88,
      'usd',
      'balance_txn:txn_fee',
    ]);
    expect(attributedFee?.slice(7)).toEqual(['subscription', 'sub_1']);
  });

  it('counts a standalone Stripe fee line as a processing fee', async () => {
    const db = fakeDb();

    const summary = await importStripeCogsAdjustments({
      activity: {
        balanceEntries: [
          balanceEntry({ reference: 'txn_billing_fee', type: 'stripe_fee', amountMinorUnits: -45 }),
        ],
        invoiceDiscounts: [],
      },
      db: db as never,
    });

    expect(summary.feesRecorded).toBe(1);
    expect(summary.adjustmentsRecorded).toBe(0);
    expect(writes(db)[0]?.slice(1, 3)).toEqual(['stripe_fee', 45]);
  });

  it('records every invoice discount as a margin deduction', async () => {
    const db = fakeDb();

    const summary = await importStripeCogsAdjustments({
      activity: {
        balanceEntries: [],
        invoiceDiscounts: [
          {
            invoiceReference: 'in_discounted',
            occurredAt: new Date('2026-06-02T00:00:00Z'),
            currency: 'usd',
            discountMinorUnits: 500,
            discountReferences: ['di_launch', 'di_loyalty'],
          },
        ],
      },
      db: db as never,
    });

    expect(summary.discountsRecorded).toBe(1);
    const discountWrite = writes(db).find((params) => params[1] === 'discount');
    expect(discountWrite?.[2]).toBe(500);
    expect(discountWrite?.[4]).toBe('invoice:in_discounted');
    expect(JSON.parse(String(discountWrite?.[6]))).toEqual({
      discountIds: ['di_launch', 'di_loyalty'],
    });
  });
});

describe('cogs ledger · aggregation', () => {
  it('reads one summary covering provider spend and every margin deduction', async () => {
    const db = fakeDb([
      {
        provider_cost_cents: '1000',
        provider_cost_microusd: '10400000',
        absorbed_provider_cost_microusd: '4000',
        billed_cents: '1500',
        stripe_fee_cents: '60',
        refund_cents: '100',
        chargeback_cents: '50',
        chargeback_reserve_cents: '25',
        discount_cents: '10',
        support_adjustment_cents: '5',
        tax_cents: '0',
        gross_margin_cents: '250',
      },
    ]);

    const summary = await summarizeCogs(
      new Date('2026-06-01T00:00:00Z'),
      new Date('2026-07-01T00:00:00Z'),
      db as never,
    );

    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('from public.cogs_summary($1, $2)'),
      ['2026-06-01T00:00:00.000Z', '2026-07-01T00:00:00.000Z'],
    );
    // The exact cost is 40 cents above the sum of rounded rows, and the margin gives them up.
    expect(summary).toMatchObject({
      providerCostCents: 1040,
      absorbedProviderCostCents: 0,
      billedCents: 1500,
      stripeFeeCents: 60,
      refundCents: 100,
      chargebackCents: 50,
      chargebackReserveCents: 25,
      discountCents: 10,
      supportAdjustmentCents: 5,
      taxCents: 0,
      grossMarginCents: 210,
    });
  });
});
