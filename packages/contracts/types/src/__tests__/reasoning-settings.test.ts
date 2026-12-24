import { describe, expect, it } from 'vitest';
import { getProviderOfferings, listCanonicalModels, type ModelMetadata } from '../model-catalog';
import {
  effortModelAccepts,
  resolveRequestedThinking,
  resolveThinkingSendPolicy,
  thinkingOnByDefault,
  thinkingRequestFields,
  showsThinkingSwitch,
  turnRequestsReasoning,
} from '../reasoning-settings';

function fixture(predicate: (model: ModelMetadata) => boolean): ModelMetadata {
  const model = listCanonicalModels().find(predicate);
  if (!model) throw new Error('The catalog has no model for this reasoning contract.');
  return model;
}

const disableable = fixture(
  (model) => model.reasoning?.supportedEfforts?.includes('none') === true,
);
const required = fixture(
  (model) =>
    model.reasoning?.canDisableThinking === false &&
    model.reasoning.control === 'effort_levels' &&
    (model.reasoning.supportedEfforts?.length ?? 0) > 1,
);

describe('effective reasoning settings', () => {
  it('turns a global Off preference into the provider-supported none value', () => {
    const policy = resolveThinkingSendPolicy({
      modelId: disableable.id,
      requestedThinking: false,
      requestedEffort: 'high',
    });
    expect(policy).toMatchObject({ thinkingEnabled: false, effort: 'none', offUnsupported: false });
  });

  it("uses the model's default effort and reports that Off cannot be honored", () => {
    const preference = Object.freeze({ enabled: false, effort: 'high' });
    const policy = resolveThinkingSendPolicy({
      modelId: required.id,
      requestedThinking: preference.enabled,
      requestedEffort: preference.effort,
    });
    expect(policy).toMatchObject({
      thinkingEnabled: true,
      effort: required.reasoning?.defaultEffort,
      offUnsupported: true,
      alwaysOn: true,
    });
    expect(preference).toEqual({ enabled: false, effort: 'high' });
  });

  it('keeps an explicit choice of the lowest stop on a model that always reasons', () => {
    const lowest = required.reasoning?.supportedEfforts?.[0];
    expect(lowest).not.toBe(required.reasoning?.defaultEffort);
    expect(
      resolveThinkingSendPolicy({
        modelId: required.id,
        requestedThinking: true,
        requestedEffort: lowest,
      }),
    ).toMatchObject({ effort: lowest, offUnsupported: false });
  });

  it('recomputes from the unchanged preference when switching models', () => {
    const params = { requestedThinking: false, requestedEffort: 'max' };
    expect(resolveThinkingSendPolicy({ ...params, modelId: required.id }).offUnsupported).toBe(
      true,
    );
    expect(resolveThinkingSendPolicy({ ...params, modelId: disableable.id })).toMatchObject({
      thinkingEnabled: false,
      effort: 'none',
      offUnsupported: false,
    });
  });

  it('never sends stale reasoning to a non-reasoning model', () => {
    const model = fixture((candidate) => candidate.capabilities.thinking === false);
    expect(
      resolveThinkingSendPolicy({
        modelId: model.id,
        requestedThinking: true,
        requestedEffort: 'max',
      }),
    ).toMatchObject({ thinkingEnabled: undefined, effort: undefined, offUnsupported: false });
  });

  it('keeps every emitted effort within the declared provider request contract', () => {
    for (const model of listCanonicalModels()) {
      for (const enabled of [true, false]) {
        for (const effort of [
          'none',
          'minimal',
          'low',
          'medium',
          'high',
          'xhigh',
          'max',
          'invalid',
        ]) {
          const policy = resolveThinkingSendPolicy({
            modelId: model.id,
            requestedThinking: enabled,
            requestedEffort: effort,
          });
          if (policy.effort !== undefined) {
            expect(model.reasoning?.supportedEfforts, model.id).toContain(policy.effort);
            expect(
              Boolean(
                model.reasoning?.request?.effortPath ||
                model.reasoning?.request?.responsesEffortPath,
              ),
              model.id,
            ).toBe(true);
          }
          if (model.reasoning?.canDisableThinking === false && model.reasoning.capable) {
            expect(policy.thinkingEnabled, model.id).not.toBe(false);
          }
        }
      }
    }
  });
});

