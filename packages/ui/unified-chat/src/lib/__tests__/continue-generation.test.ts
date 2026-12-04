import { describe, expect, it } from 'vitest';
import {
  isContinuableFinishReason,
  isLengthFinishReason,
  isLengthLimitedMessage,
  isMessageContinuable,
  hasStreamError,
  getStreamErrorMessage,
  getStreamErrorNotice,
  getStreamErrorReference,
  CONTINUE_GENERATION_INSTRUCTION,
  looksTruncated,
  TIME_LIMIT_FINISH_REASON,
} from '../continue-generation';

function assistantMessage(overrides: Record<string, unknown> = {}) {
  return {
    role: 'assistant',
    content: 'partial answer that got cut off',
    isStreaming: false,
    ...overrides,
  };
}

describe('isContinuableFinishReason', () => {
  it('accepts token-cap truncation reasons from both wire shapes', () => {
    expect(isContinuableFinishReason('length')).toBe(true);
    expect(isContinuableFinishReason('max_tokens')).toBe(true);
  });

  it('accepts the client-only user-stopped marker', () => {
    expect(isContinuableFinishReason('stopped')).toBe(true);
  });

  it('accepts a provider-paused turn, which is suspended rather than finished', () => {
    expect(isContinuableFinishReason('pause_turn')).toBe(true);
  });

  it('accepts an answer the turn time limit cut after it had started', () => {
    expect(isContinuableFinishReason(TIME_LIMIT_FINISH_REASON)).toBe(true);
    expect(
      isMessageContinuable(
        assistantMessage({ metadata: { finishReason: TIME_LIMIT_FINISH_REASON } }),
      ),
    ).toBe(true);
    expect(hasStreamError({ metadata: { finishReason: TIME_LIMIT_FINISH_REASON } })).toBe(false);
    expect(
      isMessageContinuable(
        assistantMessage({ content: '', metadata: { finishReason: TIME_LIMIT_FINISH_REASON } }),
      ),
    ).toBe(false);
  });

  it('rejects normal completion and every other reason', () => {
    expect(isContinuableFinishReason('stop')).toBe(false);
    expect(isContinuableFinishReason('end_turn')).toBe(false);
    expect(isContinuableFinishReason('tool_calls')).toBe(false);
    expect(isContinuableFinishReason('content_filter')).toBe(false);
    expect(isContinuableFinishReason(undefined)).toBe(false);
    expect(isContinuableFinishReason(null)).toBe(false);
    expect(isContinuableFinishReason(42)).toBe(false);
  });
});

describe('isMessageContinuable', () => {
  it('offers Continue on a token-cap-truncated assistant turn', () => {
    expect(isMessageContinuable(assistantMessage({ metadata: { finishReason: 'length' } }))).toBe(
      true,
    );
    expect(
      isMessageContinuable(assistantMessage({ metadata: { finishReason: 'max_tokens' } })),
    ).toBe(true);
  });

  it('offers Continue on a user-stopped turn with partial content', () => {
    expect(isMessageContinuable(assistantMessage({ metadata: { finishReason: 'stopped' } }))).toBe(
      true,
    );
  });

  it('does NOT offer Continue on a normally-completed turn', () => {
    // The shared fixture's content is "partial answer that got cut off", which
    // is exactly what a truncation check should flag - so a turn that is
    // genuinely finished needs a finished answer to stand on.
    const finished = { content: 'That covers everything you asked about.' };
    expect(
      isMessageContinuable(assistantMessage({ ...finished, metadata: { finishReason: 'stop' } })),
    ).toBe(false);
    expect(isMessageContinuable(assistantMessage({ ...finished, metadata: {} }))).toBe(false);
    expect(isMessageContinuable(assistantMessage({ ...finished, metadata: undefined }))).toBe(
      false,
    );
  });

  it('trusts a finished turn over the truncation heuristic', () => {
    expect(
      isMessageContinuable(
        assistantMessage({ content: '17 \u00d7 23 = 391', metadata: { finishReason: 'stop' } }),
      ),
    ).toBe(false);
    expect(isMessageContinuable(assistantMessage({ metadata: { finishReason: 'stop' } }))).toBe(
      false,
    );
  });

  it('falls back to the truncation heuristic only when no finish reason was recorded', () => {
    expect(isMessageContinuable(assistantMessage({ metadata: {} }))).toBe(true);
  });

  it('does NOT offer Continue when the partial content is empty', () => {
    expect(
      isMessageContinuable(
        assistantMessage({ content: '', metadata: { finishReason: 'stopped' } }),
      ),
    ).toBe(false);
    expect(
      isMessageContinuable(
        assistantMessage({ content: '   \n ', metadata: { finishReason: 'length' } }),
      ),
    ).toBe(false);
  });

  it('does NOT offer Continue while streaming, on errored turns, or on non-assistant roles', () => {
    expect(
      isMessageContinuable(
        assistantMessage({ isStreaming: true, metadata: { finishReason: 'length' } }),
      ),
    ).toBe(false);
    expect(
      isMessageContinuable(
        assistantMessage({ error: 'boom', metadata: { finishReason: 'stopped' } }),
      ),
    ).toBe(false);
    expect(
      isMessageContinuable(
        assistantMessage({ role: 'user', metadata: { finishReason: 'length' } }),
      ),
    ).toBe(false);
    expect(isMessageContinuable(undefined)).toBe(false);
    expect(isMessageContinuable(null)).toBe(false);
  });
});

