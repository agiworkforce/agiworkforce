import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getProviderDefaultModel, requireProviderDefaultModel } from '@agiworkforce/types';
import type { ProtocolRoute } from '@agiworkforce/types';

import { modelRegistry } from '@agiworkforce/model-registry';
import { dispatchProviderForRoute } from '@/lib/services/aggregator-routing';
type ScanModule0 = typeof import('@agiworkforce/types');
type ScanModule1 = typeof import('@agiworkforce/providers-factory');

vi.mock('server-only', () => ({}));

const OPENAI_CHAT_FIXTURE_BASE_URL = 'https://openrouter.ai/api/v1';
const ANTHROPIC_DIALECT_FIXTURE_BASE_URL = 'https://api.deepseek.com/anthropic';
const OFF_ALLOWLIST_FIXTURE_BASE_URL = 'https://reseller.invalid/v1';
const FIXTURE_KEY_ENV = 'AGI_FIXTURE_RESELLER_API_KEY';

function protocolRouteFixture(overrides: Partial<ProtocolRoute>): ProtocolRoute {
  return {
    routeId: 'fixture_reseller/fixture-model',
    modelKey: 'fixture-model',
    provider: 'fixture_reseller',
    providerModelId: 'fixture-upstream-model',
    harnessId: 'fixture-reseller/chat-completions',
    apiFamily: 'chat_completions',
    protocol: 'openai_chat',
    baseUrl: OPENAI_CHAT_FIXTURE_BASE_URL,
    apiKeyEnv: FIXTURE_KEY_ENV,
    hostPolicy: 'allowlist_only',
    trustModes: ['managed_cloud'],
    cacheClass: 'no_provider_cache',
    commercialStatus: 'experimental_only',
    ...overrides,
  };
}

const { protocolRoutes } = vi.hoisted(() => ({ protocolRoutes: [] as ProtocolRoute[] }));

vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  listProtocolRoutes: () => protocolRoutes,
}));

const createProviderAdapter = vi.fn((providerId: string, config: unknown) => ({
  providerId,
  config,
}));
const getOptionalEnv = vi.fn<(key: string) => string | undefined>();
const loggerInfo = vi.fn();
const loggerWarn = vi.fn();

vi.mock('@agiworkforce/providers-factory', async (importOriginal) => ({
  QWEN_US_BASE_URL: (await importOriginal<ScanModule1>()).QWEN_US_BASE_URL,
  ZHIPU_INTERNATIONAL_BASE_URL: (await importOriginal<ScanModule1>()).ZHIPU_INTERNATIONAL_BASE_URL,
  createProviderAdapter: (providerId: string, config: unknown) =>
    createProviderAdapter(providerId, config),
}));

vi.mock('@shared/utils/env', () => ({
  getOptionalEnv: (key: string) => getOptionalEnv(key),
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    info: (...args: unknown[]) => loggerInfo(...args),
    warn: (...args: unknown[]) => loggerWarn(...args),
  },
}));

async function loadService(): Promise<typeof import('./provider-adapter-service')> {
  vi.resetModules();
  return import('./provider-adapter-service');
}

import {
  buildServerProviderAdapter,
  listAvailableManagedProviderIds,
  resolveProviderFromModel,
  resolveServerProviderCredentials,
} from './provider-adapter-service';

