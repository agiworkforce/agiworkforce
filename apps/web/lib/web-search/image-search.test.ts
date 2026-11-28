import { afterEach, describe, expect, it, vi } from 'vitest';
import { getModelFamilyFallbackChain } from '@agiworkforce/types';

import {
  IMAGE_SEARCH_MODEL_FAMILY,
  IMAGE_SEARCH_RATE_LIMIT_RETRIES,
  imageSearchEndpoint,
  imageSearchModels,
  imageSearchRequestBody,
  parseImageSearchResponse,
  retryDelayMs,
  searchWebImages,
} from './image-search';

const RECORDED_RUN = {
  status: 'incomplete',
  usage: {
    cost: {
      currency: 'USD',
      input_cost: 0.0001,
      output_cost: 0.0001,
      tool_calls_cost: 0.0025,
      total_cost: 0.0027,
    },
  },
  output: [
    {
      type: 'image_search_results',
      queries: ['Senso-ji Temple Asakusa Tokyo Kaminarimon gate'],
      results: [
        {
          height: 468,
          image_url: 'https://www.japan-guide.com/g18/3001_11.jpg',
          origin_url: 'https://www.japan-guide.com/e/e3001.html',
          title: 'Sensoji (Asakusa Kannon Temple) - Tokyo Travel',
          width: 832,
        },
        {
          height: 650,
          image_url:
            'https://nb-img.imgix.net/images-stn-asakusa/29-Sensoji-Temple-Asakusa12.jpg?auto=compress,enhance,format',
          origin_url: 'https://www.asakusastation.com/sensoji-temple-the-heart-of-asakusa/',
          title: 'Sensoji Temple – The Heart of Asakusa – Asakusa Station',
          width: 433,
        },
        {
          image_url: 'http://insecure.example/photo.jpg',
          origin_url: 'https://insecure.example/page',
          title: 'Plain http image',
        },
        {
          image_url: 'https://www.japan-guide.com/g18/3001_11.jpg',
          origin_url: 'https://elsewhere.example/copy',
          title: 'Duplicate',
        },
        {
          image_url: 'https://media.example/a(1).jpg',
          origin_url: 'https://www.timeout.com/tokyo/news/sensoji',
        },
      ],
    },
  ],
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('parseImageSearchResponse', () => {
  it('keeps https images on https pages, once each, with their source page and size', () => {
    const parsed = parseImageSearchResponse(RECORDED_RUN, 6);
    expect(parsed.toolFailed).toBe(false);
    expect(parsed.images).toEqual([
      {
        imageUrl: 'https://www.japan-guide.com/g18/3001_11.jpg',
        sourceUrl: 'https://www.japan-guide.com/e/e3001.html',
        title: 'Sensoji (Asakusa Kannon Temple) - Tokyo Travel',
        width: 832,
        height: 468,
      },
      {
        imageUrl:
          'https://nb-img.imgix.net/images-stn-asakusa/29-Sensoji-Temple-Asakusa12.jpg?auto=compress,enhance,format',
        sourceUrl: 'https://www.asakusastation.com/sensoji-temple-the-heart-of-asakusa/',
        title: 'Sensoji Temple – The Heart of Asakusa – Asakusa Station',
        width: 433,
        height: 650,
      },
      {
        imageUrl: 'https://media.example/a%281%29.jpg',
        sourceUrl: 'https://www.timeout.com/tokyo/news/sensoji',
        title: 'timeout.com',
      },
    ]);
  });

  it('reads the cost the provider reported, tokens included', () => {
    expect(parseImageSearchResponse(RECORDED_RUN, 6).providerCostMicrousd).toBe(2_700);
  });

  it('stops at the limit', () => {
    expect(parseImageSearchResponse(RECORDED_RUN, 1).images).toHaveLength(1);
  });

  it('reports a failed tool run as failed, not as an empty search', () => {
    const parsed = parseImageSearchResponse(
      { output: [{ type: 'image_search_results', error: 'image_search_failed', results: [] }] },
      4,
    );
    expect(parsed).toEqual({ images: [], toolFailed: true, providerCostMicrousd: null });
    expect(parseImageSearchResponse({ output: [] }, 4).toolFailed).toBe(true);
  });

  it('treats a successful run without matches as no results', () => {
    expect(
      parseImageSearchResponse({ output: [{ type: 'image_search_results', results: [] }] }, 4),
    ).toEqual({ images: [], toolFailed: false, providerCostMicrousd: null });
  });
});

describe('the image search request', () => {
  it('forces one image_search call with safe search on and nothing stored', () => {
    const body = imageSearchRequestBody('Senso-ji temple', 4);
    expect(body).toMatchObject({
      input: 'Senso-ji temple',
      tools: [{ type: 'image_search', max_results: 4, filters: { safe_search: true } }],
      tool_choice: { type: 'image_search' },
      max_steps: 1,
      store: false,
    });
    expect(body['max_output_tokens']).toBeGreaterThanOrEqual(200);
  });

  it('names the fast family slot models in provider/model form, never a literal', () => {
    const chain = getModelFamilyFallbackChain(IMAGE_SEARCH_MODEL_FAMILY);
    const models = imageSearchModels();
    expect(models.length).toBeGreaterThan(0);
    expect(models.length).toBeLessThanOrEqual(5);
    expect(models[0]).toBe(`openai/${chain[0]}`);
  });

  it('reaches the Perplexity host the search provider already declares', () => {
    expect(imageSearchEndpoint()).toBe('https://api.perplexity.ai/v1/agent');
  });
});

describe('searchWebImages', () => {
  it('sends the key as a bearer token and returns the parsed images', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(RECORDED_RUN)));
    const outcome = await searchWebImages({
      query: 'Senso-ji',
      maxResults: 4,
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.images).toHaveLength(3);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.perplexity.ai/v1/agent');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer test-key');
  });

  it('is not configured without a key', async () => {
    vi.stubEnv('PERPLEXITY_API_KEY', '');
    const outcome = await searchWebImages({ query: 'x', maxResults: 4 });
    expect(outcome).toMatchObject({ ok: false, errorCode: 'not_configured' });
  });

  it('maps a 429 to rate_limited and keeps no cost', async () => {
    const outcome = await searchWebImages({
      query: 'x',
      maxResults: 4,
      apiKey: 'test-key',
      fetchImpl: (async () =>
        new Response('slow down', {
          status: 429,
          headers: { 'retry-after': '0' },
        })) as typeof fetch,
    });
    expect(outcome).toEqual({
      ok: false,
      errorCode: 'rate_limited',
      error: 'The image search backend answered HTTP 429.',
      providerCostMicrousd: null,
    });
  });

  it('keeps the token cost of a run whose tool failed', async () => {
    const outcome = await searchWebImages({
      query: 'x',
      maxResults: 4,
      apiKey: 'test-key',
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            usage: { cost: { total_cost: 0.00004 } },
            output: [{ type: 'image_search_results', error: 'image_search_failed', results: [] }],
          }),
        )) as typeof fetch,
    });
    expect(outcome).toMatchObject({
      ok: false,
      errorCode: 'upstream_error',
      providerCostMicrousd: 40,
    });
  });
});

