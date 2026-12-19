import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { requireProviderDefaultModel, listCanonicalModels } from '@agiworkforce/types';

const mocks = vi.hoisted(() => ({ loggerWarn: vi.fn() }));

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: (...args: unknown[]) => mocks.loggerWarn(...args),
  },
}));

import { resolveWebCloudModelRoute } from '@/lib/server/managed-cloud-routing/routing-request';
import { resolveProviderFromModel } from '@/lib/services/provider-adapter-service';

const ZHIPU_MODEL_ID = (() => {
  const model = listCanonicalModels().find((candidate) => {
    if (candidate.provider !== 'zhipu') return false;
    const decision = resolveWebCloudModelRoute(candidate.id, 'premium', 'general');
    return decision.status === 'selected' && decision.routeId.startsWith('open_router/');
  });
  if (!model) throw new Error('no Zhipu model resolves to its OpenRouter route on the pro plan');
  return model.id;
})();
const OPEN_ROUTER_ZHIPU_ROUTE_ID = `open_router/${ZHIPU_MODEL_ID}`;
const MISMATCHED_ROUTE_ID = `anthropic/${requireProviderDefaultModel('anthropic')}`;
const MANAGED_CLOUD_TRUST_MODE = 'managed_cloud';
const PREMIUM_SUBSCRIPTION_TIER = 'premium';
const GENERAL_TASK_TYPE = 'general';

const savedOpenRouterKey = process.env['OPENROUTER_API_KEY'];
const savedZhipuKey = process.env['ZHIPU_API_KEY'];

beforeEach(() => {
  mocks.loggerWarn.mockReset();
  process.env['OPENROUTER_API_KEY'] = 'sk-or-test';
  delete process.env['ZHIPU_API_KEY'];
});

afterEach(() => {
  if (savedOpenRouterKey === undefined) delete process.env['OPENROUTER_API_KEY'];
  else process.env['OPENROUTER_API_KEY'] = savedOpenRouterKey;
  if (savedZhipuKey === undefined) delete process.env['ZHIPU_API_KEY'];
  else process.env['ZHIPU_API_KEY'] = savedZhipuKey;
});

describe('dispatch follows the route the resolver selected', () => {
  it('dispatches openrouter when the resolver selects the OpenRouter route for the Zhipu default model', () => {
    const decision = resolveWebCloudModelRoute(
      ZHIPU_MODEL_ID,
      PREMIUM_SUBSCRIPTION_TIER,
      GENERAL_TASK_TYPE,
      undefined,
      undefined,
      { preferredRouteId: OPEN_ROUTER_ZHIPU_ROUTE_ID },
    );

    expect(decision.status).toBe('selected');
    if (decision.status !== 'selected') return;
    expect(decision.routeId).toBe(OPEN_ROUTER_ZHIPU_ROUTE_ID);

    const provider = resolveProviderFromModel(decision.modelKey, decision.routeId, {
      trustMode: MANAGED_CLOUD_TRUST_MODE,
    });

    expect(provider).toBe('openrouter');
    expect(mocks.loggerWarn).not.toHaveBeenCalled();
  });

  it('refuses a route id that belongs to a different model instead of falling back (W4)', () => {
    expect(() =>
      resolveProviderFromModel(ZHIPU_MODEL_ID, MISMATCHED_ROUTE_ID, {
        trustMode: MANAGED_CLOUD_TRUST_MODE,
      }),
    ).toThrow(/cannot serve/);
  });

  it('never swaps a vendor with no key onto OpenRouter by itself (W4)', () => {
    // OpenRouter's key is set and Zhipu's is not: the old dispatch layer sent the
    // request through OpenRouter whatever admission had chosen.
    expect(resolveProviderFromModel(ZHIPU_MODEL_ID)).toBe('zhipu');
    expect(
      resolveProviderFromModel(ZHIPU_MODEL_ID, `zhipu/${ZHIPU_MODEL_ID}`, {
        trustMode: MANAGED_CLOUD_TRUST_MODE,
      }),
    ).toBe('zhipu');
  });
});
