import { describe, expect, it } from 'vitest';

import type { Capability } from '@/features/admin/lib/staff-capabilities';

import type { OperatorCosts } from './operator-cost-metrics';
import { filterCosts } from './operator-field-filters';

const COSTS = {
  windows: [
    {
      days: 7,
      from: 'a',
      to: 'b',
      cogs: {
        providerCostCents: 100,
        absorbedProviderCostCents: 3,
        cacheReadUnits: 7,
        cacheWriteUnits: 1,
        compactionSavedUnits: 2,
        cacheSavingsCents: 4,
        cacheWritePremiumCents: 5,
        billedCents: 900,
        stripeFeeCents: 30,
        refundCents: 5,
        chargebackCents: 1,
        chargebackReserveCents: 1,
        discountCents: 2,
        supportAdjustmentCents: 0,
        taxCents: 70,
        grossMarginCents: 800,
        storeCommissionCents: 9,
        uncollectedCents: 0,
        // A field a service adds later, in no list: nobody reads it until it is placed.
        futureRevenueField: 12345,
      },
      tasks: {
        deliveredTasks: 1,
        deliveredTaskCostCents: 10,
        costPerDeliveredTaskCents: 10,
        repeatedTasks: 0,
        repeatCostCents: 0,
        undeliveredEvents: 0,
        undeliveredCostCents: 0,
        unattributedCostCents: 0,
        stoppedTasks: 0,
        stoppedCostCents: 0,
        futureTaskField: 'x',
      },
      activeAccounts: 1,
      costPerActiveAccountCents: 100,
      costWithNoAccountCents: 0,
      futureWindowField: 'y',
    },
  ],
  organizations: [
    {
      organizationId: 'org_1',
      organizationName: 'Acme',
      billingState: 'active',
      ceilingSource: 'plan',
      ceilingMicrousd: 1,
      settledMicrousd: 2,
      heldMicrousd: 0,
      usedPct: 50,
      highestAlertPct: null,
      providerCostCents: 50,
      membersWithSpend: 2,
      topMembers: [{ userId: 'user_1', settledMicrousd: 1, heldMicrousd: 0, requestCount: 1 }],
      futureOrgField: 'z',
    },
  ],
} as unknown as OperatorCosts;

const holds =
  (...names: Capability[]) =>
  (capability: Capability) =>
    names.includes(capability);

describe('filterCosts', () => {
  it('gives a provider-cost role the cost fields and none of the revenue fields', () => {
    const { windows, organizations } = filterCosts(COSTS, holds('economics.provider_cost'));
    const cogs = windows[0]?.cogs as Record<string, unknown>;
    expect(Object.keys(cogs).sort()).toEqual(
      [
        'providerCostCents',
        'absorbedProviderCostCents',
        'cacheReadUnits',
        'cacheWriteUnits',
        'compactionSavedUnits',
        'cacheSavingsCents',
        'cacheWritePremiumCents',
      ].sort(),
    );
    expect(Object.keys(organizations[0] as object).sort()).toEqual(
      ['organizationId', 'organizationName', 'providerCostCents', 'membersWithSpend'].sort(),
    );
  });

  it('gives an economics role the revenue fields too', () => {
    const { windows, organizations } = filterCosts(COSTS, holds('economics.read'));
    const cogs = windows[0]?.cogs as Record<string, unknown>;
    expect(cogs).toHaveProperty('billedCents', 900);
    expect(cogs).toHaveProperty('grossMarginCents', 800);
    expect(organizations[0]).toHaveProperty('settledMicrousd', 2);
    expect(organizations[0]).toHaveProperty('topMembers');
  });

  it('copies nothing it was not told to: a field no list names reaches no role', () => {
    for (const role of [holds('economics.provider_cost'), holds('economics.read')]) {
      const json = JSON.stringify(filterCosts(COSTS, role));
      for (const unlisted of [
        'futureRevenueField',
        'futureTaskField',
        'futureWindowField',
        'futureOrgField',
      ]) {
        expect(json).not.toContain(unlisted);
      }
    }
  });

  it('builds a new object, not the one the service returned', () => {
    const result = filterCosts(COSTS, holds('economics.read'));
    expect(result).not.toBe(COSTS);
    expect(result.windows[0]).not.toBe(COSTS.windows[0]);
  });
});