describe('resolveProviderFromModel', () => {
  const savedOpenRouterKey = process.env['OPENROUTER_API_KEY'];

  beforeEach(() => {
    getOptionalEnv.mockReset();
    getOptionalEnv.mockReturnValue(undefined);
    loggerWarn.mockClear();
    delete process.env['OPENROUTER_API_KEY'];
  });

  afterEach(() => {
    if (savedOpenRouterKey === undefined) delete process.env['OPENROUTER_API_KEY'];
    else process.env['OPENROUTER_API_KEY'] = savedOpenRouterKey;
  });

  it('derives provider ownership from the canonical catalog', () => {
    expect(resolveProviderFromModel(requireProviderDefaultModel('openai'))).toBe('openai');
  });

  it('fails closed for an unknown or retired model instead of guessing a provider', () => {
    expect(() => resolveProviderFromModel('fixture-unknown-model')).toThrow(
      /canonical model catalog/i,
    );
  });

  it('dispatches the provider of an explicitly selected route over the model default', () => {
    const model = requireProviderDefaultModel('zhipu');
    expect(resolveProviderFromModel(model, `open_router/${model}`)).toBe('openrouter');
  });

  it('keeps an explicitly selected direct route when its key is absent, never swapping to OpenRouter (W4)', () => {
    process.env['OPENROUTER_API_KEY'] = 'fixture-openrouter-key';
    getOptionalEnv.mockReturnValue(undefined);
    const model = requireProviderDefaultModel('zhipu');

    expect(resolveProviderFromModel(model, `zhipu/${model}`)).toBe('zhipu');
  });

  it('trusts an explicitly selected direct route once its managed key is configured', () => {
    process.env['OPENROUTER_API_KEY'] = 'fixture-openrouter-key';
    getOptionalEnv.mockImplementation((key) =>
      key === 'ZHIPU_API_KEY' ? 'fixture-zhipu-key' : undefined,
    );
    const model = requireProviderDefaultModel('zhipu');

    expect(resolveProviderFromModel(model, `zhipu/${model}`)).toBe('zhipu');
  });

  it('dispatches the direct provider when its managed key is configured, even with OpenRouter also configured', () => {
    process.env['OPENROUTER_API_KEY'] = 'fixture-openrouter-key';
    getOptionalEnv.mockImplementation((key) =>
      key === 'ZHIPU_API_KEY' ? 'fixture-zhipu-key' : undefined,
    );

    expect(resolveProviderFromModel(requireProviderDefaultModel('zhipu'))).toBe('zhipu');
  });

  it('names the catalog provider when its managed key is absent, never OpenRouter by itself (W4)', () => {
    process.env['OPENROUTER_API_KEY'] = 'fixture-openrouter-key';
    getOptionalEnv.mockReturnValue(undefined);

    expect(resolveProviderFromModel(requireProviderDefaultModel('zhipu'))).toBe('zhipu');
  });

  it('never falls back to OpenRouter for a provider the registry does not admit to managed traffic', () => {
    process.env['OPENROUTER_API_KEY'] = 'fixture-openrouter-key';
    getOptionalEnv.mockReturnValue(undefined);

    expect(resolveProviderFromModel(requireProviderDefaultModel('xai'))).toBe('xai');
  });

  it('dispatches direct for a BYOK caller who configured their own provider key', () => {
    process.env['OPENROUTER_API_KEY'] = 'fixture-openrouter-key';
    getOptionalEnv.mockImplementation((key) =>
      key === 'QWEN_API_KEY' ? 'fixture-byok-qwen-key' : undefined,
    );

    expect(resolveProviderFromModel(requireProviderDefaultModel('qwen'))).toBe('qwen');
  });

  it('refuses a selected route that serves a different model instead of falling back (W4)', () => {
    const model = requireProviderDefaultModel('openai');

    const anthropicRouteId = `anthropic/${requireProviderDefaultModel('anthropic')}`;
    expect(() => resolveProviderFromModel(model, anthropicRouteId)).toThrow(/model_mismatch/);
  });

  it('refuses a selected route closed to the request trust mode (W4)', () => {
    const model = requireProviderDefaultModel('zhipu');

    expect(() =>
      resolveProviderFromModel(model, `open_router/${model}`, { trustMode: 'local' }),
    ).toThrow(/trust_mode_not_permitted/);
  });

  it('refuses an experimental route asked to serve managed traffic (W4)', () => {
    const [routeId, route] = Object.entries(modelRegistry.routes).find(
      ([, candidate]) =>
        candidate.commercialStatus === 'experimental_only' &&
        candidate.trustModes.includes('managed_cloud'),
    )!;

    expect(() =>
      resolveProviderFromModel(route.modelKey, routeId, { trustMode: 'managed_cloud' }),
    ).toThrow(/commercial_status_not_admitted/);
  });

  it('refuses a managed-only route asked to serve byok traffic (W4)', () => {
    const [routeId, route] = Object.entries(modelRegistry.routes).find(
      ([, candidate]) =>
        !candidate.isDefault &&
        (candidate.trustModes as readonly string[]).includes('managed_cloud') &&
        !(candidate.trustModes as readonly string[]).includes('byok'),
    )!;
    const defaultProvider = Object.values(modelRegistry.routes).find(
      (candidate) => candidate.modelKey === route.modelKey && candidate.isDefault,
    )!.provider;
    expect(defaultProvider).not.toBe(route.provider);

    expect(() =>
      resolveProviderFromModel(route.modelKey, routeId, {
        trustMode: 'byok',
        hasUserProviderKey: true,
      }),
    ).toThrow(/trust_mode_not_permitted/);
  });

  const harnesses: Record<string, { trustModes: string[] } | undefined> = modelRegistry.harnesses;
  const managedMarketplaceRoute = Object.entries(modelRegistry.routes)
    .map(([routeId, route]) => ({ routeId, ...route }))
    .find(
      (route) =>
        route.modelKey === requireProviderDefaultModel('anthropic') &&
        route.provider !== 'anthropic' &&
        route.commercialStatus === 'authorized_marketplace' &&
        harnesses[route.harnessId]?.trustModes.includes('managed_cloud'),
    );

  // llm-guardrail-allow: registry-derived fixture, needs an authorized marketplace route admitted to managed traffic, D-2026-09-10-01
  it.skipIf(!managedMarketplaceRoute)(
    'dispatches an authorized marketplace route for managed traffic',
    () => {
      const route = managedMarketplaceRoute!;

      // The dispatch id, which differs from the registry transport for OpenRouter.
      expect(
        resolveProviderFromModel(route.modelKey, route.routeId, { trustMode: 'managed_cloud' }),
      ).toBe(dispatchProviderForRoute(route.routeId));
      expect(loggerWarn).not.toHaveBeenCalled();
    },
  );
});

