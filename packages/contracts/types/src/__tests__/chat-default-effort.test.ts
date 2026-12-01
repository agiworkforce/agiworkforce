import { describe, expect, it } from 'vitest';

import {
  clampEffortToEntitlement,
  getModelReasoning,
  listCanonicalModels,
  resolveModelEffort,
} from '../model-catalog';
import { effortLadderFor, resolveReasoningSettings } from '../reasoning-settings';

const withChatDefault = listCanonicalModels().filter(
  (model) => getModelReasoning(model.id).chatDefaultEffort !== undefined,
);

describe('the chat default effort from the catalog', () => {
  it('is set for at least one model', () => {
    expect(withChatDefault.length).toBeGreaterThan(0);
  });

  it.each(withChatDefault.map((model) => [model.id]))(
    '%s starts the composer on its chat default when nothing was picked',
    (modelId) => {
      const reasoning = getModelReasoning(modelId);
      const chatDefault = reasoning.chatDefaultEffort!;
      expect(reasoning.supportedEfforts).toContain(chatDefault);
      expect(effortLadderFor(reasoning, null).defaultEffort).toBe(chatDefault);
      expect(resolveModelEffort(modelId, undefined)).toBe(chatDefault);
      for (const requestedThinking of [true, false]) {
        expect(
          resolveReasoningSettings({ reasoning, requestedThinking, requestedEffort: undefined })
            .effort,
        ).toBe(chatDefault);
      }
    },
  );

  it.each(withChatDefault.map((model) => [model.id]))(
    '%s keeps a picked stop over its chat default',
    (modelId) => {
      const reasoning = getModelReasoning(modelId);
      const picked = reasoning.supportedEfforts!.find(
        (effort) => effort !== reasoning.chatDefaultEffort,
      )!;
      expect(
        resolveReasoningSettings({ reasoning, requestedThinking: true, requestedEffort: picked })
          .effort,
      ).toBe(picked);
    },
  );

  it.each(withChatDefault.map((model) => [model.id]))(
    '%s still caps a plan without manual selection at the API default, not the chat default',
    (modelId) => {
      const reasoning = getModelReasoning(modelId);
      const apiDefault = reasoning.defaultEffort!;
      expect(clampEffortToEntitlement(modelId, apiDefault, 'free')).toBe(apiDefault);
    },
  );
});
