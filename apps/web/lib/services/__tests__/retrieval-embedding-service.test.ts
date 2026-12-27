import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getRoutingSlotModel,
  listManagedRoutesForModel,
  getRegistryRoute,
} from '@agiworkforce/types';
import { RETRIEVAL_EMBEDDING_DIMENSIONS } from '@agiworkforce/data-layer/search';
type ScanModule0 = typeof import('@/lib/server/side-call-training-policy');
type OriginalModule1 = typeof import('@/lib/server/managed-cloud-routing/admission');

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  finalize: vi.fn(),
  started: vi.fn(),
  access: vi.fn(),
  gatewayEmbed: vi.fn(),
  available: vi.fn(),
  trainingOptOut: vi.fn(),
  noTrainingProviderIds: vi.fn(),
  admit: vi.fn(),
}));

vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  admitManagedCloudRoute: (...args: unknown[]) => mocks.admit(...args),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  reserveManagedUsageRequest: mocks.reserve,
  finalizeManagedUsageRequest: mocks.finalize,
  markManagedUsageProviderStarted: mocks.started,
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  evaluateManagedComputeAccess: mocks.access,
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: vi.fn(async () => ({ plan_tier: 'premium' })) },
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  listAvailableManagedProviderIds: mocks.available,
  resolveServerProviderCredentials: vi.fn(() => ({ apiKey: 'gateway-key' })),
}));
vi.mock('@/lib/server/side-call-training-policy', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  mocks.trainingOptOut.mockImplementation(actual.sideCallTrainingOptOut);
  mocks.noTrainingProviderIds.mockImplementation(actual.noTrainingProviderIds);
  return {
    ...actual,
    sideCallTrainingOptOut: mocks.trainingOptOut,
    noTrainingProviderIds: mocks.noTrainingProviderIds,
  };
});
vi.mock('@agiworkforce/providers-factory', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createVercelGatewayEmbeddings: vi.fn(() => ({ embed: mocks.gatewayEmbed })),
}));

const {
  embedTextsMetered,
  estimateEmbeddingTokens,
  resolveRetrievalEmbeddingRoute,
  RetrievalEmbeddingError,
} = await import('../retrieval-embedding-service');

const EMBEDDING_MODEL = getRoutingSlotModel('embedding_default');
const GATEWAY_ROUTE = listManagedRoutesForModel(EMBEDDING_MODEL).find(
  (route) => getRegistryRoute(route.routeId)?.harnessId === 'vercel_gateway/embeddings',
);

const db = {} as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.trainingOptOut.mockResolvedValue(true);
  mocks.available.mockReturnValue(new Set(['vercel_gateway']));
  mocks.access.mockResolvedValue({
    allowed: true,
    code: 'allowed',
    reason: '',
    organizationId: null,
  });
  mocks.reserve.mockResolvedValue({ idempotencyKey: 'key', leaseToken: 'lease' });
  mocks.finalize.mockResolvedValue({});
  mocks.started.mockResolvedValue(undefined);
  mocks.admit.mockResolvedValue({ status: 'admitted' });
});

describe('embedTextsMetered under managed admission', () => {
  it('admits the exact embedding route for the account before anything is reserved', async () => {
    mocks.gatewayEmbed.mockResolvedValue({ vectors: [[0.1]], promptTokens: 1 });
    await embedTextsMetered({
      db,
      userId: 'user-1',
      organizationId: 'org-1',
      texts: ['hello'],
      purpose: 'query',
      operationKey: 'op',
      forceNoTraining: true,
    }).catch(() => undefined);
    expect(mocks.admit).toHaveBeenCalledWith({
      kind: 'fixed_model',
      account: { db, userId: 'user-1', organizationId: 'org-1' },
      need: { modelKey: EMBEDDING_MODEL, provider: 'vercel_gateway', keepOutOfTraining: true },
    });
  });

  it('refuses without reserving or calling the provider when no route is admitted', async () => {
    for (const reason of ['no_route', 'policy_unreadable']) {
      vi.clearAllMocks();
      mocks.trainingOptOut.mockResolvedValue(true);
      mocks.available.mockReturnValue(new Set(['vercel_gateway']));
      mocks.admit.mockResolvedValue({ status: 'refused', reason, code: null });
      await expect(
        embedTextsMetered({
          db,
          userId: 'user-1',
          organizationId: 'org-1',
          texts: ['hello'],
          purpose: 'query',
          operationKey: 'op',
        }),
      ).rejects.toMatchObject({ code: 'no_route' });
      expect(mocks.reserve).not.toHaveBeenCalled();
      expect(mocks.gatewayEmbed).not.toHaveBeenCalled();
    }
  });
});

