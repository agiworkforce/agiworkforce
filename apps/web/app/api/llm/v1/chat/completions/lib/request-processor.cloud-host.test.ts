import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/connector-policy-service');
type ScanModule1 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule2 = typeof import('./chat-attachment-hydration');
type ScanModule3 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule4 = typeof import('@/lib/server/user-identity');
type ScanModule5 = typeof import('@/lib/services/managed-usage-request-service');
type CloudHostModule = typeof import('@/lib/device-steps/cloud-host');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');

const mocks = vi.hoisted(() => ({
  resolveCloudHost: vi.fn(),
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  webDomains: vi.fn(),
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

function toolNames(tools: unknown[] | undefined): string[] {
  return (tools ?? []).flatMap((tool) => {
    const fn = (tool as { function?: { name?: unknown } }).function;
    return typeof fn?.name === 'string' ? [fn.name] : [];
  });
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

const HOST = {
  userId: 'user-pro',
  agentId: 'agent-computer',
  conversationId: THREAD,
  planTier: 'max',
};

describe('the cloud computer is declared by the server, for a computer agent thread', () => {
  beforeEach(() => {
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('from web_conversations c')
        ? [
            {
              id: THREAD,
              project_id: null,
              is_temporary: false,
              selected_route_id: null,
              instructions: null,
              agent_id: null,
            },
          ]
        : [],
    );
  });

  it('asks the resolver about this conversation and this plan', async () => {
    mocks.resolveCloudHost.mockResolvedValue(null);
    await processRequest(chatRequest('cloud-host-0', 'web', false), auth());
    expect(mocks.resolveCloudHost).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-pro', conversationId: THREAD, planTier: 'max' }),
    );
  });

  it('offers the cloud computer steps when the resolver declares a host', async () => {
    mocks.resolveCloudHost.mockResolvedValue(HOST);
    const result = await processRequest(chatRequest('cloud-host-1', 'web', false), auth());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cloudHost).toEqual(HOST);
    const names = toolNames(result.llmRequest.tools);
    expect(names).toContain('device_screenshot');
    expect(names).toContain('device_browser_navigate');
    expect(names).not.toContain('device_start_command');
  });

  it('drops a desktop declaration on a cloud computer turn', async () => {
    mocks.resolveCloudHost.mockResolvedValue(HOST);
    const result = await processRequest(chatRequest('cloud-host-2', 'desktop', true), auth());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cloudHost).toEqual(HOST);
    expect(result.deviceHost).toBeUndefined();
  });

  it('declares nothing when the resolver declares nothing', async () => {
    mocks.resolveCloudHost.mockResolvedValue(null);
    const result = await processRequest(chatRequest('cloud-host-3', 'web', false), auth());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cloudHost).toBeUndefined();
    expect(toolNames(result.llmRequest.tools)).not.toContain('device_screenshot');
  });
});