describe('the account-wide start limit', () => {
  /**
   * Stands in for the Agent API's limiter as observed on 2026-11-27: one
   * request start per window for the whole account, a 429 with retry-after
   * for every other start in that window.
   */
  function startLimitedProvider(windowMs: number) {
    let lastAcceptedAt = -Infinity;
    const statuses: number[] = [];
    const fetchImpl = (async () => {
      const now = performance.now();
      if (now - lastAcceptedAt < windowMs) {
        statuses.push(429);
        return new Response('{"error":{"code":429}}', {
          status: 429,
          headers: { 'retry-after': String(windowMs / 1_000) },
        });
      }
      lastAcceptedAt = now;
      statuses.push(200);
      return new Response(JSON.stringify(RECORDED_RUN));
    }) as typeof fetch;
    return { fetchImpl, statuses };
  }

  it('runs the per-answer cap of searches started together, one window apart', async () => {
    const provider = startLimitedProvider(40);
    const outcomes = await Promise.all(
      ['Asakusa', 'Shibuya', 'Ginza'].map((query) =>
        searchWebImages({
          query,
          maxResults: 4,
          apiKey: 'test-key',
          fetchImpl: provider.fetchImpl,
        }),
      ),
    );
    expect(outcomes.map((outcome) => outcome.ok)).toEqual([true, true, true]);
    expect(provider.statuses.filter((status) => status === 200)).toHaveLength(3);
    expect(provider.statuses.filter((status) => status === 429).length).toBeGreaterThan(0);
  });

  it('gives up as rate limited after its retries, not on the first refusal', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('', { status: 429, headers: { 'retry-after': '0' } }),
    );
    const outcome = await searchWebImages({
      query: 'x',
      maxResults: 4,
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(outcome).toMatchObject({ ok: false, errorCode: 'rate_limited' });
    expect(fetchImpl).toHaveBeenCalledTimes(IMAGE_SEARCH_RATE_LIMIT_RETRIES + 1);
  });

  it('does not retry an answer that is not a rate limit', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 500 }));
    await searchWebImages({
      query: 'x',
      maxResults: 4,
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('waits what retry-after names, within a bound', () => {
    const after = (value?: string) =>
      retryDelayMs(
        new Response('', value === undefined ? {} : { headers: { 'retry-after': value } }),
      );
    expect(after('1')).toBe(1_000);
    expect(after('0.25')).toBe(250);
    expect(after()).toBe(1_000);
    expect(after('soon')).toBe(1_000);
    expect(after('600')).toBe(3_000);
  });
});
