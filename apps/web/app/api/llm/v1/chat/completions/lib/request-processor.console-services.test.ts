import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  getDefaultAutoRoutingProfile,
  getProviderConfig,
  listCanonicalModels,
  type ModelMetadata,
} from '@agiworkforce/types';
import { SERVICE_CHAT_CHOICES } from '@/features/admin/lib/platform-service-options';
import { nativeSearchToolName } from '@/lib/web-search/required-search';
import { isWebSearchTool } from '@/lib/web-search/web-search-tool';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  admitRun: vi.fn(),
  admitContinuation: vi.fn(),
  platformSearch: vi.fn(),
  chosenSlots: vi.fn(),
}));

vi.mock('@/lib/server/deep-research-count', async (importOriginal) => ({
  ...(await importOriginal<DeepResearchCountModule>()),
  admitDeepResearchRun: mocks.admitRun,
  admitDeepResearchContinuation: mocks.admitContinuation,
}));
vi.mock('@/lib/server/platform-services', async (importOriginal) => ({
  ...(await importOriginal<PlatformServicesModule>()),
  researchUsesPlatformSearch: mocks.platformSearch,
  chosenSlotsForAuto: mocks.chosenSlots,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<LibServerRlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'user-max',
    organizationId: null,
  })),
}));

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, enforceManagedContentSafetyPreference: mocks.enforceSafety };
});

vi.mock('./chat-attachment-hydration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, hydrateChatAttachments: mocks.hydrate };
});

vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return { ...actual, loadManagedMemoryPolicy: mocks.loadPolicy };
});

vi.mock('@/lib/server/user-identity', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, buildCustomInstructionsPreamble: mocks.customInstructions };
});

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, reserveManagedUsageRequest: mocks.reserveManagedUsage };
});

import { CreditService } from '@/lib/services/credit-service';
import { processRequest } from './request-processor';
import type { AuthGateSuccess } from './auth-gate';
type DeepResearchCountModule = typeof import('@/lib/server/deep-research-count');
type PlatformServicesModule = typeof import('@/lib/server/platform-services');
type LibServerRlsDbModule = typeof import('@/lib/server/rls-db');

const alwaysReasoningModel: ModelMetadata = (() => {
  const model = listCanonicalModels().find(
    (candidate) =>
      getProviderConfig(candidate.provider)?.outputLimitIncludesReasoning === true &&
      candidate.provider === 'openai' &&
      candidate.reasoning?.canDisableThinking === false &&
      (candidate.reasoning.supportedEfforts ?? []).includes('xhigh') &&
      candidate.maxOutputTokens === 128_000 &&
      candidate.tierPolicy?.minTier !== 'max',
  );
  if (!model) throw new Error('the catalogue carries no OpenAI model that always reasons');
  return model;
})();

const maxSubscription = {
  id: 'sub-max',
  user_id: 'user-max',
  plan_tier: 'max',
  status: 'active' as const,
  current_period_start: new Date('2026-11-01T00:00:00Z'),
  current_period_end: new Date('2026-12-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-max',
  stripe_price_id: 'stripe-price-max',
};

function chatRequest(key: string, extra: Record<string, unknown>): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: alwaysReasoningModel.id,
      messages: [{ role: 'user', content: 'Compare three vector databases.' }],
      stream: true,
      research: true,
      ...extra,
    }),
  });
}

function auth(): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-max',
    token: 'session-token',
    subscription: maxSubscription,
    boundSurface: 'web',
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.platformSearch.mockResolvedValue(true);
  mocks.chosenSlots.mockResolvedValue(undefined);
  vi.stubEnv('PERPLEXITY_API_KEY', 'test-key');
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostMicrousd }: { estimatedCostMicrousd: number }) => ({
      db: {},
      userId: 'user-max',
      idempotencyKey: 'reasoning-budget',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostMicrousd,
    }),
  );
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-max',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
  mocks.admitRun.mockResolvedValue({ runId: 'run-counted', release: async () => undefined });
  mocks.admitContinuation.mockResolvedValue({
    runId: 'run-continued',
    release: async () => undefined,
  });
});

afterEach(() => vi.unstubAllEnvs());

/** Which search a request offers its model: ours, the model company's own, or none. */
function searchOffered(result: Awaited<ReturnType<typeof processRequest>>): string[] {
  if (!result.ok) throw new Error('the request was refused');
  return (result.llmRequest.tools ?? []).flatMap((tool) => {
    const name = (tool as { function?: { name?: string } }).function?.name ?? '';
    if (isWebSearchTool(name)) return ['ours'];
    return nativeSearchToolName(tool) === '' ? [] : ['the model company’s own'];
  });
}

describe('the search of a Deep Research run', () => {
  it('is ours when the founder’s console says so', async () => {
    const result = await processRequest(chatRequest('research-ours', {}), auth());

    expect(searchOffered(result)).toEqual(['ours']);
  });

  it('is the model company’s own when that is chosen', async () => {
    mocks.platformSearch.mockResolvedValue(false);

    const result = await processRequest(chatRequest('research-own', {}), auth());

    expect(searchOffered(result)).toEqual(['the model company’s own']);
  });
});

describe('the model of a chat on Auto', () => {
  const AUTO = getDefaultAutoRoutingProfile().id;
  const ask = async (key: string, model: string) => {
    const result = await processRequest(
      chatRequest(key, {
        model,
        research: false,
        messages: [{ role: 'user', content: 'Say hello in Danish.' }],
      }),
      auth(),
    );
    if (!result.ok) throw new Error('the request was refused');
    return result.chatRequest.model;
  };

  it('is the one the founder’s console puts first', async () => {
    const usual = await ask('auto-usual', AUTO);
    const other = SERVICE_CHAT_CHOICES.find((choice) => choice.modelKey !== usual)!;
    mocks.chosenSlots.mockResolvedValue(other.slots);

    expect(await ask('auto-chosen', AUTO)).toBe(other.modelKey);
    expect(mocks.chosenSlots).toHaveBeenLastCalledWith(AUTO, expect.any(String), 'max');
  });
});
