import {
  adminRouteKey,
  operatorViewKey,
  roleHasCapability,
  type Capability,
  type StaffRole,
} from './staff-capabilities';

/**
 * What each role's page is made of. A panel is drawn only when the role holds every
 * capability it requires, and every route it reads is listed so a test can check the
 * role holds the capability that route needs: a panel that would draw and then fail on
 * a refusal is a defect, and so is a panel drawn for a role the server would not answer.
 * The server enforces each route; this table decides only what is offered.
 */
export const STAFF_PANEL_IDS = [
  'overview',
  'accountLookup',
  'feedbackInbox',
  'ticketQueue',
  'improvement',
  'economics',
  'routeEconomics',
  'costOperations',
  'productMetrics',
  'refunds',
  'freeProgram',
  'upgradeAccess',
  'usagePromotions',
  'serviceHealth',
  'serviceDashboards',
  'routingHealth',
  'councilOperations',
  'killSwitches',
  'platformLevers',
  'featureFlags',
  'flagMaintenance',
  'modelRollout',
  'routingControl',
  'testAccounts',
  'settingsRegistry',
] as const;

export type StaffPanelId = (typeof STAFF_PANEL_IDS)[number];

export interface StaffPanelEntry {
  readonly id: StaffPanelId;
  /** Every one must be held for the panel to be drawn. */
  readonly requires: readonly Capability[];
  /** The registry key of each route the panel reads on load. */
  readonly routes: readonly string[];
  /** The panel's file under `features/admin/components`, which a test reads for the paths it names. */
  readonly file: string | null;
}

const get = (route: string) => adminRouteKey('GET', route);

export const STAFF_PANELS: Readonly<Record<StaffPanelId, StaffPanelEntry>> = {
  overview: {
    id: 'overview',
    requires: ['overview.view'],
    routes: [get('admin/overview')],
    file: 'OverviewStatsPanel.tsx',
  },
  accountLookup: {
    id: 'accountLookup',
    requires: ['account.lookup_billing'],
    routes: [operatorViewKey('account')],
    file: 'AccountLookupPanel.tsx',
  },
  feedbackInbox: {
    id: 'feedbackInbox',
    requires: ['feedback.read'],
    routes: [operatorViewKey('feedback')],
    file: 'FeedbackInboxPanel.tsx',
  },
  ticketQueue: {
    id: 'ticketQueue',
    requires: ['tickets.manage'],
    routes: ['GET /api/support/staff/tickets'],
    file: 'SupportTicketQueuePanel.tsx',
  },
  improvement: {
    id: 'improvement',
    requires: ['improvement.read'],
    routes: [get('admin/improvement')],
    file: 'ImprovementSummaryPanel.tsx',
  },
  economics: {
    id: 'economics',
    requires: ['economics.read'],
    routes: [get('admin/economics')],
    file: 'EconomicsSummaryPanel.tsx',
  },
  routeEconomics: {
    id: 'routeEconomics',
    requires: ['economics.read'],
    routes: [get('admin/route-economics')],
    file: 'RouteEconomicsPanel.tsx',
  },
  costOperations: {
    id: 'costOperations',
    requires: ['economics.provider_cost'],
    routes: [get('admin/cost-operations')],
    file: 'CostOperationsPanel.tsx',
  },
  productMetrics: {
    id: 'productMetrics',
    requires: ['overview.all'],
    routes: [get('admin/product-metrics')],
    file: 'ProductMetricsPanel.tsx',
  },
  refunds: {
    id: 'refunds',
    requires: ['billing.refund_read'],
    routes: [],
    file: null,
  },
  freeProgram: {
    id: 'freeProgram',
    requires: ['plans.read'],
    routes: [get('admin/free-program')],
    file: 'FreeProgramPanel.tsx',
  },
  upgradeAccess: {
    id: 'upgradeAccess',
    requires: ['plans.read', 'upgrade_codes.manage'],
    routes: [get('admin/upgrade-access'), get('admin/upgrade-access/codes')],
    file: 'UpgradeAccessPanel.tsx',
  },
  usagePromotions: {
    id: 'usagePromotions',
    requires: ['plans.read'],
    routes: [get('admin/usage-promotions')],
    file: 'UsagePromotionsPanel.tsx',
  },
  serviceHealth: {
    id: 'serviceHealth',
    requires: ['health.read'],
    routes: [get('admin/service-health')],
    file: 'ServiceHealthPanel.tsx',
  },
  serviceDashboards: {
    id: 'serviceDashboards',
    requires: ['health.read'],
    routes: [get('admin/service-dashboards')],
    file: 'ServiceDashboardsPanel.tsx',
  },
  routingHealth: {
    id: 'routingHealth',
    requires: ['health.read'],
    routes: [get('admin/routing-health')],
    file: 'RoutingHealthPanel.tsx',
  },
  councilOperations: {
    id: 'councilOperations',
    requires: ['health.read'],
    routes: [get('admin/council')],
    file: 'CouncilOperationsPanel.tsx',
  },
  killSwitches: {
    id: 'killSwitches',
    requires: ['levers.manage'],
    routes: [get('admin/feature-flags/kill-switches')],
    file: 'KillSwitchesPanel.tsx',
  },
  platformLevers: {
    id: 'platformLevers',
    requires: ['levers.manage'],
    routes: [get('admin/platform-levers')],
    file: 'PlatformLeversPanel.tsx',
  },
  featureFlags: {
    id: 'featureFlags',
    requires: ['flags.read', 'flags.manage'],
    routes: [get('admin/feature-flags'), get('admin/feature-flags/[key]')],
    file: 'FeatureFlagsPanel.tsx',
  },
  flagMaintenance: {
    id: 'flagMaintenance',
    requires: ['flags.read', 'flags.manage'],
    routes: [get('admin/feature-flags/stale')],
    file: 'FlagMaintenancePanel.tsx',
  },
  modelRollout: {
    id: 'modelRollout',
    requires: ['model_routing.read'],
    routes: [get('admin/model-rollout')],
    file: 'ModelRolloutPanel.tsx',
  },
  routingControl: {
    id: 'routingControl',
    requires: ['model_routing.read'],
    routes: [get('admin/routing')],
    file: 'RoutingControlPanel.tsx',
  },
  testAccounts: {
    id: 'testAccounts',
    requires: ['test_account.manage'],
    routes: [get('admin/test-accounts')],
    file: 'TestAccountsPanel.tsx',
  },
  settingsRegistry: {
    id: 'settingsRegistry',
    requires: ['settings.view'],
    routes: [get('admin/settings')],
    file: 'SettingsRegistryPanel.tsx',
  },
};

/**
 * The panels each role's page is built from, in the order they appear. Curated rather
 * than derived from capabilities, because a role may hold the capability for a panel
 * that does not belong on its page (the Analyst reads flags but its page is statistics).
 */
export const ROLE_PANELS: Readonly<Record<StaffRole, readonly StaffPanelId[]>> = {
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

/** The panels a role's page draws: its curated list, minus any whose capabilities the role does not hold. */
export function panelsForRole(role: StaffRole): StaffPanelEntry[] {
  return ROLE_PANELS[role]
    .map((id) => STAFF_PANELS[id])
    .filter((panel) => panel.requires.every((capability) => roleHasCapability(role, capability)));
}