describe('hasStreamError', () => {
  it('is true when metadata.streamError carries a non-empty message (object shape)', () => {
    expect(
      hasStreamError({
        metadata: { streamError: { message: 'Anthropic API overloaded', retryable: true } },
      }),
    ).toBe(true);
  });

  it('is true for a bare string streamError too (defensive, not the primary shape)', () => {
    expect(hasStreamError({ metadata: { streamError: 'Anthropic API overloaded' } })).toBe(true);
  });

  it('is false when streamError is absent, empty, or the wrong type', () => {
    expect(hasStreamError({ metadata: {} })).toBe(false);
    expect(hasStreamError({ metadata: { streamError: '' } })).toBe(false);
    expect(hasStreamError({ metadata: { streamError: { message: '' } } })).toBe(false);
    expect(hasStreamError({ metadata: { streamError: undefined } })).toBe(false);
    expect(hasStreamError({ metadata: { streamError: 42 } })).toBe(false);
    expect(hasStreamError({ metadata: undefined })).toBe(false);
    expect(hasStreamError({})).toBe(false);
    expect(hasStreamError(undefined)).toBe(false);
    expect(hasStreamError(null)).toBe(false);
  });

  it("is true retroactively when metadata.finishReason==='error', even with no marker at all", () => {
    expect(hasStreamError({ metadata: { finishReason: 'error' } })).toBe(true);
  });

  it('does NOT treat any other finishReason as a stream error', () => {
    expect(hasStreamError({ metadata: { finishReason: 'stop' } })).toBe(false);
    expect(hasStreamError({ metadata: { finishReason: 'length' } })).toBe(false);
    expect(hasStreamError({ metadata: { finishReason: 'stopped' } })).toBe(false);
  });

  it('does not require an assistant role or non-streaming state on its own (callers gate that)', () => {
    const userMessage: Record<string, unknown> = assistantMessage({
      role: 'user',
      metadata: { streamError: { message: 'boom' } },
    });
    expect(hasStreamError(userMessage)).toBe(true);
  });
});

describe('getStreamErrorMessage', () => {
  it('reads .message off the object-shaped marker', () => {
    expect(getStreamErrorMessage({ metadata: { streamError: { message: 'rate limited' } } })).toBe(
      'rate limited',
    );
  });

  it('reads a bare string marker too', () => {
    expect(getStreamErrorMessage({ metadata: { streamError: 'rate limited' } })).toBe(
      'rate limited',
    );
  });

  it('returns undefined for the retroactive finishReason-only case (no classified message survived)', () => {
    expect(getStreamErrorMessage({ metadata: { finishReason: 'error' } })).toBeUndefined();
  });

  it('returns undefined when there is no error signal at all', () => {
    expect(getStreamErrorMessage({ metadata: {} })).toBeUndefined();
    expect(getStreamErrorMessage(undefined)).toBeUndefined();
    expect(getStreamErrorMessage(null)).toBeUndefined();
  });
});

