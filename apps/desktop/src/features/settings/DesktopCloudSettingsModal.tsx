/**
 * DesktopCloudSettingsModal
 *
 * Renders the shared @agiworkforce/ui SettingsModal shell for desktop CLOUD mode.
 * Pattern mirrors apps/web/features/settings/components/WebSettingsModal.tsx:
 *   - sectionContent maps section keys → existing desktop tab components (fully wired, IPC/store-backed)
 *   - A DesktopSettingsDataAdapter bridges the Cloud connectors and managed
 *     skills APIs into the SettingsDataAdapter contract, so the shared
 *     Connectors and Skills panels render real account-owned data.
 *
 * LOCAL mode: NOT used here. App.tsx continues to render SettingsPanel for local mode.
 * CLOUD mode: App.tsx swaps in this component so web + desktop share the same modal shell.
 *
 * Section coverage:
 *   general      → GeneralTab (theme, hotkey, onboarding restart)
 *   account      → AccountTab (cloud identity, plan, credits, and sign-out)
 *   privacy      → PrivacyTab cloud scope (account data, app telemetry, governance)
 *   memory       → MemoryTab  (MemoryEditor from unified-chat)
 *   connectors   → built-in ConnectorsPanel (adapter-driven from api/cloudConnectors.ts.
 *                  a real client of web's /api/connectors, NOT local Tauri connector state;
 *                  see stores/connectorsStore.ts for the separate LOCAL-mode gallery)
 *   skills       → built-in SkillsPanel    (adapter-driven from skillMarketplaceStore)
 *   billing      → DesktopBillingSection   (minimal wired panel, see below)
 *   usage        → DesktopUsageSection     (wraps existing UsageDashboard)
 *   capabilities → DesktopCapabilitiesSection (feature flags + agent mode knobs)
 *
 * Every account section here is now served to Desktop's device bearer and
 * rendered INLINE from `api/cloudAccountSettings.ts`: profile, safety,
 * notifications, Reflect, time and focus, team, security, archived chats,
 * shared links, and the account controls (including active sessions). None of
 * them open a webview gated on a Clerk browser cookie this app never holds,
 * which is what used to let a section land silently on `/login` while the app
 * showed the user as signed in.
 *
 * Four sections are not inline API renders, for stated reasons rather than
 * convenience:
 *   plugins → installation is a web account flow; the section opens
 *             `/settings/plugins` in the system browser, see
 *             `cloud/CloudPluginsSection.tsx`.
 *   referrals → the invite link, friend progress and bonus credits are a web
 *               account page; the section opens `/settings/referrals` in the
 *               system browser, see `cloud/CloudReferralsSection.tsx`.
 *   slack    → adding the Slack app is a Slack OAuth flow in the browser;
 *              the section opens `/settings/slack` in the system browser,
 *              see `cloud/CloudSlackSection.tsx`.
 *   security → the READ half (2FA status, recent activity) is inline; only
 *              Clerk-owned credential enrollment stays bridged, with the
 *              explicit re-auth affordance.
 *
 * `CloudBridgedSection` therefore survives for exactly that one credential
 * flow. Device-only appearance, voice, and model-key settings remain in Local
 * settings and are never blended into the Cloud boundary.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SETTINGS_NAV_GROUPS_WEB, SettingsModal } from '@agiworkforce/ui';
import { toast } from 'sonner';
import type {
  SettingsDataAdapter,
  SettingsSkill,
  SettingsConnector,
  ConnectedConnector,
  SettingsNavGroupResolved,
} from '@agiworkforce/ui';
import { Archive, Brain, Laptop, Link2, MonitorSmartphone } from 'lucide-react';

import { CONNECTORS } from '../connectors/connectorDefinitions';
import {
  listConnectors as fetchCloudConnectorState,
  connectConnector as apiConnectConnector,
  createCustomConnector as apiCreateCustomConnector,
  deleteCustomConnector as apiDeleteCustomConnector,
  disconnectConnector as apiDisconnectConnector,
  customConnectorShortId,
  customConnectorSignInUrl,
  getCustomConnectorOAuthRedirectUri,
} from '../../api/cloudConnectors';
import { completeDesktopCloudConnectorInstall } from '../../services/desktopCloudConnectorInstall';
import { listCloudSkills } from '../../api/cloudSkills';
import {
  createDefaultWindowPreferences,
  getDefaultGlobalHotkeyCombo,
  useSettingsStore,
  type Language,
  type GlobalHotkeyPreferences,
} from '../../stores/settingsStore';
import { getCloudUsage, type CloudUsage } from '../../api/cloudApi';
import { openBillingPortal } from '../../lib/stripeCheckout';
import { selectHasCloudAccountSession, selectPlan, useAuthStore } from '../../stores/auth';
import type { SettingsTab } from '../../stores/settingsDialogStore';
import { LEGACY_TAB_MAP } from '../../stores/settingsDialogStore';
import { PLAN_DISPLAY_NAMES } from '../../lib/cloudAccountTypes';
import { useShallow } from 'zustand/react/shallow';
import { WEB_APP_URL } from '../../api/config';
import { openExternalUrl } from '../../utils/navigation';
import { cloudAccountAuth } from '../../services/cloudAccountAuth';
import {
  canUseDesktopCloudAgiWork,
  canUseDesktopCloudCodeExecution,
  canUseDesktopCloudImageGeneration,
} from '../../services/desktopCloudEntitlements';
import {
  assertManagedCloudBoundary,
  captureManagedCloudBoundary,
} from '../../services/managedCloudBoundary';
import {
  canUseBillingPlanCapability,
  formatCredits,
  getBillingPlanPricing,
  getBillingPlanProductLimits,
  managedUsageBucketLabel,
  prepaidCreditsOfUsageSummary,
  usageWindowsOfSummary,
  type BillingPlanLimit,
  type ManagedUsagePurchasedCredits,
  type ManagedUsageSummaryResponse,
} from '@agiworkforce/types';
import type {
  ConnectorConnection,
  ConnectorGrantedPermission,
  MeFeatureFlagsSchema,
} from '@agiworkforce/cloud-contracts';
import { getDesktopSubscriptionOwnerPolicy } from '../../lib/subscriptionOwnership';
import { CreditTopUp } from './CreditTopUp';

type CustomConnectorInput = Parameters<NonNullable<SettingsDataAdapter['addCustomConnector']>>[0];

const SETTINGS_FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const CONNECTOR_FALLBACK_THEME = 'from-primary/20 to-primary/5 text-primary';
const CLOUD_SETTINGS_SECTIONS = new Set([
  'general',
  'account',
  'team',
  'privacy',
  'billing',
  'usage',
  'capabilities',
  'cowork',
  'connections',
  'security',
  'safety',
  'notifications',
  'reflect',
  'time-focus',
  'archived',
  'shared-links',
  'connectors',
  'skills',
  'plugins',
  'memory',
]);

function resolveCloudSettingsSection(tab: SettingsTab): string {
  if (CLOUD_SETTINGS_SECTIONS.has(tab)) return tab;
  const mapped = (LEGACY_TAB_MAP[tab] ?? tab) as string;
  if (mapped === 'models-keys') return 'capabilities';
  return CLOUD_SETTINGS_SECTIONS.has(mapped) ? mapped : 'general';
}

function formatUsageReset(value: string | null): string {
  if (!value) return 'No active reset window';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Reset time unavailable';
  return `Resets ${new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)}`;
}

const CLOUD_HELP_LINKS: readonly { href: string; label: string; description: string }[] = [
  { href: '/docs', label: 'Documentation', description: 'Guides for every surface.' },
  { href: '/help', label: 'Help center', description: 'Answers to common questions.' },
  { href: '/support', label: 'Contact support', description: 'Reach a person about your account.' },
  { href: '/changelog', label: 'Release notes', description: 'What shipped, and when.' },
  { href: '/status', label: 'System status', description: 'Current managed-service availability.' },
  { href: '/legal', label: 'Legal', description: 'Terms, privacy, and related documents.' },
];

async function openExternalHelpLink(href: string): Promise<void> {
  const url = new URL(href, WEB_APP_URL);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  await openExternalUrl(url.toString());
}

function CloudHelpLinks() {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h3 className="text-h5">Help</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Documentation, support, and service status.
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {CLOUD_HELP_LINKS.map(({ href, label, description }) => (
          <li key={href}>
            <button
              type="button"
              onClick={() => void openExternalHelpLink(href)}
              className="w-full rounded-lg border p-3 text-left transition-colors hover:bg-muted/50"
            >
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground">{description}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const DESKTOP_CLOUD_SETTINGS_NAV: SettingsNavGroupResolved[] = SETTINGS_NAV_GROUPS_WEB.map(
  (group) => ({
    ...group,
    items: group.items.flatMap((item) => {
      if (item.key === 'capabilities') {
        return [
          item,
          { key: 'cowork' as const, label: 'Cowork', icon: Laptop },
          { key: 'connections' as const, label: 'Connections', icon: MonitorSmartphone },
          { key: 'memory' as const, label: 'Memory', icon: Brain },
        ];
      }
      if (item.key === 'privacy') {
        return [
          item,
          { key: 'archived' as const, label: 'Archived chats', icon: Archive },
          { key: 'shared-links' as const, label: 'Shared links', icon: Link2 },
        ];
      }
      return [item];
    }),
  }),
);

const LazyGeneralTab = lazy(() =>
  import('./tabs/General').then((m) => ({ default: m.GeneralTab })),
);
const LazyAccountTab = lazy(() =>
  import('./tabs/Account').then((m) => ({ default: m.AccountTab })),
);
const LazyPrivacyTab = lazy(() =>
  import('./tabs/Privacy').then((m) => ({ default: m.PrivacyTab })),
);
const LazyMemoryTab = lazy(() => import('./tabs/Memory').then((m) => ({ default: m.MemoryTab })));
const LazyCoworkTab = lazy(() => import('./tabs/Cowork').then((m) => ({ default: m.CoworkTab })));
const LazyConnectionsTab = lazy(() =>
  import('./tabs/Connections').then((m) => ({ default: m.ConnectionsTab })),
);
const LazyArchivedChats = lazy(() =>
  import('./cloud/CloudArchivedChatsSection').then((m) => ({
    default: m.CloudArchivedChatsSection,
  })),
);
const LazySharedLinks = lazy(() =>
  import('./cloud/CloudSharedLinksSection').then((m) => ({ default: m.CloudSharedLinksSection })),
);
const LazyCloudSecurity = lazy(() =>
  import('./cloud/CloudSecuritySection').then((m) => ({ default: m.CloudSecuritySection })),
);
const LazyCloudProfile = lazy(() =>
  import('./cloud/CloudProfileSection').then((m) => ({ default: m.CloudProfileSection })),
);
const LazyCloudSafety = lazy(() =>
  import('./cloud/CloudSafetySection').then((m) => ({ default: m.CloudSafetySection })),
);
const LazyCloudNotifications = lazy(() =>
  import('./cloud/CloudNotificationsSection').then((m) => ({
    default: m.CloudNotificationsSection,
  })),
);
const LazyCloudReflect = lazy(() =>
  import('./cloud/CloudReflectSection').then((m) => ({ default: m.CloudReflectSection })),
);
const LazyCloudTimeFocus = lazy(() =>
  import('./cloud/CloudTimeFocusSection').then((m) => ({ default: m.CloudTimeFocusSection })),
);
const LazyCloudPlugins = lazy(() =>
  import('./cloud/CloudPluginsSection').then((m) => ({ default: m.CloudPluginsSection })),
);
const LazyCloudTeam = lazy(() =>
  import('./cloud/CloudTeamSection').then((m) => ({ default: m.CloudTeamSection })),
);
const LazyCloudReferrals = lazy(() =>
  import('./cloud/CloudReferralsSection').then((m) => ({ default: m.CloudReferralsSection })),
);
const LazyCloudSlack = lazy(() =>
  import('./cloud/CloudSlackSection').then((m) => ({ default: m.CloudSlackSection })),
);

function DesktopBillingSection({ onOpenPlans }: { onOpenPlans: () => void }) {
  const { plan, subscriptionSource, subscriptionStatus, subscriptionFetchStatus } = useAuthStore(
    useShallow((state) => ({
      plan: state.plan,
      subscriptionSource: state.subscriptionSource,
      subscriptionStatus: state.subscriptionStatus,
      subscriptionFetchStatus: state.subscriptionFetchStatus,
    })),
  );
  const hasCloudAccountSession = useAuthStore(selectHasCloudAccountSession);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const ownerPolicy = getDesktopSubscriptionOwnerPolicy(
    subscriptionSource,
    subscriptionStatus,
    subscriptionFetchStatus === 'succeeded',
  );

  if (!hasCloudAccountSession) {
    return (
      <div className="flex flex-col gap-2">
        <h2 className="text-h4 text-foreground">Billing</h2>
        <p className="text-sm text-muted-foreground">
          Connect this Desktop to AGI Cloud to see your plan and manage your subscription.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-h4 text-foreground">Billing</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Review your plan, billing owner, and available actions.
        </p>
      </div>
      <div className="rounded-lg border border-border bg-card/40 p-5">
        <p className="text-xs text-muted-foreground">Current plan</p>
        <p className="mt-1 text-lg font-semibold text-foreground">
          {plan ? PLAN_DISPLAY_NAMES[plan] : 'Loading…'}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {ownerPolicy.canStartStripePlanChange
            ? 'Upgrades show the exact amount before charging.'
            : ownerPolicy.description}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Billing owner:{' '}
          <span className="font-medium text-foreground">{ownerPolicy.sourceLabel}</span>
        </p>
        {portalError ? (
          <p role="alert" className="mt-3 text-xs text-destructive">
            {portalError}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className={`rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-colors hover:opacity-90 ${SETTINGS_FOCUS_RING}`}
            onClick={onOpenPlans}
          >
            {ownerPolicy.canStartStripePlanChange ? 'Compare or upgrade' : 'View plans'}
          </button>
          {ownerPolicy.canOpenStripePortal ? (
            <button
              type="button"
              className={`rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted ${SETTINGS_FOCUS_RING}`}
              disabled={portalLoading}
              aria-busy={portalLoading || undefined}
              onClick={() => {
                setPortalError(null);
                setPortalLoading(true);
                void openBillingPortal(async () => {
                  await cloudAccountAuth.refreshUserData();
                })
                  .then((error) => {
                    if (error) setPortalError(error);
                  })
                  .catch((error: unknown) => {
                    setPortalError(
                      error instanceof Error ? error.message : 'Could not open billing.',
                    );
                  })
                  .finally(() => setPortalLoading(false));
              }}
            >
              {portalLoading ? 'Opening billing…' : 'Manage subscription'}
            </button>
          ) : null}
        </div>
      </div>
      <CreditTopUp onComparePlans={onOpenPlans} />
    </div>
  );
}

function UsageMeter({
  label,
  value,
  resetAt,
}: {
  label: string;
  value: number;
  resetAt: string | null;
}) {
  const normalizedValue = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;

  return (
    <div className="rounded-lg border border-border bg-card/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-sm tabular-nums text-muted-foreground">
          {`${Math.round(normalizedValue)}% used`}
        </p>
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={`${label} usage`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(normalizedValue)}
      >
        <div
          className="h-full rounded-full bg-primary motion-safe:transition-[width]"
          style={{ width: `${normalizedValue}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{formatUsageReset(resetAt)}</p>
    </div>
  );
}

/** Only bought credits are shown in credits; the plan is the percentages above (owner decision 2026-12-02). */
function AccountPurchasedCredits({ usage }: { usage: ManagedUsageSummaryResponse }) {
  const prepaid = prepaidCreditsOfUsageSummary(usage);
  return prepaid ? <PurchasedCreditsCard purchased={prepaid.purchased} /> : null;
}

