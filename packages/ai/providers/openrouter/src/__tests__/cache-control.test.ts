import { describe, expect, it } from 'vitest';
import {
  detectOpenAICompletionsCompat,
  formatTurnContext,
  SYSTEM_PROMPT_CACHE_BOUNDARY,
} from '@agiworkforce/provider-protocol';
import {
  translateChatRequest,
  type OpenAIChatCompletionCreateParams,
} from '@agiworkforce/providers-openai';
import { listCanonicalModels, listRouteCacheClasses, type ChatRequest } from '@agiworkforce/types';

import { applyOpenRouterAnthropicCacheControl } from '../cache-control';

const OPENROUTER_ROUTES = listRouteCacheClasses('open_router');
const MARKED = new Set(['provider_explicit_prompt_cache', 'gateway_prompt_cache']);

const claudeSlug = listCanonicalModels().find(
  (model) =>
    model.provider === 'anthropic' &&
    model.openRouterSlug &&
    OPENROUTER_ROUTES.some(
      (route) => route.providerModelId === model.openRouterSlug && MARKED.has(route.cacheClass),
    ),
)?.openRouterSlug;
const implicitSlug = OPENROUTER_ROUTES.find(
  (route) =>
    route.cacheClass === 'provider_implicit_prompt_cache' &&
    !OPENROUTER_ROUTES.some(
      (other) => other.providerModelId === route.providerModelId && MARKED.has(other.cacheClass),
    ),
)?.providerModelId;
if (!claudeSlug || !implicitSlug) {
  throw new Error(
    'The registry must hold a marked Claude route and an implicit route on OpenRouter',
  );
}
const CLAUDE = claudeSlug;
const IMPLICIT = implicitSlug;

function buildRequest(model: string, system: string): ChatRequest {
  return {
    model,
    system,
    messages: [{ role: 'user', content: 'hi' }],
  };
}

function buildParams(
  model: string,
  system = 'You are a helpful assistant.',
): OpenAIChatCompletionCreateParams {
  const detected = detectOpenAICompletionsCompat({
    provider: 'open_router',
    baseUrl: 'https://openrouter.ai/api/v1',
    id: model,
  });
  return translateChatRequest(buildRequest(model, system), {
    compat: detected.defaults,
    provider: 'open_router',
  });
}

