import { describe, expect, it, vi } from 'vitest';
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
vi.mock('@/features/admin/components/SupportTicketQueuePanel', () => ({
  default: ({
    scope,
  }: {
    scope?: { canEscalate: boolean; canRecover: boolean; accountsPath: string };
  }) => (
    <div
      data-stub="ticketQueue"
      data-escalate={String(scope?.canEscalate)}
      data-recover={String(scope?.canRecover)}
      data-accounts={scope?.accountsPath}
    />
  ),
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
  support: ['overview', 'accountLookup', 'feedbackInbox', 'ticketQueue'],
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
    'serviceHealth',
    'serviceDashboards',
    'routingHealth',
    'killSwitches',
    'platformLevers',
    'settingsRegistry',
  ],
  engineering: [
    'overview',
    'featureFlags',
    'flagMaintenance',
    'routingHealth',
    'modelRollout',
    'routingControl',
    'killSwitches',
    'platformLevers',
    'testAccounts',
    'costOperations',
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

  it('offers Support neither escalation nor access recovery, and sends its account links to its own page', () => {
    const html = renderToStaticMarkup(<StaffRoleShell role="support" />);
    expect(html).toContain('data-escalate="false"');
    expect(html).toContain('data-recover="false"');
    expect(html).toContain('data-accounts="/admin/staff/support"');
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