function PurchasedCreditsCard({ purchased }: { purchased: ManagedUsagePurchasedCredits }) {
  return (
    <div className="rounded-lg border border-border bg-card/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-foreground">Purchased credits</p>
        <p className="text-sm tabular-nums text-muted-foreground">
          {purchased.remaining === null
            ? 'Balance unavailable'
            : `${formatCredits(purchased.remaining)} left`}
        </p>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {purchased.overage_enabled
          ? 'Spent when a usage limit stops you.'
          : 'Kept apart from your plan. Turn on "Keep going after a usage limit" in web billing to spend them past a limit.'}
      </p>
    </div>
  );
}

function DesktopUsageSection() {
  const [usage, setUsage] = useState<CloudUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestGeneration = useRef(0);

  const refresh = useCallback(async () => {
    const generation = ++requestGeneration.current;
    setLoading(true);
    setError(null);
    try {
      const boundary = captureManagedCloudBoundary('Cloud usage');
      const nextUsage = await getCloudUsage();
      assertManagedCloudBoundary(boundary);
      if (requestGeneration.current === generation) {
        setUsage(nextUsage);
      }
    } catch (cause) {
      if (requestGeneration.current === generation) {
        setError(cause instanceof Error ? cause.message : 'Could not load managed usage.');
      }
    } finally {
      if (requestGeneration.current === generation) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-h4 text-foreground">Usage</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Managed Cloud allowance and rolling safety windows. Exact private ledger operands stay
          server-side.
        </p>
      </div>
      {loading ? (
        <div
          role="status"
          aria-live="polite"
          className="h-32 rounded-lg bg-muted/40 motion-safe:animate-pulse"
        >
          <span className="sr-only">Loading Cloud usage…</span>
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm text-destructive">{error}</p>
          <button
            type="button"
            className={`mt-3 text-xs font-medium text-foreground underline underline-offset-2 ${SETTINGS_FOCUS_RING}`}
            onClick={() => void refresh()}
          >
            Try again
          </button>
        </div>
      ) : null}
      {!loading && usage ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <UsageMeter
            label={`${
              PLAN_DISPLAY_NAMES[usage.plan_tier as keyof typeof PLAN_DISPLAY_NAMES] ??
              usage.plan_tier
            } plan`}
            value={usage.usage_percentage}
            resetAt={usage.usage_reset_at}
          />
          {usageWindowsOfSummary(usage)?.includes('session') !== false && (
            <UsageMeter
              label="Current 5-hour window"
              value={usage.session_usage_percentage}
              resetAt={usage.session_reset_at}
            />
          )}
          <UsageMeter
            label="Weekly usage"
            value={usage.weekly_usage_percentage}
            resetAt={usage.weekly_reset_at}
          />
          {usageWindowsOfSummary(usage)?.includes('weeklyFlagship') !== false && (
            <UsageMeter
              label={managedUsageBucketLabel('weeklyFlagship')}
              value={usage.flagship_weekly_usage_percentage}
              resetAt={usage.flagship_weekly_reset_at}
            />
          )}
          <AccountPurchasedCredits usage={usage} />
        </div>
      ) : null}
    </div>
  );
}

function formatPlanLimit(limit: BillingPlanLimit | undefined): string {
  if (limit === 'unlimited') return 'No set limit';
  if (limit === 'custom') return 'Custom';
  return typeof limit === 'number' ? new Intl.NumberFormat().format(limit) : 'Unavailable';
}

type ManagedFeatureFlag = keyof typeof MeFeatureFlagsSchema.shape;

function isManagedFlagEnabled(
  featureFlags: Record<string, boolean>,
  flag: ManagedFeatureFlag,
): boolean {
  return featureFlags[flag] === true;
}

function DesktopCapabilitiesSection() {
  const featureFlags = useAuthStore((state) => state.featureFlags);
  const plan = useAuthStore(selectPlan);
  const limits = getBillingPlanProductLimits(plan);
  const codeExecutionConfigured = isManagedFlagEnabled(featureFlags, 'code_execution');
  const codeExecutionAvailable = canUseDesktopCloudCodeExecution(plan, codeExecutionConfigured);
  const capabilities = [
    {
      label: 'Managed code execution',
      description: 'Run supported code in an isolated AGI Cloud sandbox.',
      status:
        plan === null
          ? 'Loading'
          : codeExecutionAvailable
            ? 'Available'
            : codeExecutionConfigured
              ? 'Not in plan'
              : 'Not configured',
    },
    {
      label: 'Managed web search',
      description: 'Search and fetch current web sources when the selected model supports it.',
      status: isManagedFlagEnabled(featureFlags, 'generic_web_search')
        ? 'Available'
        : 'Model-dependent',
    },
    {
      label: 'Multi-step tasks',
      description: 'Ask in a chat for work with several steps, tools and reviewable deliverables.',
      status:
        plan === null
          ? 'Loading'
          : canUseDesktopCloudAgiWork(plan)
            ? 'Available'
            : `${getBillingPlanPricing('premium').label} required`,
    },
    {
      label: 'Image generation',
      description: 'Create durable images that remain available after reload.',
      status:
        plan === null
          ? 'Loading'
          : canUseDesktopCloudImageGeneration(plan)
            ? 'Available'
            : `${getBillingPlanPricing('premium').label} required`,
    },
    {
      label: 'Cloud files and tools',
      description: 'Upload supported files and use account-authorized managed tools.',
      status:
        plan === null
          ? 'Loading'
          : canUseBillingPlanCapability(plan, 'chat_tools')
            ? 'Available'
            : 'Not in plan',
    },
    {
      label: 'Cloud projects and sync',
      description:
        'Keep account-owned chats, project instructions, and sources available across surfaces.',
      status:
        plan === null
          ? 'Loading'
          : canUseBillingPlanCapability(plan, 'projects')
            ? 'Available'
            : 'Not in plan',
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-h4 text-foreground">Capabilities</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Capabilities authorized for this AGI Cloud account and deployment.
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card/40">
        {capabilities.map((capability, index) => (
          <div
            key={capability.label}
            className={`flex items-start justify-between gap-4 p-5 ${
              index > 0 ? 'border-t border-border/60' : ''
            }`}
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">{capability.label}</p>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                {capability.description}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                capability.status === 'Available'
                  ? 'bg-primary/10 text-primary'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {capability.status}
            </span>
          </div>
        ))}
      </div>

      <div>
        <h3 className="text-h5 text-foreground">Current plan limits</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          These limits are enforced by AGI Cloud across Desktop, Web, and Mobile.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {[
            ['Parallel managed turns', formatPlanLimit(limits?.maxConcurrentTurns)],
            ['Live managed sandboxes', formatPlanLimit(limits?.maxSandboxes)],
            ['Connector tools per turn', formatPlanLimit(limits?.maxConnectorTools)],
            ['Scheduled tasks', formatPlanLimit(limits?.maxScheduledTasks)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border bg-card/40 p-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
            </div>
          ))}
        </div>
      </div>

      <p className="text-xs leading-5 text-muted-foreground">
        Tool approvals are enforced by the Managed Cloud policy for each task. Local agent and
        auto-approval controls apply only to the Local workspace and remain in Local settings.
      </p>
    </div>
  );
}

function SectionSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6 motion-safe:animate-pulse">
      <span className="sr-only">Loading settings…</span>
      <div className="h-5 w-40 rounded bg-muted/30" />
      <div className="h-4 w-72 rounded bg-muted/20" />
      <div className="h-36 w-full rounded-xl bg-muted/20" />
    </div>
  );
}

