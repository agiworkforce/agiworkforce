import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import {
  assistantErrorContent,
  resolveTurnErrorNotice,
  splitAssistantErrorContent,
  turnFailureRowReason,
  turnRowOwnsFailure,
} from './turn-error-notice';

const REASON = 'Managed usage billing is temporarily unavailable.';

function assistant(overrides: Partial<ChatMessage> & { metadata?: unknown }): ChatMessage {
  return {
    id: 'assistant-1',
    role: 'assistant',
    content: assistantErrorContent(REASON),
    createdAt: '2026-11-30T20:00:00.000Z',
    ...overrides,
  } as unknown as ChatMessage;
}

describe('splitAssistantErrorContent', () => {
  it('reads back the reason and what arrived before it', () => {
    expect(splitAssistantErrorContent(assistantErrorContent(REASON))).toEqual({
      answer: '',
      reason: REASON,
    });
    expect(
      splitAssistantErrorContent(`Partial answer.\n\n${assistantErrorContent(REASON)}`),
    ).toEqual({ answer: 'Partial answer.', reason: REASON });
  });

  it('reads the short form a message-length failure stores', () => {
    expect(
      splitAssistantErrorContent(assistantErrorContent('Too long.', 'message_too_long')),
    ).toEqual({ answer: '', reason: 'Too long.' });
  });

  it('leaves a reply that only mentions an error alone', () => {
    const reply = 'The log shows Error: ENOENT when the file is missing.';
    expect(splitAssistantErrorContent(reply)).toEqual({ answer: reply, reason: null });
  });
});

describe('the failure row on a turn that failed on a thrown error', () => {
  it('owns the failure, so the composer notice stays away', () => {
    const failed = assistant({ error: 'failed' });
    expect(turnRowOwnsFailure(failed)).toBe(true);
    expect(
      resolveTurnErrorNotice({
        lastMessage: failed,
        isLoading: false,
        reportedTurnError: REASON,
        pastGracePeriod: true,
      }),
    ).toBeNull();
  });

  it('keeps the reason after a reload, from the stored reply or the failed run', () => {
    const reloaded = assistant({ metadata: { errorCode: 'billing_unavailable' } });
    expect(turnRowOwnsFailure(reloaded)).toBe(true);
    expect(turnFailureRowReason(reloaded)).toBe(REASON);

    const fromRun = assistant({
      content: '',
      metadata: {
        errorCode: 'billing_unavailable',
        agentActivity: {
          status: 'failed',
          entries: [{ kind: 'error', id: 'error:1', message: REASON, emittedAtMs: 1 }],
        },
      },
    });
    expect(turnRowOwnsFailure(fromRun)).toBe(true);
    expect(turnFailureRowReason(fromRun)).toBe(REASON);
  });

  it('knows a failure with no code from the text it stored, after a reload', () => {
    const reloaded = assistant({ metadata: {} });
    expect(turnRowOwnsFailure(reloaded)).toBe(true);
    expect(turnFailureRowReason(reloaded)).toBe(REASON);
    expect(
      turnRowOwnsFailure(assistant({ content: 'Error: ENOENT means the file is missing.' })),
    ).toBe(false);
  });

  it('leaves the failures whose next move is not Retry to the composer notice', () => {
    expect(turnRowOwnsFailure(assistant({ error: 'failed', metadata: { paywall: {} } }))).toBe(
      false,
    );
    expect(
      turnRowOwnsFailure(
        assistant({ error: 'failed', metadata: { errorCode: 'provider_not_configured' } }),
      ),
    ).toBe(false);
    expect(
      turnRowOwnsFailure(
        assistant({
          error: 'failed',
          metadata: { toolType: 'image-generation', errorCode: 'image_generation_failed' },
        }),
      ),
    ).toBe(false);
    expect(turnRowOwnsFailure(assistant({ error: 'failed', isStreaming: true }))).toBe(false);
    expect(turnRowOwnsFailure(assistant({ content: 'A finished answer.' }))).toBe(false);
    expect(
      turnRowOwnsFailure(
        assistant({
          content: 'The page would not load, but the price is $1,999.',
          metadata: { agentActivity: { status: 'failed', entries: [] } },
        }),
      ),
    ).toBe(false);
  });
});
