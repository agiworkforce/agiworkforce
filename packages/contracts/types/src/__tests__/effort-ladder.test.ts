import { describe, expect, it } from 'vitest';
import { EFFORT_LABEL, isEffort } from '../design-system/effort';
import { listCanonicalModels, splitEffortsByEntitlement } from '../model-catalog';
import {
  describeEffortStop,
  effortLadderFor,
  getEffortLadder,
  resolveEffortOnLadder,
} from '../reasoning-settings';

const models = listCanonicalModels();
const order = Object.keys(EFFORT_LABEL);

describe('the shared effort ladder', () => {
  it('offers only stops the model takes and its request can carry, lowest first', () => {
    for (const model of models) {
      const reasoning = model.reasoning ?? { capable: false, control: 'none' as const };
      const ladder = getEffortLadder(model.id, null);
      const carriesEffort = Boolean(
        reasoning.request?.effortPath || reasoning.request?.responsesEffortPath,
      );
      const expected =
        reasoning.capable && reasoning.control !== 'none' && carriesEffort
          ? (reasoning.supportedEfforts ?? []).filter(isEffort)
          : [];
      expect([...ladder.levels].sort(), model.id).toEqual([...expected].sort());
      const ranks = ladder.levels.map((effort) => order.indexOf(effort));
      expect(ranks, model.id).toEqual([...ranks].sort((a, b) => a - b));
      expect(ladder.gated, model.id).toEqual([]);
      if (ladder.levels.length > 0) {
        expect(ladder.levels, model.id).toContain(ladder.defaultEffort);
      } else {
        expect(ladder.defaultEffort, model.id).toBeUndefined();
      }
    }
  });

  it("labels every level with the effort value the model's provider API accepts", () => {
    for (const model of models) {
      const accepted = model.reasoning?.supportedEfforts ?? [];
      for (const effort of getEffortLadder(model.id, null).levels) {
        expect(accepted, `${model.id} ${effort}`).toContain(EFFORT_LABEL[effort]);
        expect(describeEffortStop(getEffortLadder(model.id, null), effort)).toMatch(
          new RegExp(`^${effort}, \\d+ of \\d+$`),
        );
      }
    }
  });

  it('locks the stops a plan does not include, as the entitlement rule does', () => {
    const gatedModel = models.find(
      (model) =>
        model.reasoning &&
        splitEffortsByEntitlement(model.reasoning, 'free').gated.length > 0 &&
        getEffortLadder(model.id, null).levels.length > 1,
    );
    expect(gatedModel, 'the catalog has a model with a plan-gated stop').toBeDefined();
    const reasoning = gatedModel!.reasoning!;
    const ladder = effortLadderFor(reasoning, 'free');
    const split = splitEffortsByEntitlement(reasoning, 'free');
    expect(ladder.levels).toEqual(split.allowed);
    expect(ladder.gated).toEqual(split.gated);
    expect(ladder.levels).toContain(ladder.defaultEffort);
  });

  it('falls back to the default for a stop the ladder does not offer', () => {
    const model = models.find((entry) => getEffortLadder(entry.id, null).levels.length > 1)!;
    const ladder = getEffortLadder(model.id, null);
    const top = ladder.levels[ladder.levels.length - 1];
    expect(resolveEffortOnLadder(ladder, top)).toBe(top);
    expect(resolveEffortOnLadder(ladder, 'not-an-effort')).toBe(ladder.defaultEffort);
    expect(resolveEffortOnLadder(ladder, undefined)).toBe(ladder.defaultEffort);
  });

  it('names the stop and its place, counting locked stops', () => {
    const ladder = { levels: ['low', 'medium'] as const, gated: ['high'] as const };
    const full = { ...ladder, defaultEffort: 'low' as const };
    expect(describeEffortStop(full, 'medium')).toBe('medium, 2 of 3');
    expect(describeEffortStop(full, undefined)).toBe('');
  });
});
