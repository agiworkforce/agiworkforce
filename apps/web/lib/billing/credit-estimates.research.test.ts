import { describe, expect, it } from 'vitest';
import {
  chargeCreditsForMicrousd,
  customerChargeMicrousd,
  getModelMetadataById,
  resolveModelFamilySlot,
} from '@agiworkforce/types';
import {
  RESEARCH_SYNTHESIS_TOKENS,
  TYPICAL_RESEARCH_ROUND_TOKENS,
  estimateResearchCredits,
  researchSearchFeature,
  roundedCredits,
} from './credit-estimates';

function searchCredits(feature: Parameters<typeof customerChargeMicrousd>[0]): number {
  return chargeCreditsForMicrousd(customerChargeMicrousd(feature));
}

describe('estimateResearchCredits', () => {
  it('prices searches at the hosted search rate of the model provider', () => {
    const model = getModelMetadataById(resolveModelFamilySlot('openai/gpt-balanced'));
    expect(model).toBeTruthy();
    expect(researchSearchFeature(model!)).toBe('web_search_openai');
    const estimate = estimateResearchCredits({ modelId: model!.id, rounds: 6, searches: 12 });
    expect(estimate?.searchCredits).toBe(searchCredits('web_search_openai') * 12);
  });

  it('prices a model without hosted search at the function search rate', () => {
    const model = getModelMetadataById(resolveModelFamilySlot('openai/gpt-balanced'))!;
    expect(
      researchSearchFeature({ ...model, capabilities: { ...model.capabilities, search: false } }),
    ).toBe('web_search_perplexity');
  });

  it('charges every gathering round the run may take plus the report turn', () => {
    const model = getModelMetadataById(resolveModelFamilySlot('openai/gpt-balanced'))!;
    const four = estimateResearchCredits({ modelId: model.id, rounds: 6, searches: 0 })!;
    const one = estimateResearchCredits({ modelId: model.id, rounds: 3, searches: 0 })!;
    expect(four.modelCredits).toBeGreaterThan(one.modelCredits * 2);
    expect(TYPICAL_RESEARCH_ROUND_TOKENS.input).toBeGreaterThanOrEqual(49_000);
    expect(RESEARCH_SYNTHESIS_TOKENS.output).toBeGreaterThanOrEqual(1_600);
  });

  it('puts the typical cost within a fifth of what the measured run settled at', () => {
    const model = getModelMetadataById(resolveModelFamilySlot('openai/gpt-balanced'))!;
    const estimate = estimateResearchCredits({ modelId: model.id, rounds: 6, searches: 12 })!;
    expect(Math.abs(estimate.typical - 49.78) / 49.78).toBeLessThanOrEqual(0.2);
    expect(roundedCredits(estimate.typical)).toBe(50);
    expect(estimate.total).toBeGreaterThan(estimate.typical);
  });

  it('never puts the typical cost above the ceiling', () => {
    const model = getModelMetadataById(resolveModelFamilySlot('openai/gpt-balanced'))!;
    const small = estimateResearchCredits({ modelId: model.id, rounds: 3, searches: 1 })!;
    expect(small.typical).toBeLessThanOrEqual(small.total);
  });

  it('rounds credits the way a person reads them', () => {
    expect(roundedCredits(0.4)).toBe(1);
    expect(roundedCredits(12.6)).toBe(13);
    expect(roundedCredits(51.1)).toBe(50);
    expect(roundedCredits(131)).toBe(130);
  });
});
