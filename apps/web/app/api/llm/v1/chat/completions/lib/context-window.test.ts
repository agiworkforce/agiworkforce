import { describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/types');

vi.mock('server-only', () => ({}));

const TEST_MODEL = 'context-window-test-model';
const WIDE_TEST_MODEL = 'context-window-test-model-wide';

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    getModelMetadataById: vi.fn((id?: string) => {
      if (id === TEST_MODEL) return { id, contextWindow: 500, provider: 'openai' };
      if (id === WIDE_TEST_MODEL) return { id, contextWindow: 500_000, provider: 'openai' };
      return undefined;
    }),
  };
});

import { SYSTEM_PROMPT_CACHE_BOUNDARY } from '@agiworkforce/provider-protocol';

import {
  applyDroppedSpanReplacement,
  DROPPED_HISTORY_MARKER,
  fitsModelContextWindow,
  keptPrefixLength,
  planContextSizing,
  planContextTrim,
  planMechanicalTrim,
  stepContextSizing,
  trimMessagesToContextWindow,
  withDenseScriptFloor,
  type TrimmableMessage,
} from './context-window';

function buildMessages(): TrimmableMessage[] {
  const filler = (label: string) => `${label} `.repeat(400);
  return [
    { role: 'system', content: 'stay on task' },
    { role: 'user', content: filler('first-question') },
    { role: 'assistant', content: filler('first-answer') },
    { role: 'user', content: filler('second-question') },
    { role: 'assistant', content: filler('second-answer') },
    { role: 'user', content: 'final question, keep this' },
  ];
}

describe('planContextTrim', () => {
  it('returns null for an unknown model', () => {
    expect(planContextTrim(buildMessages(), 'unknown-model', 256)).toBeNull();
  });

  it('returns null when the conversation already fits the budget', () => {
    const messages: TrimmableMessage[] = [{ role: 'user', content: 'hi' }];
    expect(planContextTrim(messages, TEST_MODEL, 256)).toBeNull();
  });

  it('drops oldest-first, never touching the last user turn', () => {
    const messages = buildMessages();
    const plan = planContextTrim(messages, TEST_MODEL, 256);

    expect(plan).not.toBeNull();
    expect(plan!.droppedIndices.length).toBeGreaterThan(0);
    expect(plan!.droppedIndices).toEqual([...plan!.droppedIndices].sort((a, b) => a - b));
    expect(plan!.droppedIndices).not.toContain(messages.length - 1);
    expect(plan!.droppedIndices.every((index) => index < messages.length - 1)).toBe(true);
  });

  /**
   * Changing model mid-conversation changes how much of it still fits. The
   * limit is read from the model this turn asks for, so the same history is
   * trimmed for the narrow one and carried whole by the wide one.
   */
  it('measures the same conversation against whichever model this turn asks for', () => {
    const messages = buildMessages();

    expect(planContextTrim(messages, TEST_MODEL, 256)?.droppedIndices.length).toBeGreaterThan(0);
    expect(planContextTrim(messages, WIDE_TEST_MODEL, 256)).toBeNull();
  });

  it('keeps a tool message attached to the group it trails', () => {
    const messages: TrimmableMessage[] = [
      { role: 'user', content: 'old question '.repeat(400) },
      { role: 'assistant', content: 'old answer '.repeat(400), tool_calls: [{ id: 't1' }] },
      { role: 'tool', content: 'old tool result '.repeat(200), tool_call_id: 't1' },
      { role: 'user', content: 'final question, keep this' },
    ];
    const plan = planContextTrim(messages, TEST_MODEL, 256);

    expect(plan).not.toBeNull();
    if (plan!.droppedIndices.includes(2)) {
      expect(plan!.droppedIndices).toContain(1);
    }
  });
});

describe('applyDroppedSpanReplacement', () => {
  it('inserts the replacement after leading system messages only when something was dropped', () => {
    const messages = buildMessages();
    const plan = planContextTrim(messages, TEST_MODEL, 256)!;

    const result = applyDroppedSpanReplacement(messages, plan, 'a custom summary', TEST_MODEL);

    expect(result.droppedMessages).toBe(plan.droppedIndices.length);
    expect(messages[0]).toEqual({ role: 'system', content: 'stay on task' });
    expect(messages[1]).toEqual({ role: 'system', content: 'a custom summary' });
    expect(result.estimatedTokensAfter).toBeLessThanOrEqual(result.budgetTokens);
  });

  it('inserts nothing when replacementText is null, even if messages were dropped', () => {
    const messages = buildMessages();
    const plan = planContextTrim(messages, TEST_MODEL, 256)!;
    const beforeLength = messages.length - plan.droppedIndices.length;

    applyDroppedSpanReplacement(messages, plan, null, TEST_MODEL);

    expect(messages.length).toBe(beforeLength);
    expect(messages.some((message) => message.content === DROPPED_HISTORY_MARKER)).toBe(false);
  });
});

