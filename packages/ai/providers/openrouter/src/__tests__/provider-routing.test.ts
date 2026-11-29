import { describe, expect, it } from 'vitest';
import type { OpenAIChatCompletionCreateParams } from '@agiworkforce/providers-openai';

import { applyOpenRouterProviderRouting } from '../provider-routing';

function buildParams(): OpenAIChatCompletionCreateParams {
  return {
    model: 'anthropic/example-model',
    messages: [{ role: 'user', content: 'hi' }],
    stream: true,
  };
}

describe('applyOpenRouterProviderRouting', () => {
  it('does not set a provider field when neither config nor request metadata supply routing preferences (never forces ordering by default)', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(params, undefined, undefined);
    expect((params as unknown as { provider?: unknown }).provider).toBeUndefined();
  });

  it('denies data collection when the request carries the zero-retention requirement', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(params, undefined, undefined, true);
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      data_collection: 'deny',
      zdr: true,
    });
  });

  it('sends no provider field for a request without the zero-retention requirement', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(params, undefined, undefined, false);
    expect((params as unknown as { provider?: unknown }).provider).toBeUndefined();
  });

  it('overrides a caller preference to allow collection when the requirement is present', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { dataCollection: 'allow' },
      { openRouterProviderRouting: { dataCollection: 'allow' } },
      true,
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      data_collection: 'deny',
      zdr: true,
    });
  });

  it('applies the adapter-config default order, allow_fallbacks and data_collection', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { order: ['anthropic', 'openai'], allowFallbacks: false, dataCollection: 'deny' },
      undefined,
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      order: ['anthropic', 'openai'],
      allow_fallbacks: false,
      data_collection: 'deny',
    });
  });

  it('lets per-request metadata override the adapter-config default', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { order: ['anthropic'], dataCollection: 'allow' },
      {
        openRouterProviderRouting: { order: ['together'], dataCollection: 'deny' },
      },
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      order: ['together'],
      data_collection: 'deny',
    });
  });

  it('sends a route pin as the only endpoints with fallbacks off, composed with zero retention and the ceiling', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { sort: 'price' },
      {
        openRouterProviderRouting: {
          maxPrice: { prompt: 0.3, completion: 1.2 },
          order: ['baseten/us'],
          allowFallbacks: false,
        },
      },
      true,
      { dataCollection: 'deny' },
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      order: ['baseten/us'],
      allow_fallbacks: false,
      data_collection: 'deny',
      sort: 'price',
      max_price: { prompt: 0.3, completion: 1.2 },
      zdr: true,
    });
  });

  it('merges a request-metadata field that the config default did not set', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { order: ['anthropic'] },
      {
        openRouterProviderRouting: { allowFallbacks: false },
      },
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      order: ['anthropic'],
      allow_fallbacks: false,
    });
  });

  it('sends the price sort and a max_price ceiling from the adapter config', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { sort: 'price', maxPrice: { prompt: 0.075, completion: 0.25 } },
      undefined,
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      sort: 'price',
      max_price: { prompt: 0.075, completion: 0.25 },
    });
  });

  it('keeps the config sort while request metadata supplies the ceiling', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { sort: 'price' },
      { openRouterProviderRouting: { maxPrice: { prompt: 2, completion: 12 } } },
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      sort: 'price',
      max_price: { prompt: 2, completion: 12 },
    });
  });

  it('keeps a required preference when request metadata asks for the opposite', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { sort: 'price' },
      { openRouterProviderRouting: { dataCollection: 'allow' } },
      undefined,
      { dataCollection: 'deny' },
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      sort: 'price',
      data_collection: 'deny',
    });
  });

  it('lets request metadata allow collection when nothing is required', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { sort: 'price', dataCollection: 'deny' },
      { openRouterProviderRouting: { dataCollection: 'allow' } },
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      sort: 'price',
      data_collection: 'allow',
    });
  });

  it('sends a required preference even when no default and no metadata are supplied', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(params, undefined, undefined, undefined, {
      dataCollection: 'deny',
    });
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      data_collection: 'deny',
    });
  });

  it('leaves the overridable default and the request ceiling in place beside a required preference', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(
      params,
      { sort: 'price' },
      {
        openRouterProviderRouting: {
          sort: 'throughput',
          maxPrice: { prompt: 2, completion: 12 },
          order: ['together'],
          allowFallbacks: true,
        },
      },
      undefined,
      { dataCollection: 'deny' },
    );
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      order: ['together'],
      allow_fallbacks: true,
      data_collection: 'deny',
      sort: 'throughput',
      max_price: { prompt: 2, completion: 12 },
    });
  });

  it('denies collection under the zero-retention requirement whatever the required preference says', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(params, undefined, undefined, true, {
      dataCollection: 'allow',
    });
    expect((params as unknown as { provider?: unknown }).provider).toEqual({
      data_collection: 'deny',
      zdr: true,
    });
  });

  it('drops a malformed sort or a negative ceiling from request metadata', () => {
    const params = buildParams();
    applyOpenRouterProviderRouting(params, undefined, {
      openRouterProviderRouting: { sort: 'cheapest', maxPrice: { prompt: -1, completion: 'x' } },
    });
    expect((params as unknown as { provider?: unknown }).provider).toBeUndefined();
  });

  it('ignores malformed request metadata rather than throwing', () => {
    const params = buildParams();
    expect(() =>
      applyOpenRouterProviderRouting(params, undefined, {
        openRouterProviderRouting: { order: 'not-an-array', dataCollection: 'nope' },
      }),
    ).not.toThrow();
    expect((params as unknown as { provider?: unknown }).provider).toBeUndefined();
  });
});
