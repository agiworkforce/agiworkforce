import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultModelFor, getModelMetadataById } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

type ManagedUsageRequestServiceModule =
  typeof import('@/lib/services/managed-usage-request-service');

const calls = vi.hoisted(() => [] as string[]);
const finalize = vi.hoisted(() => vi.fn());
const recordSpend = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageRequestServiceModule>()),
  finalizeManagedUsageRequest: finalize,
  recordManagedUsageSpend: recordSpend,
  markManagedUsageClientDelivered: vi.fn(async () => {}),
}));

import { settleStreamBilling } from './stream-transform';
import type { ProcessedRequest } from './request-processor';

const MODEL = getDefaultModelFor('premium', 'chat');
const PROVIDER = getModelMetadataById(MODEL)?.provider ?? '';

function processed(): ProcessedRequest {
  return {
    requestId: 'req-single-call',
    llmRequest: { model: MODEL, messages: [] },
    managedUsage: {
      db: {},
      userId: 'user-single-call',
      idempotencyKey: 'agi.chat.web.send.turn-single-call',
      requestHash: 'd'.repeat(64),
      leaseToken: 'lease',
      estimatedCostMicrousd: 80_000,
      estimatedCostCents: 8,
      provider: PROVIDER,
      model: MODEL,
    },
  } as unknown as ProcessedRequest;
}

beforeEach(() => {
  calls.length = 0;
  finalize.mockReset();
  finalize.mockImplementation(async () => {
    calls.push('finalize');
    return {};
  });
  recordSpend.mockReset();
  recordSpend.mockImplementation(async () => {
    calls.push('record');
  });
});

describe('a single-call chat turn', () => {
  it('records its spend before finalizing, so lease recovery settles it instead of refunding it', async () => {
    expect(PROVIDER).not.toBe('');
    await settleStreamBilling({
      processed: processed(),
      userId: 'user-single-call',
      provider: PROVIDER,
      model: MODEL,
      usage: { inputTokens: 4_000, outputTokens: 900 },
      outcome: 'completed',
    });

    expect(calls).toEqual(['record', 'finalize']);
    const charged = finalize.mock.calls[0]?.[0].actualCostMicrousd as number;
    expect(charged).toBeGreaterThan(0);
    expect(recordSpend).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'agi.chat.web.send.turn-single-call' }),
      charged,
    );
  });

  it('still finalizes when the spend cannot be recorded', async () => {
    recordSpend.mockRejectedValueOnce(new Error('ledger busy'));
    await settleStreamBilling({
      processed: processed(),
      userId: 'user-single-call',
      provider: PROVIDER,
      model: MODEL,
      usage: { inputTokens: 4_000, outputTokens: 900 },
      outcome: 'completed',
    });

    expect(finalize).toHaveBeenCalledTimes(1);
  });

  it('records nothing for a failed turn, which is charged nothing', async () => {
    await settleStreamBilling({
      processed: processed(),
      userId: 'user-single-call',
      provider: PROVIDER,
      model: MODEL,
      usage: { inputTokens: 4_000, outputTokens: 900 },
      outcome: 'failed',
      errorClass: 'server_error',
    });

    expect(recordSpend).not.toHaveBeenCalled();
  });
});
