import {
  OVERVIEW_SECTIONS,
  type OverviewSection,
} from '@agiworkforce/cloud-contracts/staff-console';

import type { Capability } from '@/features/admin/lib/staff-capabilities';

import type { BrokenPart } from './broken-rollup';
import { CLIENT_DIMENSIONS, type ClientDimension, type UsageDimension } from './usage-breakdown';

/**
 * Which statistics a viewer may read, decided before any of them is queried so a
 * figure the viewer may not see is never read, let alone returned and stripped. Every
 * rule names the capabilities that open it; a statistic added later is closed to
 * everyone but the CEO until a rule here opens it.
 */
export type Holds = (capability: Capability) => boolean;

export interface OverviewPlan {
  readonly people: {
    readonly accounts: boolean;
    readonly active: boolean;
    readonly retention: boolean;
  };
  readonly usage: readonly UsageDimension[];
  /** Advisory device class and operating system (D-2026-12-08-14); consented analytics events only. */
  readonly clientUsage: readonly ClientDimension[];
  readonly money: { readonly revenue: boolean; readonly providerCost: boolean };
  readonly broken: ReadonlySet<BrokenPart>;
}

const holdsAny = (holds: Holds, capabilities: readonly Capability[]): boolean =>
  capabilities.some((capability) => holds(capability));

export function planOverview(holds: Holds, isCeo: boolean): OverviewPlan {
  const everything = holds('overview.all');
  const usage: UsageDimension[] = [];
  if (everything) usage.push('plan');
  if (holdsAny(holds, ['overview.all', 'overview.routing'])) usage.push('model', 'provider');
  if (everything) usage.push('surface');
  const clientUsage: ClientDimension[] = everything ? [...CLIENT_DIMENSIONS] : [];

  const broken = new Set<BrokenPart>();
  if (holdsAny(holds, ['overview.all', 'overview.health', 'overview.routing'])) {
    broken.add('tools');
  }
  if (holdsAny(holds, ['overview.all', 'overview.health'])) {
    broken.add('services');
    broken.add('jobs');
  }
  if (holdsAny(holds, ['overview.all', 'health.read'])) broken.add('routing');
  if (holdsAny(holds, ['overview.all', 'overview.support'])) broken.add('support');
  // No staff capability covers security telemetry: it is the CEO's alone.
  if (isCeo) broken.add('security');

  return {
    people: {
      accounts: holdsAny(holds, ['overview.all', 'overview.money']),
      active: everything,
      retention: everything,
    },
    usage,
    clientUsage,
    money: {
      revenue: holds('economics.read'),
      providerCost: holds('economics.provider_cost'),
    },
    broken,
  };
}

export { OVERVIEW_SECTIONS, type OverviewSection };

export function isOverviewSection(value: string): value is OverviewSection {
  return (OVERVIEW_SECTIONS as readonly string[]).includes(value);
}

/** The sections a plan opens at all; a section absent here answers 404 when asked for by name. */
export function sectionsOf(plan: OverviewPlan): OverviewSection[] {
  const sections: OverviewSection[] = [];
  if (plan.people.accounts || plan.people.active || plan.people.retention) sections.push('people');
  if (plan.usage.length > 0 || plan.clientUsage.length > 0) sections.push('usage');
  if (plan.money.revenue || plan.money.providerCost) sections.push('money');
  if (plan.broken.size > 0) sections.push('broken');
  return sections;
}
