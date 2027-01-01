import { describe, expect, it } from 'vitest';
import {
  INCOMPLETE_TURN_DEFAULT_MESSAGE,
  incompleteTurnNoticeMessage,
  interruptedTurnFailure,
} from './turn-error-notice';
import type { ChatMessage } from '@agiworkforce/unified-chat';

function assistantMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 'assistant-1',
    role: 'assistant',
    content:
      'Error: something failed.\n\nTry again, or start a new chat if this response is stuck.',
    error: 'failed',
    ...overrides,
  };
}

describe('incompleteTurnNoticeMessage', () => {
  it('names the cause for a rate-limited turn', () => {
    const message = assistantMessage({ metadata: { errorCode: 'provider_rate_limited' } });
    expect(incompleteTurnNoticeMessage(message)).toMatch(/This model is busy\. Try again in/i);
  });

  it('treats a spent quota window as the same rate-limit cause', () => {
    const message = assistantMessage({ metadata: { errorCode: 'provider_quota_exhausted' } });
    expect(incompleteTurnNoticeMessage(message)).toMatch(/This model is busy\. Try again in/i);
  });

  it('names a provider outage distinctly from a rate limit', () => {
    const message = assistantMessage({ metadata: { errorCode: 'provider_unreachable' } });
    const text = incompleteTurnNoticeMessage(message);
    expect(text).toMatch(
      /This model can['’]t be reached right now\. Try again or switch models\./i,
    );
    expect(text).not.toMatch(/This model is busy\. Try again in/i);
  });

  it('names a deadline or timeout distinctly', () => {
    const message = assistantMessage({ metadata: { errorCode: 'provider_timeout' } });
    expect(incompleteTurnNoticeMessage(message)).toMatch(
      /This model took too long to answer\. Try again or pick a faster one\./i,
    );
  });

  it('names a turn that ran out of time distinctly from a provider timeout', () => {
    const message = assistantMessage({ metadata: { errorCode: 'agent_time_budget_reached' } });
    const text = incompleteTurnNoticeMessage(message);
    expect(text).toMatch(/This answer took too long and stopped\. Try again\./i);
    expect(text).toMatch(/This answer took too long and stopped\. Try again\./i);
    expect(text).not.toBe(INCOMPLETE_TURN_DEFAULT_MESSAGE);
    expect(text).not.toMatch(
      /This model took too long to answer\. Try again or pick a faster one\./i,
    );
  });

  it('names a capability or model restriction distinctly', () => {
    const message = assistantMessage({ metadata: { errorCode: 'provider_rejected_request' } });
    expect(incompleteTurnNoticeMessage(message)).toMatch(
      /This model couldn['’]t answer\. Try again or pick another\./i,
    );
  });

  it('blames no model for a trailing user message with no reply', () => {
    const message: ChatMessage = { id: 'user-1', role: 'user', content: 'hello' };
    const text = incompleteTurnNoticeMessage(message);
    expect(text).toMatch(/this message was not answered/i);
    expect(text).not.toMatch(/model|rephrase/i);
  });

  it('treats an empty truncated assistant row as an empty response', () => {
    const message = assistantMessage({
      content: '',
      metadata: { truncated: true },
    });
    expect(incompleteTurnNoticeMessage(message)).toMatch(/no response/i);
  });

  it('says that an answer with a part of it on the page was cut off', () => {
    const message = assistantMessage({ content: 'line 1\nline 2', metadata: { truncated: true } });
    expect(incompleteTurnNoticeMessage(message)).toBe('This answer was cut off.');
  });

  it('keeps the generic copy for an unclassified cause', () => {
    const message = assistantMessage({ metadata: {} });
    expect(incompleteTurnNoticeMessage(message)).toBe(INCOMPLETE_TURN_DEFAULT_MESSAGE);
  });

  it('keeps the generic copy for an unrecognized error code', () => {
    const message = assistantMessage({ metadata: { errorCode: 'something_new' } });
    expect(incompleteTurnNoticeMessage(message)).toBe(INCOMPLETE_TURN_DEFAULT_MESSAGE);
  });

  it('keeps the generic copy for a missing message', () => {
    expect(incompleteTurnNoticeMessage(undefined)).toBe(INCOMPLETE_TURN_DEFAULT_MESSAGE);
    expect(incompleteTurnNoticeMessage(null)).toBe(INCOMPLETE_TURN_DEFAULT_MESSAGE);
  });
});

describe('failures a reader has to tell apart to act on', () => {
  it.each([
    [
      'context_length_exceeded',
      /This chat is too long for this model\. Start a new chat, remove attachments or pick a model with more context\./i,
    ],
    [
      'max_output_tokens_exceeded',
      /The answer reached this model['’]s length limit\. Ask for a shorter answer or split the request\./i,
    ],
    [
      'unsupported_attachment',
      /This model couldn['’]t read an attachment\. Remove it or pick another model\./i,
    ],
    [
      'attachment_too_large',
      /This model couldn['’]t read an attachment\. Remove it or pick another model\./i,
    ],
    ['content_filter', /safety system/i],
    ['content_blocked', /safety system/i],
    ['tool_call_invalid', /tool call/i],
    ['model_not_available', /This model isn['’]t in your plan\. Choose another\./i],
    ['organization_policy', /Your workspace admin turned this off\. Ask them if you need it\./i],
    ['session_expired', /session ended/i],
    [
      'rolling_five_hour_limit_reached',
      /You['’]ve reached a usage limit\. Open Usage to see when it resets\./i,
    ],
  ])('%s reads as itself, not as the generic notice', (errorCode, expected) => {
    const text = incompleteTurnNoticeMessage(assistantMessage({ metadata: { errorCode } }));

    expect(text).toMatch(expected);
    expect(text).not.toBe(INCOMPLETE_TURN_DEFAULT_MESSAGE);
  });

  it('tells a reader an over-long message to shorten it, not to start a new chat (PC-F08)', () => {
    const text = incompleteTurnNoticeMessage(
      assistantMessage({ metadata: { errorCode: 'message_too_long' } }),
    );

    expect(text).toMatch(
      /This message is too long for this model\. Shorten it, split it or pick a model with more context\./i,
    );
    expect(text).not.toMatch(/new chat|conversation/i);
  });

  it('never gives two different failures the same sentence', () => {
    const codes = [
      'context_length_exceeded',
      'message_too_long',
      'max_output_tokens_exceeded',
      'unsupported_attachment',
      'content_filter',
      'model_not_available',
      'organization_policy',
      'session_expired',
      'rolling_five_hour_limit_reached',
      'provider_timeout',
      'provider_rate_limited',
    ];
    const texts = codes.map((errorCode) =>
      incompleteTurnNoticeMessage(assistantMessage({ metadata: { errorCode } })),
    );

    expect(new Set(texts).size).toBe(codes.length);
  });

  it('never tells a reader a provider outage is a problem with their account', () => {
    const text = incompleteTurnNoticeMessage(
      assistantMessage({ metadata: { errorCode: 'provider_billing_exhausted' } }),
    );

    expect(text).not.toMatch(/your account|your plan is|you have reached/i);
  });
});

describe('the wait and the reference a reader can act on', () => {
  it('states the wait the provider asked for instead of a vague moment', () => {
    const text = incompleteTurnNoticeMessage(
      assistantMessage({
        metadata: {
          errorCode: 'provider_rate_limited',
          streamError: { message: 'x', retryAfterSeconds: 120 },
        },
      }),
    );

    expect(text).toContain('2 minutes');
  });

  it('states no wait when nothing upstream named one', () => {
    const text = incompleteTurnNoticeMessage(
      assistantMessage({ metadata: { errorCode: 'provider_rate_limited' } }),
    );

    expect(text).not.toMatch(/\d/);
  });

  it('refuses a wait too long for any honest sentence', () => {
    const text = incompleteTurnNoticeMessage(
      assistantMessage({
        metadata: {
          errorCode: 'provider_rate_limited',
          streamError: { message: 'x', retryAfterSeconds: 400000 },
        },
      }),
    );

    expect(text).not.toMatch(/\d/);
  });

  it('gives no reference for a model that ended without an answer', () => {
    const text = incompleteTurnNoticeMessage(
      assistantMessage({
        metadata: {
          streamError: { message: 'x', requestId: 'req_9f2c41', code: 'empty_response' },
        },
      }),
    );
    expect(text).not.toContain('Reference:');
  });

  it('carries the id the server logged so a reader can quote it', () => {
    const text = incompleteTurnNoticeMessage(
      assistantMessage({
        metadata: {
          errorCode: 'provider_error',
          streamError: { message: 'x', requestId: 'req_9f2c41' },
        },
      }),
    );

    expect(text).toContain('Reference: req_9f2c41');
  });

  it('shows no reference when the failure carried none', () => {
    const text = incompleteTurnNoticeMessage(
      assistantMessage({ metadata: { errorCode: 'provider_error' } }),
    );

    expect(text).not.toContain('Reference:');
  });
});

describe('a turn the server saved as cut short after the connection dropped', () => {
  it('says what arrived is kept when part of the answer arrived', () => {
    expect(interruptedTurnFailure('The first half. ')).toEqual({
      message: 'The response was interrupted; what arrived is kept.',
      code: 'stream_interrupted',
      retryable: true,
    });
  });

  it('never claims something was kept when nothing arrived', () => {
    const failure = interruptedTurnFailure('\u200B');
    expect(failure.message).not.toContain('kept');
    expect(failure).toMatchObject({ code: 'stream_interrupted', retryable: true });
  });
});