describe('applyOpenRouterAnthropicCacheControl', () => {
  it('wraps the system message in a cache_control block for anthropic/* routes (default short/5m)', () => {
    const params = buildParams(CLAUDE);
    applyOpenRouterAnthropicCacheControl(params, 'short');
    const system = params.messages.find((m) => m.role === 'system' || m.role === 'developer');
    expect(system).toBeDefined();
    const content = (system as unknown as { content: unknown }).content;
    expect(content).toEqual([
      { type: 'text', text: 'You are a helpful assistant.', cache_control: { type: 'ephemeral' } },
    ]);
  });

  it('uses ttl: "1h" for long retention', () => {
    const params = buildParams(CLAUDE);
    applyOpenRouterAnthropicCacheControl(params, 'long');
    const system = params.messages.find((m) => m.role === 'system' || m.role === 'developer');
    const content = (system as unknown as { content: unknown }).content as Array<{
      cache_control: { type: string; ttl?: string };
    }>;
    expect(content[0]?.cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });
  });

  it('does not mutate the system message when retention is "none"', () => {
    const params = buildParams(CLAUDE);
    const before = JSON.stringify(params.messages);
    applyOpenRouterAnthropicCacheControl(params, 'none');
    expect(JSON.stringify(params.messages)).toBe(before);
  });

  it('does not mutate a model the registry routes nowhere on OpenRouter', () => {
    const params = buildParams('fixture-provider/fixture-model');
    const before = JSON.stringify(params.messages);
    applyOpenRouterAnthropicCacheControl(params, 'short');
    expect(JSON.stringify(params.messages)).toBe(before);
  });

  it('sends no cache_control to a route the registry classes as implicitly cached', () => {
    const params = buildParams(IMPLICIT);
    const before = JSON.stringify(params.messages);
    applyOpenRouterAnthropicCacheControl(params, 'long');
    expect(JSON.stringify(params.messages)).toBe(before);
  });

  it('sends no cache_control for a catalog model that supports only implicit caching', () => {
    const implicitOnly = listCanonicalModels().filter(
      (model) => model.openRouterSlug && model.providerCompatibility?.explicitPromptCache === false,
    );
    // The live catalog may hold no such row; the rule itself is held on fixture
    // routes in cache-control.fixture-routes.test.ts.
    for (const model of implicitOnly) {
      const params = buildParams(model.openRouterSlug as string);
      const before = JSON.stringify(params.messages);
      applyOpenRouterAnthropicCacheControl(params, 'long');
      expect(JSON.stringify(params.messages)).toBe(before);
    }
  });

  it('marks only the person turn when there is no system message', () => {
    const params: OpenAIChatCompletionCreateParams = {
      model: CLAUDE,
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
    };
    applyOpenRouterAnthropicCacheControl(params, 'short');
    expect(params.messages).toEqual([
      {
        role: 'user',
        content: [{ type: 'text', text: 'hi', cache_control: { type: 'ephemeral' } }],
      },
    ]);
  });

  it('caches only the stable prefix when the system prompt carries a boundary marker', () => {
    const req = buildRequest(
      CLAUDE,
      `You are a helpful assistant.${SYSTEM_PROMPT_CACHE_BOUNDARY}Today is Tuesday.`,
    );
    const params = buildParams(req.model, req.system as string);
    applyOpenRouterAnthropicCacheControl(params, 'short', req);
    const system = params.messages.find((m) => m.role === 'system' || m.role === 'developer');
    const content = (system as unknown as { content: unknown }).content;
    expect(content).toEqual([
      { type: 'text', text: 'You are a helpful assistant.', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 'Today is Tuesday.' },
    ]);
  });

  it('omits an empty dynamic suffix when the boundary trails the system prompt', () => {
    const req = buildRequest(CLAUDE, `You are a helpful assistant.${SYSTEM_PROMPT_CACHE_BOUNDARY}`);
    const params = buildParams(req.model, req.system as string);
    applyOpenRouterAnthropicCacheControl(params, 'short', req);
    const system = params.messages.find((m) => m.role === 'system' || m.role === 'developer');
    const content = (system as unknown as { content: unknown }).content;
    expect(content).toEqual([
      { type: 'text', text: 'You are a helpful assistant.', cache_control: { type: 'ephemeral' } },
    ]);
  });

  it('keeps the single-block behaviour when the request system prompt carries no boundary marker', () => {
    const req = buildRequest(CLAUDE, 'You are a helpful assistant.');
    const params = buildParams(req.model, req.system as string);
    applyOpenRouterAnthropicCacheControl(params, 'short', req);
    const system = params.messages.find((m) => m.role === 'system' || m.role === 'developer');
    const content = (system as unknown as { content: unknown }).content;
    expect(content).toEqual([
      { type: 'text', text: 'You are a helpful assistant.', cache_control: { type: 'ephemeral' } },
    ]);
  });

  it('marks the person turn, ahead of the turn context, for the conversation entry', () => {
    const req: ChatRequest = {
      model: CLAUDE,
      system: 'You are a helpful assistant.',
      messages: [
        { role: 'user', content: 'first' },
        { role: 'assistant', content: 'reply' },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'second' },
            { type: 'text', text: formatTurnContext('The time is X.') },
          ],
        },
      ],
    };
    const detected = detectOpenAICompletionsCompat({
      provider: 'open_router',
      baseUrl: 'https://openrouter.ai/api/v1',
      id: CLAUDE,
    });
    const params = translateChatRequest(req, {
      compat: detected.defaults,
      provider: 'open_router',
    });
    applyOpenRouterAnthropicCacheControl(params, 'long', req);
    const last = params.messages.at(-1) as unknown as { content: Array<Record<string, unknown>> };
    expect(last.content).toEqual([
      { type: 'text', text: 'second', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: formatTurnContext('The time is X.') },
    ]);
  });

  it('sends no marker on a zero-retention or single-use request', () => {
    for (const extra of [
      { zeroDataRetentionOnly: true },
      { promptCache: { reuse: 'single_use' as const } },
    ]) {
      const req = { ...buildRequest(CLAUDE, 'You are a helpful assistant.'), ...extra };
      const params = buildParams(CLAUDE);
      const before = JSON.stringify(params.messages);
      applyOpenRouterAnthropicCacheControl(params, 'long', req);
      expect(JSON.stringify(params.messages)).toBe(before);
    }
  });

  it('asks for a cache on every OpenRouter route whose class needs markers, and on no other', () => {
    // One upstream id can back several routes (the curated managed route and
    // the synced BYOK one); it needs markers when any of them says so.
    const slugs = new Set(OPENROUTER_ROUTES.map((route) => route.providerModelId));
    for (const slug of slugs) {
      const params = buildParams(slug);
      applyOpenRouterAnthropicCacheControl(params, 'short');
      const marked = JSON.stringify(params.messages).includes('cache_control');
      expect({ slug, marked }).toEqual({
        slug,
        marked: OPENROUTER_ROUTES.some(
          (route) => route.providerModelId === slug && MARKED.has(route.cacheClass),
        ),
      });
    }
  });
});
