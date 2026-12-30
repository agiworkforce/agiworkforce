import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { modelWithFastTier } from '@agiworkforce/types/synthetic-traits';
import { modelRegistry } from '@agiworkforce/model-registry';
type ScanModule0 = typeof import('@/lib/server/neon-db');
type ScanModule1 = typeof import('@/lib/server/rls-db');
type ScanModule2 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule3 = typeof import('./chat-attachment-hydration');
type ScanModule4 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule5 = typeof import('@/lib/server/user-identity');
type ScanModule6 = typeof import('@/lib/services/managed-usage-request-service');

vi.unmock('@/lib/feature-flags/inference-kill-switches');
const mocks = vi.hoisted(() => ({
  flagQuery: vi.fn(),
  scopedQuery: vi.fn(),
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  reserveManagedUsage: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getNeonDb: () => ({ query: mocks.flagQuery }),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  getUserScopedDb: async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'kill-switch-user',
    organizationId: null,
  }),
}));
vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  enforceManagedContentSafetyPreference: mocks.enforceSafety,
}));
vi.mock('./chat-attachment-hydration', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  hydrateChatAttachments: mocks.hydrate,
}));
vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  loadManagedMemoryPolicy: mocks.loadPolicy,
}));
vi.mock('@/lib/server/user-identity', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  buildCustomInstructionsPreamble: mocks.customInstructions,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  reserveManagedUsageRequest: mocks.reserveManagedUsage,
}));

import { resetFlagDefinitionCache } from '@/lib/feature-flags/flag-store';
import { CreditService } from '@/lib/services/credit-service';
import { processRequest } from './request-processor';

/**
 * W1: an operator's model and provider switches stop a chat turn at admission,
 * and a store this instance has never read stops it too: nothing can be shown
 * to be open, so nothing is served.
 */

const servedModel = modelWithFastTier();
if (!servedModel) throw new Error('The catalogue must declare a fast model');
const MODEL_ID = servedModel.id;
const MODEL_PROVIDERS = [
  ...new Set(
    Object.values(modelRegistry.routes)
      .filter((route) => route.modelKey === MODEL_ID)
      .map((route) => route.provider),
  ),
];

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function switchRow(key: string) {
  return {
    key,
    description: `switch for ${key}`,
    kill_switch: true,
    variants: ['on', 'off'],
    default_variant: 'on',
    rules: [],
    expires_at: null,
    maturity: null,
    release_channel: null,
    availability: null,
    owner_name: null,
    archived_at: null,
    version: 1,
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
  };
}

function serveSwitches(rows: unknown[]): void {
  mocks.flagQuery.mockImplementation(async (sql: string) =>
    sql.includes('feature_flag_definitions') ? rows : [],
  );
}

async function refusalMessage(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string; message: string } };
  expect(body.error.code).toBe('model_route_unavailable');
  return body.error.message;
}

function run(model: string = MODEL_ID) {
  return processRequest(
    new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': 'kill-switch-request' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Summarize the agenda.' }],
        stream: false,
      }),
    }),
    {
      ok: true,
      userId: 'kill-switch-user',
      token: 'session-token',
      subscription: {
        id: 'kill-switch-subscription',
        user_id: 'kill-switch-user',
        plan_tier: 'max',
        status: 'active',
        current_period_start: new Date('2026-11-01T00:00:00.000Z'),
        current_period_end: new Date('2026-12-01T00:00:00.000Z'),
        stripe_subscription_id: 'fixture-subscription',
        stripe_price_id: 'fixture-price',
      },
    },
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  resetFlagDefinitionCache();
  vi.stubEnv('ANTHROPIC_API_KEY', 'fixture-provider-configured');
  mocks.flagQuery.mockResolvedValue([]);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.reserveManagedUsage.mockImplementation(async (input) => ({
    ...input,
    db: { query: mocks.scopedQuery },
    leaseToken: 'fixture-lease',
  }));
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'fixture-account',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

afterEach(() => vi.unstubAllEnvs());

describe('chat admission under the model and provider kill switches', () => {
  it('serves the fixture model while nothing is switched off', async () => {
    const result = await run();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.model).toBe(MODEL_ID);
  });

  it('refuses a named model an operator switched off, before reserving credits', async () => {
    serveSwitches([switchRow(`model.${slug(MODEL_ID)}`)]);

    const result = await run();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(422);
    const message = await refusalMessage(result.response);
    expect(message).toContain('This model is paused because of a problem on our side.');
    expect(message).toContain('choose Auto');
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('refuses the model when every provider serving it is switched off', async () => {
    serveSwitches(MODEL_PROVIDERS.map((provider) => switchRow(`provider.${slug(provider)}`)));

    const result = await run();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(422);
    const message = await refusalMessage(result.response);
    expect(message).toContain('This model is paused because of a problem on our side.');
    expect(message).toContain('choose Auto');
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('does not blame the plan when Auto has nothing left because of the switches', async () => {
    const providers = new Set(Object.values(modelRegistry.routes).map((route) => route.provider));
    serveSwitches([...providers].map((provider) => switchRow(`provider.${slug(provider)}`)));

    const result = await run('auto');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(await refusalMessage(result.response)).toContain(
      "Auto can't answer right now because of a problem on our side. Try again later.",
    );
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('refuses the turn when this instance has never been able to read the switches', async () => {
    mocks.flagQuery.mockRejectedValue(new Error('flag store unavailable'));

    const result = await run();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(503);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'policy_unavailable' },
    });
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });
});
