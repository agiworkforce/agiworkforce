import { describe, expect, it, vi } from 'vitest';
type ModuleFeaturesAdminComponentsSupportTicketQueuePanel =
  typeof import('@/features/admin/components/SupportTicketQueuePanel');
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('server-only', () => ({}));

const stubs = vi.hoisted(() => ({
  stub: (name: string) => () => <div data-stub={name} />,
}));

vi.mock('@/features/admin/components/AccountLookupPanel', () => ({
  default: stubs.stub('accountLookup'),
}));
vi.mock('@/features/admin/components/CostOperationsPanel', () => ({
  default: stubs.stub('costOperations'),
}));
vi.mock('@/features/admin/components/CouncilOperationsPanel', () => ({
  default: ({ links }: { links?: Record<string, string | undefined> }) => (
    <div data-stub="councilOperations" data-links={JSON.stringify(links)} />
  ),
}));
vi.mock('@/features/admin/components/EconomicsSummaryPanel', () => ({
  default: stubs.stub('economics'),
}));
vi.mock('@/features/admin/components/FeatureFlagsPanel', () => ({
  default: stubs.stub('featureFlags'),
}));
vi.mock('@/features/admin/components/FeedbackInboxPanel', () => ({
  default: stubs.stub('feedbackInbox'),
}));
vi.mock('@/features/admin/components/FlagMaintenancePanel', () => ({
  default: stubs.stub('flagMaintenance'),
}));
vi.mock('@/features/admin/components/FreeProgramPanel', () => ({
  default: ({ readOnly }: { readOnly?: boolean }) => (
    <div data-stub="freeProgram" data-read-only={String(readOnly)} />
  ),
}));
vi.mock('@/features/admin/components/ImprovementSummaryPanel', () => ({
  default: stubs.stub('improvement'),
}));
vi.mock('@/features/admin/components/KillSwitchesPanel', () => ({
  default: stubs.stub('killSwitches'),
}));
vi.mock('@/features/admin/components/ModelRolloutPanel', () => ({
  default: stubs.stub('modelRollout'),
}));
vi.mock('@/features/admin/components/OverviewStatsPanel', () => ({
  default: stubs.stub('overview'),
}));
vi.mock('@/features/admin/components/PlatformLeversPanel', () => ({
  default: stubs.stub('platformLevers'),
}));
vi.mock('@/features/admin/components/ProductMetricsPanel', () => ({
  default: stubs.stub('productMetrics'),
}));
vi.mock('@/features/admin/components/RouteEconomicsPanel', () => ({
  default: stubs.stub('routeEconomics'),
}));
vi.mock('@/features/admin/components/RoutingControlPanel', () => ({
  default: stubs.stub('routingControl'),
}));
vi.mock('@/features/admin/components/RoutingHealthPanel', () => ({
  default: stubs.stub('routingHealth'),
}));
vi.mock('@/features/admin/components/ServiceDashboardsPanel', () => ({
  default: stubs.stub('serviceDashboards'),
}));
vi.mock('@/features/admin/components/ServiceHealthPanel', () => ({
  default: stubs.stub('serviceHealth'),
}));
vi.mock('@/features/admin/components/SupportTicketQueuePanel', async (importOriginal) => ({
  ...(await importOriginal<ModuleFeaturesAdminComponentsSupportTicketQueuePanel>()),
  default: stubs.stub('ticketQueue'),
}));
vi.mock('@/features/admin/components/TestAccountsPanel', () => ({
  default: stubs.stub('testAccounts'),
}));
vi.mock('@/features/admin/components/UpgradeAccessPanel', () => ({
  default: ({ switchReadOnly }: { switchReadOnly?: boolean }) => (
    <div data-stub="upgradeAccess" data-switch-read-only={String(switchReadOnly)} />
  ),
}));
vi.mock('@/features/admin/components/UsagePromotionsPanel', () => ({
  default: ({ readOnly }: { readOnly?: boolean }) => (
    <div data-stub="usagePromotions" data-read-only={String(readOnly)} />
  ),
}));

