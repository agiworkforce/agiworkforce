import type { ReactNode } from 'react';

import AccountLookupPanel from '@/features/admin/components/AccountLookupPanel';
import CostOperationsPanel from '@/features/admin/components/CostOperationsPanel';
import CouncilOperationsPanel, {
  type CouncilControlLinks,
} from '@/features/admin/components/CouncilOperationsPanel';
import EconomicsSummaryPanel from '@/features/admin/components/EconomicsSummaryPanel';
import FeatureFlagsPanel from '@/features/admin/components/FeatureFlagsPanel';
import FeedbackInboxPanel from '@/features/admin/components/FeedbackInboxPanel';
import FlagMaintenancePanel from '@/features/admin/components/FlagMaintenancePanel';
import FreeProgramPanel from '@/features/admin/components/FreeProgramPanel';
import ImprovementSummaryPanel from '@/features/admin/components/ImprovementSummaryPanel';
import KillSwitchesPanel from '@/features/admin/components/KillSwitchesPanel';
import ModelRolloutPanel from '@/features/admin/components/ModelRolloutPanel';
import OverviewStatsPanel from '@/features/admin/components/OverviewStatsPanel';
import PlatformLeversPanel from '@/features/admin/components/PlatformLeversPanel';
import ProductMetricsPanel from '@/features/admin/components/ProductMetricsPanel';
import RoutingControlPanel from '@/features/admin/components/RoutingControlPanel';
import RouteEconomicsPanel from '@/features/admin/components/RouteEconomicsPanel';
import RoutingHealthPanel from '@/features/admin/components/RoutingHealthPanel';
import ServiceDashboardsPanel from '@/features/admin/components/ServiceDashboardsPanel';
import SettingsRegistryPanel from '@/features/admin/components/SettingsRegistryPanel';
import ServiceHealthPanel from '@/features/admin/components/ServiceHealthPanel';
import SupportTicketQueuePanel from '@/features/admin/components/SupportTicketQueuePanel';
import TestAccountsPanel from '@/features/admin/components/TestAccountsPanel';
import UpgradeAccessPanel from '@/features/admin/components/UpgradeAccessPanel';
import UsagePromotionsPanel from '@/features/admin/components/UsagePromotionsPanel';
import { staffAccountsPage } from '@/features/admin/lib/account-links';
import { panelsForRole, type StaffPanelId } from '@/features/admin/lib/staff-role-panels';
import { roleHasCapability, type StaffRole } from '@/features/admin/lib/staff-capabilities';
import { PageTitle } from '@shared/components/PaneTitle';

const ROLE_TITLE: Record<StaffRole, string> = {
  support: 'Support',
  finance: 'Finance',
  operations: 'Operations',
  engineering: 'Engineering',
  analyst: 'Analyst',
};

const ROLE_SUMMARY: Record<StaffRole, string> = {
  support: 'Look up an account, answer feedback and tickets, and reset usage within your limit.',
  finance: 'Money in and out: economics, refunds, credit grants, plans and upgrade codes.',
  operations: 'Service health, routing health, kill switches and the platform levers.',
  engineering: 'Flags, routing, kill switches, levers, test accounts and provider cost.',
  analyst: 'Aggregate statistics only: usage, retention, economics and cost.',
};

const REFUNDS_PATH = '/admin/refunds';
const SUPPORT_REFUND_REVIEW_PATH = '/admin/support/refunds';

/** The panels that control Council, linked only where this role's page draws them. */
function councilControlLinks(role: StaffRole): CouncilControlLinks {
  const drawn = new Set(panelsForRole(role).map((panel) => panel.id));
  const anchor = (id: StaffPanelId) => (drawn.has(id) ? `#${id}` : undefined);
  return {
    killSwitches: anchor('killSwitches'),
    featureFlags: anchor('featureFlags'),
    settings: anchor('settingsRegistry'),
  };
}

function panelFor(id: StaffPanelId, role: StaffRole): ReactNode {
  switch (id) {
    case 'overview':
      return <OverviewStatsPanel />;
    case 'accountLookup':
      return <AccountLookupPanel />;
    case 'feedbackInbox':
      return <FeedbackInboxPanel accounts={staffAccountsPage(role)} />;
    case 'ticketQueue':
      return <SupportTicketQueuePanel />;
    case 'improvement':
      return <ImprovementSummaryPanel />;
    case 'economics':
      return <EconomicsSummaryPanel />;
    case 'routeEconomics':
      return <RouteEconomicsPanel />;
    case 'costOperations':
      return <CostOperationsPanel />;
    case 'productMetrics':
      return <ProductMetricsPanel />;
    case 'refunds':
      return (
        <div className="flex flex-wrap gap-2">
          <a
            href={REFUNDS_PATH}
            className="self-start rounded-md border border-border px-4 py-1.5 text-sm transition-colors hover:bg-muted"
          >
            Refunds and disputes
          </a>
          <a
            href={SUPPORT_REFUND_REVIEW_PATH}
            className="self-start rounded-md border border-border px-4 py-1.5 text-sm transition-colors hover:bg-muted"
          >
            Support refund reviews
          </a>
        </div>
      );
    case 'freeProgram':
      return <FreeProgramPanel readOnly={!roleHasCapability(role, 'plans.manage')} />;
    case 'upgradeAccess':
      return <UpgradeAccessPanel switchReadOnly={!roleHasCapability(role, 'plans.manage')} />;
    case 'usagePromotions':
      return <UsagePromotionsPanel readOnly={!roleHasCapability(role, 'plans.manage')} />;
    case 'serviceHealth':
      return <ServiceHealthPanel />;
    case 'serviceDashboards':
      return <ServiceDashboardsPanel />;
    case 'routingHealth':
      return <RoutingHealthPanel />;
    case 'councilOperations':
      return <CouncilOperationsPanel links={councilControlLinks(role)} />;
    case 'killSwitches':
      return <KillSwitchesPanel />;
    case 'platformLevers':
      return <PlatformLeversPanel />;
    case 'featureFlags':
      return <FeatureFlagsPanel />;
    case 'flagMaintenance':
      return <FlagMaintenancePanel />;
    case 'modelRollout':
      return <ModelRolloutPanel />;
    case 'routingControl':
      return <RoutingControlPanel />;
    case 'testAccounts':
      return <TestAccountsPanel />;
    case 'settingsRegistry':
      return <SettingsRegistryPanel />;
  }
}

/**
 * The page a role lands on: the panels its role holds the capabilities for, read from
 * `staff-role-panels` so the page cannot offer what the server would refuse. A panel
 * whose capability the role lacks is not rendered, and the route behind it answers 404.
 */
export default function StaffRoleShell({ role }: { role: StaffRole }) {
  const panels = panelsForRole(role);

  return (
    <main id="main-content" className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-10">
      <div>
        <PageTitle>{ROLE_TITLE[role]}</PageTitle>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{ROLE_SUMMARY[role]}</p>
      </div>
      {panels.map((panel) => (
        <div
          key={panel.id}
          id={panel.id}
          data-panel={panel.id}
          className="flex min-w-0 flex-col gap-4"
        >
          {panelFor(panel.id, role)}
        </div>
      ))}
    </main>
  );
}