describe('listAvailableManagedProviderIds', () => {
  beforeEach(() => {
    getOptionalEnv.mockReset();
  });

  it('admits the registry-spelled provider id for a configured managed key', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'ANTHROPIC_API_KEY' ? 'fixture-key' : undefined,
    );

    expect(listAvailableManagedProviderIds().has('anthropic')).toBe(true);
  });

  it('maps the openrouter adapter key to the registry-spelled open_router provider', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'OPENROUTER_API_KEY' ? 'fixture-key' : undefined,
    );

    const available = listAvailableManagedProviderIds();
    expect(available.has('open_router')).toBe(true);
    expect(available.has('openrouter')).toBe(false);
  });

  it('excludes a provider with no configured key', () => {
    getOptionalEnv.mockReturnValue(undefined);

    expect(listAvailableManagedProviderIds().has('zhipu')).toBe(false);
  });
});

describe('buildServerProviderAdapter', () => {
  beforeEach(() => {
    createProviderAdapter.mockClear();
    getOptionalEnv.mockReset();
    loggerInfo.mockClear();
  });

  it('sends managed Qwen chat to the US region on its own key', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'QWEN_US_API_KEY' ? 'fixture-us-qwen-key' : undefined,
    );

    buildServerProviderAdapter('qwen');

    expect(createProviderAdapter).toHaveBeenLastCalledWith(
      'qwen',
      expect.objectContaining({
        apiKey: 'fixture-us-qwen-key',
        baseUrl: expect.stringMatching(/^https:\/\/us-east-1\./u),
      }),
    );
  });

  it('sends managed GLM chat to the international address, never the mainland one', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'ZHIPU_API_KEY' ? 'fixture-zhipu-key' : undefined,
    );

    buildServerProviderAdapter('zhipu');

    expect(createProviderAdapter).toHaveBeenLastCalledWith(
      'zhipu',
      expect.objectContaining({ baseUrl: 'https://api.z.ai/api/paas/v4' }),
    );
  });

  it.each([
    [
      'qwen',
      'QWEN_US',
      'https://dashscope.aliyuncs.com/compatible-mode/v1',
      /^https:\/\/us-east-1\./u,
    ],
    [
      'qwen',
      'QWEN_US',
      'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
      /^https:\/\/us-east-1\./u,
    ],
    ['zhipu', 'ZHIPU', 'https://open.bigmodel.cn/api/paas/v4', /^https:\/\/api\.z\.ai\//u],
  ])(
    'ignores a leftover %s address outside the region managed traffic may use (%s_BASE_URL)',
    (providerId, envPrefix, leftover, expected) => {
      loggerWarn.mockClear();
      getOptionalEnv.mockImplementation((key) => {
        if (key === `${envPrefix}_API_KEY`) return 'fixture-key';
        return key === `${envPrefix}_BASE_URL` ? leftover : undefined;
      });

      buildServerProviderAdapter(providerId);

      expect(createProviderAdapter).toHaveBeenLastCalledWith(
        providerId,
        expect.objectContaining({ baseUrl: expect.stringMatching(expected) }),
      );
      expect(resolveServerProviderCredentials(providerId)?.baseUrl).toMatch(expected);
      expect(loggerWarn).toHaveBeenCalled();
    },
  );

  it('never fails managed Qwen chat over to an address outside the United States', () => {
    const env: Record<string, string> = {
      QWEN_US_API_KEY: 'fixture-us-qwen-key',
      QWEN_FALLBACK_BASE_URL: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    };
    getOptionalEnv.mockImplementation((key) => env[key]);

    buildServerProviderAdapter('qwen');
    expect(createProviderAdapter.mock.lastCall?.[1]).not.toHaveProperty('fallbackEndpoints');

    env['QWEN_FALLBACK_BASE_URL'] = 'https://us-east-1.maas.qwencloudapi.com/backup/v1';
    buildServerProviderAdapter('qwen');
    expect(createProviderAdapter.mock.lastCall?.[1]).toHaveProperty('fallbackEndpoints', [
      { baseUrl: 'https://us-east-1.maas.qwencloudapi.com/backup/v1' },
    ]);
  });

  it('never uses the Singapore free quota key for managed Qwen chat', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'QWEN_API_KEY' ? 'fixture-singapore-qwen-key' : undefined,
    );

    expect(() => buildServerProviderAdapter('qwen')).toThrow(/QWEN_US_API_KEY/u);
  });

  it('adds request-specific cache policy without allowing the caller to replace managed credentials', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'ANTHROPIC_API_KEY' ? 'managed-anthropic-key' : undefined,
    );

    buildServerProviderAdapter('anthropic', {
      anthropicCache: {
        enableCacheControl: true,
        cacheRetention: 'long',
      },
    });

    expect(createProviderAdapter).toHaveBeenCalledOnce();
    expect(createProviderAdapter).toHaveBeenCalledWith('anthropic', {
      apiKey: 'managed-anthropic-key',
      enableCacheControl: true,
      cacheRetention: 'long',
    });
  });

  it('preserves the Gemini API key alias used by Managed Web chat', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'GEMINI_API_KEY' ? 'managed-gemini-key' : undefined,
    );

    buildServerProviderAdapter('google');

    expect(createProviderAdapter).toHaveBeenCalledOnce();
    expect(createProviderAdapter).toHaveBeenCalledWith('google', {
      apiKey: 'managed-gemini-key',
    });
  });

  it('leaves native OpenAI models on the adapter default Responses path', () => {
    const model = getProviderDefaultModel('openai');
    expect(model).not.toBeNull();
    getOptionalEnv.mockImplementation((key) =>
      key === 'OPENAI_API_KEY' ? 'managed-openai-key' : undefined,
    );

    buildServerProviderAdapter('openai');

    expect(createProviderAdapter).toHaveBeenCalledOnce();
    expect(createProviderAdapter).toHaveBeenCalledWith('openai', {
      apiKey: 'managed-openai-key',
      onResponsesDiagnostics: expect.any(Function),
    });

    const config = createProviderAdapter.mock.calls[0]?.[1] as {
      onResponsesDiagnostics?: (diagnostics: unknown) => void;
    };
    const diagnostics = {
      requestId: 'req_123',
      request: {
        model,
        inputItemTypes: { message: 1 },
        inputContentTypes: {},
        toolTypes: { function: 2 },
        toolChoice: 'required',
        maxOutputTokens: 8192,
        reasoningEffort: 'low',
        reasoningSummary: 'auto',
        store: false,
      },
      stream: {
        eventTypes: { 'response.completed': 1 },
        finalOutputItemTypes: { function_call: 1 },
        finalContentTypes: {},
        responseStatus: 'completed',
        terminalEventType: 'response.completed',
        emitted: {
          text: false,
          functionCall: true,
          serverTool: false,
          error: false,
        },
      },
    };
    config.onResponsesDiagnostics?.(diagnostics);

    expect(loggerInfo).toHaveBeenCalledWith(
      { providerId: 'openai', responses: diagnostics },
      'OpenAI Responses request completed',
    );
  });
});

