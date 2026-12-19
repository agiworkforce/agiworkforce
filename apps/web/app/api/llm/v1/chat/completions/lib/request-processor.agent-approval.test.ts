import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/connector-policy-service');
type ScanModule1 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule2 = typeof import('./chat-attachment-hydration');
type ScanModule3 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule4 = typeof import('@/lib/server/user-identity');
type ScanModule5 = typeof import('@/lib/services/managed-usage-request-service');
type AgentTurnConfigModule = typeof import('@/lib/agents/agent-turn-config');
type ToolApprovalPolicyModule = typeof import('./tool-approval-policy');
type CloudHostModule = typeof import('@/lib/device-steps/cloud-host');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');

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
  applyAgentTurnConfig: vi.fn(),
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
import {
  DEVICE_HOST_HEADER,
  encodeDesktopHostDeclaration,
  type DesktopHostDeclaration,
} from '@agiworkforce/local-runtime-contract';
import { processRequest } from './request-processor';
import { withAgentToolApprovalLevel } from './tool-approval-policy';
import { agentConfig } from '@/lib/agents/__tests__/agent-fixtures';
import type { AuthGateSuccess } from './auth-gate';

type RlsDbModule = typeof import('@/lib/server/rls-db');

const DISABLED_POLICY = {
  enabled: false,
  generateFromHistory: false,
  allowToolAssistedGeneration: false,
};

const proSubscription = {
  id: 'sub-pro',
  user_id: 'user-pro',
  plan_tier: 'max',
  status: 'active' as const,
  current_period_start: new Date('2026-09-01T00:00:00Z'),
  current_period_end: new Date('2026-10-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

const DECLARATION: DesktopHostDeclaration = {
  deviceId: 'device-abc',
  deviceName: 'Work MacBook',
  platform: 'darwin',
  appVersion: '1.2.3',
  capabilities: ['filesystem.read'],
  roots: [{ id: 'root-1', name: 'Documents', path: '/Users/qa/Documents' }],
};

const THREAD = '00000000-0000-4000-8000-00000000c0de';

function chatRequest(key: string, surface: string, declare: boolean): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': surface,
      ...(declare ? { [DEVICE_HOST_HEADER]: encodeDesktopHostDeclaration(DECLARATION) } : {}),
    },
    body: JSON.stringify({
      model: PREMIUM_CHAT_MODEL,
      messages: [{ role: 'user', content: 'open example.com and tell me the heading' }],
      conversation_id: THREAD,
      web_search: true,
      stream: true,
    }),
  });
}

function auth(overrides: Partial<AuthGateSuccess> = {}): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription: proSubscription,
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

function agentTurn(
  approvalPolicy: 'ask_every_time' | 'auto_approve_read_only' | 'autonomous' | null,
) {
  return {
    ok: true,
    turn: {
      agentId: 'agent-1',
      config: agentConfig({ approvalPolicy }),
      files: [],
      approvalPolicy,
      environment: 'cloud',
      memoryEnabled: true,
      usesAccountMemory: true,
    },
  };
}

describe('the native tool choice uses the effective approval level', () => {
  beforeEach(() => {
    mocks.resolveCloudHost.mockResolvedValue(null);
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
    // The account allows everything; only the agent's level can tighten it.
    mocks.loadApprovalPolicy.mockImplementation(
      async (
        _db: unknown,
        _userId: string,
        agent: Parameters<typeof withAgentToolApprovalLevel>[1],
      ) => withAgentToolApprovalLevel('autonomous', agent ?? null),
    );
  });

  it("caps the account's level at the agent's own level on an attended turn", async () => {
    mocks.loadAgentTurn.mockResolvedValue(agentTurn('ask_every_time'));
    const result = await processRequest(chatRequest('approval-agent-1', 'web', false), auth());

    expect(mocks.loadApprovalPolicy).toHaveBeenCalledWith(expect.anything(), 'user-pro', {
      agentPolicy: 'ask_every_time',
      attendance: 'attended',
    });
    expect(result.ok && result.toolApprovalPolicy).toBe('ask_every_time');
  });

  it('asks before changes on an unattended run of an agent with no level of its own', async () => {
    mocks.loadAgentTurn.mockResolvedValue(agentTurn(null));
    const result = await processRequest(chatRequest('approval-agent-2', 'web', false), auth(), {
      attendance: 'unattended',
    });

    expect(mocks.loadApprovalPolicy).toHaveBeenCalledWith(expect.anything(), 'user-pro', {
      agentPolicy: null,
      attendance: 'unattended',
    });
    expect(result.ok && result.toolApprovalPolicy).toBe('auto_approve_read_only');
  });

  it("keeps the account's level for an attended agent with no level of its own", async () => {
    mocks.loadAgentTurn.mockResolvedValue(agentTurn(null));
    const result = await processRequest(chatRequest('approval-agent-3', 'web', false), auth());
    expect(result.ok && result.toolApprovalPolicy).toBe('autonomous');
  });
});
