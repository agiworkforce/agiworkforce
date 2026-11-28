import { describe, expect, it } from 'vitest';
import { listCanonicalModels, type ModelMetadata } from '../model-catalog';
import { resolveTurnEffort, TURN_EFFORT_RULES } from '../reasoning-settings';
import type { RoutingTaskType } from '../runtime';

const model: ModelMetadata = (() => {
  const found = listCanonicalModels().find(
    (candidate) =>
      candidate.reasoning?.defaultEffort === 'medium' &&
      ['low', 'medium', 'high', 'xhigh', 'max'].every((effort) =>
        (candidate.reasoning?.supportedEfforts ?? []).includes(effort as never),
      ),
  );
  if (!found) throw new Error('the catalogue carries no model with a five-stop effort ladder');
  return found;
})();

const ALL_TASKS: readonly RoutingTaskType[] = [
  'coding',
  'reasoning',
  'general',
  'agentic',
  'multimodal',
  'research',
  'computer-use',
  'image_generation',
  'creative_writing',
  'long_context',
  'simple_chat',
];

function sent(
  taskType: RoutingTaskType,
  requested: 'low' | 'medium' | 'high' | 'xhigh' | 'max',
  overrides: {
    enabled?: boolean;
    deepWork?: boolean;
    answerDepth?: string;
    messageChars?: number;
  } = {},
) {
  return resolveTurnEffort({
    requested,
    modelId: model.id,
    taskType,
    answerDepth: overrides.answerDepth ?? 'one_sentence',
    messageChars: overrides.messageChars ?? 120,
    enabled: overrides.enabled ?? true,
    deepWork: overrides.deepWork ?? false,
  });
}

describe('effort as a ceiling', () => {
  it('holds the two rules in order, short answers first', () => {
    expect(
      TURN_EFFORT_RULES.map((rule) => ({
        taskTypes: rule.taskTypes,
        picked: rule.picked,
        sends: rule.sends,
      })),
    ).toEqual([
      { taskTypes: ['simple_chat'], picked: ['high', 'xhigh', 'max'], sends: 'low' },
      { taskTypes: ['general', 'simple_chat'], picked: ['xhigh'], sends: 'high' },
    ]);
  });

  it.each(['high', 'xhigh', 'max'] as const)(
    'sends low for a simple turn at the %s stop',
    (requested) => {
      expect(sent('simple_chat', requested)).toBe('low');
    },
  );

  it.each(['low', 'medium'] as const)(
    'leaves a simple turn at the %s stop, which is not above the model default',
    (requested) => {
      expect(sent('simple_chat', requested)).toBe(requested);
    },
  );

  it.each(ALL_TASKS.filter((task) => task !== 'simple_chat' && task !== 'general'))(
    'keeps the picked extra high effort for a %s turn',
    (taskType) => {
      expect(sent(taskType, 'xhigh')).toBe('xhigh');
    },
  );

  it.each(['general', 'simple_chat'] as const)(
    'sends high for an ordinary %s turn at the extra high stop',
    (taskType) => {
      expect(sent(taskType, 'xhigh', { answerDepth: 'detailed' })).toBe('high');
    },
  );

  it('keeps extra high for an ordinary turn that asks for a comprehensive answer', () => {
    expect(sent('general', 'xhigh', { answerDepth: 'comprehensive' })).toBe('xhigh');
  });

  it('keeps extra high for a long message', () => {
    expect(sent('general', 'xhigh', { answerDepth: 'normal', messageChars: 601 })).toBe('xhigh');
  });

  it('leaves the max stop alone on an ordinary turn', () => {
    expect(sent('general', 'max', { answerDepth: 'normal' })).toBe('max');
  });

  it('leaves the high stop alone on an ordinary turn', () => {
    expect(sent('general', 'high', { answerDepth: 'normal' })).toBe('high');
  });

  it('keeps max for a short message that does not ask for a short answer', () => {
    expect(sent('simple_chat', 'max', { answerDepth: 'normal' })).toBe('max');
  });

  it('keeps the picked effort for research and multi-step work', () => {
    expect(sent('simple_chat', 'xhigh', { deepWork: true })).toBe('xhigh');
  });

  it('keeps the picked effort everywhere when switched off', () => {
    for (const taskType of ALL_TASKS) {
      expect(sent(taskType, 'max', { enabled: false })).toBe('max');
    }
  });

  it('keeps a turn with no effort as it was', () => {
    expect(
      resolveTurnEffort({
        requested: undefined,
        modelId: model.id,
        taskType: 'simple_chat',
        answerDepth: 'one_word',
        messageChars: 10,
        enabled: true,
        deepWork: false,
      }),
    ).toBeUndefined();
  });
});