describe('resolveRetrievalEmbeddingRoute', () => {
  it('routes the embedding slot through the AI Gateway route the registry declares', () => {
    expect(GATEWAY_ROUTE).toBeDefined();
    const route = resolveRetrievalEmbeddingRoute(new Set(['vercel_gateway']));
    expect(route).toMatchObject({
      provider: 'vercel_gateway',
      harnessId: 'vercel_gateway/embeddings',
      providerModelId: GATEWAY_ROUTE?.providerModelId,
    });
    expect(route?.model.id).toBe(EMBEDDING_MODEL);
  });

  it('finds no route when no embedding provider is credentialed', () => {
    expect(resolveRetrievalEmbeddingRoute(new Set())).toBeNull();
  });
});

describe('embedTextsMetered', () => {
  it('reserves, calls the gateway at the index width and settles the billed tokens', async () => {
    mocks.gatewayEmbed.mockResolvedValue({
      vectors: [[0.1], [0.2]],
      promptTokens: 42,
    });

    const result = await embedTextsMetered({
      db,
      userId: 'user-1',
      organizationId: null,
      texts: ['first', 'second'],
      purpose: 'document',
      operationKey: 'doc-1:1:0',
    });

    expect(result.model).toBe(EMBEDDING_MODEL);
    expect(mocks.gatewayEmbed).toHaveBeenCalledWith({
      model: GATEWAY_ROUTE?.providerModelId,
      input: ['first', 'second'],
      dimensions: RETRIEVAL_EMBEDDING_DIMENSIONS,
    });
    const reservation = mocks.reserve.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(reservation).toMatchObject({
      userId: 'user-1',
      provider: 'vercel_gateway',
      model: EMBEDDING_MODEL,
      isFlagship: false,
    });
    expect(String(reservation['idempotencyKey']).length).toBeLessThanOrEqual(128);
    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'completed',
        usage: expect.objectContaining({
          type: 'retrieval_embedding',
          promptTokens: 42,
          providerCallObservations: [
            expect.objectContaining({ provider: 'vercel_gateway', model: EMBEDDING_MODEL }),
          ],
        }),
      }),
    );
  });

  it('fingerprints what was sent, so one key cannot cover two different texts', async () => {
    mocks.gatewayEmbed.mockResolvedValue({ vectors: [[0.1]], promptTokens: 1 });
    const call = (text: string) =>
      embedTextsMetered({
        db,
        userId: 'user-1',
        organizationId: null,
        texts: [text],
        purpose: 'query',
        operationKey: 'user-1:message',
      });

    await call('alpha');
    await call('gamma');
    await call('alpha');

    const hashes = mocks.reserve.mock.calls.map(
      (call) => (call[0] as Record<string, unknown>)['requestHash'],
    );
    expect(hashes[0]).not.toBe(hashes[1]);
    expect(hashes[0]).toBe(hashes[2]);
  });

  it('embeds when the gateway was busy for a moment, on one reservation', async () => {
    mocks.reserve.mockClear();
    mocks.gatewayEmbed.mockReset();
    mocks.gatewayEmbed
      .mockRejectedValueOnce(Object.assign(new Error('busy'), { status: 529 }))
      .mockResolvedValue({ vectors: [[0.1]], promptTokens: 1 });

    await embedTextsMetered({
      db,
      userId: 'user-1',
      organizationId: null,
      texts: ['first'],
      purpose: 'document',
      operationKey: 'doc-1:1:0',
    });

    expect(mocks.gatewayEmbed).toHaveBeenCalledTimes(2);
    expect(mocks.reserve).toHaveBeenCalledOnce();
  });

  it('embeds on the default route when it was busy for a moment, after the wait it named', async () => {
    vi.useFakeTimers();
    mocks.trainingOptOut.mockResolvedValue(false);
    mocks.available.mockReturnValue(new Set(['google', 'vercel_gateway']));
    const sentAt: number[] = [];
    vi.stubGlobal('fetch', async (url: unknown) => {
      if (!String(url).endsWith(':batchEmbedContents')) return new Response(null, { status: 404 });
      sentAt.push(Date.now());
      if (sentAt.length === 1) {
        return new Response('{"error":{"details":[{"retryDelay":"3s"}]}}', { status: 503 });
      }
      const values = Array.from({ length: RETRIEVAL_EMBEDDING_DIMENSIONS }, () => 0.1);
      return Response.json({ embeddings: [{ values }] });
    });
    try {
      const pending = embedTextsMetered({
        db,
        userId: 'user-1',
        organizationId: null,
        texts: ['first'],
        purpose: 'document',
        operationKey: 'doc-1:1:0',
      });
      pending.catch(() => undefined);
      await vi.runAllTimersAsync();

      await expect(pending).resolves.toMatchObject({ vectors: [expect.any(Array)] });
      expect(sentAt).toHaveLength(2);
      expect(sentAt[1]! - sentAt[0]!).toBeGreaterThanOrEqual(3_000);
      expect(mocks.gatewayEmbed).not.toHaveBeenCalled();
      expect(mocks.reserve).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('releases the reservation and reports a provider failure', async () => {
    mocks.gatewayEmbed.mockRejectedValue(new Error('upstream down'));

    await expect(
      embedTextsMetered({
        db,
        userId: 'user-1',
        organizationId: null,
        texts: ['first'],
        purpose: 'query',
        operationKey: 'user-1:search',
      }),
    ).rejects.toMatchObject({ code: 'provider_failed' });
    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
    );
  });

  it('never reserves for a caller without managed compute', async () => {
    mocks.access.mockResolvedValue({
      allowed: false,
      code: 'policy_denied',
      reason: 'Workspace policy blocks managed compute.',
      organizationId: 'org-1',
    });

    const failure = embedTextsMetered({
      db,
      userId: 'user-1',
      organizationId: 'org-1',
      texts: ['first'],
      purpose: 'query',
      operationKey: 'user-1:search',
    });
    await expect(failure).rejects.toBeInstanceOf(RetrievalEmbeddingError);
    await expect(failure).rejects.toMatchObject({ code: 'not_entitled' });
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
});

describe('embedTextsMetered training policy', () => {
  it('embeds Google-derived text only with providers that keep inputs out of training, whatever the account preference', async () => {
    mocks.trainingOptOut.mockResolvedValue(false);
    mocks.gatewayEmbed.mockResolvedValue({ vectors: [[0.1]], promptTokens: 1 });

    await embedTextsMetered({
      db,
      userId: 'user-1',
      organizationId: null,
      texts: ['from gmail'],
      purpose: 'document',
      operationKey: 'doc-1:1:0',
      forceNoTraining: true,
    });

    expect(mocks.trainingOptOut).not.toHaveBeenCalled();
    expect(mocks.noTrainingProviderIds).toHaveBeenCalledWith(new Set(['vercel_gateway']));
  });

  it('follows the account preference when the text carries no Google data', async () => {
    mocks.trainingOptOut.mockResolvedValue(false);
    mocks.gatewayEmbed.mockResolvedValue({ vectors: [[0.1]], promptTokens: 1 });

    await embedTextsMetered({
      db,
      userId: 'user-1',
      organizationId: null,
      texts: ['plain'],
      purpose: 'query',
      operationKey: 'user-1:conversation',
    });

    expect(mocks.trainingOptOut).toHaveBeenCalledOnce();
    expect(mocks.noTrainingProviderIds).not.toHaveBeenCalled();
  });

  it('refuses rather than falling back when no embedding provider keeps inputs out of training', async () => {
    mocks.noTrainingProviderIds.mockReturnValueOnce(new Set());

    await expect(
      embedTextsMetered({
        db,
        userId: 'user-1',
        organizationId: null,
        texts: ['from drive'],
        purpose: 'document',
        operationKey: 'doc-2:1:0',
        forceNoTraining: true,
      }),
    ).rejects.toMatchObject({ code: 'no_route' });
    expect(mocks.gatewayEmbed).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
});

describe('embedding token estimate (S-F115, S-F116)', () => {
  it('counts a quarter token per ASCII character, summed before rounding', () => {
    expect(estimateEmbeddingTokens(['a'.repeat(1_000)])).toBe(250);
    expect(estimateEmbeddingTokens(['ab', 'cd', 'e'])).toBe(2);
    expect(estimateEmbeddingTokens([''])).toBe(1);
  });

  it('counts every non-ASCII code point as a whole token', () => {
    expect(estimateEmbeddingTokens(['漢'.repeat(1_000)])).toBe(1_000);
    expect(estimateEmbeddingTokens(['😀😀'])).toBe(2);
    expect(estimateEmbeddingTokens(['abcd漢'])).toBe(2);
  });

  it('caps each input at the tokens the model accepts', () => {
    expect(estimateEmbeddingTokens(['漢'.repeat(10_000), 'abcd'], 8_192)).toBe(8_193);
  });

  it('settles a Google-routed batch of dense-script text at no fewer tokens than characters', async () => {
    mocks.available.mockReturnValue(new Set(['google']));
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        embeddings: [{ values: new Array(RETRIEVAL_EMBEDDING_DIMENSIONS).fill(0.1) }],
      }),
      text: async () => '',
    }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await embedTextsMetered({
        db,
        userId: 'user-1',
        organizationId: null,
        texts: ['漢'.repeat(1_000)],
        purpose: 'document',
        operationKey: 'doc-cjk:1:0',
      });
    } finally {
      vi.unstubAllGlobals();
    }

    expect(fetchMock).toHaveBeenCalled();
    const reservation = mocks.reserve.mock.calls[0]?.[0] as { estimatedCostMicrousd: number };
    const settlement = mocks.finalize.mock.calls[0]?.[0] as {
      actualCostMicrousd: number;
      usage: { promptTokens: number };
    };
    expect(settlement.usage.promptTokens).toBeGreaterThanOrEqual(1_000);
    expect(settlement.actualCostMicrousd).toBe(reservation.estimatedCostMicrousd);
  });
});