describe('whether a turn requests reasoning', () => {
  const switched = fixture(
    (model) =>
      model.capabilities.thinking !== false &&
      model.reasoning !== undefined &&
      showsThinkingSwitch(model.reasoning),
  );
  const nonReasoning = fixture((model) => model.capabilities.thinking === false);

  it('is false whenever Off is requested on a model that can be switched off', () => {
    for (const model of [disableable, switched, nonReasoning]) {
      expect(
        turnRequestsReasoning({
          modelId: model.id,
          requestedThinking: false,
          requestedEffort: 'high',
        }),
        model.id,
      ).toBe(false);
    }
  });

  it('is true for a switched model once thinking is on', () => {
    expect(turnRequestsReasoning({ modelId: switched.id, requestedThinking: true })).toBe(true);
  });

  it('follows the picked stop on a model whose ladder carries Off', () => {
    expect(
      turnRequestsReasoning({
        modelId: disableable.id,
        requestedThinking: true,
        requestedEffort: 'high',
      }),
    ).toBe(true);
    expect(
      turnRequestsReasoning({
        modelId: disableable.id,
        requestedThinking: true,
        requestedEffort: 'none',
      }),
    ).toBe(false);
  });

  it('is true on a model that always reasons, whatever was requested', () => {
    expect(turnRequestsReasoning({ modelId: required.id, requestedThinking: false })).toBe(true);
  });

  it('is false for a model that cannot reason, whatever was requested', () => {
    expect(
      turnRequestsReasoning({
        modelId: nonReasoning.id,
        requestedThinking: true,
        requestedEffort: 'max',
      }),
    ).toBe(false);
  });

  it('trusts the request for a model the catalog does not know', () => {
    expect(turnRequestsReasoning({ modelId: 'not-a-model', requestedThinking: true })).toBe(true);
    expect(turnRequestsReasoning({ modelId: 'not-a-model', requestedThinking: false })).toBe(false);
    expect(turnRequestsReasoning({ modelId: 'not-a-model', requestedThinking: undefined })).toBe(
      false,
    );
  });

  it('is never true for an Off request except on a model that always reasons', () => {
    for (const model of listCanonicalModels()) {
      const reasons = turnRequestsReasoning({ modelId: model.id, requestedThinking: false });
      const alwaysOn = resolveThinkingSendPolicy({
        modelId: model.id,
        requestedThinking: false,
      }).alwaysOn;
      expect(reasons, model.id).toBe(alwaysOn);
    }
  });

  const chatOfferings = Object.entries(getProviderOfferings()).filter(
    ([, offering]) => offering.quotaProbeProtocol === 'chat',
  );
  const plainOffering = chatOfferings.find(([, offering]) => !offering.quotaThinkingRequired);
  const thinkingOffering = chatOfferings.find(([, offering]) => offering.quotaThinkingRequired);

  it('follows a free-quota offering, not the thinking switch its route ignores', () => {
    if (!plainOffering || !thinkingOffering) {
      throw new Error('The catalog has no free-quota chat offering for this contract.');
    }
    expect(turnRequestsReasoning({ modelId: plainOffering[0], requestedThinking: true })).toBe(
      false,
    );
    expect(turnRequestsReasoning({ modelId: thinkingOffering[0], requestedThinking: false })).toBe(
      true,
    );
  });
});

describe('effortModelAccepts', () => {
  const threeLevels = fixture(
    (model) =>
      Boolean(model.reasoning?.request?.effortPath) &&
      model.reasoning?.supportedEfforts?.join() === 'low,high,max',
  );
  const noLevels = fixture(
    (model) => model.reasoning?.capable === true && !model.reasoning.request?.effortPath,
  );

  it.each([
    ['none', 'low'],
    ['minimal', 'low'],
    ['low', 'low'],
    ['medium', 'low'],
    ['high', 'high'],
    ['xhigh', 'high'],
    ['max', 'max'],
  ] as const)('sends a requested %s as %s, a level the model lists', (requested, expected) => {
    expect(effortModelAccepts(threeLevels.id, requested)).toBe(expected);
  });

  it('sends nothing without a request, or for a model that takes no level', () => {
    expect(effortModelAccepts(threeLevels.id, undefined)).toBeUndefined();
    expect(effortModelAccepts(noLevels.id, 'high')).toBeUndefined();
    expect(effortModelAccepts('not-in-the-catalog', 'high')).toBeUndefined();
  });
});

describe('a model whose provider thinks unless told not to', () => {
  const startsOn = listCanonicalModels().filter((model) => thinkingOnByDefault(model.id));
  const startsOff = fixture(
    (model) => showsThinkingSwitch(model.reasoning!) && !thinkingOnByDefault(model.id),
  );

  it('is every model with a plain thinking switch, and each can be turned off', () => {
    const switched = listCanonicalModels().filter(
      (model) => model.reasoning?.control === 'thinking_toggle',
    );
    expect(startsOn.map((model) => model.id).sort()).toEqual(
      switched.map((model) => model.id).sort(),
    );
    expect(startsOn.length).toBeGreaterThan(0);
    for (const model of startsOn) expect(model.reasoning?.canDisableThinking).toBe(true);
  });

  it('shows the switch on until someone turns it off, and leaves other models off', () => {
    const id = startsOn[0]!.id;
    expect(resolveRequestedThinking(id, null)).toBe(true);
    expect(resolveRequestedThinking(id, undefined, 'none')).toBe(false);
    expect(resolveRequestedThinking(id, false)).toBe(false);
    expect(resolveRequestedThinking(startsOff.id, null)).toBe(false);
    expect(resolveRequestedThinking(startsOff.id, true)).toBe(true);
  });

  it('sends an explicit off only when the person picked it', () => {
    const modelId = startsOn[0]!.id;
    expect(thinkingRequestFields({ modelId, picked: false, thinkingEnabled: false })).toEqual({
      thinking_mode: false,
      thinking: { type: 'disabled' },
    });
    expect(thinkingRequestFields({ modelId, picked: null, thinkingEnabled: true })).toEqual({
      thinking_mode: false,
    });
    expect(thinkingRequestFields({ modelId, picked: true, thinkingEnabled: true })).toEqual({
      thinking_mode: true,
    });
    expect(
      thinkingRequestFields({ modelId: startsOff.id, picked: null, thinkingEnabled: false }),
    ).toEqual({ thinking_mode: false });
  });
});
