import { describe, expect, it } from 'vitest';
import { getLongReasoningEffortStep, listCanonicalModels } from '../model-catalog';

const alwaysReasoning = listCanonicalModels().find(
  (model) =>
    model.reasoning?.capable === true &&
    model.reasoning.canDisableThinking === false &&
    (model.reasoning.supportedEfforts ?? []).length >
      (model.reasoning.supportedEfforts ?? []).indexOf(model.reasoning.defaultEffort ?? 'medium') +
        2,
);
if (!alwaysReasoning?.reasoning) throw new Error('the catalogue has no model that always reasons');
const supported = alwaysReasoning.reasoning.supportedEfforts ?? [];
const defaultIndex = supported.indexOf(alwaysReasoning.reasoning.defaultEffort ?? 'medium');
const above = supported.slice(defaultIndex + 1);

describe('getLongReasoningEffortStep', () => {
  it('numbers the efforts above the default from its own ladder, the top effort last', () => {
    above.forEach((effort, index) => {
      expect(getLongReasoningEffortStep(alwaysReasoning.id, effort)).toEqual({
        step: index + 1,
        steps: above.length,
      });
    });
  });

  it('has no step at or below the default, or without an effort', () => {
    expect(getLongReasoningEffortStep(alwaysReasoning.id, supported[0])).toBeNull();
    expect(getLongReasoningEffortStep(alwaysReasoning.id, undefined)).toBeNull();
  });

  it('has no step for a model that can stop reasoning or is unknown', () => {
    const optional = listCanonicalModels().find((model) => model.reasoning?.canDisableThinking);
    expect(getLongReasoningEffortStep(optional?.id, 'max')).toBeNull();
    expect(getLongReasoningEffortStep('not-a-model', 'max')).toBeNull();
  });
});
