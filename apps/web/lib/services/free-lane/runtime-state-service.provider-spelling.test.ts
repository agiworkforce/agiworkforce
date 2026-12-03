import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';

type KeyValueModule = typeof import('@/lib/server/key-value');
type LoggerModule = typeof import('@/lib/logger');

let store: KeyValueStore = createMemoryKeyValueStore();

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => store,
}));

import type { FreePoolsDocument } from '@/lib/server/free-pools';

import {
  getFreeLaneRuntimeState,
  observeFreeLaneAttemptFailure,
  resetFreeLaneRuntimeStateCache,
} from './runtime-state-service';

const DISPATCH_PROVIDER = 'openrouter';
const REGISTRY_TRANSPORT = 'open_router';
const ROUTE_ID = `${REGISTRY_TRANSPORT}/fixture-free-model`;
const HOUR_MS = 60 * 60 * 1000;

function openRouterPool(nowMs: number): FreePoolsDocument {
  return {
    schemaVersion: 1,
    workbook: 'docs/research/workbook.md',
    entries: [
      {
        routeId: ROUTE_ID,
        poolId: 'fixture-open-router-pool',
        terms: {
          commercialUseAllowed: true,
          thirdPartyServingAllowed: true,
          proxyingAllowed: true,
          promptsExcludedFromTraining: true,
        },
        evidenceUrl: 'https://example.invalid/terms',
        reviewedBy: 'founder',
        verifiedAtMs: nowMs - HOUR_MS,
        expiresAtMs: nowMs + HOUR_MS,
        window: 'day',
        limit: 1000,
        unit: 'requests',
        hardStopsBeforePaid: true,
      },
    ],
  };
}

beforeEach(() => {
  store = createMemoryKeyValueStore();
  resetFreeLaneRuntimeStateCache();
});

/**
 * The failover loop reports an OpenRouter attempt under the dispatch provider
 * (`openrouter`), and the free-lane snapshot reads provider health under the
 * registry transport of each route id (`open_router`). These write through the
 * production observer into a real store and read back through the production
 * snapshot, so a write under the dispatch spelling leaves the failure unread.
 */
describe('observeFreeLaneAttemptFailure · OpenRouter provider spelling', () => {
  it('parks the OpenRouter provider for the next free-lane read', async () => {
    observeFreeLaneAttemptFailure({
      provider: DISPATCH_PROVIDER,
      routeId: ROUTE_ID,
      category: 'auth',
      code: 'auth_401',
    });

    await vi.waitFor(async () => {
      resetFreeLaneRuntimeStateCache();
      const nowMs = Date.now();
      const state = await getFreeLaneRuntimeState(nowMs, openRouterPool(nowMs));
      expect(state.providerHealth[REGISTRY_TRANSPORT]).toMatchObject({
        available: false,
        reason: 'credential_invalid',
      });
    });
  });

  it('reads the OpenRouter provider as healthy when nothing was recorded', async () => {
    const nowMs = Date.now();
    const state = await getFreeLaneRuntimeState(nowMs, openRouterPool(nowMs));
    expect(state.providerHealth[REGISTRY_TRANSPORT]).toBeUndefined();
  });
});
