import { modelsPastDeprecationDate } from '@agiworkforce/routing';

import { resolveMobileCloudDispatch } from '../cloudDispatchRouting';

describe('mobile cloud dispatch never routes a model past its deprecation date', () => {
  const pastDate = [...modelsPastDeprecationDate()];

  it('has models past their date to check', () => {
    expect(pastDate.length).toBeGreaterThan(0);
  });

  it('does not dispatch a past-date pick, though mobile passes no retired list', () => {
    for (const modelKey of pastDate) {
      const decision = resolveMobileCloudDispatch({
        selection: modelKey,
        message: 'Summarize the plan we agreed.',
        subscriptionTier: 'max',
      });
      expect(decision.status === 'selected' ? decision.modelKey : null).not.toBe(modelKey);
    }
  });
});
