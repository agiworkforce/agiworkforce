import { describe, expect, it } from 'vitest';
import { EFFORT_LABEL, isEffort } from '../design-system/effort';
import {
  clampEffortToEntitlement,
  listCanonicalModels,
  splitEffortsByEntitlement,
} from '../model-catalog';
import {
  describeEffortStop,
  effortLadderFor,
  getEffortLadder,
  getEffortLadderAcross,
  getEffortsSentAcross,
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

describe('the level a plan sends for a picked one', () => {
  it('is never above the picked one, unless the model has nothing lower', () => {
    for (const model of models) {
      for (const tier of ['free', 'premium']) {
        const { levels } = getEffortLadder(model.id, tier);
        if (levels.length === 0) continue;
        for (const picked of order.filter(isEffort)) {
          const sent = clampEffortToEntitlement(model.id, picked, tier)!;
          expect(levels, `${model.id} ${picked}`).toContain(sent);
          if (order.indexOf(sent) > order.indexOf(picked)) {
            expect(sent, `${model.id} ${picked}`).toBe(levels[0]);
          }
        }
      }
    }
  });
});

describe('one ladder over the models that may answer', () => {
  const withLevels = models.filter((model) => getEffortLadder(model.id, 'free').levels.length > 0);
  const ids = withLevels.map((model) => model.id);

  it('offers what one of them gets and locks what the plan keeps from all', () => {
    const ladder = getEffortLadderAcross(ids, 'free');
    const own = ids.map((id) => getEffortLadder(id, 'free'));
    for (const effort of order.filter(isEffort)) {
      const offered = own.some(({ levels }) => levels.includes(effort));
      expect(ladder.levels.includes(effort), effort).toBe(offered);
      expect(ladder.gated.includes(effort), effort).toBe(
        !offered && own.some(({ gated }) => gated.includes(effort)),
      );
    }
  });

  it('is the ladder of the model when there is one, and empty without levels', () => {
    expect(getEffortLadderAcross([ids[0]!], 'free')).toEqual(getEffortLadder(ids[0], 'free'));
    expect(getEffortLadderAcross(['not-in-the-catalog'], 'free').levels).toEqual([]);
    expect(getEffortsSentAcross(['not-in-the-catalog'], 'high', 'free')).toEqual([]);
  });

  it('names each level those models run at once, lowest first', () => {
    for (const picked of [undefined, 'none', 'max'] as const) {
      const expected = new Set(
        withLevels.map(({ id, reasoning }) =>
          picked ? clampEffortToEntitlement(id, picked, 'free') : reasoning?.defaultEffort,
        ),
      );
      expect(getEffortsSentAcross(ids, picked, 'free')).toEqual(
        order.filter((effort) => isEffort(effort) && expected.has(effort)),
      );
    }
  });
});
