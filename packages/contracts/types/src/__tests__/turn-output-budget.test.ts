import { describe, expect, it } from 'vitest';
import {
  getProviderConfig,
  listCanonicalModels,
  modelsById,
  resolveMaxOutputTokens,
  resolveModelOutputTokenLimit,
  resolveOutputLimitRetryCeiling,
  resolveReasoningOutputAllowance,
  resolveTurnOutputTokens,
  type ModelMetadata,
} from '../model-catalog';

const TEXT_TYPES = new Set(['chat', 'code', 'reasoning', 'multimodal', 'search']);

function countsReasoningInCap(model: ModelMetadata): boolean {
  return getProviderConfig(model.provider)?.outputLimitIncludesReasoning === true;
}

function find(predicate: (model: ModelMetadata) => boolean, what: string): ModelMetadata {
  const model = listCanonicalModels().find(predicate);
  if (!model) throw new Error(`the catalogue carries no ${what}`);
  return model;
}

const alwaysReasoningOpenAI = find(
  (model) =>
    model.provider === 'openai' &&
    TEXT_TYPES.has(model.modelType) &&
    model.reasoning?.canDisableThinking === false &&
    (model.reasoning.supportedEfforts ?? []).includes('xhigh') &&
    (model.reasoning.supportedEfforts ?? []).includes('max') &&
    model.maxOutputTokens === 128_000,
  'OpenAI model that always reasons with a 128k output limit',
);

describe('provider output caps that include reasoning', () => {
  it('flags only the providers whose documentation says the cap counts reasoning', () => {
    const flagged = ['openai', 'anthropic', 'google', 'deepseek'];
    for (const provider of flagged) {
      expect(getProviderConfig(provider)?.outputLimitIncludesReasoning, provider).toBe(true);
    }
    for (const provider of ['xai', 'qwen', 'moonshot', 'perplexity', 'zhipu', 'groq']) {
      expect(getProviderConfig(provider)?.outputLimitIncludesReasoning, provider).toBeUndefined();
    }
  });
});

