import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  AD_BLOCKING_FACTS,
  AD_BLOCKING_WHEN_TRUE_FACTS,
  adTurnFactsEligible,
  evaluateAdEligibility,
  readAdTurnTexts,
  type AdTurnFactsRow,
} from '../eligibility';
import {
  ANSWER_ID,
  CONVERSATION_ID,
  QUESTION_ID,
  USER_ID,
  allowedFacts,
  fakeDb,
  pathRows,
} from './fakes';

const INPUT = {
  userId: USER_ID,
  conversationId: CONVERSATION_ID,
  messageId: ANSWER_ID,
  freshnessMs: 120_000,
};

const routes = (path: unknown[], conversation: unknown[] = [{ active_leaf_message_id: null }]) =>
  [
    [/from public\.web_conversations/, conversation],
    [/with recursive chain/, path],
  ] as const;

describe('adTurnFactsEligible', () => {
  it('passes a turn whose every blocking fact was recorded false', () => {
    expect(adTurnFactsEligible(allowedFacts() as AdTurnFactsRow)).toBe(true);
  });

  it.each(AD_BLOCKING_FACTS)('refuses a turn where %s is true', (fact) => {
    expect(adTurnFactsEligible(allowedFacts({ [fact]: true }) as AdTurnFactsRow)).toBe(false);
  });

  it.each(AD_BLOCKING_FACTS)('refuses a turn where %s was never recorded', (fact) => {
    expect(adTurnFactsEligible(allowedFacts({ [fact]: null }) as AdTurnFactsRow)).toBe(false);
  });

  it.each([null, false])(
    'passes a turn whose sensitive context was recorded %s, which every other fact already covers',
    (value) => {
      expect(
        adTurnFactsEligible(allowedFacts({ sensitive_context: value }) as AdTurnFactsRow),
      ).toBe(true);
    },
  );

  it.each(AD_BLOCKING_WHEN_TRUE_FACTS)('refuses a turn where %s is true', (fact) => {
    expect(adTurnFactsEligible(allowedFacts({ [fact]: true }) as AdTurnFactsRow)).toBe(false);
  });

  it('does not treat the provider limits as eligibility', () => {
    expect(
      adTurnFactsEligible(
        allowedFacts({ zero_data_retention_only: true, no_training_only: null }) as AdTurnFactsRow,
      ),
    ).toBe(true);
  });

  it.each([
    ['a surface the code does not allow', { surface: 'chrome' }],
    ['no surface', { surface: null }],
    ['a plan above the ceiling', { plan_tier: 'pro' }],
    ['no plan', { plan_tier: null }],
    ['no task type', { task_type: null }],
  ])('refuses %s', (_label, change) => {
    expect(adTurnFactsEligible(allowedFacts(change) as AdTurnFactsRow)).toBe(false);
  });

  it('admits the Basic tier, which the code ceiling allows', () => {
    expect(adTurnFactsEligible(allowedFacts({ plan_tier: 'basic' }) as AdTurnFactsRow)).toBe(true);
  });
});