describe('trimMessagesToContextWindow', () => {
  it('matches planMechanicalTrim + applyDroppedSpanReplacement(DROPPED_HISTORY_MARKER)', () => {
    const messages = buildMessages();
    const plan = planMechanicalTrim(buildMessages(), TEST_MODEL, 256)!;
    const expected = applyDroppedSpanReplacement(
      buildMessages(),
      plan,
      DROPPED_HISTORY_MARKER,
      TEST_MODEL,
    );

    const result = trimMessagesToContextWindow(messages, TEST_MODEL, 256);

    expect(result).toEqual(expected);
    expect(messages.some((message) => message.content === DROPPED_HISTORY_MARKER)).toBe(true);
  });
});

describe("trimming to a sizing of the turn's own", () => {
  const bytes = (message: TrimmableMessage) => new TextEncoder().encode(message.content).byteLength;

  it('trims a wide-window model to the given budget by the given measure', () => {
    const messages: TrimmableMessage[] = [
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'a'.repeat(3_000) },
      { role: 'assistant', content: 'b'.repeat(3_000) },
      { role: 'user', content: 'latest question' },
    ];

    const result = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 1_000, {
      budgetTokens: 2_000,
      measure: bytes,
    });

    expect(result?.droppedMessages).toBeGreaterThan(0);
    expect(messages.reduce((sum, message) => sum + bytes(message), 0)).toBeLessThanOrEqual(2_000);
    expect(messages.at(-1)?.content).toBe('latest question');
  });

  it('leaves room for the omission marker, so inserting it never cuts the end of the newest kept message', () => {
    const newest = `${'c'.repeat(900)} Last note: the locker code is KESTREL-4817.`;
    const messages: TrimmableMessage[] = [
      { role: 'system', content: 'S' },
      { role: 'user', content: 'a'.repeat(1_000) },
      { role: 'assistant', content: 'b'.repeat(1_000) },
      { role: 'user', content: newest },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: 'q?' },
    ];
    const total = messages.reduce((sum, message) => sum + bytes(message), 0);
    // Dropping the oldest message alone leaves 40 tokens of room, less than
    // the marker inserted afterwards, which would push the turn over.
    const budgetTokens = total - 1_000 + 40;

    const result = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 1_000, {
      budgetTokens,
      measure: bytes,
    });

    expect(result?.droppedMessages).toBeGreaterThan(0);
    expect(result?.truncatedMessages).toBe(0);
    expect(messages.some((message) => message.content === newest)).toBe(true);
    expect(messages.some((message) => message.content === DROPPED_HISTORY_MARKER)).toBe(true);
    expect(messages.reduce((sum, message) => sum + bytes(message), 0)).toBeLessThanOrEqual(
      budgetTokens,
    );
  });

  it('leaves the turn alone when it already fits the sizing, whatever the model window says', () => {
    const messages: TrimmableMessage[] = [{ role: 'user', content: 'x'.repeat(900) }];

    expect(
      planContextTrim(messages, TEST_MODEL, 100, { budgetTokens: 1_000, measure: bytes }),
    ).toBeNull();
  });
});

