import { describe, expect, it } from 'vitest';
import type { OpenAIChatCompletionCreateParams } from '@agiworkforce/providers-openai';

import { applyVercelGatewayProviderOptions } from '../provider-options';
import { VERCEL_GATEWAY_ANTHROPIC_MODEL } from './model-fixtures';

function buildParams(): OpenAIChatCompletionCreateParams {
  return {
    model: VERCEL_GATEWAY_ANTHROPIC_MODEL,
    messages: [{ role: 'user', content: 'hi' }],
    stream: true,
  };
}

describe('applyVercelGatewayProviderOptions', () => {
  it('requests zero data retention when the request carries the requirement', () => {
    const params = buildParams();
    applyVercelGatewayProviderOptions(params, { sort: 'cost' }, undefined, true);
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toEqual({
      gateway: { sort: 'cost', zeroDataRetention: true },
    });
  });

  it('never drops the requirement for a caller preference that turns it off', () => {
    const params = buildParams();
    applyVercelGatewayProviderOptions(
      params,
      undefined,
      { vercelGatewayProviderOptions: { zeroDataRetention: false } },
      true,
    );
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toEqual({
      gateway: { zeroDataRetention: true },
    });
  });

  it('sends a route pin as inferenceRegion and only, composed with zero data retention', () => {
    const params = buildParams();
    applyVercelGatewayProviderOptions(
      params,
      { only: ['anthropic'], sort: 'cost' },
      {
        vercelGatewayProviderOptions: {
          inferenceRegion: { scope: 'zone', geoRegion: 'us' },
          only: ['baseten'],
        },
      },
      true,
    );
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toEqual({
      gateway: {
        only: ['baseten'],
        sort: 'cost',
        zeroDataRetention: true,
        inferenceRegion: { scope: 'zone', geoRegion: 'us' },
      },
    });
  });

  it('drops an inference region that is not a zone with a region', () => {
    const params = buildParams();
    applyVercelGatewayProviderOptions(params, undefined, {
      vercelGatewayProviderOptions: { inferenceRegion: { scope: 'global' } },
    });
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toBeUndefined();
  });

  it('sends no providerOptions field on the wire when nothing is configured (never forces routing or caching by default)', () => {
    const params = buildParams();
    applyVercelGatewayProviderOptions(params, undefined, undefined);
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toBeUndefined();
  });

  it('applies the adapter-config default order, only, sort and caching under providerOptions.gateway', () => {
    const params = buildParams();
    applyVercelGatewayProviderOptions(
      params,
      {
        order: ['vertex', 'anthropic'],
        only: ['vertex', 'anthropic'],
        sort: 'cost',
        caching: 'auto',
      },
      undefined,
    );
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toEqual({
      gateway: {
        order: ['vertex', 'anthropic'],
        only: ['vertex', 'anthropic'],
        sort: 'cost',
        caching: 'auto',
      },
    });
  });

  it('lets per-request metadata override the adapter-config default', () => {
    const params = buildParams();
    applyVercelGatewayProviderOptions(
      params,
      { sort: 'cost' },
      {
        vercelGatewayProviderOptions: { sort: 'tps' },
      },
    );
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toEqual({
      gateway: { sort: 'tps' },
    });
  });

  it('merges a request-metadata field the config default did not set', () => {
    const params = buildParams();
    applyVercelGatewayProviderOptions(
      params,
      { caching: 'auto' },
      {
        vercelGatewayProviderOptions: { order: ['bedrock'] },
      },
    );
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toEqual({
      gateway: { order: ['bedrock'], caching: 'auto' },
    });
  });

  it('ignores malformed request metadata rather than throwing', () => {
    const params = buildParams();
    expect(() =>
      applyVercelGatewayProviderOptions(params, undefined, {
        vercelGatewayProviderOptions: { sort: 'not-a-metric', caching: 'always' },
      }),
    ).not.toThrow();
    expect((params as unknown as { providerOptions?: unknown }).providerOptions).toBeUndefined();
  });
});
