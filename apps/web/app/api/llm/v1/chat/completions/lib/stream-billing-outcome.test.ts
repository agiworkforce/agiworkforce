import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { resolveBilledOutcome, stoppedTurnUsage } from './stream-transform';

const STREAM_TRANSFORM = readFileSync(join(__dirname, 'stream-transform.ts'), 'utf8');

function settleCall(marker: string): string {
  const start = STREAM_TRANSFORM.indexOf(marker);
  expect(start, `marker not found: ${marker}`).toBeGreaterThan(-1);
  const settle = STREAM_TRANSFORM.indexOf('settleStreamBilling({', start);
  expect(settle, `no settleStreamBilling after: ${marker}`).toBeGreaterThan(-1);
  return STREAM_TRANSFORM.slice(settle, STREAM_TRANSFORM.indexOf('});', settle));
}

describe('resolveBilledOutcome', () => {
  it('bills a cancelled stream that produced tokens', () => {
    expect(resolveBilledOutcome({ outcome: 'failed', cancelled: true, totalTokens: 1_200 })).toBe(
      'completed',
    );
  });

  it('still refunds a cancelled stream that produced nothing', () => {
    expect(resolveBilledOutcome({ outcome: 'failed', cancelled: true, totalTokens: 0 })).toBe(
      'failed',
    );
  });

  it('refunds a genuine provider failure even when tokens were counted', () => {
    expect(resolveBilledOutcome({ outcome: 'failed', totalTokens: 1_200 })).toBe('failed');
  });

  it('leaves a normal completion alone', () => {
    expect(resolveBilledOutcome({ outcome: 'completed', totalTokens: 1_200 })).toBe('completed');
    expect(resolveBilledOutcome({ totalTokens: 1_200 })).toBe('completed');
  });
});

describe('stoppedTurnUsage', () => {
  const ANSWER_SO_FAR = 'Here is the first half of a long answer. '.repeat(40);

  function billedWhenStopped(input: Parameters<typeof stoppedTurnUsage>[0]) {
    const usage = stoppedTurnUsage(input);
    return resolveBilledOutcome({
      outcome: 'failed',
      cancelled: true,
      totalTokens: usage.inputTokens + usage.outputTokens,
    });
  }

  it('bills a stop that lands before the provider reported any usage', () => {
    const input = {
      usage: { inputTokens: 0, outputTokens: 0 },
      deliveredNothing: false,
      deliveredText: ANSWER_SO_FAR,
      estimatedPromptTokens: 4_000,
      model: 'any-model',
    };

    const usage = stoppedTurnUsage(input);

    expect(usage.inputTokens).toBe(4_000);
    expect(usage.outputTokens).toBeGreaterThan(0);
    expect(billedWhenStopped(input)).toBe('completed');
  });

  it('still refunds a stop before the answer delivered anything', () => {
    const input = {
      usage: { inputTokens: 0, outputTokens: 0 },
      deliveredNothing: true,
      deliveredText: '',
      estimatedPromptTokens: 4_000,
      model: 'any-model',
    };

    expect(stoppedTurnUsage(input)).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(billedWhenStopped(input)).toBe('failed');
  });

  const OPENING = {
    inputTokens: 12,
    cacheReadTokens: 40_000,
    cacheWriteTokens: 9_000,
    cacheWrite1hTokens: 5_000,
  };

  it('settles on the prompt counts the provider opened with and on what it had thought', () => {
    const input = {
      usage: { inputTokens: 0, outputTokens: 0 },
      openingUsage: OPENING,
      deliveredNothing: false,
      deliveredText: ANSWER_SO_FAR,
      deliveredThinking: ANSWER_SO_FAR,
      estimatedPromptTokens: 4_000,
      model: 'any-model',
    };
    const textOnly = stoppedTurnUsage({ ...input, deliveredThinking: '' });

    const usage = stoppedTurnUsage(input);

    expect(usage).toMatchObject({
      inputTokens: 12,
      cacheReadInputTokens: 40_000,
      cacheCreationInputTokens: 9_000,
      cacheCreation1hInputTokens: 5_000,
    });
    expect(usage.outputTokens).toBe(2 * textOnly.outputTokens);
  });

  it('never estimates more output than the call was allowed to write, and keeps what was reported', () => {
    const input = {
      usage: { inputTokens: 0, outputTokens: 0 },
      openingUsage: OPENING,
      deliveredNothing: false,
      deliveredText: ANSWER_SO_FAR,
      estimatedPromptTokens: 4_000,
      maxOutputTokens: 100,
      model: 'any-model',
    };

    expect(stoppedTurnUsage(input).outputTokens).toBe(100);
    expect(
      stoppedTurnUsage({ ...input, usage: { inputTokens: 12, outputTokens: 130 } }).outputTokens,
    ).toBe(130);
  });

  it('refunds a stop before any answer even when the provider had opened the turn', () => {
    const input = {
      usage: { inputTokens: 0, outputTokens: 0 },
      openingUsage: OPENING,
      deliveredNothing: true,
      deliveredText: '',
      deliveredThinking: ANSWER_SO_FAR,
      estimatedPromptTokens: 4_000,
      model: 'any-model',
    };

    expect(stoppedTurnUsage(input)).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(billedWhenStopped(input)).toBe('failed');
  });

  it('counts nothing twice once the provider reported its final counts', () => {
    const usage = stoppedTurnUsage({
      usage: { inputTokens: 15, outputTokens: 700, cacheReadInputTokens: 41_000 },
      openingUsage: OPENING,
      deliveredNothing: false,
      deliveredText: 'short',
      deliveredThinking: ANSWER_SO_FAR.repeat(10),
      estimatedPromptTokens: 4_000,
      model: 'any-model',
    });

    expect(usage).toEqual({ inputTokens: 15, outputTokens: 700, cacheReadInputTokens: 41_000 });
  });

  it('keeps counts the provider did report over the estimates', () => {
    const usage = stoppedTurnUsage({
      usage: { inputTokens: 1_234, outputTokens: 9_000, cacheReadInputTokens: 50 },
      deliveredNothing: false,
      deliveredText: 'short',
      estimatedPromptTokens: 4_000,
      model: 'any-model',
    });

    expect(usage).toMatchObject({
      inputTokens: 1_234,
      outputTokens: 9_000,
      cacheReadInputTokens: 50,
    });
  });
});

