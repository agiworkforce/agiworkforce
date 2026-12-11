import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { getModelMetadataById } from '@agiworkforce/types';
import { routeCostsAboveCreditPrice } from '@agiworkforce/routing';
import { NON_US_VENDOR_TRANSPORTS } from '@agiworkforce/compliance';
type ScanModule0 = typeof import('./request-processor');

/**
 * W1 on failover: a model, provider or route an operator switched off is never
 * the next attempt, whether it was off when the turn was admitted or was
 * switched off for everyone while the turn ran.
 */

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.unmock('@/lib/feature-flags/inference-kill-switches');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
const db = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
}));
vi.mock('@/lib/model-tiers', async (importOriginal) => ({
  ...(await importOriginal<ModelTiersModule>()),
  canAccessModel: () => true,
}));
vi.mock('./request-processor', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  resolveRequestEffort: vi.fn(() => undefined),
  buildThinkingConfig: vi.fn(() => undefined),
}));

import { resetFlagDefinitionCache } from '@/lib/feature-flags/flag-store';
import { readInferenceKillSwitches } from '@/lib/feature-flags/inference-kill-switches';
import { modelKillSwitchKey } from '@/lib/feature-flags/kill-switches';
import { createFailoverPlan } from './managed-failover';
import type { FailoverRoute } from './failover-plan';
import type { ProcessedRequest } from './request-processor';
type ModelTiersModule = typeof import('@/lib/model-tiers');

const NON_CHAT_TYPES: ReadonlySet<string> = new Set([
  'image',
  'video',
  'audio',
  'embedding',
  'tts',
  'stt',
]);
const EXCLUDED_HOSTS: ReadonlySet<string> = new Set(NON_US_VENDOR_TRANSPORTS);
const managedRoutes = Object.entries(modelRegistry.routes)
  .filter(
    ([routeId, route]) =>
      route.trustModes.includes('managed_cloud') &&
      route.selectable &&
      route.availability === 'live' &&
      route.commercialStatus !== 'blocked' &&
      route.commercialStatus !== 'experimental_only' &&
      !EXCLUDED_HOSTS.has(route.provider) &&
      !routeCostsAboveCreditPrice(routeId) &&
      !NON_CHAT_TYPES.has(getModelMetadataById(route.modelKey)?.modelType ?? 'image'),
  )
  .map(([routeId, route]) => ({ routeId, ...route }));

function distinctRoutes(count: number) {
  const picked: typeof managedRoutes = [];
  for (const route of managedRoutes) {
    if (
      picked.some((other) => other.provider === route.provider || other.modelKey === route.modelKey)
    )
      continue;
    picked.push(route);
    if (picked.length === count) return picked;
  }
  throw new Error('The registry must hold three managed routes on different providers');
}

const [PRIMARY, CLOSED, OPEN] = distinctRoutes(3) as [
  (typeof managedRoutes)[number],
  (typeof managedRoutes)[number],
  (typeof managedRoutes)[number],
];

function planned(route: (typeof managedRoutes)[number]): FailoverRoute {
  return {
    modelKey: route.modelKey,
    provider: route.provider,
    routeId: route.routeId,
    harnessId: route.harnessId,
  };
}

function processedRequest(overrides: Partial<ProcessedRequest> = {}): ProcessedRequest {
  return {
    requestId: 'req-kill-switch',
    chatRequest: {
      model: PRIMARY.modelKey,
      messages: [{ role: 'user', content: 'hi' }],
    } as unknown as ProcessedRequest['chatRequest'],
    requestedModel: 'auto',
    provider: PRIMARY.provider,
    estimatedCostCents: 1,
    estimatedPromptTokens: 10,
    maxTokens: 100,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'auto',
    fallbackModels: [CLOSED.modelKey, OPEN.modelKey],
    fallbackRoutes: [planned(CLOSED), planned(OPEN)],
    subscriptionTier: 'max',
    resolvedTaskType: 'simple_chat',
    routingPolicy: {
      noTrainingOnly: false,
      zeroDataRetentionOnly: false,
      organizationPolicy: null,
      residencyRegion: null,
      usOnly: false,
    },
    llmRequest: {
      model: PRIMARY.modelKey,
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 100,
    } as unknown as ProcessedRequest['llmRequest'],
    ...overrides,
  } as ProcessedRequest;
}

function nextAfterOutage(processed: ProcessedRequest) {
  const plan = createFailoverPlan(processed, {
    signal: new AbortController().signal,
    isProviderDispatchable: () => true,
  });
  return plan.next(Object.assign(new Error('upstream 503'), { status: 503 }));
}

const savedOpenRouterKey = process.env['OPENROUTER_API_KEY'];

beforeEach(() => {
  resetFlagDefinitionCache();
  db.query.mockReset();
  db.query.mockResolvedValue([]);
  delete process.env['OPENROUTER_API_KEY'];
});

afterEach(() => {
  if (savedOpenRouterKey !== undefined) process.env['OPENROUTER_API_KEY'] = savedOpenRouterKey;
});

describe('managed failover under the kill switches', () => {
  it('rotates to the next planned route while nothing is switched off', () => {
    expect(nextAfterOutage(processedRequest())?.model).toBe(CLOSED.modelKey);
  });

  it.each([
    ['model', { modelKeys: [CLOSED.modelKey], providers: [], routeIds: [] }],
    ['provider', { modelKeys: [], providers: [CLOSED.provider], routeIds: [] }],
    ['route', { modelKeys: [], providers: [], routeIds: [CLOSED.routeId] }],
  ])('skips a candidate whose %s was switched off when the turn was admitted', (_, switchedOff) => {
    const attempt = nextAfterOutage(processedRequest({ switchedOff }));

    expect(attempt?.model).toBe(OPEN.modelKey);
    expect(attempt?.provider).toBe(OPEN.provider);
  });

  it('skips a candidate switched off for everyone after the turn was admitted', async () => {
    const turn = processedRequest({ switchedOff: { modelKeys: [], providers: [], routeIds: [] } });
    db.query.mockImplementation(async (sql: string) =>
      sql.includes('feature_flag_definitions')
        ? [
            {
              key: modelKillSwitchKey(CLOSED.modelKey),
              description: 'switched off mid-turn',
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
              version: 2,
              created_at: '2026-11-01T00:00:00.000Z',
              updated_at: '2026-11-29T00:00:00.000Z',
            },
          ]
        : [],
    );
    await readInferenceKillSwitches({
      userId: 'someone-else',
      workspaceId: null,
      role: null,
      plan: null,
      region: null,
      country: null,
      surface: null,
      clientVersion: null,
    });

    expect(nextAfterOutage(turn)?.model).toBe(OPEN.modelKey);
  });
});
