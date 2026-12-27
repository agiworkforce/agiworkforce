import { describe, expect, it, vi } from 'vitest';

import type { StreamChunk } from '@agiworkforce/types';
import {
  createProviderAdapter,
  createVercelGatewayEmbeddings,
  PROVIDER_ADAPTER_IDS,
  type ProviderAdapterId,
} from './index';

const BASE_URLS: Partial<Record<ProviderAdapterId, string>> = {
  workers_ai:
    'https://gateway.ai.cloudflare.com/v1/3c4f35af67459cbabbccb783f232fad9/agiworkforce/compat',
  openai_compat: 'https://api.reseller.test/v1',
};
const NAMED_WAIT_SECONDS = 30;
const UNHURRIED_MS = 2_000;
/** Reached with a bare fetch on this machine, never through the shared client rules. */
const LOCAL_RUNTIME: ProviderAdapterId = 'ollama';

function refusal(status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error: { message: 'Slow down', type: 'busy' } }), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function droppedConnection(): never {
  throw Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }),
  });
}

async function firstChunk(
  providerId: ProviderAdapterId,
  fetchImpl: typeof fetch,
): Promise<StreamChunk> {
  const baseUrl = BASE_URLS[providerId];
  const adapter = createProviderAdapter(providerId, {
    apiKey: 'test-key',
    fetch: fetchImpl,
    ...(baseUrl ? { baseUrl } : {}),
    ...(providerId === 'openai_compat'
      ? { providerId: 'reseller', label: 'Reseller', apiKeyEnvVar: 'RESELLER_KEY' }
      : {}),
  } as never);
  const iterator = adapter
    .stream(
      { model: 'test-model', messages: [{ role: 'user', content: 'Hello' }] },
      AbortSignal.timeout(UNHURRIED_MS),
    )
    [Symbol.asyncIterator]();
  const first = await iterator.next();
  if (first.done) throw new Error('The adapter ended without a chunk');
  return first.value;
}

describe('a provider refusal reaches the caller on the first answer', () => {
  it.each(PROVIDER_ADAPTER_IDS)('%s hands over a 429 with the wait it named', async (id) => {
    const fetchImpl = vi.fn(async () =>
      refusal(429, { 'retry-after': String(NAMED_WAIT_SECONDS) }),
    );

    const chunk = await firstChunk(id, fetchImpl as unknown as typeof fetch);

    expect(chunk).toMatchObject({
      type: 'error',
      code: '429',
      retryAfterSeconds: NAMED_WAIT_SECONDS,
      classification: { category: 'rate_limit' },
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it.each(PROVIDER_ADAPTER_IDS)('%s hands over an overload', async (id) => {
    const fetchImpl = vi.fn(async () => refusal(529));

    const chunk = await firstChunk(id, fetchImpl as unknown as typeof fetch);

    expect(chunk).toMatchObject({
      type: 'error',
      classification: { category: 'server_overload' },
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it.each(PROVIDER_ADAPTER_IDS)(
    '%s reopens a dropped connection once and then names it',
    async (id) => {
      const fetchImpl = vi.fn(async () => droppedConnection());

      const chunk = await firstChunk(id, fetchImpl as unknown as typeof fetch);

      expect(chunk).toMatchObject({
        type: 'error',
        retryable: true,
        classification: { category: 'connection' },
      });
      expect(fetchImpl).toHaveBeenCalledTimes(id === LOCAL_RUNTIME ? 1 : 2);
    },
  );

  it('reads the wait Gemini names in its error body', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 429,
              message: 'Resource has been exhausted.',
              status: 'RESOURCE_EXHAUSTED',
              details: [
                { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '33.4s' },
              ],
            },
          }),
          { status: 429 },
        ),
    );

    const chunk = await firstChunk('google', fetchImpl as unknown as typeof fetch);

    expect(chunk).toMatchObject({ type: 'error', code: '429', retryAfterSeconds: 34 });
  });

  it('hands over an embedding refusal without asking again', async () => {
    const fetchImpl = vi.fn(async () => refusal(429, { 'retry-after': '30' }));
    const embeddings = createVercelGatewayEmbeddings({
      apiKey: 'test-key',
      fetch: fetchImpl as unknown as typeof fetch,
    });

    await expect(
      embeddings.embed({
        model: 'test-embedding',
        input: ['text'],
        signal: AbortSignal.timeout(UNHURRIED_MS),
      }),
    ).rejects.toMatchObject({ status: 429 });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
