import { describe, expect, it } from 'vitest';

import {
  conversationSwitched,
  latestTurnMinHeight,
  nextTranscriptScroll,
  questionJustAsked,
  userScrollKeepsPin,
} from './transcriptPin';

describe('nextTranscriptScroll', () => {
  it('puts a question the person just sent at the top, even after they had scrolled up', () => {
    expect(
      nextTranscriptScroll({ freshUserTurn: true, questionPinned: false, userScrolledUp: true }),
    ).toBe('pin-question');
  });

  it('keeps the question at the top while the answer streams below it', () => {
    expect(
      nextTranscriptScroll({ freshUserTurn: false, questionPinned: true, userScrolledUp: false }),
    ).toBe('pin-question');
  });

  it('leaves the view where the person scrolled it', () => {
    expect(
      nextTranscriptScroll({ freshUserTurn: false, questionPinned: true, userScrolledUp: true }),
    ).toBe('stay');
    expect(
      nextTranscriptScroll({ freshUserTurn: false, questionPinned: false, userScrolledUp: true }),
    ).toBe('stay');
  });

  it('follows the bottom once nothing is pinned', () => {
    expect(
      nextTranscriptScroll({ freshUserTurn: false, questionPinned: false, userScrolledUp: false }),
    ).toBe('follow-bottom');
  });
});

describe('latestTurnMinHeight', () => {
  it('fills the rest of the view below the question and above the footer', () => {
    expect(
      latestTurnMinHeight({
        viewportHeight: 800,
        questionRowHeight: 120,
        footerRowHeight: 100,
        questionIsLastRow: false,
      }),
    ).toBe(580);
  });

  it('gives the question row itself the room before the answer row exists', () => {
    expect(
      latestTurnMinHeight({
        viewportHeight: 800,
        questionRowHeight: 120,
        footerRowHeight: 100,
        questionIsLastRow: true,
      }),
    ).toBe(700);
  });

  it('never goes negative for a tall question', () => {
    expect(
      latestTurnMinHeight({
        viewportHeight: 400,
        questionRowHeight: 600,
        footerRowHeight: 100,
        questionIsLastRow: false,
      }),
    ).toBe(0);
  });
});

describe('questionJustAsked', () => {
  const base = {
    previousConversationId: 'chat-1',
    conversationId: 'chat-1',
    previousQuestionId: 'u1',
    questionId: 'u2',
    previousMessageCount: 2,
    messageCount: 3,
    awaitingAnswer: true,
    answerInFlight: true,
  };

  it('is a new question in the same chat', () => {
    expect(questionJustAsked(base)).toBe(true);
  });

  it('is the first question of a new chat that only now got its id', () => {
    expect(
      questionJustAsked({
        ...base,
        previousConversationId: null,
        previousQuestionId: null,
        previousMessageCount: 0,
        questionId: 'u1',
      }),
    ).toBe(true);
  });

  it('is the first question of a new chat whose list mounts already holding it', () => {
    const mountedWithFirstTurn = {
      ...base,
      previousConversationId: null,
      previousQuestionId: null,
      previousMessageCount: -1,
      questionId: 'u1',
    };
    expect(questionJustAsked({ ...mountedWithFirstTurn, messageCount: 1 })).toBe(true);
    expect(questionJustAsked({ ...mountedWithFirstTurn, messageCount: 2 })).toBe(true);
  });

  it('is not a chat that was opened, or one the person switched to', () => {
    expect(
      questionJustAsked({
        ...base,
        previousQuestionId: null,
        previousMessageCount: -1,
        messageCount: 6,
        questionId: 'u1',
      }),
    ).toBe(false);
    expect(
      questionJustAsked({
        ...base,
        previousQuestionId: null,
        previousMessageCount: -1,
        messageCount: 2,
        questionId: 'u1',
        awaitingAnswer: false,
        answerInFlight: false,
      }),
    ).toBe(false);
    expect(
      questionJustAsked({
        ...base,
        previousQuestionId: null,
        previousMessageCount: -1,
        messageCount: 1,
        questionId: 'u1',
        answerInFlight: false,
      }),
    ).toBe(false);
    expect(
      questionJustAsked({
        ...base,
        previousQuestionId: null,
        previousMessageCount: 0,
        questionId: 'u1',
        awaitingAnswer: false,
      }),
    ).toBe(false);
    expect(questionJustAsked({ ...base, conversationId: 'chat-2' })).toBe(false);
  });

  it('is not the same question rendered again', () => {
    expect(questionJustAsked({ ...base, questionId: 'u1' })).toBe(false);
  });
});

describe('conversationSwitched', () => {
  const renamed = {
    previousConversationId: 'local-7f3a',
    conversationId: '4a80c98b-server',
    previousQuestionId: 'u1',
    questionId: 'u1',
  };

  it('is not a switch when the first turn of a new chat takes its server id', () => {
    expect(conversationSwitched(renamed)).toBe(false);
  });

  it('is a switch when another chat with another question is opened', () => {
    expect(conversationSwitched({ ...renamed, questionId: 'u9' })).toBe(true);
    expect(conversationSwitched({ ...renamed, questionId: null, previousQuestionId: null })).toBe(
      true,
    );
  });

  it('is not a switch on the first render or when the id is unchanged', () => {
    expect(conversationSwitched({ ...renamed, previousConversationId: null })).toBe(false);
    expect(
      conversationSwitched({ ...renamed, conversationId: 'local-7f3a', questionId: 'u9' }),
    ).toBe(false);
  });
});

describe('userScrollKeepsPin', () => {
  const pinned = { pinnedScrollTop: 400, thresholdPx: 120 };

  it('keeps the question at the top after a small nudge with nothing more below', () => {
    expect(userScrollKeepsPin({ ...pinned, scrollTop: 430, atBottom: true })).toBe(true);
  });

  it('lets go when the person scrolls up, however little', () => {
    expect(userScrollKeepsPin({ ...pinned, scrollTop: 390, atBottom: true })).toBe(false);
  });

  it('lets go when the person scrolls down into the answer or away from the end', () => {
    expect(userScrollKeepsPin({ ...pinned, scrollTop: 900, atBottom: true })).toBe(false);
    expect(userScrollKeepsPin({ ...pinned, scrollTop: 450, atBottom: false })).toBe(false);
  });
});