describe('free-lane gateway credentials', () => {
  beforeEach(() => {
    createProviderAdapter.mockClear();
    getOptionalEnv.mockReset();
  });

  it('refuses to build the Workers AI adapter while no token is provisioned', () => {
    getOptionalEnv.mockImplementation(() => undefined);

    expect(() => buildServerProviderAdapter('workers_ai')).toThrow(/WORKERS_AI_API_KEY/);
    expect(createProviderAdapter).not.toHaveBeenCalled();
  });

  it('accepts a Cloudflare API token in place of a Workers AI key', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'CLOUDFLARE_API_TOKEN' ? 'managed-cloudflare-token' : undefined,
    );

    buildServerProviderAdapter('workers_ai');

    expect(createProviderAdapter).toHaveBeenCalledWith('workers_ai', {
      apiKey: 'managed-cloudflare-token',
    });
  });

  it('prefers a static gateway key over the rotating OIDC token', () => {
    getOptionalEnv.mockImplementation((key) => {
      if (key === 'AI_GATEWAY_API_KEY') return 'static-gateway-key';
      if (key === 'VERCEL_OIDC_TOKEN') return 'oidc-token';
      return undefined;
    });

    buildServerProviderAdapter('vercel_gateway');

    expect(createProviderAdapter).toHaveBeenCalledWith('vercel_gateway', {
      apiKey: 'static-gateway-key',
      providerOptions: { sort: 'cost' },
    });
  });

  it('falls back to the OIDC token when no static key is set', () => {
    getOptionalEnv.mockImplementation((key) =>
      key === 'VERCEL_OIDC_TOKEN' ? 'oidc-token' : undefined,
    );

    buildServerProviderAdapter('vercel_gateway');

    expect(createProviderAdapter).toHaveBeenCalledWith('vercel_gateway', {
      apiKey: 'oidc-token',
      providerOptions: { sort: 'cost' },
    });
  });
});