describe('evaluateAdEligibility', () => {
  it('names the user message the answer replied to and the provider limits', async () => {
    const db = fakeDb(routes(pathRows({ answer: { zero_data_retention_only: true } })));

    expect(await evaluateAdEligibility(db, INPUT)).toEqual({
      eligible: true,
      turn: {
        userMessageId: QUESTION_ID,
        taskType: 'general',
        providerLimits: { zeroDataRetentionOnly: true, noTrainingOnly: false },
      },
    });
  });

  it('reads an unrecorded provider limit as the strictest', async () => {
    const db = fakeDb(
      routes(pathRows({ answer: { zero_data_retention_only: null, no_training_only: null } })),
    );

    const result = await evaluateAdEligibility(db, INPUT);

    expect(result).toMatchObject({
      eligible: true,
      turn: { providerLimits: { zeroDataRetentionOnly: true, noTrainingOnly: true } },
    });
  });

  it('refuses a conversation the person does not own, or that is temporary or a continuation', async () => {
    const db = fakeDb(routes(pathRows(), []));

    expect(await evaluateAdEligibility(db, INPUT)).toEqual({
      eligible: false,
      reason: 'conversation',
    });
  });

  it('puts the owner, the temporary flag, the workspace and the continuation in the conversation query', async () => {
    const db = fakeDb(routes(pathRows()));

    await evaluateAdEligibility(db, INPUT);

    const sql = db.calls[0]?.sql.replace(/\s+/g, ' ') ?? '';
    expect(sql).toContain('user_id = $2');
    expect(sql).toContain('is_temporary = false');
    expect(sql).toContain('organization_id is null');
    expect(sql).toContain('continued_from_conversation_id is null');
    expect(sql).toContain('deleted_at is null');
  });

  it('follows the active leaf when the conversation has branched', async () => {
    const leaf = '99999999-9999-4999-8999-999999999999';
    const db = fakeDb(routes(pathRows(), [{ active_leaf_message_id: leaf }]));

    await evaluateAdEligibility(db, INPUT);

    expect(db.calls[1]?.params[1]).toBe(leaf);
  });

  it('refuses when the asked-about answer is not the newest message', async () => {
    const [answer, question] = pathRows();
    const db = fakeDb(routes([question, answer]));

    expect(await evaluateAdEligibility(db, INPUT)).toEqual({
      eligible: false,
      reason: 'not_newest',
    });
  });

  it('refuses when the newest message is a different answer', async () => {
    const newer = { ...pathRows()[0], id: '99999999-9999-4999-8999-999999999999' };
    const db = fakeDb(routes([newer, ...pathRows()]));

    expect(await evaluateAdEligibility(db, INPUT)).toEqual({
      eligible: false,
      reason: 'not_newest',
    });
  });

  it('refuses a user message as the target', async () => {
    const db = fakeDb(routes(pathRows()));

    expect(await evaluateAdEligibility(db, { ...INPUT, messageId: QUESTION_ID })).toEqual({
      eligible: false,
      reason: 'not_newest',
    });
  });

  it('refuses a stale answer', async () => {
    const db = fakeDb(routes(pathRows({ ageMs: 120_001 })));

    expect(await evaluateAdEligibility(db, INPUT)).toEqual({ eligible: false, reason: 'stale' });
  });

  it('refuses when an earlier answer has no facts row, as every unrecorded origin does', async () => {
    const earlier = { id: 'e', role: 'assistant', age_ms: 5e6, fact_message_id: null };
    const db = fakeDb(routes([...pathRows(), earlier]));

    expect(await evaluateAdEligibility(db, INPUT)).toEqual({
      eligible: false,
      reason: 'facts_missing',
    });
  });

  it('refuses when an earlier answer used a tool', async () => {
    const earlier = {
      id: 'e',
      role: 'assistant',
      age_ms: 5e6,
      fact_message_id: 'e',
      ...allowedFacts({ tool_used: true }),
    };
    const db = fakeDb(routes([...pathRows(), earlier]));

    expect(await evaluateAdEligibility(db, INPUT)).toEqual({
      eligible: false,
      reason: 'facts_block',
    });
  });

  it('ignores user messages when it looks for facts', async () => {
    const db = fakeDb(routes(pathRows()));

    expect((await evaluateAdEligibility(db, INPUT)).eligible).toBe(true);
  });

  it('refuses a path longer than the bound', async () => {
    const long = Array.from({ length: 1001 }, (_, index) => ({
      ...pathRows()[1],
      id: `m${index}`,
    }));
    const db = fakeDb(routes(long));

    expect(await evaluateAdEligibility(db, INPUT)).toEqual({
      eligible: false,
      reason: 'path_too_long',
    });
  });
});

describe('readAdTurnTexts', () => {
  it('reads the two texts cut to the budget, under the person handle', async () => {
    const db = fakeDb([
      [
        /left\(content/,
        [
          { id: ANSWER_ID, text: 'answer' },
          { id: QUESTION_ID, text: 'question' },
        ],
      ],
    ]);

    const texts = await readAdTurnTexts(db, {
      conversationId: CONVERSATION_ID,
      messageId: ANSWER_ID,
      userMessageId: QUESTION_ID,
      maxChars: 3_000,
    });

    expect(texts).toEqual({ userText: 'question', answerText: 'answer' });
    expect(db.calls[0]?.params).toEqual([CONVERSATION_ID, [ANSWER_ID, QUESTION_ID], 3_000]);
  });

  it('reads nothing without a user message, and nothing when either text is missing', async () => {
    const db = fakeDb([[/left\(content/, [{ id: ANSWER_ID, text: 'answer' }]]]);

    expect(
      await readAdTurnTexts(db, {
        conversationId: CONVERSATION_ID,
        messageId: ANSWER_ID,
        userMessageId: null,
        maxChars: 10,
      }),
    ).toBeNull();
    expect(db.calls).toHaveLength(0);
    expect(
      await readAdTurnTexts(db, {
        conversationId: CONVERSATION_ID,
        messageId: ANSWER_ID,
        userMessageId: QUESTION_ID,
        maxChars: 10,
      }),
    ).toBeNull();
  });
});
