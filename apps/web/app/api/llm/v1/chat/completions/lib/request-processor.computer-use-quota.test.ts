import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  getAllowedModelsForTier,
  getDefaultModelFor,
  getTierPolicy,
  isFlagshipModel,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/connector-policy-service');
type ScanModule1 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule2 = typeof import('./chat-attachment-hydration');
type ScanModule3 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule4 = typeof import('@/lib/server/user-identity');
type ScanModule5 = typeof import('@/lib/services/managed-usage-request-service');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  webDomains: vi.fn(),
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
    userId: 'user-max',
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
  DEVICE_STEP_DEFINITIONS,
  DEVICE_STEP_TOOLS,
  encodeDesktopHostDeclaration,
  type DesktopHostDeclaration,
} from '@agiworkforce/local-runtime-contract';
import { processRequest } from './request-processor';
import type { AuthGateSuccess } from './auth-gate';
type RlsDbModule = typeof import('@/lib/server/rls-db');

const MAX_CHAT_MODEL = getDefaultModelFor('max', 'chat');
const FLAGSHIP_MODEL = getAllowedModelsForTier('flagship_additions')[0]!;
const EVERYDAY_MODEL = getDefaultModelFor('free', 'chat');
const COMPUTER_USE_HARD_CAP = getTierPolicy('max').computerUseHardCap!;
const COMPUTER_USE_TOOLS = DEVICE_STEP_TOOLS.filter(
  (tool) => DEVICE_STEP_DEFINITIONS[tool].capability === 'computer.use',
);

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

function declaration(capabilities: DesktopHostDeclaration['capabilities']): DesktopHostDeclaration {
  return {
    deviceId: 'device-abc',
    deviceName: 'Work MacBook',
    platform: 'darwin',
    appVersion: '1.2.3',
    capabilities,
    roots: [{ id: 'root-1', name: 'Documents', path: '/Users/qa/Documents' }],
  };
}

function chatRequest(
  key: string,
  options: { model?: string; host?: DesktopHostDeclaration | null } = {},
): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': options.host ? 'desktop' : 'web',
      ...(options.host ? { [DEVICE_HOST_HEADER]: encodeDesktopHostDeclaration(options.host) } : {}),
    },
    body: JSON.stringify({
      model: options.model ?? MAX_CHAT_MODEL,
      messages: [{ role: 'user', content: 'open Notes and write my shopping list' }],
      stream: true,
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

function toolNames(tools: unknown[] | undefined): string[] {
  return (tools ?? []).flatMap((tool) => {
    const fn = (tool as { function?: { name?: unknown } }).function;
    return typeof fn?.name === 'string' ? [fn.name] : [];
  });
}

function systemText(messages: readonly { role: string; content: unknown }[]): string {
  return messages
    .filter((message) => message.role === 'system')
    .map((message) =>
      typeof message.content === 'string' ? message.content : JSON.stringify(message.content),
    )
    .join('\n');
}

let computerUseConsumed = 0;

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();
  computerUseConsumed = 0;

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockImplementation(async (sql: string) =>
    typeof sql === 'string' && sql.includes(`'quotaFeature' = 'computer_use'`)
      ? [{ consumed: computerUseConsumed }]
      : [],
  );
  mocks.webDomains.mockResolvedValue(null);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: {},
      userId: 'user-max',
      idempotencyKey: 'computer-use',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostCents,
    }),
  );

  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-max',
    credits_allocated_cents: 1_000_000,
    credits_remaining_cents: 990_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

describe('computer-use turns are metered as computer use', () => {
  it('has computer-use device steps to offer', () => {
    expect(COMPUTER_USE_TOOLS.length).toBeGreaterThan(0);
    expect(COMPUTER_USE_HARD_CAP).toBeGreaterThan(0);
  });

  it('tags a turn that hands the model the screen, whatever model serves it', async () => {
    const result = await processRequest(
      chatRequest('computer-use-1', { host: declaration(['filesystem.read', 'computer.use']) }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quotaFeature).toBe('computer_use');
    expect(mocks.reserveManagedUsage).toHaveBeenCalledWith(
      expect.objectContaining({ quotaFeature: 'computer_use' }),
    );
    expect(toolNames(result.llmRequest.tools)).toEqual(
      expect.arrayContaining([...COMPUTER_USE_TOOLS]),
    );
  });

  it('leaves a desktop turn without screen control metered as chat', async () => {
    const result = await processRequest(
      chatRequest('computer-use-2', { host: declaration(['filesystem.read']) }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quotaFeature).toBe('chat');
  });

  it('keeps answering once the monthly allowance is spent, without the screen, and says why', async () => {
    computerUseConsumed = COMPUTER_USE_HARD_CAP;
    const result = await processRequest(
      chatRequest('computer-use-3', { host: declaration(['filesystem.read', 'computer.use']) }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quotaFeature).toBe('chat');
    expect(mocks.reserveManagedUsage).toHaveBeenCalledWith(
      expect.objectContaining({ quotaFeature: 'chat' }),
    );
    const names = toolNames(result.llmRequest.tools);
    for (const tool of COMPUTER_USE_TOOLS) expect(names).not.toContain(tool);
    expect(names).toContain('device_read_file');
    expect(result.deviceHost?.capabilities).not.toContain('computer.use');
    expect(systemText(result.llmRequest.messages)).toContain(
      "You've used this month's computer use allowance. Wait for next month or upgrade.",
    );
  });
});

describe('an explicit flagship pick counts against the flagship weekly share', () => {
  it('reserves a flagship model as flagship', async () => {
    expect(isFlagshipModel(FLAGSHIP_MODEL)).toBe(true);
    const result = await processRequest(
      chatRequest('flagship-pick-1', { model: FLAGSHIP_MODEL }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.isFlagshipRequest).toBe(true);
    expect(mocks.reserveManagedUsage).toHaveBeenCalledWith(
      expect.objectContaining({ isFlagship: true }),
    );
  });

  it('does not count an everyday model against the share', async () => {
    expect(isFlagshipModel(EVERYDAY_MODEL)).toBe(false);
    const result = await processRequest(
      chatRequest('flagship-pick-2', { model: EVERYDAY_MODEL }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.isFlagshipRequest).toBe(false);
    expect(mocks.reserveManagedUsage).toHaveBeenCalledWith(
      expect.objectContaining({ isFlagship: false }),
    );
  });
});
