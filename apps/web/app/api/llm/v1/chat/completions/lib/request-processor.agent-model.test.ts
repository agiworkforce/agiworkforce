import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { canAccessModelForSubscriptionTier, getSelectableModels } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/connector-policy-service');
type ScanModule1 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule2 = typeof import('./chat-attachment-hydration');
type ScanModule3 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule4 = typeof import('@/lib/server/user-identity');
type ScanModule5 = typeof import('@/lib/services/managed-usage-request-service');
type AgentTurnConfigModule = typeof import('@/lib/agents/agent-turn-config');
type ToolApprovalPolicyModule = typeof import('./tool-approval-policy');
type CloudHostModule = typeof import('@/lib/device-steps/cloud-host');

function modelOnPlanOnly(included: string, excluded: string): string {
  const model = getSelectableModels().find(
    (candidate) =>
      candidate.capabilities?.tools === true &&
      canAccessModelForSubscriptionTier(candidate.id, included) &&
      !canAccessModelForSubscriptionTier(candidate.id, excluded),
  );
  if (!model) throw new Error(`The catalog has no ${included} model outside ${excluded}`);
  return model.id;
}

const MAX_ONLY_MODEL = modelOnPlanOnly('max', 'premium');

const mocks = vi.hoisted(() => ({
  resolveCloudHost: vi.fn(),
  loadAgentTurn: vi.fn(),
  loadApprovalPolicy: vi.fn(),
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  webDomains: vi.fn(),
}));

vi.mock('@/lib/agents/agent-turn-config', async (importOriginal) => ({
  ...(await importOriginal<AgentTurnConfigModule>()),
  loadAgentTurnConfig: mocks.loadAgentTurn,
}));

vi.mock('./tool-approval-policy', async (importOriginal) => ({
  ...(await importOriginal<ToolApprovalPolicyModule>()),
  loadToolApprovalPolicy: mocks.loadApprovalPolicy,
}));

vi.mock('@/lib/device-steps/cloud-host', async (importOriginal) => ({
  ...(await importOriginal<CloudHostModule>()),
  resolveCloudHostForTurn: mocks.resolveCloudHost,
}));

vi.mock('@/lib/services/connector-policy-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  readWorkspaceWebDomainPolicy: mocks.webDomains,
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    organizationId: null,
    db: { query: mocks.scopedQuery },
    userId: 'user-pro',
  })),
}));

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, enforceManagedContentSafetyPreference: mocks.enforceSafety };
});

vi.mock('./chat-attachment-hydration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return { ...actual, hydrateChatAttachments: mocks.hydrate };
});

vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, loadManagedMemoryPolicy: mocks.loadPolicy };
});

vi.mock('@/lib/server/user-identity', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, buildCustomInstructionsPreamble: mocks.customInstructions };
});

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule5>();
  return { ...actual, reserveManagedUsageRequest: mocks.reserveManagedUsage };
});

import { CreditService } from '@/lib/services/credit-service';
import { processRequest } from './request-processor';
import { agentConfig } from '@/lib/agents/__tests__/agent-fixtures';
import type { AuthGateSuccess } from './auth-gate';

type RlsDbModule = typeof import('@/lib/server/rls-db');

const DISABLED_POLICY = {
  enabled: false,
  generateFromHistory: false,
  allowToolAssistedGeneration: false,
};

const basicSubscription = {
  id: 'sub-basic',
  user_id: 'user-pro',
  plan_tier: 'premium',
  status: 'active' as const,
  current_period_start: new Date('2026-09-01T00:00:00Z'),
  current_period_end: new Date('2026-10-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

const THREAD = '00000000-0000-4000-8000-00000000c0de';

function chatRequest(key: string): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: 'auto',
      messages: [{ role: 'user', content: 'summarise the plan for the week' }],
      conversation_id: THREAD,
      stream: true,
    }),
  });
}

function auth(overrides: Partial<AuthGateSuccess> = {}): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription: basicSubscription,
    boundSurface: 'web',
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue(DISABLED_POLICY);
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.webDomains.mockResolvedValue(null);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: {},
      userId: 'user-pro',
      idempotencyKey: 'device-tools',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostCents,
    }),
  );

  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-pro',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

function agentTurn(model: string) {
  return {
    ok: true,
    turn: {
      agentId: 'agent-1',
      config: agentConfig({ model }),
      files: [],
      approvalPolicy: null,
      environment: 'cloud',
      memoryEnabled: true,
      usesAccountMemory: true,
    },
  };
}

describe("an agent's model and the runner's plan", () => {
  beforeEach(() => {
    mocks.resolveCloudHost.mockResolvedValue(null);
    mocks.loadApprovalPolicy.mockResolvedValue('autonomous');
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('from web_conversations c')
        ? [
            {
              id: THREAD,
              project_id: null,
              is_temporary: false,
              selected_route_id: null,
              instructions: null,
              agent_id: 'agent-1',
            },
          ]
        : [],
    );
  });

  it('never dispatches a Max-only agent model on a Premium plan Auto turn', async () => {
    mocks.loadAgentTurn.mockResolvedValue(agentTurn(MAX_ONLY_MODEL));
    const result = await processRequest(chatRequest('agent-model-basic'), auth());

    expect(mocks.loadAgentTurn).toHaveBeenCalled();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.model).not.toBe(MAX_ONLY_MODEL);
    expect(result.llmRequest.model).not.toBe(MAX_ONLY_MODEL);
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalledWith(
      expect.objectContaining({ model: MAX_ONLY_MODEL }),
    );
  });
});
