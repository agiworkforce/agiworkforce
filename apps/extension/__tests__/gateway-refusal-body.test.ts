import { describe, expect, it, vi, afterEach } from 'vitest';

import { streamFreeChat } from '../src/features/cloud-bridge/freeTrialClient';

const REFUSAL_SENTENCE =
  'This model is unavailable right now because of a problem on our side, not with your request. Choose another model, or try again shortly.';

function refusal(status: number, body: string): Response {
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
}

async function collect(gen: AsyncGenerator<unknown>) {
  const out: unknown[] = [];
  for await (const chunk of gen) out.push(chunk);
  return out as Array<{ type: string; message?: string; code?: string }>;
}

describe('a gateway refusal before the stream opens', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the gateway sentence from the refusal body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        refusal(
          503,
          JSON.stringify({
            error: {
              message: REFUSAL_SENTENCE,
              type: 'service_unavailable',
              code: 'provider_billing_exhausted',
              retryable: false,
            },
          }),
        ),
      ),
    );
    const chunks = await collect(streamFreeChat([{ role: 'user', content: 'hi' }], 'a-token'));
    const error = chunks.find((c) => c.type === 'error');
    expect(error?.code).toBe('server_error');
    expect(error?.message).toBe(REFUSAL_SENTENCE);
  });

  it.each([503, 409])(
    'marks a turn the gateway kept running elsewhere (status %i) so nothing resends it',
    async (status) => {
      const sentence =
        'This reply is still being worked on but could not be shown here. Reload the chat in a moment to see it.';
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          refusal(
            status,
            JSON.stringify({
              error: {
                message: sentence,
                type: 'server_error',
                code: 'agent_turn_unreachable',
                run_id: 'run-durable-1',
              },
            }),
          ),
        ),
      );
      const chunks = await collect(streamFreeChat([{ role: 'user', content: 'hi' }], 'a-token'));
      const error = chunks.find((c) => c.type === 'error');
      expect(error).toMatchObject({
        code: 'server_error',
        message: sentence,
        turnStillRunning: true,
      });
    },
  );

  it('leaves an ordinary refusal free to be retried', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        refusal(
          409,
          JSON.stringify({
            error: {
              message: 'This conversation already has a response in progress.',
              type: 'invalid_request_error',
              code: 'conversation_run_in_progress',
            },
          }),
        ),
      ),
    );
    const chunks = await collect(streamFreeChat([{ role: 'user', content: 'hi' }], 'a-token'));
    const error = chunks.find((c) => c.type === 'error');
    expect(error?.code).toBe('server_error');
    expect(error).not.toHaveProperty('turnStillRunning');
  });

  it('falls back to the status when the body is not the gateway shape', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => refusal(502, '<html>bad gateway</html>')),
    );
    const chunks = await collect(streamFreeChat([{ role: 'user', content: 'hi' }], 'a-token'));
    const error = chunks.find((c) => c.type === 'error');
    expect(error?.code).toBe('server_error');
    expect(error?.message).toBe(
      'AGI Cloud is temporarily unavailable. Try again, or choose another model.',
    );
    expect(error?.message).not.toMatch(/\d/);
  });

  it('names the terms refusal and keeps the acceptance link from the gateway sentence', async () => {
    const sentence =
      'The Terms of Service were updated. Accept the updated terms at https://agiworkforce.com/login/complete?redirectTo=%2Fchat to keep using AGI Workforce, then try again.';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        refusal(
          403,
          JSON.stringify({
            error: {
              message: sentence,
              type: 'invalid_request_error',
              code: 'terms_acceptance_required',
            },
          }),
        ),
      ),
    );
    const chunks = await collect(streamFreeChat([{ role: 'user', content: 'hi' }], 'a-token'));
    const error = chunks.find((c) => c.type === 'error');
    expect(error?.code).toBe('terms_required');
    expect(error?.message).toBe(sentence);
  });

  it('reads the chat gateway lower-case account refusal as a suspension', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        refusal(
          403,
          JSON.stringify({
            error: {
              message: 'This account is suspended.',
              type: 'invalid_request_error',
              code: 'account_unavailable',
            },
          }),
        ),
      ),
    );
    const chunks = await collect(streamFreeChat([{ role: 'user', content: 'hi' }], 'a-token'));
    const error = chunks.find((c) => c.type === 'error');
    expect(error?.code).toBe('account_suspended');
    expect(error?.message).toBe('This account is suspended.');
  });
});