const DESKTOP_TO_SERVER_CONNECTOR_ID: Record<string, string> = {
  google_calendar: 'google-calendar',
  google_drive: 'google-drive',
  google_sheets: 'google-sheets',
  microsoft_teams: 'teams',
};

const SERVER_TO_DESKTOP_CONNECTOR_ID: Record<string, string> = Object.fromEntries(
  Object.entries(DESKTOP_TO_SERVER_CONNECTOR_ID).map(([desktopId, serverId]) => [
    serverId,
    desktopId,
  ]),
);

function toServerConnectorId(desktopId: string): string {
  return DESKTOP_TO_SERVER_CONNECTOR_ID[desktopId] ?? desktopId;
}

function toDesktopConnectorId(serverId: string): string {
  return SERVER_TO_DESKTOP_CONNECTOR_ID[serverId] ?? serverId;
}

function toDisplayConnectorId(connector: ConnectorConnection): string {
  return connector.source === 'custom'
    ? `custom-${connector.id}`
    : toDesktopConnectorId(connector.connectorId);
}

const CUSTOM_CONNECTOR_SIGN_IN_COPY = 'Sign-in required';
const CONNECTOR_REAUTHORIZATION_COPY =
  'Needs to be reconnected. Reconnecting signs in again and keeps its settings and tool permissions.';
