import { describe, expect, it } from 'vitest';
import { reasoningBlockSeconds, turnThinkingSeconds } from './thinking-duration';

describe('the thinking time a turn shows', () => {
  it('adds up every reasoning block, each counted as at least a second', () => {
    expect(
      turnThinkingSeconds([
        { durationSeconds: 7 },
        {
          startedAt: '2026-11-28T03:04:27.087Z',
          completedAt: '2026-11-28T03:04:27.154Z',
        },
        { startedAt: '2026-11-28T03:05:00.000Z', completedAt: '2026-11-28T03:05:11.400Z' },
      ]),
    ).toBe(19);
  });

  it('leaves a block still streaming, or without an end, out of the total', () => {
    expect(
      turnThinkingSeconds([
        { durationSeconds: 4 },
        { isStreaming: true, startedAt: '2026-11-28T03:04:27.087Z', completedAt: null },
      ]),
    ).toBe(4);
    expect(turnThinkingSeconds([{ startedAt: '2026-11-28T03:04:27.087Z' }])).toBeUndefined();
  });

  it('reads a stored zero as one second, as the label does', () => {
    expect(reasoningBlockSeconds({ durationSeconds: 0 })).toBe(1);
  });
});
