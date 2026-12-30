import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  canAccessModelForSubscriptionTier,
  listCanonicalModels,
  type ModelMetadata,
} from '@agiworkforce/types';

type LibServerRlsDbModule = typeof import('@/lib/server/rls-db');
type SafetyModule = typeof import('@/lib/services/managed-content-safety-service');
type HydrationModule = typeof import('./chat-attachment-hydration');
type MemoryModule = typeof import('@/lib/services/managed-memory-context-service');
type IdentityModule = typeof import('@/lib/server/user-identity');
type UsageModule = typeof import('@/lib/services/managed-usage-request-service');
type EarlierFilesModule = typeof import('@/lib/services/earlier-office-files');

const mocks = vi.hoisted(() => ({
  scopedQuery: vi.fn(),
  listFiles: vi.fn(),
  currentText: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<LibServerRlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'user-pro',
    organizationId: null,
  })),
}));
vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => ({
  ...(await importOriginal<SafetyModule>()),
  enforceManagedContentSafetyPreference: async () => ({ enabled: false, allowed: true }),
}));
vi.mock('./chat-attachment-hydration', async (importOriginal) => ({
  ...(await importOriginal<HydrationModule>()),
  hydrateChatAttachments: async () => undefined,
}));
vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<MemoryModule>()),
  loadManagedMemoryPolicy: async () => ({
    enabled: true,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  }),
}));
vi.mock('@/lib/server/user-identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  buildCustomInstructionsPreamble: async () => null,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<UsageModule>()),
  reserveManagedUsageRequest: async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
    db: {},
    userId: 'user-pro',
    idempotencyKey: 'earlier-office-file',
    requestHash: 'hash',
    leaseToken: 'lease',
    estimatedCostCents,
  }),
}));
vi.mock('@/lib/services/earlier-office-files', async (importOriginal) => ({
  ...(await importOriginal<EarlierFilesModule>()),
  listEarlierOfficeFiles: mocks.listFiles,
  currentTextOfEarlierOfficeFile: mocks.currentText,
}));

import { CreditService } from '@/lib/services/credit-service';
import type { AuthGateSuccess } from './auth-gate';
import { processRequest } from './request-processor';

const PLAN_TIER = 'max';
const CONVERSATION_ID = '0190a000-0000-4000-8000-0000000000c1';
const FRUIT = {
  id: '0190a000-0000-7000-8000-0000000000e1',
  filename: 'fruit.xlsx',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  sha256: 'a'.repeat(64),
};
const CURRENT_TEXT = 'A file you made earlier.\nBanana,4';

function chatModel(): ModelMetadata {
  const model = listCanonicalModels().find(
    (candidate) =>
      candidate.provider === 'anthropic' &&
      candidate.capabilities.tools === true &&
      candidate.capabilities.streaming === true &&
      canAccessModelForSubscriptionTier(candidate.id, PLAN_TIER),
  );
  if (!model) throw new Error('The catalog has no Claude chat model for this test');
  return model;
}

function auth(): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription: {
      id: 'sub-max',
      user_id: 'user-pro',
      plan_tier: PLAN_TIER,
      status: 'active' as const,
      current_period_start: new Date('2026-12-01T00:00:00Z'),
      current_period_end: new Date('2027-01-01T00:00:00Z'),
      stripe_subscription_id: 'stripe-sub-max',
      stripe_price_id: 'stripe-price-max',
    },
    boundSurface: 'web',
  };
}

async function ask(question: string) {
  const result = await processRequest(
    new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'earlier-office-file',
        'x-agi-surface': 'web',
      },
      body: JSON.stringify({
        model: chatModel().id,
        messages: [
          { role: 'user', content: 'Make a workbook of fruit.' },
          { role: 'assistant', content: 'I made fruit.xlsx for you.' },
          { role: 'user', content: question },
        ],
        stream: true,
        conversation_id: CONVERSATION_ID,
      }),
    }),
    auth(),
  );
  if (!result.ok) throw new Error(await result.response.text());
  return result;
}

const toolNames = (result: Awaited<ReturnType<typeof ask>>) =>
  (result.llmRequest.tools ?? []).map(
    (tool) => (tool as { function?: { name?: string } }).function?.name,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.listFiles.mockReset().mockResolvedValue([FRUIT]);
  mocks.currentText.mockReset().mockResolvedValue(CURRENT_TEXT);
  mocks.scopedQuery.mockReset().mockImplementation(async (sql: string) =>
    sql.includes('from web_conversations c')
      ? [
          {
            id: CONVERSATION_ID,
            project_id: null,
            is_temporary: false,
            selected_route_id: null,
            instructions: null,
            agent_id: null,
          },
        ]
      : [],
  );
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-max',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

describe('a request to change a file the assistant made earlier', () => {
  const change = 'Change the banana quantity to 10 in fruit.xlsx and keep the formulas.';

  it('reaches the model with what the file holds now, as outside content, and the file tool', async () => {
    const result = await ask(change);

    expect(mocks.currentText).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-pro', conversationId: CONVERSATION_ID }),
      [FRUIT],
      change,
    );
    expect(JSON.stringify(result.llmRequest)).toContain('Banana,4');
    expect(result.untrustedContextPresent).toBe(true);
    expect(result.carriesEarlierOfficeFile).toBe(true);
    expect(toolNames(result)).toContain('create_office_file');
  });

  it('goes on without the text when the file cannot be read', async () => {
    mocks.currentText.mockRejectedValue(new Error('storage down'));
    const result = await ask(change);
    expect(JSON.stringify(result.llmRequest)).not.toContain('Banana,4');
    expect(result.carriesEarlierOfficeFile).toBeUndefined();
  });

  it('does not read a file for a question that changes nothing', async () => {
    const result = await ask('Why are bananas curved?');
    expect(mocks.currentText).not.toHaveBeenCalled();
    expect(result.carriesEarlierOfficeFile).toBeUndefined();
  });
});