const CUSTOM_CONNECTOR_OAUTH_CLIENT_HINT =
  'If the server gave you an OAuth client, add it again with its Client ID and Secret under Advanced settings.';

const GRANTED_PERMISSIONS_HEADING = 'Permissions granted';
const PERMISSION_ACCESS_LABEL: Record<ConnectorGrantedPermission['access'], string> = {
  read: 'Read',
  write: 'Write',
};

function GrantedPermissions({
  permissions,
}: {
  permissions: readonly ConnectorGrantedPermission[];
}) {
  return (
    <section
      aria-label={GRANTED_PERMISSIONS_HEADING}
      className="space-y-1.5 rounded-lg border border-border p-3"
    >
      <h4 className="text-xs font-semibold text-foreground">{GRANTED_PERMISSIONS_HEADING}</h4>
      <ul className="space-y-1.5">
        {permissions.map((permission) => (
          <li key={permission.scope} className="flex items-start justify-between gap-2 text-xs">
            <span className="text-muted-foreground">{permission.sentence}</span>
            <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs font-medium text-foreground">
              {PERMISSION_ACCESS_LABEL[permission.access]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function customSignInPending(connector: ConnectorConnection): boolean {
  return (
    connector.source === 'custom' &&
    connector.needsReauthorization === true &&
    customConnectorShortId(connector) !== null
  );
}

function toSettingsConnectors(
  availableIds: ReadonlySet<string>,
  connectedIds: ReadonlySet<string>,
): SettingsConnector[] {
  return CONNECTORS.filter(
    (c) => availableIds.has(toServerConnectorId(c.id)) || connectedIds.has(c.id),
  ).map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description,
    category: c.category,
    authType: c.authType,
    actionCount: 0,
    phase: 1,
    iconBg: CONNECTOR_FALLBACK_THEME,
    iconText: c.name.slice(0, 2).toUpperCase(),
    canConnect: availableIds.has(toServerConnectorId(c.id)),
  }));
}

export interface DesktopCloudSettingsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: SettingsTab;
}

export function DesktopCloudSettingsModal({
  open,
  onClose,
  initialTab = 'general',
}: DesktopCloudSettingsModalProps) {
  const [activeSection, setActiveSection] = useState<string>(() =>
    resolveCloudSettingsSection(initialTab),
  );

  useEffect(() => {
    if (open) setActiveSection(resolveCloudSettingsSection(initialTab));
  }, [open, initialTab]);

  const [cloudConnectors, setCloudConnectors] = useState<ConnectorConnection[] | undefined>(
    undefined,
  );
  const [availableConnectorIds, setAvailableConnectorIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [connectorsLoading, setConnectorsLoading] = useState(false);
  const [hasLoadedConnectors, setHasLoadedConnectors] = useState(false);
  const [connectorsError, setConnectorsError] = useState<string | null>(null);
  const connectorsRequestGeneration = useRef(0);

  const refreshCloudConnectors = useCallback(async () => {
    const generation = ++connectorsRequestGeneration.current;
    const { connectors, available } = await fetchCloudConnectorState();
    if (connectorsRequestGeneration.current === generation) {
      setCloudConnectors(connectors);
      setAvailableConnectorIds(new Set(available));
      setConnectorsError(null);
      setHasLoadedConnectors(true);
    }
    return connectors;
  }, []);

  const [customOAuthRedirectUri, setCustomOAuthRedirectUri] = useState<string | null>(null);

  const loadCloudConnectors = useCallback(async () => {
    const generation = connectorsRequestGeneration.current + 1;
    setConnectorsLoading(true);
    setConnectorsError(null);
    try {
      await refreshCloudConnectors();
      setCustomOAuthRedirectUri(await getCustomConnectorOAuthRedirectUri().catch(() => null));
    } catch (error) {
      if (connectorsRequestGeneration.current === generation) {
        setHasLoadedConnectors(true);
        setConnectorsError(
          error instanceof Error ? error.message : 'Could not load Cloud connectors.',
        );
      }
    } finally {
      if (connectorsRequestGeneration.current === generation) {
        setConnectorsLoading(false);
      }
    }
  }, [refreshCloudConnectors]);

  useEffect(() => {
    if (!open || activeSection !== 'connectors' || hasLoadedConnectors || connectorsLoading) {
      return;
    }
    void loadCloudConnectors();
  }, [open, activeSection, hasLoadedConnectors, connectorsLoading, loadCloudConnectors]);

  const connectedConnectors: ConnectedConnector[] | undefined = useMemo(
    () =>
      cloudConnectors?.map((c) => ({
        connectorId: toDisplayConnectorId(c),
        connectedAt: c.connectedAt || undefined,
        ...(customSignInPending(c)
          ? { status: 'warning' as const, warningLabel: CUSTOM_CONNECTOR_SIGN_IN_COPY }
          : c.needsReauthorization === true
            ? {
                status: 'warning' as const,
                warningLabel: CONNECTOR_REAUTHORIZATION_COPY,
                needsReauthorization: true,
              }
            : { status: 'connected' as const }),
      })),
    [cloudConnectors],
  );

  const renderConnectorScopes = useCallback(
    (connectorId: string) => {
      const permissions = cloudConnectors?.find(
        (connector) => toDisplayConnectorId(connector) === connectorId,
      )?.grantedPermissions;
      return permissions && permissions.length > 0 ? (
        <GrantedPermissions permissions={permissions} />
      ) : null;
    },
    [cloudConnectors],
  );

  const signInCustomConnector = useCallback(
    async (shortId: string, name: string) => {
      await completeDesktopCloudConnectorInstall(customConnectorSignInUrl(shortId), {
        title: `Connect ${name}`,
        isConnected: async () => {
          const connectors = await refreshCloudConnectors();
          return connectors.some(
            (connector) =>
              customConnectorShortId(connector) === shortId && !customSignInPending(connector),
          );
        },
      });
      await refreshCloudConnectors();
    },
    [refreshCloudConnectors],
  );

  const connectConnector = useCallback(
    async (id: string) => {
      if (id.startsWith('custom-')) {
        const custom = cloudConnectors?.find(
          (connector) => connector.source === 'custom' && toDisplayConnectorId(connector) === id,
        );
        const shortId = custom ? customConnectorShortId(custom) : null;
        if (!custom || !shortId) throw new Error('This custom connector could not be found.');
        await signInCustomConnector(shortId, custom.name ?? 'Custom MCP');
        return;
      }
      const serverId = toServerConnectorId(id);
      const authType = CONNECTORS.find((connector) => connector.id === id)?.authType;
      const result = await apiConnectConnector(serverId, authType);
      if (result.status === 'connected') {
        setCloudConnectors((prev) => [
          ...(prev ?? []).filter((c) => c.connectorId !== serverId),
          result.connector,
        ]);
        return;
      }
      if (result.status === 'install-required') {
        await completeDesktopCloudConnectorInstall(result.installUrl, {
          isConnected: async () => {
            const connectors = await refreshCloudConnectors();
            return connectors.some(
              (connector) =>
                connector.connectorId === serverId && connector.source === 'github-app',
            );
          },
        });
        await refreshCloudConnectors();
        return;
      }
      throw new Error(result.message);
    },
    [cloudConnectors, refreshCloudConnectors, signInCustomConnector],
  );

  const disconnectConnector = useCallback(
    async (id: string) => {
      if (id.startsWith('custom-')) {
        const custom = cloudConnectors?.find(
          (connector) => connector.source === 'custom' && toDisplayConnectorId(connector) === id,
        );
        if (!custom) throw new Error('This custom connector could not be found.');
        await apiDeleteCustomConnector(custom.id);
        setCloudConnectors((prev) =>
          (prev ?? []).filter((connector) => connector.id !== custom.id),
        );
        return;
      }
      const serverId = toServerConnectorId(id);
      await apiDisconnectConnector(serverId);
      setCloudConnectors((prev) => (prev ?? []).filter((c) => c.connectorId !== serverId));
    },
    [cloudConnectors],
  );

  const addCustomConnector = useCallback(
    async (input: CustomConnectorInput) => {
      const created = await apiCreateCustomConnector(input);
      await refreshCloudConnectors();
      if (!created.signInRequired || !created.shortId) return;
      try {
        await signInCustomConnector(created.shortId, input.name);
      } catch (error) {
        if (input.oauthClientId || !created.id) throw error;
        await apiDeleteCustomConnector(created.id);
        await refreshCloudConnectors();
        const reason = error instanceof Error ? error.message : `Could not connect ${input.name}.`;
        throw new Error(`${reason} ${CUSTOM_CONNECTOR_OAUTH_CLIENT_HINT}`);
      }
    },
    [refreshCloudConnectors, signInCustomConnector],
  );

  const [skills, setSkills] = useState<SettingsSkill[] | undefined>(undefined);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [hasLoadedSkills, setHasLoadedSkills] = useState(false);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const skillsRequestGeneration = useRef(0);

  const loadCloudSkills = useCallback(async () => {
    const generation = ++skillsRequestGeneration.current;
    setSkillsLoading(true);
    setSkillsError(null);
    try {
      const catalog = await listCloudSkills();
      if (skillsRequestGeneration.current === generation) {
        setSkills(
          catalog.map((skill) => ({
            id: skill.name,
            name: skill.name,
            description: skill.description,
            source: skill.source,
            tab: skill.source === 'bundled' ? 'prompts' : 'agents',
            statusLabel: skill.lifecycle === 'draft' ? 'Coming later' : 'Included',
            ...(skill.downloadable
              ? {
                  downloadHref: `${WEB_APP_URL}/api/skills/${encodeURIComponent(skill.name)}/download`,
                }
              : {}),
          })),
        );
        setHasLoadedSkills(true);
      }
    } catch (error) {
      if (skillsRequestGeneration.current === generation) {
        setHasLoadedSkills(true);
        setSkillsError(error instanceof Error ? error.message : 'Could not load Cloud skills.');
      }
    } finally {
      if (skillsRequestGeneration.current === generation) {
        setSkillsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open || activeSection !== 'skills' || hasLoadedSkills || skillsLoading) return;
    void loadCloudSkills();
  }, [open, activeSection, hasLoadedSkills, skillsLoading, loadCloudSkills]);

  useEffect(() => {
    if (open) return;
    connectorsRequestGeneration.current += 1;
    skillsRequestGeneration.current += 1;
    setCloudConnectors(undefined);
    setAvailableConnectorIds(new Set());
    setConnectorsLoading(false);
    setHasLoadedConnectors(false);
    setConnectorsError(null);
    setSkills(undefined);
    setSkillsLoading(false);
    setHasLoadedSkills(false);
    setSkillsError(null);
  }, [open]);

  const settingsConnectors: SettingsConnector[] | undefined = useMemo(() => {
    if (cloudConnectors === undefined) return undefined;
    const custom = cloudConnectors
      .filter((connector) => connector.source === 'custom')
      .map((connector) => ({
        id: toDisplayConnectorId(connector),
        name: connector.name ?? 'Custom MCP',
        description: 'Private remote MCP connector',
        category: 'Custom',
        authType: 'custom_mcp',
        actionCount: 0,
        phase: 1,
        iconBg: CONNECTOR_FALLBACK_THEME,
        iconText: 'MCP',
        canConnect: customSignInPending(connector),
      }));
    const connectedCatalogIds = new Set(
      cloudConnectors
        .filter((connector) => connector.source !== 'custom')
        .map((connector) => toDesktopConnectorId(connector.connectorId)),
    );
    return [...toSettingsConnectors(availableConnectorIds, connectedCatalogIds), ...custom];
  }, [availableConnectorIds, cloudConnectors]);

  const adapter: SettingsDataAdapter = useMemo(
    () => ({
      connectors: settingsConnectors,
      connectorsLoading,
      connectorsError,
      retryConnectors: loadCloudConnectors,
      connectedConnectors,
      connectConnector,
      disconnectConnector,
      addCustomConnector,
      customConnectorAuthTokenSupported: true,
      customConnectorOAuthClientSupported: true,
      ...(customOAuthRedirectUri
        ? { customConnectorOAuthRedirectUri: customOAuthRedirectUri }
        : {}),
      openHref: (href) => {
        const url = new URL(href, WEB_APP_URL);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') {
          throw new Error('Only HTTP(S) settings links can be opened.');
        }
        return openExternalUrl(url.toString());
      },
      skills,
      skillsLoading,
      skillsError,
      retrySkills: loadCloudSkills,
    }),
    [
      settingsConnectors,
      connectorsLoading,
      connectorsError,
      loadCloudConnectors,
      connectedConnectors,
      connectConnector,
      disconnectConnector,
      addCustomConnector,
      customOAuthRedirectUri,
      skills,
      skillsLoading,
      skillsError,
      loadCloudSkills,
    ],
  );

  const windowPreferences = useSettingsStore(useShallow((s) => s.windowPreferences));
  const globalHotkeyPreferences = useSettingsStore(useShallow((s) => s.globalHotkeyPreferences));
  const setTheme = useSettingsStore((s) => s.setTheme);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const setGlobalHotkeyEnabled = useSettingsStore((s) => s.setGlobalHotkeyEnabled);
  const setGlobalHotkeyCombo = useSettingsStore((s) => s.setGlobalHotkeyCombo);
  const saveSettings = useSettingsStore((s) => s.saveSettings);

  const resolvedWindowPreferences = useMemo(
    () => windowPreferences ?? createDefaultWindowPreferences(),
    [windowPreferences],
  );
  const defaultGlobalHotkeyCombo = getDefaultGlobalHotkeyCombo();
  const resolvedGlobalHotkeyPreferences: GlobalHotkeyPreferences = useMemo(
    () => globalHotkeyPreferences ?? { enabled: true, combo: defaultGlobalHotkeyCombo },
    [globalHotkeyPreferences, defaultGlobalHotkeyCombo],
  );

  const openPlans = useCallback(() => {
    onClose();
    window.dispatchEvent(new CustomEvent('chat:action', { detail: { type: 'open-plans-modal' } }));
  }, [onClose]);

  const prevSectionRef = useRef(activeSection);
  useEffect(() => {
    if (prevSectionRef.current === 'general' && activeSection !== 'general') {
      void saveSettings().catch((error: unknown) => {
        toast.error('Device settings were not saved', {
          description: error instanceof Error ? error.message : String(error),
        });
      });
    }
    prevSectionRef.current = activeSection;
  }, [activeSection, saveSettings]);

  const sectionContent: Partial<Record<string, React.ReactNode>> = useMemo(
    () => ({
      general: (
        <div className="flex flex-col gap-8">
          <Suspense fallback={<SectionSkeleton />}>
            <LazyCloudProfile />
          </Suspense>
          <div className="border-t border-border pt-8">
            <Suspense fallback={<SectionSkeleton />}>
              <LazyGeneralTab
                resolvedWindowPreferences={resolvedWindowPreferences}
                resolvedGlobalHotkeyPreferences={resolvedGlobalHotkeyPreferences}
                defaultGlobalHotkeyCombo={defaultGlobalHotkeyCombo}
                onThemeChange={(value: 'light' | 'dark' | 'system') => setTheme(value)}
                onLanguageChange={(value: Language) => setLanguage(value)}
                onGlobalHotkeyEnabledChange={(value: boolean) => setGlobalHotkeyEnabled(value)}
                onGlobalHotkeyComboChange={(value: string) => setGlobalHotkeyCombo(value)}
              />
            </Suspense>
          </div>
        </div>
      ),
      account: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyAccountTab scope="cloud" />
        </Suspense>
      ),
      team: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudTeam />
        </Suspense>
      ),
      privacy: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyPrivacyTab scope="cloud" />
        </Suspense>
      ),
      billing: <DesktopBillingSection onOpenPlans={openPlans} />,
      usage: <DesktopUsageSection />,
      referrals: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudReferrals />
        </Suspense>
      ),
      capabilities: <DesktopCapabilitiesSection />,
      cowork: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCoworkTab onManagePairing={() => setActiveSection('connections')} />
        </Suspense>
      ),
      connections: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyConnectionsTab />
        </Suspense>
      ),
      security: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudSecurity />
        </Suspense>
      ),
      // Safety is in SETTINGS_NAV_GROUPS_WEB, which this modal maps over to build
      // its nav. It reads and writes the `safety` namespace of
      safety: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudSafety />
        </Suspense>
      ),
      help: <CloudHelpLinks />,
      archived: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyArchivedChats />
        </Suspense>
      ),
      'shared-links': (
        <Suspense fallback={<SectionSkeleton />}>
          <LazySharedLinks />
        </Suspense>
      ),
      notifications: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudNotifications />
        </Suspense>
      ),
      reflect: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudReflect />
        </Suspense>
      ),
      'time-focus': (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudTimeFocus />
        </Suspense>
      ),
      plugins: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudPlugins />
        </Suspense>
      ),
      slack: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyCloudSlack />
        </Suspense>
      ),
      memory: (
        <Suspense fallback={<SectionSkeleton />}>
          <LazyMemoryTab scope="cloud" />
        </Suspense>
      ),
      // connectors / skills fall through to adapter-driven built-in panels
    }),

    [
      resolvedWindowPreferences,
      resolvedGlobalHotkeyPreferences,
      defaultGlobalHotkeyCombo,
      openPlans,
      setTheme,
      setLanguage,
      setGlobalHotkeyEnabled,
      setGlobalHotkeyCombo,
    ],
  );

  return (
    <SettingsModal
      open={open}
      onClose={onClose}
      activeSection={activeSection}
      onSectionChange={setActiveSection}
      sectionContent={sectionContent}
      navGroups={DESKTOP_CLOUD_SETTINGS_NAV}
      adapter={adapter}
      renderConnectorScopes={renderConnectorScopes}
      title="Settings"
    />
  );
}
