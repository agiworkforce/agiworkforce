// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProviderAdapter } from '@agiworkforce/providers-factory';
import { PROVIDER_FIRST_TOKEN_DEADLINE_MS } from '@/lib/deadline-policy';
import { toUpstreamError } from '../adapter-errors';
import { startProviderStreamWithinTurnDeadlines } from '../provider-deadlines';
import { upstreamFailureCopy } from '../upstream-error-copy';

vi.mock('server-only', () => ({}));

describe('a provider that names a wait longer than the turn can give', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it.each(['openai', 'anthropic'] as const)(
    '%s is reported at once with its own reason, not as a model that was too slow',
    async (providerId) => {
      const send = vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: 'Rate limit reached' } }), {
            status: 429,
            headers: { 'content-type': 'application/json', 'retry-after': '30' },
          }),
      );
      const adapter = createProviderAdapter(providerId, {
        apiKey: 'test-key',
        fetch: send as unknown as typeof fetch,
      });
      const startedAt = Date.now();

      const failure = startProviderStreamWithinTurnDeadlines(
        adapter,
        { model: 'test-model', messages: [{ role: 'user', content: 'Hello' }] },
        new AbortController().signal,
        toUpstreamError,
        { firstTokenMs: PROVIDER_FIRST_TOKEN_DEADLINE_MS },
      ).then(
        () => null,
        (error: unknown) => error,
      );
      await vi.runAllTimersAsync();

      expect(upstreamFailureCopy(await failure, providerId)).toEqual({
        code: 'provider_rate_limited',
        message: expect.stringContaining('Try again in about 30 seconds'),
      });
      expect(send).toHaveBeenCalledOnce();
      expect(Date.now() - startedAt).toBeLessThan(1_000);
    },
  );
});
