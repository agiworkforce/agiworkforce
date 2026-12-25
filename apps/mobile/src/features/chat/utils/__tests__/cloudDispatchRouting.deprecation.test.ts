import { modelsPastDeprecationDate } from '@agiworkforce/routing';

import { resolveMobileCloudDispatch } from '../cloudDispatchRouting';

interface RegistryModule {
  modelRegistry: {
    policies: { auto: { slots: { coding_balanced: { modelKey: string } } } };
    models: Record<string, { lifecycle: { deprecationDate: string | null } }>;
  };
}

// The registry the router itself reads; mobile does not depend on it directly.
const { modelRegistry } = jest.requireActual<RegistryModule>(
  require.resolve('@agiworkforce/model-registry', {
    paths: [require.resolve('@agiworkforce/routing')],
  }),
);

describe('mobile cloud dispatch never routes a model past its deprecation date', () => {
  // The catalog retires such a row, so a model it serves today is given a past date.
  const modelKey = modelRegistry.policies.auto.slots.coding_balanced.modelKey;
  const { lifecycle } = modelRegistry.models[modelKey]!;
  const published = lifecycle.deprecationDate;

  const dispatched = () => {
    const decision = resolveMobileCloudDispatch({
      selection: modelKey,
      message: 'Summarize the plan we agreed.',
      subscriptionTier: 'max',
    });
    return decision.status === 'selected' ? decision.modelKey : null;
  };

  afterEach(() => {
    lifecycle.deprecationDate = published;
  });

  it('dispatches the pick while it is served', () => {
    expect(dispatched()).toBe(modelKey);
  });

  it('does not dispatch it past its date, though mobile passes no retired list', () => {
    lifecycle.deprecationDate = '2020-01-01';
    expect([...modelsPastDeprecationDate()]).toEqual([modelKey]);
    expect(dispatched()).not.toBe(modelKey);
  });
});
