// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { createProviderAdapter, type ProviderAdapterId } from '@agiworkforce/providers-factory';
import {
  effortModelAccepts,
  listCanonicalModels,
  thinkingOnByDefault,
  type Effort,
} from '@agiworkforce/types';

import { ADAPTER_PROVIDERS } from './adapter-providers';
import { buildThinkingConfig, type ProcessedRequest } from './request-processor';

const NATIVE_PROVIDERS = new Set(['anthropic', 'google', 'openai']);

/** Everything the app does between the request it processed and the body that leaves the server. */
async function sentBody(
  dispatchProvider: string,
  adapterId: ProviderAdapterId,
  model: string,
  effort: Effort | undefined,
  thinking?: { type: string },
): Promise<Record<string, unknown>> {
  const entry = ADAPTER_PROVIDERS[dispatchProvider];
  if (!entry) throw new Error(`no adapter entry for ${dispatchProvider}`);
  let body: Record<string, unknown> | undefined;
  const adapter = createProviderAdapter(adapterId, {
    apiKey: 'test-key',
    fetch: async (_input: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response('data: [DONE]\n\n', {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
  const request = entry.buildChatRequest({
    provider: dispatchProvider,
    llmRequest: {
      model,
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 64,
      effort,
      thinking,
    },
  } as ProcessedRequest);
  for await (const _chunk of adapter.stream(request, new AbortController().signal)) void _chunk;
  if (!body) throw new Error(`nothing was sent for ${model}`);
  return body;
}

const levelled = listCanonicalModels().filter(
  (model) =>
    Boolean(model.reasoning?.request?.effortPath) &&
    (model.reasoning?.supportedEfforts?.length ?? 0) > 0,
);
const throughOpenRouter = levelled.filter((model) => Boolean(model.openRouterSlug));
const direct = levelled.filter(
  (model) =>
    !NATIVE_PROVIDERS.has(model.provider) &&
    model.reasoning?.request?.effortPath === 'reasoning_effort' &&
    (model.provider === 'zhipu' || model.provider === 'xai'),
);

describe('the thinking level a person picks reaches the provider', () => {
  it('has models to check on every path', () => {
    expect(throughOpenRouter.length).toBeGreaterThan(3);
    expect(new Set(direct.map((model) => model.provider))).toEqual(new Set(['zhipu', 'xai']));
  });

  it.each(throughOpenRouter.map((model) => model.id))('%s through OpenRouter', async (id) => {
    for (const effort of ['low', 'medium', 'high'] as const) {
      const body = await sentBody('openrouter', 'open_router', id, effort);
      expect(body['reasoning']).toEqual({ effort: effortModelAccepts(id, effort) });
      expect(body).not.toHaveProperty('reasoning_effort');
    }
    expect(await sentBody('openrouter', 'open_router', id, undefined)).not.toHaveProperty(
      'reasoning',
    );
  });

  it.each(throughOpenRouter.map((model) => model.id))('%s through Vercel', async (id) => {
    const body = await sentBody('vercel_gateway', 'vercel_gateway', id, 'high');
    expect(body['reasoning_effort']).toBe(effortModelAccepts(id, 'high'));
  });

  it.each(direct.map((model) => [model.id, model.provider] as const))(
    '%s straight to %s',
    async (id, provider) => {
      for (const effort of ['low', 'medium', 'high'] as const) {
        const body = await sentBody(provider, provider as ProviderAdapterId, id, effort);
        expect(body['reasoning_effort']).toBe(effortModelAccepts(id, effort));
      }
      expect(
        await sentBody(provider, provider as ProviderAdapterId, id, undefined),
      ).not.toHaveProperty('reasoning_effort');
    },
  );
});

describe('turning thinking off reaches the provider', () => {
  const startsOn = listCanonicalModels().filter((model) => thinkingOnByDefault(model.id));
  const processedThinking = (
    model: string,
    provider: string,
    explicitThinking: { type: string } | undefined,
    thinkingMode: boolean | undefined,
  ) => buildThinkingConfig({ provider, model, explicitThinking, thinkingMode, effort: undefined });

  it('obeys only the explicit off, because released apps send thinking_mode false for everyone', () => {
    expect(startsOn.length).toBeGreaterThan(0);
    for (const { id, provider } of startsOn) {
      expect(processedThinking(id, provider, { type: 'disabled' }, false)).toEqual({
        type: 'disabled',
      });
      expect(processedThinking(id, provider, undefined, false)).toBeUndefined();
      expect(processedThinking(id, provider, undefined, true)).toBeUndefined();
    }
  });

  it.each(startsOn.map((model) => [model.id, model.provider] as const))(
    '%s on every path that serves it',
    async (id, provider) => {
      const off = { type: 'disabled' };
      for (const [dispatch, adapter] of [
        ['openrouter', 'open_router'],
        ['vercel_gateway', 'vercel_gateway'],
      ] as const) {
        const body = await sentBody(dispatch, adapter, id, 'high', off);
        expect(body['reasoning']).toEqual({ enabled: false });
        expect(body).not.toHaveProperty('reasoning_effort');
      }
      const body = await sentBody(provider, provider as ProviderAdapterId, id, 'high', off);
      expect(body).not.toHaveProperty('reasoning_effort');
      if (provider === 'qwen') expect(body['enable_thinking']).toBe(false);
      else expect(body['thinking']).toEqual({ type: 'disabled' });

      const untouched = await sentBody('openrouter', 'open_router', id, undefined);
      expect(untouched).not.toHaveProperty('reasoning');
    },
  );
});
