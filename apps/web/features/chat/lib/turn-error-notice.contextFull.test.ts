import { describe, expect, it } from 'vitest';
import { CONTEXT_WINDOW_FULL_CODE } from '@agiworkforce/types';
import {
  assistantErrorContent,
  isContextWindowFullTurn,
  resolveTurnErrorNotice,
  turnFailureRowReason,
  turnRowOwnsFailure,
  type TurnMessage,
} from './turn-error-notice';

const MESSAGE = 'This chat is full. Start a new chat to keep going.';

function fullTurn(content = assistantErrorContent(MESSAGE, CONTEXT_WINDOW_FULL_CODE)): TurnMessage {
  return {
    id: 'a1',
    role: 'assistant',
    content,
    error: true,
    metadata: { errorCode: CONTEXT_WINDOW_FULL_CODE },
  };
}

describe('a turn refused because the chat is full', () => {
  it('is recognised only on a settled assistant row', () => {
    expect(isContextWindowFullTurn(fullTurn())).toBe(true);
    expect(isContextWindowFullTurn({ ...fullTurn(), isStreaming: true })).toBe(false);
    expect(isContextWindowFullTurn({ ...fullTurn(), role: 'user' })).toBe(false);
    expect(
      isContextWindowFullTurn({ ...fullTurn(), metadata: { errorCode: 'message_too_long' } }),
    ).toBe(false);
  });

  it('stores the reason without the advice to try again', () => {
    expect(assistantErrorContent(MESSAGE, CONTEXT_WINDOW_FULL_CODE)).toBe(`Error: ${MESSAGE}`);
  });

  it('keeps its reason on its own row and nothing above the composer but the card', () => {
    const turn = fullTurn();
    expect(turnRowOwnsFailure(turn)).toBe(true);
    expect(turnFailureRowReason(turn)).toBe(MESSAGE);
    expect(
      resolveTurnErrorNotice({
        lastMessage: turn,
        isLoading: false,
        reportedTurnError: MESSAGE,
        pastGracePeriod: true,
      }),
    ).toBeNull();
  });

  it('states the cause from the code when the stored text has no reason', () => {
    expect(turnFailureRowReason(fullTurn(''))).toBe(MESSAGE);
  });
});
