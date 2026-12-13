import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type PolicyGateModule = typeof import('@/lib/services/organization-policy-gate');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  zeroDataRetention: { required: false },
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

vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<PolicyGateModule>()),
  resolveZeroDataRetentionPolicy: async () => ({ ...mocks.zeroDataRetention }),
}));

import { NON_US_VENDOR_TRANSPORTS } from '@agiworkforce/compliance';
import { modelRegistry } from '@agiworkforce/model-registry';
import { explainRouteAdmission } from '@agiworkforce/routing';
import { CreditService } from '@/lib/services/credit-service';
import { managedRouteIdForHop } from '@/lib/server/managed-cloud-routing/routing-request';
import { processRequest } from './request-processor';

const proSubscription = {
  id: 'sub-pro',
  user_id: 'user-pro',
  plan_tier: 'premium',
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

function chatRequest(key: string, model: string = PREMIUM_CHAT_MODEL): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'Hello there' }],
      stream: false,
    }),
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.enforceSafety.mockReset();
  mocks.hydrate.mockReset();
  mocks.loadPolicy.mockReset();
  mocks.customInstructions.mockReset();
  mocks.scopedQuery.mockReset();
  mocks.reserveManagedUsage.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: { query: mocks.scopedQuery },
      userId: 'user-pro',
      idempotencyKey: 'lease-key',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostCents,
    }),
  );

  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-pro',
    credits_allocated_cents: 1_000_000,
    credits_remaining_cents: 990_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

const proAuth = {
  ok: true as const,
  userId: 'user-pro',
  token: 'session-token',
  subscription: proSubscription,
};

function shortOnCreditForTheFirstEstimate(): void {
  vi.spyOn(CreditService, 'checkAvailableMicrousd')
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true);
}

/**
 * W3: the Auto credit downgrade picked its model by list price and dispatched it
 * on the developer's default route, outside admission. It now re-resolves the
 * turn's own routing request on the economy profile, so a downgraded turn
 * clears the same rules: here, a zero-data-retention workspace.
 */
describe('the Auto credit downgrade goes through admission', () => {
  it.each([false, true])(
    'downgrades onto a route the turn admits (zero data retention required: %s)',
    async (zeroDataRetention) => {
      mocks.zeroDataRetention.required = zeroDataRetention;
      shortOnCreditForTheFirstEstimate();

      const result = await processRequest(
        chatRequest(`credit-downgrade-${String(zeroDataRetention)}`, 'auto'),
        proAuth,
      );

      if (!result.ok) {
        expect(result.response.status).toBe(402);
        return;
      }
      if (!result.usedFallback) return;
      expect(result.fallbackReason).toBe('insufficient_credits');
      const routeId = managedRouteIdForHop({
        modelKey: result.chatRequest.model,
        provider: result.provider,
      });
      expect(routeId, 'the downgrade must dispatch on a managed route').not.toBeNull();
      expect(result.admittedRouteId).toBe(routeId);
      expect(NON_US_VENDOR_TRANSPORTS).not.toContain(
        modelRegistry.routes[routeId as keyof typeof modelRegistry.routes]?.provider,
      );
      expect(
        explainRouteAdmission(routeId as string, {
          selection: result.chatRequest.model,
          taskType: 'simple_chat',
          trustMode: 'managed_cloud',
          zeroDataRetentionOnly: zeroDataRetention,
        }),
      ).toEqual([]);
    },
  );
});
