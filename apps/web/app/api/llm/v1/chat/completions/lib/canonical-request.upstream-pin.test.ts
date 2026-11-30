import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { modelRegistry } from '@agiworkforce/model-registry';
import { applyVercelGatewayProviderOptions } from '@agiworkforce/providers-vercel-gateway';
import { applyOpenRouterProviderRouting } from '@agiworkforce/providers-openrouter';
import type { OpenAIChatCompletionCreateParams } from '@agiworkforce/providers-openai';

import { toCanonicalChatRequest } from './canonical-request';
import type { ProcessedRequest } from './request-processor';

type MutableRoute = {
  modelKey: string;
  provider: string;
  harnessId: string;
  upstreamPin?: {
    region?: string;
    endpoints?: string[];
    operatorJurisdiction?: string;
    source: string;
    verifiedOn: string;
  };
};

const routes = modelRegistry.routes as unknown as Record<string, MutableRoute>;

function routeOn(harnessId: string): [string, MutableRoute] {
  const found = Object.entries(routes).find(
    ([, route]) => route.harnessId === harnessId && !route.upstreamPin,
  );
  if (!found) throw new Error(`upstream pin test needs an unpinned route on ${harnessId}`);
  return found;
}

const [openRouterRouteId, openRouterRoute] = routeOn('open-router/chat-completions-managed');
const [vercelRouteId, vercelRoute] = routeOn('vercel_gateway/chat-completions');

function processed(model: string, provider: string): ProcessedRequest {
  return {
    provider,
    llmRequest: { model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 64 },
  } as ProcessedRequest;
}

function params(model: string): OpenAIChatCompletionCreateParams {
  return { model, messages: [{ role: 'user', content: 'hi' }], stream: true };
}

const PIN_SOURCE = { source: 'https://example.invalid/pin', verifiedOn: '2026-11-29' };

afterEach(() => {
  delete openRouterRoute.upstreamPin;
  delete vercelRoute.upstreamPin;
});

describe('a pinned gateway route is held to its region on the wire', () => {
  it('sends OpenRouter the pinned endpoints with fallbacks off, beside the price ceiling', () => {
    openRouterRoute.upstreamPin = { region: 'us', endpoints: ['baseten/us'], ...PIN_SOURCE };
    const chatRequest = toCanonicalChatRequest(processed(openRouterRoute.modelKey, 'openrouter'));
    const routing = chatRequest.metadata?.['openRouterProviderRouting'] as Record<string, unknown>;
    expect(routing['order']).toEqual(['baseten/us']);
    expect(routing['allowFallbacks']).toBe(false);
  });

  it('sends Vercel the inference region, and the hosts when the pin names them', () => {
    vercelRoute.upstreamPin = { region: 'us', ...PIN_SOURCE };
    const regionOnly = toCanonicalChatRequest(processed(vercelRoute.modelKey, 'vercel_gateway'));
    const wire = params(vercelRoute.modelKey);
    applyVercelGatewayProviderOptions(wire, { sort: 'cost' }, regionOnly.metadata, true);
    expect((wire as unknown as { providerOptions: unknown }).providerOptions).toEqual({
      gateway: {
        sort: 'cost',
        zeroDataRetention: true,
        inferenceRegion: { scope: 'zone', geoRegion: 'us' },
      },
    });

    vercelRoute.upstreamPin = { region: 'us', endpoints: ['baseten'], ...PIN_SOURCE };
    const withHosts = toCanonicalChatRequest(processed(vercelRoute.modelKey, 'vercel_gateway'));
    expect(withHosts.metadata?.['vercelGatewayProviderOptions']).toEqual({
      inferenceRegion: { scope: 'zone', geoRegion: 'us' },
      only: ['baseten'],
    });
  });

  it('sends Vercel only the hosts, with no inference region, when the pin names no region', () => {
    vercelRoute.upstreamPin = {
      endpoints: ['deepinfra'],
      operatorJurisdiction: 'US',
      ...PIN_SOURCE,
    };
    const hostsOnly = toCanonicalChatRequest(processed(vercelRoute.modelKey, 'vercel_gateway'));
    expect(hostsOnly.metadata?.['vercelGatewayProviderOptions']).toEqual({ only: ['deepinfra'] });
    const wire = params(vercelRoute.modelKey);
    applyVercelGatewayProviderOptions(wire, { sort: 'cost' }, hostsOnly.metadata, false);
    expect((wire as unknown as { providerOptions: unknown }).providerOptions).toEqual({
      gateway: { sort: 'cost', only: ['deepinfra'] },
    });
  });

  it('sends nothing for a route with no pin', () => {
    const chatRequest = toCanonicalChatRequest(processed(vercelRoute.modelKey, 'vercel_gateway'));
    expect(chatRequest.metadata?.['vercelGatewayProviderOptions']).toBeUndefined();
  });

  it('pins the route it dispatches, by id', () => {
    expect(vercelRouteId.startsWith('vercel_gateway/')).toBe(true);
    expect(openRouterRouteId.startsWith('open_router/')).toBe(true);
  });
});

describe('a pinned managed OpenRouter route never reaches an unlisted operator', () => {
  const pinnedRoutes = Object.entries(routes).filter(
    ([, route]) =>
      route.harnessId === 'open-router/chat-completions-managed' &&
      (route.upstreamPin?.endpoints?.length ?? 0) > 0,
  );

  it('covers the developer-pinned and downstream-pinned routes', () => {
    expect(pinnedRoutes.length).toBeGreaterThanOrEqual(11);
  });

  it.each(pinnedRoutes)(
    '%s sends exactly its pinned endpoints, fallbacks off, collection denied',
    (_, route) => {
      const chatRequest = toCanonicalChatRequest(processed(route.modelKey, 'openrouter'));
      const wire = params(route.modelKey);
      applyOpenRouterProviderRouting(wire, { sort: 'price' }, chatRequest.metadata, false, {
        dataCollection: 'deny',
      });
      const provider = (wire as unknown as { provider: Record<string, unknown> }).provider;
      expect(provider['order']).toEqual(route.upstreamPin?.endpoints);
      expect(provider['allow_fallbacks']).toBe(false);
      expect(provider['data_collection']).toBe('deny');
    },
  );
});

describe('a pinned managed Vercel route never reaches an unlisted operator', () => {
  const pinnedRoutes = Object.entries(routes).filter(
    ([, route]) =>
      route.harnessId === 'vercel_gateway/chat-completions' &&
      (route.upstreamPin?.endpoints?.length ?? 0) > 0,
  );

  it('covers the developer-pinned Vercel routes', () => {
    expect(pinnedRoutes.length).toBeGreaterThanOrEqual(3);
  });

  it.each(pinnedRoutes)(
    '%s sends only its pinned providers, and a region only when the pin names one',
    (_, route) => {
      const chatRequest = toCanonicalChatRequest(processed(route.modelKey, 'vercel_gateway'));
      const wire = params(route.modelKey);
      applyVercelGatewayProviderOptions(wire, { sort: 'cost' }, chatRequest.metadata, false);
      const gateway = (wire as unknown as { providerOptions: { gateway: Record<string, unknown> } })
        .providerOptions.gateway;
      expect(gateway['only']).toEqual(route.upstreamPin?.endpoints);
      expect('inferenceRegion' in gateway).toBe(route.upstreamPin?.region !== undefined);
    },
  );
});
