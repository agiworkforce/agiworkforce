import { describe, expect, it } from 'vitest';

import { createXAIAdapter } from '../index';

describe('createXAIAdapter', () => {
  it('returns adapter with id="xai" and label="xAI"', () => {
    const adapter = createXAIAdapter({ apiKey: 'test-key' });
    expect(adapter.id).toBe('xai');
    expect(adapter.label).toBe('xAI');
  });

  it('declares an api-key auth method with envVar XAI_API_KEY', () => {
    const adapter = createXAIAdapter({ apiKey: 'test-key' });
    expect(Array.isArray(adapter.auth)).toBe(true);
    const apiKey = adapter.auth.find((a) => a.kind === 'api-key');
    expect(apiKey).toBeDefined();
    if (apiKey && apiKey.kind === 'api-key') {
      expect(apiKey.envVar).toBe('XAI_API_KEY');
    }
  });

  it('returns the curated catalog when skipDiscovery is true', async () => {
    const adapter = createXAIAdapter({ apiKey: 'test-key', skipDiscovery: true });
    const models = await adapter.catalog();
    expect(models.length).toBeGreaterThan(0);
    for (const m of models) {
      expect(m.provider).toBe('xai');
    }
  });

  it('requests stream_options.include_usage=true on the wire', async () => {
    let seenBody: Record<string, unknown> | undefined;
    const adapter = createXAIAdapter({
      apiKey: 'test-key',
      fetch: async (_input, init) => {
        seenBody = JSON.parse(String(init?.body));
        return new Response('data: [DONE]\n\n', {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      },
    });

    for await (const _chunk of adapter.stream(
      { model: 'any-model', messages: [{ role: 'user', content: 'ping' }] },
      new AbortController().signal,
    )) {
      void _chunk;
    }

    expect(
      (seenBody?.stream_options as { include_usage?: boolean } | undefined)?.include_usage,
    ).toBe(true);
  });

  // docs.x.ai/developers/advanced-api-usage/prompt-caching/maximizing-cache-hits
  // (read 2026-11-30): prompt_cache_key in the body routes requests with the
  // same key to the same server, which holds the cache; Chat Completions takes
  // it, and it outranks the x-grok-conv-id header.
  it('sends the tenant-scoped prompt_cache_key xAI routes cache hits by', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const adapter = createXAIAdapter({
      apiKey: 'test-key',
      fetch: async (_input, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response('data: [DONE]\n\n', {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      },
    });
    const turn = (user: string) => ({
      model: 'any-model',
      system: 'You are a helpful assistant.',
      messages: [{ role: 'user' as const, content: 'ping' }],
      promptCache: { organizationId: 'org_1', userId: user },
    });

    for (const user of ['user_a', 'user_a', 'user_b']) {
      for await (const _chunk of adapter.stream(turn(user), new AbortController().signal)) {
        void _chunk;
      }
    }

    const [first, again, other] = bodies.map((body) => body['prompt_cache_key']);
    expect(typeof first).toBe('string');
    expect(again).toBe(first);
    expect(other).not.toBe(first);
  });

  it('surfaces cacheReadTokens from the standard prompt_tokens_details.cached_tokens field', async () => {
    const adapter = createXAIAdapter({
      apiKey: 'test-key',
      fetch: async () => {
        const body =
          `data: ${JSON.stringify({
            id: 'x',
            object: 'chat.completion.chunk',
            created: 0,
            model: 'grok-test',
            choices: [{ index: 0, delta: { content: 'hi' }, finish_reason: null }],
          })}\n\n` +
          `data: ${JSON.stringify({
            id: 'x',
            object: 'chat.completion.chunk',
            created: 0,
            model: 'grok-test',
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            usage: {
              prompt_tokens: 125,
              completion_tokens: 6,
              prompt_tokens_details: { text_tokens: 125, cached_tokens: 98 },
            },
          })}\n\n` +
          `data: [DONE]\n\n`;
        return new Response(body, {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      },
    });

    const chunks = [];
    for await (const chunk of adapter.stream(
      { model: 'grok-test', messages: [{ role: 'user', content: 'ping' }] },
      new AbortController().signal,
    )) {
      chunks.push(chunk);
    }

    const usage = chunks.find((c) => c.type === 'usage');
    expect(usage).toBeDefined();
    if (usage?.type === 'usage') {
      expect(usage.cacheReadTokens).toBe(98);
    }
  });
});