describe('getStreamErrorNotice', () => {
  const failed = (streamError: unknown) => ({ metadata: { streamError } });

  it('adds the reference the runtime sent, in the form the web uses', () => {
    expect(
      getStreamErrorNotice(failed({ message: 'The model is busy.', requestId: 'req_7f3a' })),
    ).toBe('The model is busy. Reference: req_7f3a');
  });

  it('shows the sentence alone when no reference was sent', () => {
    expect(getStreamErrorNotice(failed({ message: 'The model is busy.' }))).toBe(
      'The model is busy.',
    );
    expect(getStreamErrorNotice(failed('The model is busy.'))).toBe('The model is busy.');
  });

  it('never invents a notice for a turn that reported no sentence', () => {
    expect(getStreamErrorNotice({ metadata: { finishReason: 'error' } })).toBeUndefined();
    expect(getStreamErrorNotice(failed({ requestId: 'req_7f3a' }))).toBeUndefined();
  });

  it('does not show something that is not an id as a reference', () => {
    for (const requestId of ['', 'ab', 'has spaces in it', '<b>x</b>', 42, null]) {
      expect(getStreamErrorReference(failed({ message: 'x', requestId }))).toBeUndefined();
    }
  });
});

describe('CONTINUE_GENERATION_INSTRUCTION', () => {
  it('asks for a seamless in-place continuation, not a restart', () => {
    expect(CONTINUE_GENERATION_INSTRUCTION).toMatch(/continue/i);
    expect(CONTINUE_GENERATION_INSTRUCTION).toMatch(/do not repeat/i);
    expect(CONTINUE_GENERATION_INSTRUCTION).toMatch(/rather than commenting on it/i);
  });
});

describe('looksTruncated', () => {
  it('treats a short clause after a finished sentence as complete', () => {
    expect(looksTruncated('The capital of France is Paris. BANANA')).toBe(false);
  });

  it('still reads a long unfinished clause after a finished sentence as cut off', () => {
    expect(looksTruncated('The capital of France is Paris. And then the model was cut')).toBe(true);
  });
});

describe('isLengthFinishReason', () => {
  it('names both provider spellings of the output limit', () => {
    expect(isLengthFinishReason('length')).toBe(true);
    expect(isLengthFinishReason('max_tokens')).toBe(true);
  });

  it('is false for every other ending', () => {
    for (const reason of ['stop', 'stopped', 'pause_turn', TIME_LIMIT_FINISH_REASON, '', null]) {
      expect(isLengthFinishReason(reason)).toBe(false);
    }
  });
});

describe('isLengthLimitedMessage', () => {
  const cut = {
    role: 'assistant',
    content: 'The brief continues with **Notification',
    metadata: { finishReason: 'length' },
  };

  it('is true for a finished answer cut at the output limit', () => {
    expect(isLengthLimitedMessage(cut)).toBe(true);
  });

  it('is false while the answer is still streaming or after it failed', () => {
    expect(isLengthLimitedMessage({ ...cut, isStreaming: true })).toBe(false);
    expect(isLengthLimitedMessage({ ...cut, error: 'failed' })).toBe(false);
  });

  it('is false for a cut answer that is continuable for another reason', () => {
    expect(isLengthLimitedMessage({ ...cut, metadata: { finishReason: 'pause_turn' } })).toBe(
      false,
    );
    expect(isLengthLimitedMessage({ ...cut, metadata: {} })).toBe(false);
  });

  it('is false once Continue has finished the answer', () => {
    expect(isLengthLimitedMessage({ ...cut, metadata: { finishReason: 'stop' } })).toBe(false);
  });
});
