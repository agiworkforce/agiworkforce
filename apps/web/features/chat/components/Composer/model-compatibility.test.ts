import { describe, it, expect } from 'vitest';
import {
  getDefaultAutoRoutingProfile,
  getModelMetadataById,
  getProviderOfferings,
  getRoutingSlotModel,
  getSelectableModels,
  isAutoModeModelId,
  planRoutingInputBudgets,
  providerOfferingDisplayName,
} from '@agiworkforce/types';
import {
  contextBudgetTokens,
  estimateConversationTokens,
  evaluateModelCompatibility,
  CONTEXT_RESERVE_TOKENS,
  MIN_CONTEXT_BUDGET_TOKENS,
  type ContextSizedMessage,
} from './model-compatibility';

const models = getSelectableModels().filter((meta) => (meta.contextWindow ?? 0) > 0);

const anyModel = models[0]!;
const blindModel = models.find((meta) => !meta.capabilities.vision);
const toollessModel = models.find((meta) => !meta.capabilities.tools);

function request(overrides: Partial<Parameters<typeof evaluateModelCompatibility>[1]> = {}) {
  return {
    messages: [] as ContextSizedMessage[],
    hasImages: false,
    needsTools: false,
    ...overrides,
  };
}

describe('contextBudgetTokens', () => {
  it('reserves the reply and the fixed headroom out of the window', () => {
    expect(contextBudgetTokens(100_000, 8_000)).toBe(100_000 - 8_000 - CONTEXT_RESERVE_TOKENS);
  });

  it('never returns less than the floor, however small the window', () => {
    expect(contextBudgetTokens(1_000, 900)).toBe(MIN_CONTEXT_BUDGET_TOKENS);
  });

  it('ignores a negative reply allowance rather than crediting it', () => {
    expect(contextBudgetTokens(50_000, -10_000)).toBe(50_000 - CONTEXT_RESERVE_TOKENS);
  });

  it('reads a missing reply allowance as none instead of returning no budget at all', () => {
    expect(contextBudgetTokens(50_000, Number.NaN)).toBe(50_000 - CONTEXT_RESERVE_TOKENS);
    expect(contextBudgetTokens(50_000, undefined as unknown as number)).toBe(
      50_000 - CONTEXT_RESERVE_TOKENS,
    );
  });
});

describe('estimateConversationTokens', () => {
  it('charges every image part, not only the text', () => {
    const withoutImage = estimateConversationTokens(
      [{ role: 'user', content: 'hello' }],
      anyModel.id,
    );
    const withImage = estimateConversationTokens(
      [{ role: 'user', content: 'hello', multimodal_content: [{}, {}] }],
      anyModel.id,
    );
    expect(withImage).toBeGreaterThan(withoutImage);
  });
});

describe('evaluateModelCompatibility', () => {
  it('says Free Auto answers what a text-only free quota model cannot read or run', () => {
    const textOnly = Object.entries(getProviderOfferings()).find(
      ([, offering]) =>
        offering.provider === 'qwen' &&
        offering.quotaProbeProtocol === 'chat' &&
        !offering.quotaChatImageInput,
    );
    expect(textOnly).toBeDefined();
    expect(
      evaluateModelCompatibility(textOnly![0], request({ hasAttachments: true, needsTools: true }))
        .findings,
    ).toEqual([
      {
        code: 'no_attachments',
        message:
          'This free model reads text only. Free Auto answers a message that carries attached files.',
      },
      {
        code: 'no_tools',
        message: 'This free model has no tools. Free Auto answers a message that uses them.',
      },
    ]);
  });

  it('accepts images for a free quota model that reads them, and says Free Auto answers other files', () => {
    const vision = Object.entries(getProviderOfferings()).find(
      ([, offering]) =>
        offering.provider === 'qwen' &&
        offering.quotaProbeProtocol === 'chat' &&
        offering.quotaChatImageInput,
    );
    expect(vision).toBeDefined();
    expect(
      evaluateModelCompatibility(vision![0], request({ hasImages: true, hasAttachments: true }))
        .findings,
    ).toEqual([]);
    expect(
      evaluateModelCompatibility(
        vision![0],
        request({ hasImages: true, hasAttachments: true, hasNonImageAttachments: true }),
      ).findings,
    ).toEqual([
      {
        code: 'no_attachments',
        message:
          'This free model reads images only. Free Auto answers a message that carries other files.',
      },
    ]);
  });

  it('names a free promotion the way the picker does, never by its raw provider id', () => {
    const uncurated = Object.entries(getProviderOfferings()).filter(
      ([, offering]) =>
        offering.quotaProbeProtocol === 'chat' && offering.displayName === offering.providerModelId,
    );
    expect(uncurated.length).toBeGreaterThan(0);
    for (const [key, offering] of uncurated) {
      const { modelName } = evaluateModelCompatibility(key, request());
      expect(modelName).toBe(providerOfferingDisplayName(key));
      expect(modelName).not.toBe(offering.providerModelId);
    }
  });

  it('finds nothing wrong with a short conversation on a live model', () => {
    const result = evaluateModelCompatibility(
      anyModel.id,
      request({ messages: [{ role: 'user', content: 'hi' }] }),
    );
    expect(result.findings).toEqual([]);
    expect(result.modelName).toBe(anyModel.name);
  });

  it('reports the overflow when the history cannot fit the window', () => {
    const budget = contextBudgetTokens(anyModel.contextWindow!, anyModel.maxOutputTokens ?? 0);
    const result = evaluateModelCompatibility(
      anyModel.id,
      request({ messages: [{ role: 'user', content: 'x'.repeat(budget * 6) }] }),
    );
    expect(result.findings.map((finding) => finding.code)).toContain('context_overflow');
    expect(result.estimatedTokens).toBeGreaterThan(result.budgetTokens!);
  });

  it('reports a model that cannot read the images the turn carries', () => {
    if (!blindModel) return;
    const result = evaluateModelCompatibility(blindModel.id, request({ hasImages: true }));
    expect(result.findings.map((finding) => finding.code)).toContain('no_vision');
  });

  it('stays silent about vision when the turn carries no images', () => {
    if (!blindModel) return;
    const result = evaluateModelCompatibility(blindModel.id, request({ hasImages: false }));
    expect(result.findings.map((finding) => finding.code)).not.toContain('no_vision');
  });

  it('names the armed controls when the model cannot call tools', () => {
    if (!toollessModel) return;
    const result = evaluateModelCompatibility(
      toollessModel.id,
      request({ needsTools: true, toolLabel: 'web search' }),
    );
    const finding = result.findings.find((entry) => entry.code === 'no_tools');
    expect(finding?.message).toContain('web search');
  });

  it('says so when the id is not in the catalogue instead of guessing limits', () => {
    const result = evaluateModelCompatibility('not-a-catalogued-id', request());
    expect(result.findings.map((finding) => finding.code)).toEqual(['unknown_model']);
    expect(result.budgetTokens).toBeNull();
  });

  it('raises no unknown-model warning for the Auto id, which routes rather than names a model', () => {
    const result = evaluateModelCompatibility(getDefaultAutoRoutingProfile().id, request());
    expect(result.findings).toEqual([]);
  });

  it('claims nothing when no model is selected yet', () => {
    expect(evaluateModelCompatibility(null, request()).findings).toEqual([]);
  });
});

