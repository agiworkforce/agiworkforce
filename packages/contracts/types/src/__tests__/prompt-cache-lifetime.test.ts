import { describe, expect, it } from 'vitest';

import {
  chooseCacheLifetime,
  countCacheSessions,
  longCacheLifetimePays,
  type PromptCacheLifetimePrices,
} from '../prompt-cache-plan';
import type { ChatRequest } from '../provider-adapter';

// Multiples of a 1.00 input rate, as each provider's caching page prices them.
const OPENAI: PromptCacheLifetimePrices = { read: 0.1, shortWrite: 1.25, longWrite: 2.5 };
const ANTHROPIC: PromptCacheLifetimePrices = { read: 0.1, shortWrite: 1.25, longWrite: 2 };

function turn(
  recentSessions: { personal?: number; shared?: number },
  extra: Partial<ChatRequest> = {},
): ChatRequest {
  return {
    model: 'fixture-model',
    messages: [{ role: 'user', content: 'hi' }],
    promptCache: { userId: 'user_1', privacyClass: 'standard', recentSessions },
    ...extra,
  };
}

describe('when the long cache lifetime pays', () => {
  it('needs three sessions at OpenAI 12h prices and two at Anthropic 1h prices', () => {
    expect(longCacheLifetimePays(2, OPENAI)).toBe(false);
    expect(longCacheLifetimePays(3, OPENAI)).toBe(true);
    expect(longCacheLifetimePays(1, ANTHROPIC)).toBe(false);
    expect(longCacheLifetimePays(2, ANTHROPIC)).toBe(true);
  });

  it('never pays without prices or a session count', () => {
    expect(longCacheLifetimePays(10, undefined)).toBe(false);
    expect(longCacheLifetimePays(undefined, OPENAI)).toBe(false);
    expect(longCacheLifetimePays(10, { read: 0.1, shortWrite: 1.25, longWrite: 1 })).toBe(false);
  });
});

describe('the lifetime of each cached layer', () => {
  it('gives a returning user long retention for their own prefix only', () => {
    const req = turn({ personal: 3, shared: 1 });
    expect(chooseCacheLifetime(req, 'personal', OPENAI)).toBe('long');
    expect(chooseCacheLifetime(req, 'shared', OPENAI)).toBe('short');
  });

  it('gives the shared prefix long retention only when traffic is too thin to stay warm', () => {
    expect(chooseCacheLifetime(turn({ shared: 1 }), 'shared', ANTHROPIC)).toBe('short');
    expect(chooseCacheLifetime(turn({ shared: 4 }), 'shared', ANTHROPIC)).toBe('long');
  });

  it('never extends retention for a zero-retention, temporary or single-use request', () => {
    const many = { personal: 9, shared: 9 };
    for (const extra of [
      { zeroDataRetentionOnly: true },
      { promptCache: { privacyClass: 'temporary' as const, recentSessions: many } },
      { promptCache: { reuse: 'single_use' as const, recentSessions: many } },
    ]) {
      expect(chooseCacheLifetime(turn(many, extra), 'personal', OPENAI)).toBe('short');
      expect(chooseCacheLifetime(turn(many, extra), 'shared', OPENAI)).toBe('short');
    }
  });
});

describe('counting sessions from activity buckets', () => {
  it('counts each run of consecutive short-lifetime buckets once', () => {
    expect(countCacheSessions([])).toBe(0);
    expect(countCacheSessions([4, 5, 6, 7])).toBe(1);
    expect(countCacheSessions([1, 2, 5, 9, 10, 10])).toBe(3);
  });
});
