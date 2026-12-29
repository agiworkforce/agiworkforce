import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listCanonicalModels, type StreamChunk } from '@agiworkforce/types';
import { createGoogleAdapter } from '..';

const google = listCanonicalModels().filter((model) => model.provider === 'google');
const BILLED = google.find((model) => model.cached_write !== undefined)!;
const UNBILLED = google.find((model) => model.cached_write === undefined)!;

async function usageOf(model: string, usageMetadata: Record<string, number>) {
  const body = `data: ${JSON.stringify({
    candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
    usageMetadata,
  })}\n\n`;
  const adapter = createGoogleAdapter({
    apiKey: 'test-key',
    skipDiscovery: true,
    fetch: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
  });
  const chunks: StreamChunk[] = [];
  for await (const chunk of adapter.stream(
    { model, messages: [{ role: 'user', content: 'hi' }] },
    new AbortController().signal,
  )) {
    chunks.push(chunk);
  }
  return chunks.find((chunk) => chunk.type === 'usage');
}

const LONG_TURN = { promptTokenCount: 10_000, cachedContentTokenCount: 6_000 };

describe('cache writes Google bills and does not report', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  it('counts the uncached prompt as written from the day Google bills it', async () => {
    vi.setSystemTime(new Date('2027-01-12T00:00:00Z'));
    expect(await usageOf(BILLED.id, LONG_TURN)).toMatchObject({
      inputTokens: 10_000,
      cacheReadTokens: 6_000,
      cacheWriteTokens: 4_000,
    });
    expect(await usageOf(BILLED.id, { promptTokenCount: 5_000 })).toMatchObject({
      cacheWriteTokens: 5_000,
    });
  });

  it('counts none the day before, under the shortest cached prompt, or without a write price', async () => {
    vi.setSystemTime(new Date('2027-01-11T23:59:59Z'));
    expect(await usageOf(BILLED.id, LONG_TURN)).not.toHaveProperty('cacheWriteTokens');
    vi.setSystemTime(new Date('2027-01-12T00:00:00Z'));
    expect(await usageOf(BILLED.id, { promptTokenCount: 4_095 })).not.toHaveProperty(
      'cacheWriteTokens',
    );
    expect(await usageOf(UNBILLED.id, LONG_TURN)).not.toHaveProperty('cacheWriteTokens');
  });

  it('knows the shortest cached prompt of every model with a write price', () => {
    for (const model of google.filter((entry) => entry.cached_write !== undefined)) {
      expect(model.promptCacheMinimumTokens, model.id).toBeGreaterThan(0);
    }
  });
});
