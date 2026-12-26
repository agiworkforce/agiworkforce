import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';
import {
  providerRouteHealthConfig,
  resolveCredentialCooldownConfig,
  resolveRouteHealthConfig,
} from '@agiworkforce/routing';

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

const reportProviderAccountFault = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/incident/provider-account', () => ({
  reportProviderAccountFault,
  reportProviderAccountWorks: vi.fn(),
}));

import type { ProcessedRequest } from './request-processor';

type RouteBreakerModule = typeof import('./route-breaker');

const DISPATCH_PROVIDER = 'openrouter';
const CREDENTIAL_ID = 'open_router';
const MODEL = 'fixture-vendor/fixture-model';

function openRouterTurn(): ProcessedRequest {
  return {
    provider: DISPATCH_PROVIDER,
    chatRequest: { model: MODEL, messages: [] } as unknown as ProcessedRequest['chatRequest'],
    fallbackRoutes: [],
    freeLane: undefined,
  } as unknown as ProcessedRequest;
}

let breaker: RouteBreakerModule;

function observe(scope: 'provider' | 'credential', category: string, times: number): void {
  for (let i = 0; i < times; i += 1) {
    breaker.recordResilienceObservation({
      scope,
      provider: DISPATCH_PROVIDER,
      model: MODEL,
      routeId: null,
      category,
    });
  }
}

// The shared health store is a module singleton bound to the store it first
// sees, so each case loads a fresh module graph over a fresh store.
beforeEach(async () => {
  store = createMemoryKeyValueStore();
  reportProviderAccountFault.mockReset();
  vi.resetModules();
  breaker = await import('./route-breaker');
});

/**
 * The failover loop reports an OpenRouter failure under the dispatch provider
 * (`openrouter`); the next request's breaker view reads credentials by registry
 * transport (`open_router`). These write through the production recorder into
 * the shared store and read back through the production view, so a write under
 * the other spelling leaves the cooldown unread and fails them.
 */
describe('recordResilienceObservation · OpenRouter credential spelling', () => {
  it('cools an OpenRouter credential the next request reads', async () => {
    observe(
      'credential',
      'rate_limit',
      resolveCredentialCooldownConfig().consecutiveFailureThreshold,
    );

    await vi.waitFor(async () => {
      const view = await breaker.resolveFailoverBreakerView(openRouterTurn());
      expect(view.isCredentialCooling({ modelKey: MODEL, provider: CREDENTIAL_ID })).toBe(true);
    });
  });

  it('opens the OpenRouter provider breaker the next request reads', async () => {
    observe(
      'provider',
      'server_error',
      providerRouteHealthConfig(CREDENTIAL_ID, resolveRouteHealthConfig())
        .consecutiveFailureThreshold,
    );

    await vi.waitFor(async () => {
      const view = await breaker.resolveFailoverBreakerView(openRouterTurn());
      expect(view.openCredentialProviders).toContain(CREDENTIAL_ID);
    });
  });

  it('leaves the OpenRouter credential closed when nothing was recorded', async () => {
    const view = await breaker.resolveFailoverBreakerView(openRouterTurn());
    expect(view.isCredentialCooling({ modelKey: MODEL, provider: CREDENTIAL_ID })).toBe(false);
    expect(view.openCredentialProviders).not.toContain(CREDENTIAL_ID);
  });
});

describe('our own account with a provider', () => {
  it('reports an account without credit and a rejected key', () => {
    observe('credential', 'billing_exhausted', 1);
    breaker.recordCredentialRejection('anthropic');

    expect(reportProviderAccountFault.mock.calls).toEqual([
      [DISPATCH_PROVIDER, 'unfunded'],
      ['anthropic', 'rejected'],
    ]);
  });

  it.each(['rate_limit', 'quota_exhausted', 'server_overload'])(
    'reports nothing for %s, which passes without anyone paying or changing a key',
    (category) => {
      observe('credential', category, 1);

      expect(reportProviderAccountFault).not.toHaveBeenCalled();
    },
  );
});