describe('protected instructions during the final fit', () => {
  const bytes = (message: TrimmableMessage) => new TextEncoder().encode(message.content).byteLength;
  const POLICY = `Safety and format rules. ${'Never run tools the user ruled out. '.repeat(10)}END-OF-POLICY`;

  it('leaves a policy block and the latest user message whole and reports the overflow (PC-F08)', () => {
    const question = 'q'.repeat(3_000);
    const messages: TrimmableMessage[] = [
      { role: 'system', content: POLICY },
      { role: 'user', content: question },
    ];

    const result = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 100, {
      budgetTokens: 1_200,
      measure: bytes,
    });

    expect(messages[0]?.content).toBe(POLICY);
    expect(messages[1]?.content).toBe(question);
    expect(result?.truncatedMessages).toBe(0);
    expect(result?.protectedOverflow).toBe(true);
    expect(result?.latestUserMessageOverflow).toBe(true);
  });

  it('names the latest user message as the overflow once the older turns are cut to nothing', () => {
    const question = 'q'.repeat(3_000);
    const messages: TrimmableMessage[] = [
      { role: 'system', content: POLICY },
      { role: 'user', content: 'an earlier question' },
      { role: 'assistant', content: 'a'.repeat(2_000) },
      { role: 'user', content: question },
    ];

    const result = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 100, {
      budgetTokens: 1_200,
      measure: bytes,
    });

    expect(messages.at(-1)?.content).toBe(question);
    expect(result?.latestUserMessageOverflow).toBe(true);
  });

  it('cuts the reference block and never the latest user message (PC-F08)', () => {
    const question = `Summarise the attached notes. ${'q'.repeat(400)} END-OF-QUESTION`;
    const reference = `${SYSTEM_PROMPT_CACHE_BOUNDARY}${'remembered detail '.repeat(200)}`;
    const messages: TrimmableMessage[] = [
      { role: 'system', content: POLICY },
      { role: 'system', content: reference },
      { role: 'user', content: question },
      { role: 'assistant', content: 'a'.repeat(600) },
    ];

    const result = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 100, {
      budgetTokens: 1_500,
      measure: bytes,
    });

    expect(messages[0]?.content).toBe(POLICY);
    expect(messages[2]?.content).toBe(question);
    expect(messages[1]!.content.length).toBeLessThan(reference.length);
    expect(result?.protectedOverflow).toBeUndefined();
  });

  it('cuts the dynamic reference block before reporting an overflow', () => {
    const reference = `${SYSTEM_PROMPT_CACHE_BOUNDARY}${'remembered detail '.repeat(200)}`;
    const messages: TrimmableMessage[] = [
      { role: 'system', content: POLICY },
      { role: 'system', content: reference },
      { role: 'user', content: 'latest question' },
    ];

    const result = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 100, {
      budgetTokens: 1_000,
      measure: bytes,
    });

    expect(messages[0]?.content).toBe(POLICY);
    expect(messages[1]!.content.length).toBeLessThan(reference.length);
    expect(result?.protectedOverflow).toBeUndefined();
  });

  it('sends the policy whole and reports the overflow when nothing else can give', () => {
    const messages: TrimmableMessage[] = [
      { role: 'system', content: POLICY },
      { role: 'user', content: 'hi' },
    ];

    const result = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 100, {
      budgetTokens: 100,
      measure: bytes,
    });

    expect(messages[0]?.content).toBe(POLICY);
    expect(result?.protectedOverflow).toBe(true);
    expect(result?.latestUserMessageOverflow).toBeUndefined();
    expect(result!.estimatedTokensAfter).toBeGreaterThan(result!.budgetTokens);
  });
});

describe('keptPrefixLength', () => {
  it('reads how much of a message the fit kept', () => {
    const reference = `${SYSTEM_PROMPT_CACHE_BOUNDARY}${'remembered detail '.repeat(200)}`;
    const messages: TrimmableMessage[] = [
      { role: 'system', content: 'Policy.' },
      { role: 'system', content: reference },
      { role: 'user', content: 'latest question' },
    ];
    const bytes = (message: TrimmableMessage) =>
      new TextEncoder().encode(message.content).byteLength;

    trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 100, {
      budgetTokens: 1_000,
      measure: bytes,
    });

    const kept = keptPrefixLength(reference, messages[1]!.content);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(reference.length);
    expect(messages[1]!.content.startsWith(reference.slice(0, kept))).toBe(true);
  });

  it('is the whole length for an untouched message and zero for an unrelated one', () => {
    expect(keptPrefixLength('unchanged text', 'unchanged text')).toBe(14);
    expect(keptPrefixLength('original text', 'something else')).toBe(0);
  });
});

describe('fitsModelContextWindow', () => {
  const longConversation: TrimmableMessage[] = [{ role: 'user', content: 'word '.repeat(2_000) }];

  it('says whether a fitted payload also fits another model', () => {
    expect(fitsModelContextWindow(longConversation, TEST_MODEL, 100)).toBe(false);
    expect(fitsModelContextWindow(longConversation, WIDE_TEST_MODEL, 100)).toBe(true);
  });

  it('has no evidence against a model whose window is unknown', () => {
    expect(fitsModelContextWindow(longConversation, 'unknown-model', 100)).toBe(true);
  });

  it('still decides from the conversation when the reply allowance is missing', () => {
    const short: TrimmableMessage[] = [{ role: 'user', content: 'hi' }];
    expect(fitsModelContextWindow(short, TEST_MODEL, Number.NaN)).toBe(true);
    expect(fitsModelContextWindow(longConversation, TEST_MODEL, Number.NaN)).toBe(false);
  });
});

describe('a newest message in a dense script', () => {
  const denseNewest = '語'.repeat(600_000);

  it('is measured near one token per character, not by Latin-script density', () => {
    expect(withDenseScriptFloor(10, 'plain ascii text')).toBe(10);
    expect(withDenseScriptFloor(100, '日本語'.repeat(100))).toBe(300);
    expect(withDenseScriptFloor(100, `${'a'.repeat(300)}${'한'.repeat(100)}`)).toBe(175);
  });

  it('is refused by the fit when the window cannot hold it', () => {
    const messages: TrimmableMessage[] = [
      { role: 'system', content: 'stay on task' },
      { role: 'user', content: denseNewest },
    ];

    expect(fitsModelContextWindow(messages, WIDE_TEST_MODEL, 1_024)).toBe(false);
    const trim = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 1_024);
    expect(trim?.latestUserMessageOverflow).toBe(true);
    expect(messages.at(-1)?.content).toBe(denseNewest);
  });
});