import {
  ROLE_CAPABILITIES,
  STAFF_ROLES,
  type StaffRole,
} from '@/features/admin/lib/staff-capabilities';
import { STAFF_PANEL_IDS, STAFF_PANELS } from '@/features/admin/lib/staff-role-panels';
import StaffRoleShell from '../StaffRoleShell';

function drawn(role: StaffRole): string[] {
  const html = renderToStaticMarkup(<StaffRoleShell role={role} />);
  return [...html.matchAll(/data-panel="([A-Za-z]+)"/g)].map((match) => match[1] as string);
}

const EXPECTED: Record<StaffRole, string[]> = {
  support: ['overview', 'accountLookup', 'feedbackInbox', 'ticketQueue', 'improvement'],
  finance: [
    'overview',
    'accountLookup',
    'economics',
    'routeEconomics',
    'costOperations',
    'refunds',
    'freeProgram',
    'upgradeAccess',
    'usagePromotions',
    'settingsRegistry',
  ],
  operations: [
    'overview',
    'improvement',
    'serviceHealth',
    'serviceDashboards',
    'routingHealth',
    'councilOperations',
    'killSwitches',
    'platformLevers',
    'settingsRegistry',
  ],
  engineering: [
    'overview',
    'improvement',
    'featureFlags',
    'flagMaintenance',
    'routingHealth',
    'modelRollout',
    'routingControl',
    'killSwitches',
    'platformLevers',
    'testAccounts',
    'costOperations',
    'councilOperations',
    'serviceHealth',
    'settingsRegistry',
  ],
  analyst: ['overview', 'productMetrics', 'economics', 'routeEconomics', 'costOperations'],
};

describe('a role page draws exactly the panels its role holds', () => {
  it.each(STAFF_ROLES)('%s', (role) => {
    expect(drawn(role)).toEqual(EXPECTED[role]);
  });

  it.each(STAFF_ROLES)('%s draws no panel whose capability it lacks', (role) => {
    for (const id of drawn(role)) {
      for (const capability of STAFF_PANELS[id as (typeof STAFF_PANEL_IDS)[number]].requires) {
        expect(ROLE_CAPABILITIES[role], `${role} ${id}`).toContain(capability);
      }
    }
  });

  it('marks the plan panels read-only for Finance, which reads plans but never sets them', () => {
    const html = renderToStaticMarkup(<StaffRoleShell role="finance" />);
    expect(html).toContain('data-stub="freeProgram" data-read-only="true"');
    expect(html).toContain('data-stub="usagePromotions" data-read-only="true"');
    expect(html).toContain('data-stub="upgradeAccess" data-switch-read-only="true"');
  });

  it('links the council panel only to controls the same page draws', () => {
    const linksOf = (role: StaffRole) => {
      const page = new DOMParser().parseFromString(
        renderToStaticMarkup(<StaffRoleShell role={role} />),
        'text/html',
      );
      const links = page
        .querySelector('[data-stub="councilOperations"]')
        ?.getAttribute('data-links');
      for (const href of Object.values(JSON.parse(links ?? '{}') as Record<string, string>)) {
        expect(page.querySelector(href), `${role} ${href}`).not.toBeNull();
      }
      return JSON.parse(links ?? '{}') as Record<string, string>;
    };
    expect(Object.keys(linksOf('engineering'))).toEqual([
      'killSwitches',
      'featureFlags',
      'settings',
    ]);
    expect(Object.keys(linksOf('operations'))).toEqual(['killSwitches', 'settings']);
  });

  it('links Finance to the refunds page', () => {
    expect(renderToStaticMarkup(<StaffRoleShell role="finance" />)).toContain(
      'href="/admin/refunds"',
    );
  });

  it('puts no chat content on any page: no panel reads conversations', () => {
    for (const role of STAFF_ROLES) {
      for (const id of drawn(role)) {
        for (const route of STAFF_PANELS[id as (typeof STAFF_PANEL_IDS)[number]].routes) {
          expect(route).not.toMatch(/conversation|messages|chat/i);
        }
      }
    }
  });
});
