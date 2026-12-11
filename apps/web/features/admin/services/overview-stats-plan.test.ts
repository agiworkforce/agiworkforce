import { describe, expect, it } from 'vitest';

import {
  CAPABILITIES,
  ROLE_CAPABILITIES,
  STAFF_ROLES,
  roleHasCapability,
  type Capability,
  type StaffRole,
} from '@/features/admin/lib/staff-capabilities';

import { planOverview, sectionsOf } from './overview-stats-plan';

const roleHolds = (role: StaffRole) => (capability: Capability) =>
  roleHasCapability(role, capability);
const ceoHolds = () => true;

function planFor(role: StaffRole) {
  return planOverview(roleHolds(role), false);
}

describe('planOverview', () => {
  it('opens every statistic to the CEO, security included', () => {
    const plan = planOverview(ceoHolds, true);
    expect(sectionsOf(plan)).toEqual(['people', 'usage', 'money', 'broken']);
    expect(plan.usage).toEqual(['plan', 'model', 'provider', 'surface']);
    expect([...plan.broken].sort()).toEqual(
      ['jobs', 'routing', 'security', 'services', 'support', 'tools'].sort(),
    );
    expect(plan.money).toEqual({ revenue: true, providerCost: true });
  });

  it('gives the Analyst every aggregate except security, which no staff capability covers', () => {
    const plan = planFor('analyst');
    expect(plan.usage).toEqual(['plan', 'model', 'provider', 'surface']);
    expect(plan.people).toEqual({ accounts: true, active: true, retention: true });
    expect(plan.money).toEqual({ revenue: true, providerCost: true });
    expect(plan.broken.has('security')).toBe(false);
    expect(plan.broken.size).toBe(5);
  });

  it('opens the device and operating-system breakdown to roles that read everything and no other', () => {
    expect(planOverview(ceoHolds, true).clientUsage).toEqual(['deviceClass', 'os']);
    expect(planFor('analyst').clientUsage).toEqual(['deviceClass', 'os']);
    for (const role of ['support', 'finance', 'operations', 'engineering'] as const) {
      expect(planFor(role).clientUsage).toEqual([]);
    }
    expect(planFor('engineering').usage).toEqual(['model', 'provider']);
  });

  it('gives Support its queue and nothing about money, usage or health', () => {
    const plan = planFor('support');
    expect(sectionsOf(plan)).toEqual(['broken']);
    expect([...plan.broken]).toEqual(['support']);
    expect(plan.money).toEqual({ revenue: false, providerCost: false });
    expect(plan.people.accounts).toBe(false);
  });

  it('gives Finance revenue, provider cost and the account split, but no usage or health', () => {
    const plan = planFor('finance');
    expect(sectionsOf(plan)).toEqual(['people', 'money']);
    expect(plan.people).toEqual({ accounts: true, active: false, retention: false });
    expect(plan.money).toEqual({ revenue: true, providerCost: true });
    expect(plan.usage).toEqual([]);
  });

  it('gives Operations health only', () => {
    const plan = planFor('operations');
    expect(sectionsOf(plan)).toEqual(['broken']);
    expect([...plan.broken].sort()).toEqual(['jobs', 'routing', 'services', 'tools']);
  });

  it('gives Engineering health, routing usage and provider cost without revenue', () => {
    const plan = planFor('engineering');
    expect(sectionsOf(plan)).toEqual(['usage', 'money', 'broken']);
    expect(plan.usage).toEqual(['model', 'provider']);
    expect(plan.money).toEqual({ revenue: false, providerCost: true });
    expect([...plan.broken].sort()).toEqual(['jobs', 'routing', 'services', 'tools']);
  });

  it('is closed to a viewer who holds nothing', () => {
    const plan = planOverview(() => false, false);
    expect(sectionsOf(plan)).toEqual([]);
  });

  it('opens nothing for a role beyond the capabilities the registry gives it', () => {
    // Every capability a role does not hold must leave its plan unchanged: no rule may
    // read a role name, only a capability.
    for (const role of STAFF_ROLES) {
      const extra = CAPABILITIES.filter((name) => !ROLE_CAPABILITIES[role].includes(name));
      const without = planOverview(roleHolds(role), false);
      const stillWithout = planOverview(
        (capability) => !extra.includes(capability) && roleHasCapability(role, capability),
        false,
      );
      expect(stillWithout).toEqual(without);
    }
  });
});
