/**
 * The implicit-only rule, held on fixture routes so it stays tested whatever
 * the live catalog holds. A route the registry classes as implicitly cached
 * must leave the request untouched; the explicit fixture beside it is the
 * control that proves the same path does add `cache_control` when it should.
 */
import { describe, expect, it, vi } from 'vitest';
import type { OpenAIChatCompletionCreateParams } from '@agiworkforce/providers-openai';

type ModelRegistryModule = typeof import('@agiworkforce/model-registry');

const FIXTURE = vi.hoisted(() => ({
  implicitSlug: 'fixture-developer/implicit-only-model',
  explicitSlug: 'fixture-developer/explicit-cache-model',
}));

vi.mock('@agiworkforce/model-registry', async (importOriginal) => {
  const actual = await importOriginal<ModelRegistryModule>();
  const registry = actual.modelRegistry as unknown as { routes: Record<string, unknown> };
  const fixtureRoute = (providerModelId: string, cacheClass: string) => ({
    provider: 'open_router',
    providerModelId,
    cacheClass,
  });
  return {
    ...actual,
    modelRegistry: {
      ...actual.modelRegistry,
      routes: {
        ...registry.routes,
        [`open_router/${FIXTURE.implicitSlug}`]: fixtureRoute(
          FIXTURE.implicitSlug,
          'provider_implicit_prompt_cache',
        ),
        [`open_router/${FIXTURE.explicitSlug}`]: fixtureRoute(
          FIXTURE.explicitSlug,
          'provider_explicit_prompt_cache',
        ),
      },
    },
  };
});

const { applyOpenRouterAnthropicCacheControl } = await import('../cache-control');

function params(model: string): OpenAIChatCompletionCreateParams {
  return {
    model,
    messages: [
      { role: 'system', content: 'You are a helpful assistant.' },
      { role: 'user', content: 'hi' },
    ],
    stream: true,
  };
}

describe('applyOpenRouterAnthropicCacheControl on fixture routes', () => {
  it('sends no cache_control to a model whose only route caches implicitly', () => {
    const request = params(FIXTURE.implicitSlug);
    const before = JSON.stringify(request.messages);
    applyOpenRouterAnthropicCacheControl(request, 'long');
    expect(JSON.stringify(request.messages)).toBe(before);
  });

  it('marks a model whose route caches only behind markers (control)', () => {
    const request = params(FIXTURE.explicitSlug);
    applyOpenRouterAnthropicCacheControl(request, 'short');
    expect(JSON.stringify(request.messages)).toContain('"cache_control"');
  });
});
