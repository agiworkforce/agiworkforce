import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultModelFor, getModelMetadataById } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

type ManagedUsageRequestServiceModule =
  typeof import('@/lib/services/managed-usage-request-service');

const finalize = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageRequestServiceModule>()),
  finalizeManagedUsageRequest: finalize,
  markManagedUsageClientDelivered: vi.fn(async () => {}),
}));

import { settleStreamBilling } from './stream-transform';
import type { ProcessedRequest } from './request-processor';

const MODEL = getDefaultModelFor('premium', 'chat');
const PROVIDER = getModelMetadataById(MODEL)?.provider ?? '';

function processed(): ProcessedRequest {
  return {
    requestId: 'req-absorbed',
    llmRequest: { model: MODEL, messages: [] },
    managedUsage: {
      db: {},
      userId: 'user-absorbed',
      idempotencyKey: 'agi.chat.web.send.turn-absorbed',
      requestHash: 'e'.repeat(64),
      leaseToken: 'lease',
      estimatedCostMicrousd: 50_000,
      estimatedCostCents: 5,
      provider: PROVIDER,
      model: MODEL,
    },
  } as unknown as ProcessedRequest;
}

beforeEach(() => {
  finalize.mockReset();
  finalize.mockResolvedValue({});
});

describe('a turn whose provider failed after producing output', () => {
  it('charges nothing and reports what the provider billed as absorbed spend', async () => {
    expect(PROVIDER).not.toBe('');
    await settleStreamBilling({
      processed: processed(),
      userId: 'user-absorbed',
      provider: PROVIDER,
      model: MODEL,
      usage: { inputTokens: 4_000, outputTokens: 900 },
      outcome: 'failed',
      errorClass: 'server_error',
    });

    const call = finalize.mock.calls[0]?.[0];
    expect(call.outcome).toBe('failed');
    expect(call.actualCostMicrousd).toBe(0);
    expect(call.absorbedProviderCostMicrousd).toBeGreaterThan(0);
    expect(call.absorbedReason).toBe('provider_failed_after_output');
  });

  it('prices a stream that ended before reporting counts on what it produced, charging nothing', async () => {
    await settleStreamBilling({
      processed: processed(),
      userId: 'user-absorbed',
      provider: PROVIDER,
      model: MODEL,
      usage: { inputTokens: 0, outputTokens: 0 },
      absorbedUsage: { inputTokens: 4_000, outputTokens: 900 },
      outcome: 'failed',
    });

    const call = finalize.mock.calls[0]?.[0];
    expect(call.actualCostMicrousd).toBe(0);
    expect(call.absorbedProviderCostMicrousd).toBeGreaterThan(0);
    expect(call.usage).toMatchObject({ inputTokens: 0, outputTokens: 0 });
  });

  it('reports no absorbed spend for a failure that produced no tokens', async () => {
    await settleStreamBilling({
      processed: processed(),
      userId: 'user-absorbed',
      provider: PROVIDER,
      model: MODEL,
      usage: { inputTokens: 0, outputTokens: 0 },
      outcome: 'failed',
    });

    const call = finalize.mock.calls[0]?.[0];
    expect(call.actualCostMicrousd).toBe(0);
    expect(call).not.toHaveProperty('absorbedProviderCostMicrousd');
  });

  it('bills a completed turn as before, with nothing absorbed', async () => {
    await settleStreamBilling({
      processed: processed(),
      userId: 'user-absorbed',
      provider: PROVIDER,
      model: MODEL,
      usage: { inputTokens: 4_000, outputTokens: 900 },
      outcome: 'completed',
    });

    const call = finalize.mock.calls[0]?.[0];
    expect(call.outcome).toBe('completed');
    expect(call.actualCostMicrousd).toBeGreaterThan(0);
    expect(call).not.toHaveProperty('absorbedProviderCostMicrousd');
  });
});