describe('resolveTurnOutputTokens', () => {
  const answer = resolveMaxOutputTokens(alwaysReasoningOpenAI.id);

  it.each([
    ['low', 4_096],
    ['medium', 16_384],
    ['high', 32_768],
    ['xhigh', 49_152],
    ['max', 65_536],
  ] as const)('adds the %s reasoning room to the answer ceiling', (effort, room) => {
    expect(resolveReasoningOutputAllowance(alwaysReasoningOpenAI.id, { effort })).toBe(room);
    expect(resolveTurnOutputTokens(alwaysReasoningOpenAI.id, answer, { effort })).toBe(
      answer + room,
    );
  });

  it('sizes a request with no effort on the effort the provider defaults to', () => {
    const defaultEffort = alwaysReasoningOpenAI.reasoning?.defaultEffort;
    if (!defaultEffort) throw new Error('the model declares no default effort');
    expect(resolveTurnOutputTokens(alwaysReasoningOpenAI.id, answer, {})).toBe(
      resolveTurnOutputTokens(alwaysReasoningOpenAI.id, answer, { effort: defaultEffort }),
    );
  });

  it('keeps the answer ceiling when the request turns reasoning off', () => {
    expect(resolveTurnOutputTokens(alwaysReasoningOpenAI.id, answer, { effort: 'none' })).toBe(
      answer,
    );
  });

  it('never passes the model limit', () => {
    for (const model of listCanonicalModels()) {
      if (!TEXT_TYPES.has(model.modelType)) continue;
      const answerTokens = resolveMaxOutputTokens(model.id);
      const turn = resolveTurnOutputTokens(model.id, answerTokens, { effort: 'max' });
      expect(turn, model.id).toBeLessThanOrEqual(
        Math.max(answerTokens, resolveModelOutputTokenLimit(model.id)),
      );
      expect(turn, model.id).toBeGreaterThanOrEqual(answerTokens);
    }
  });

  it('adds nothing for a provider not known to count reasoning in the cap', () => {
    const unflagged = listCanonicalModels().filter(
      (model) =>
        TEXT_TYPES.has(model.modelType) && model.reasoning?.capable && !countsReasoningInCap(model),
    );
    expect(unflagged.length).toBeGreaterThan(0);
    for (const model of unflagged) {
      expect(resolveReasoningOutputAllowance(model.id, { effort: 'xhigh' }), model.id).toBe(0);
    }
  });

  it('adds nothing for a model that does not write text', () => {
    const media = Object.values(modelsById).filter(
      (model) => !TEXT_TYPES.has(model.modelType) && countsReasoningInCap(model),
    );
    expect(media.length).toBeGreaterThan(0);
    for (const model of media) {
      expect(resolveReasoningOutputAllowance(model.id, { effort: 'high' }), model.id).toBe(0);
    }
  });

  it('adds nothing when thinking is switched off on a model that allows it', () => {
    const optional = find(
      (model) =>
        TEXT_TYPES.has(model.modelType) &&
        countsReasoningInCap(model) &&
        model.reasoning?.capable === true &&
        model.reasoning.canDisableThinking === true,
      'model whose thinking can be switched off',
    );
    expect(
      resolveReasoningOutputAllowance(optional.id, { effort: 'high', thinkingType: 'disabled' }),
    ).toBe(0);
  });

  it('counts an explicit effort as reasoning on a model whose effort is its only switch', () => {
    const effortSwitched = find(
      (model) =>
        TEXT_TYPES.has(model.modelType) &&
        countsReasoningInCap(model) &&
        model.reasoning?.capable === true &&
        model.reasoning.canDisableThinking === true &&
        !model.reasoning.request?.togglePath &&
        (model.reasoning.supportedEfforts ?? []).includes('high'),
      'model that reasons whenever it is sent an effort',
    );
    expect(resolveReasoningOutputAllowance(effortSwitched.id, { effort: 'high' })).toBe(32_768);
    expect(resolveReasoningOutputAllowance(effortSwitched.id, { effort: 'none' })).toBe(0);
  });

  it('adds nothing for an effort alone where a separate switch turns thinking on', () => {
    const toggled = Object.values(modelsById).find(
      (model) =>
        TEXT_TYPES.has(model.modelType) &&
        countsReasoningInCap(model) &&
        model.reasoning?.capable === true &&
        model.reasoning.canDisableThinking === true &&
        Boolean(model.reasoning.request?.togglePath) &&
        model.reasoning.thinkingDefault === undefined,
    );
    if (!toggled) throw new Error('the catalogue carries no model with a separate thinking switch');
    expect(resolveReasoningOutputAllowance(toggled.id, { effort: 'high' })).toBe(0);
    expect(
      resolveReasoningOutputAllowance(toggled.id, { effort: 'high', thinkingType: 'enabled' }),
    ).toBe(32_768);
  });

  it('uses an explicit thinking budget in place of the effort room', () => {
    expect(
      resolveReasoningOutputAllowance(alwaysReasoningOpenAI.id, {
        effort: 'max',
        thinkingType: 'enabled',
        thinkingBudgetTokens: 10_000,
      }),
    ).toBe(10_000);
  });
});

describe('resolveOutputLimitRetryCeiling', () => {
  it('lets a reasoning retry use the whole model limit', () => {
    expect(resolveOutputLimitRetryCeiling(alwaysReasoningOpenAI.id, { effort: 'xhigh' })).toBe(
      resolveModelOutputTokenLimit(alwaysReasoningOpenAI.id),
    );
  });

  it('keeps the answer ceiling when no reasoning shares the cap', () => {
    expect(resolveOutputLimitRetryCeiling(alwaysReasoningOpenAI.id, { effort: 'none' })).toBe(
      resolveMaxOutputTokens(alwaysReasoningOpenAI.id),
    );
  });
});
