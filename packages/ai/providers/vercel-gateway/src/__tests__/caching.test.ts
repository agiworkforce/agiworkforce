import { describe, expect, it } from 'vitest';
import { listRouteCacheClasses } from '@agiworkforce/types';

import { vercelGatewayCachingFor } from '../provider-options';

const MARKED = new Set(['provider_explicit_prompt_cache', 'gateway_prompt_cache']);
const ROUTES = listRouteCacheClasses('vercel_gateway');
const marked = ROUTES.find((route) => MARKED.has(route.cacheClass))?.providerModelId;

if (!marked) throw new Error('The registry must hold a Vercel route whose cache needs markers');
const MARKED_MODEL = marked;

function ask(model: string, extra: Record<string, unknown> = {}) {
  return vercelGatewayCachingFor({ model, messages: [{ role: 'user', content: 'hi' }], ...extra });
}

describe('Vercel AI Gateway caching', () => {
  it('asks for caching on every route whose class needs markers, and on no other', () => {
    for (const slug of new Set(ROUTES.map((route) => route.providerModelId))) {
      const needs = ROUTES.some(
        (route) => route.providerModelId === slug && MARKED.has(route.cacheClass),
      );
      expect({ slug, caching: ask(slug) }).toEqual({ slug, caching: needs ? 'auto' : undefined });
    }
  });

  it('asks for none on a zero-retention or single-use request', () => {
    expect(ask(MARKED_MODEL, { zeroDataRetentionOnly: true })).toBeUndefined();
    expect(ask(MARKED_MODEL, { promptCache: { reuse: 'single_use' } })).toBeUndefined();
  });
});