describe('evaluateModelCompatibility on Auto', () => {
  it('raises no catalogue warning for an Auto mode, which routes to a catalogued model per turn', () => {
    const autoId = getDefaultAutoRoutingProfile().id;
    expect(isAutoModeModelId(autoId)).toBe(true);
    expect(evaluateModelCompatibility(autoId, request({ needsTools: true })).findings).toEqual([]);
  });
});

describe('evaluateModelCompatibility on a plan whose chats differ by model', () => {
  // The two models Auto uses on Free hold different amounts of chat.
  const larger = getRoutingSlotModel('free_workhorse');
  const smaller = getRoutingSlotModel('fast_anthropic');
  const budgets = planRoutingInputBudgets('free')!;
  const between = Math.floor((budgets[smaller]! + budgets[larger]!) / 2);
  // About 3.5 characters a token; the assertions below check the estimate itself.
  const history: ContextSizedMessage[] = [{ role: 'user', content: 'word '.repeat(between * 0.7) }];

  it('sizes the test chat between the two Free budgets', () => {
    const estimated = estimateConversationTokens(history, smaller);
    expect(estimated).toBeGreaterThan(budgets[smaller]!);
    expect(estimateConversationTokens(history, larger)).toBeLessThan(budgets[larger]!);
  });

  it('warns before a Free chat is moved to a model that would refuse it as full', () => {
    const result = evaluateModelCompatibility(
      smaller,
      request({ messages: history, planTier: 'free' }),
    );
    const name = getModelMetadataById(smaller)!.name;
    expect(result.findings).toEqual([
      {
        code: 'context_overflow',
        message: `This chat is too long for ${name} on your plan. It would be full there.`,
      },
    ]);
    expect(result.budgetTokens).toBe(budgets[smaller]);
    expect(result.fullOnPlan).toBe(true);
  });

  it('finds nothing wrong with the same chat on the model that still holds it', () => {
    const result = evaluateModelCompatibility(
      larger,
      request({ messages: history, planTier: 'free' }),
    );
    expect(result.findings).toEqual([]);
    expect(result.fullOnPlan).toBeUndefined();
  });

  it('checks only the window until the plan is known', () => {
    expect(evaluateModelCompatibility(smaller, request({ messages: history })).findings).toEqual(
      [],
    );
    expect(
      evaluateModelCompatibility(smaller, request({ messages: history, planTier: null })).findings,
    ).toEqual([]);
  });

  it('does not bound a switch by the plan budget on a plan that summarises in place', () => {
    // Premium summarises in place past its budget, so a chat that fits the model's own window
    // switches without a warning, as it did before D-2026-12-07-01. Paid plans are unchanged.
    const result = evaluateModelCompatibility(
      smaller,
      request({ messages: history, planTier: 'premium' }),
    );
    expect(result.findings).toEqual([]);
    expect(result.fullOnPlan).toBeUndefined();
    expect(result.budgetTokens).toBe(
      evaluateModelCompatibility(smaller, request({ messages: history })).budgetTokens,
    );
  });
});
