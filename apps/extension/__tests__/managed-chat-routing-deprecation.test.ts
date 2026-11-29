import { describe, expect, it } from 'vitest';
import { modelsPastDeprecationDate } from '@agiworkforce/routing';

import { resolveChromeManagedChatRoute } from '../src/features/cloud-bridge/managedChatRouting';

describe('Chrome managed chat never routes a model past its deprecation date', () => {
  const pastDate = [...modelsPastDeprecationDate()];

  it('has models past their date to check', () => {
    expect(pastDate.length).toBeGreaterThan(0);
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