/**
 * The abort paths run inside a ReadableStream behind an SSE heartbeat and a
 * Response body, which a unit test cannot reliably drive (see the note above
 * resolveBilledOutcome). What a test CAN hold is that every settle site which
 * keeps the partial answer also reports the cancellation, so the decision
 * function above is actually reached with cancelled: true.
 */
describe('settleStreamBilling call sites report client cancellation', () => {
  it('reports cancellation when the stream throws after the client aborted', () => {
    const call = settleCall('llm_stream_threw_mid_stream');
    expect(call).toContain("outcome: 'failed'");
    expect(call, 'a client abort surfacing as a throw must not be refunded').toContain(
      'request.signal.aborted ? { cancelled: true } : {}',
    );
  });

  it('keeps reporting cancellation from the stream cancel handler', () => {
    const call = settleCall('async cancel()');
    expect(call).toContain('cancelled: true');
  });

  it('settles a stopped turn on the usage that reached the reader', () => {
    expect(settleCall('async cancel()')).toContain('streamBillingUsage(stoppedUsage()');
    expect(settleCall('llm_stream_threw_mid_stream')).toContain(
      'request.signal.aborted ? stoppedUsage() : usage',
    );
  });

  it('never persists a partial answer without settling the tokens it kept', () => {
    for (const [marker, persistCall] of [
      [
        'llm_stream_threw_mid_stream',
        'persistAssistantTurnSnapshot(true, request.signal.aborted, thrown)',
      ],
      ['async cancel()', 'persistAssistantTurnSnapshot(true, true)'],
    ] as const) {
      const start = STREAM_TRANSFORM.indexOf(marker);
      const region = STREAM_TRANSFORM.slice(start, start + 2_000);
      expect(region, `${marker} keeps the partial turn`).toContain(persistCall);
      expect(region, `${marker} must settle billing`).toContain('settleStreamBilling({');
    }
  });
});