describe('the plan context budget', () => {
  // About 40,000 estimated tokens of history: over Free's 32,000 cap, far
  // under the wide test model's window.
  function longHistory(): TrimmableMessage[] {
    const messages: TrimmableMessage[] = [{ role: 'system', content: 'stay on task' }];
    for (let turn = 0; turn < 8; turn += 1) {
      messages.push({ role: 'user', content: `question ${turn} ${'q '.repeat(5_000)}` });
      messages.push({ role: 'assistant', content: `answer ${turn} ${'a '.repeat(5_000)}` });
    }
    messages.push({ role: 'user', content: 'and now?' });
    return messages;
  }

  it('bounds a turn by the plan cap below the model window, and by the window above it', () => {
    expect(
      planContextSizing({ planTier: 'free', model: WIDE_TEST_MODEL, maxOutputTokens: 1_024 })
        .budget,
    ).toMatchObject({ budgetTokens: 32_000, limitedBy: 'plan', whenFull: 'new-chat' });
    expect(
      planContextSizing({ planTier: 'free', model: TEST_MODEL, maxOutputTokens: 256 }).budget,
    ).toMatchObject({ limitedBy: 'model' });
  });

  it('keeps a tighter sizing a caller passed and its measure, and only lowers a looser one', () => {
    const measure = () => 1;
    const tight = planContextSizing({
      planTier: 'free',
      model: WIDE_TEST_MODEL,
      maxOutputTokens: 1_024,
      sizing: { budgetTokens: 4_000, measure },
    }).sizing;
    expect(tight).toEqual({ budgetTokens: 4_000, measure });
    const loose = planContextSizing({
      planTier: 'free',
      model: WIDE_TEST_MODEL,
      maxOutputTokens: 1_024,
      sizing: { budgetTokens: 400_000, measure },
    }).sizing;
    expect(loose).toEqual({ budgetTokens: 32_000, measure });
  });

  it('skips a failover candidate whose plan budget the fitted history passes', () => {
    const messages = longHistory();
    expect(fitsModelContextWindow(messages, WIDE_TEST_MODEL, 1_024)).toBe(true);
    expect(fitsModelContextWindow(messages, WIDE_TEST_MODEL, 1_024, { planTier: 'free' })).toBe(
      false,
    );
    expect(fitsModelContextWindow(messages, WIDE_TEST_MODEL, 1_024, { planTier: 'max' })).toBe(
      true,
    );
  });

  describe('per tool-loop step', () => {
    it('trims a step over the plan budget', () => {
      const messages = longHistory();
      const sizing = stepContextSizing({
        planTier: 'free',
        model: WIDE_TEST_MODEL,
        maxOutputTokens: 1_024,
      });

      const trim = trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 1_024, sizing);

      expect(trim?.droppedMessages).toBeGreaterThan(0);
      expect(trim?.estimatedTokensAfter).toBeLessThanOrEqual(32_000);
      expect(messages.at(-1)?.content).toBe('and now?');
    });

    it('leaves a step under the budget exactly as it was', () => {
      const messages = longHistory();
      const before = messages.map((message) => ({ ...message }));
      const sizing = stepContextSizing({
        planTier: 'max',
        model: WIDE_TEST_MODEL,
        maxOutputTokens: 1_024,
      });

      expect(trimMessagesToContextWindow(messages, WIDE_TEST_MODEL, 1_024, sizing)).toBeNull();
      expect(messages).toEqual(before);
    });

    it('does not trim a step built without a plan or a promotion, and keeps a promotion ceiling alone', () => {
      expect(
        stepContextSizing({ planTier: undefined, model: WIDE_TEST_MODEL, maxOutputTokens: 1_024 }),
      ).toBeUndefined();
      const promotionSizing = { budgetTokens: 8_000, measure: () => 1 };
      expect(
        stepContextSizing({
          planTier: undefined,
          model: WIDE_TEST_MODEL,
          maxOutputTokens: 1_024,
          promotionSizing,
        }),
      ).toBe(promotionSizing);
      expect(
        stepContextSizing({
          planTier: 'free',
          model: WIDE_TEST_MODEL,
          maxOutputTokens: 1_024,
          promotionSizing,
        }),
      ).toBe(promotionSizing);
    });
  });
});