describe('buildProtocolRouteAdapter', () => {
  beforeEach(() => {
    createProviderAdapter.mockClear();
    getOptionalEnv.mockReset();
    protocolRoutes.length = 0;
  });

  it('builds an OpenAI-compatible adapter from the harness base url and key env', async () => {
    protocolRoutes.push(protocolRouteFixture({}));
    getOptionalEnv.mockImplementation((key) =>
      key === FIXTURE_KEY_ENV ? 'fixture-reseller-key' : undefined,
    );

    const { buildProtocolRouteAdapter } = await loadService();
    buildProtocolRouteAdapter('fixture_reseller');

    expect(createProviderAdapter).toHaveBeenCalledWith('openai_compat', {
      apiKey: 'fixture-reseller-key',
      baseUrl: OPENAI_CHAT_FIXTURE_BASE_URL,
      providerId: 'fixture_reseller',
      label: 'fixture_reseller',
      apiKeyEnvVar: FIXTURE_KEY_ENV,
      skipDiscovery: true,
    });
  });

  it('builds the Anthropic adapter with prompt-cache policy for an anthropic_messages harness', async () => {
    protocolRoutes.push(
      protocolRouteFixture({
        provider: 'fixture_vendor_anthropic',
        harnessId: 'fixture-vendor-anthropic/messages',
        apiFamily: 'messages',
        protocol: 'anthropic_messages',
        baseUrl: ANTHROPIC_DIALECT_FIXTURE_BASE_URL,
        cacheClass: 'provider_explicit_prompt_cache',
      }),
    );
    getOptionalEnv.mockImplementation((key) =>
      key === FIXTURE_KEY_ENV ? 'fixture-vendor-key' : undefined,
    );

    const { buildProtocolRouteAdapter } = await loadService();
    buildProtocolRouteAdapter('fixture_vendor_anthropic', {
      anthropicCache: { enableCacheControl: true, cacheRetention: 'long' },
    });

    expect(createProviderAdapter).toHaveBeenCalledWith('anthropic', {
      apiKey: 'fixture-vendor-key',
      baseUrl: ANTHROPIC_DIALECT_FIXTURE_BASE_URL,
      enableCacheControl: true,
      cacheRetention: 'long',
    });
  });

  it('refuses a harness whose base url host the egress allowlist does not admit', async () => {
    protocolRoutes.push(protocolRouteFixture({ baseUrl: OFF_ALLOWLIST_FIXTURE_BASE_URL }));
    getOptionalEnv.mockImplementation((key) =>
      key === FIXTURE_KEY_ENV ? 'fixture-reseller-key' : undefined,
    );

    const { buildProtocolRouteAdapter } = await loadService();

    expect(() => buildProtocolRouteAdapter('fixture_reseller')).toThrow(/egress allowlist/);
    expect(createProviderAdapter).not.toHaveBeenCalled();
  });

  it('fails closed when the harness key env var is unset', async () => {
    protocolRoutes.push(protocolRouteFixture({}));
    getOptionalEnv.mockReturnValue(undefined);

    const { buildProtocolRouteAdapter } = await loadService();

    expect(() => buildProtocolRouteAdapter('fixture_reseller')).toThrow(FIXTURE_KEY_ENV);
    expect(createProviderAdapter).not.toHaveBeenCalled();
  });

  it('rejects a provider the registry does not describe by protocol', async () => {
    const { buildProtocolRouteAdapter } = await loadService();

    expect(() => buildProtocolRouteAdapter('anthropic')).toThrow(/no protocol route/);
  });

  it('refuses two protocol harnesses behind one provider id', async () => {
    protocolRoutes.push(
      protocolRouteFixture({}),
      protocolRouteFixture({
        harnessId: 'fixture-reseller/messages',
        protocol: 'anthropic_messages',
        baseUrl: ANTHROPIC_DIALECT_FIXTURE_BASE_URL,
      }),
    );

    await expect(loadService()).rejects.toThrow(/two protocol harnesses/);
  });
});
