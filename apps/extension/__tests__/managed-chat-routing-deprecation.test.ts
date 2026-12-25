import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { modelsPastDeprecationDate } from '@agiworkforce/routing';

import { resolveChromeManagedChatRoute } from '../src/features/cloud-bridge/managedChatRouting';

describe('Chrome managed chat never routes a model past its deprecation date', () => {
  // The catalog retires such a row, so a model it serves today is given a past date.
  const pastDate = [modelRegistry.policies.auto.slots.coding_balanced.modelKey];
  const { lifecycle } = (
    modelRegistry.models as unknown as Record<
      string,
      { lifecycle: { deprecationDate: string | null } }
    >
  )[pastDate[0]!]!;
  const published = lifecycle.deprecationDate;
  beforeAll(() => {
    lifecycle.deprecationDate = '2020-01-01';
  });
  afterAll(() => {
    lifecycle.deprecationDate = published;
  });

  it('reads the date off the registry row', () => {
    expect([...modelsPastDeprecationDate()]).toEqual(pastDate);
  });

  it('does not route a past-date pick, though the extension passes no retired list', () => {
    for (const modelKey of pastDate) {
      const decision = resolveChromeManagedChatRoute({
        selection: modelKey,
        text: 'Summarize the plan we agreed.',
        subscriptionTier: 'max',
      });
      expect(decision.status === 'selected' ? decision.modelKey : null, modelKey).not.toBe(
        modelKey,
      );
    }
  });
});
