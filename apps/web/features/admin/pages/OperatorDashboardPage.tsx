'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { OperatorOverview, UserRow } from '@/features/admin/services/operator-metrics';
import { formatCredits } from '@agiworkforce/types';
import { Button, useConfirmAction, translateUiPlural } from '@agiworkforce/ui';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import BackgroundJobsPanel from '../components/BackgroundJobsPanel';
import ContentTakedownPanel from '../components/ContentTakedownPanel';
import CopyrightNoticeQueuePanel from '../components/CopyrightNoticeQueuePanel';
import EconomicsSummaryPanel from '../components/EconomicsSummaryPanel';
import CostOperationsPanel from '../components/CostOperationsPanel';
import CouncilOperationsPanel from '../components/CouncilOperationsPanel';
import OperatorCostsPanel from '../components/OperatorCostsPanel';
import PrivacyRequestsPanel from '../components/PrivacyRequestsPanel';
import ProductMetricsPanel from '../components/ProductMetricsPanel';
import RouteEconomicsPanel from '../components/RouteEconomicsPanel';
import ServiceDashboardsPanel from '../components/ServiceDashboardsPanel';
import FeatureFlagsPanel from '../components/FeatureFlagsPanel';
import FreeQuotaAttestationPanel from '../components/FreeQuotaAttestationPanel';
import ModelRolloutPanel from '../components/ModelRolloutPanel';
import RoutingControlPanel from '../components/RoutingControlPanel';
import RoutingHealthPanel from '../components/RoutingHealthPanel';
import ServiceHealthPanel from '../components/ServiceHealthPanel';
import SupportTicketQueuePanel from '../components/SupportTicketQueuePanel';
import UpgradeAccessPanel from '../components/UpgradeAccessPanel';
import UsagePromotionsPanel from '../components/UsagePromotionsPanel';
import WaitlistPanel from '../components/WaitlistPanel';
import AccountLookupPanel from '../components/AccountLookupPanel';
import { ActionAnswer, useActionAnswer } from '../components/ActionAnswer';
import AdsPanel from '../components/AdsPanel';
import FounderKpiRow from '../components/FounderKpiRow';
import OverviewStatsPanel from '../components/OverviewStatsPanel';
import FlagMaintenancePanel from '../components/FlagMaintenancePanel';
import FreeProgramPanel from '../components/FreeProgramPanel';
import ImprovementAttention from '../components/ImprovementAttention';
import ImprovementSummaryPanel from '../components/ImprovementSummaryPanel';
import KillSwitchesPanel from '../components/KillSwitchesPanel';
import MandatoryRestrictionsPanel from '../components/MandatoryRestrictionsPanel';
import OperationsControlsPanel from '../components/OperationsControlsPanel';
import PlatformLeversPanel from '../components/PlatformLeversPanel';
import SettingsRegistryPanel from '../components/SettingsRegistryPanel';
import type { FounderKpis } from '@/features/admin/services/founder-kpis';
import ContentReportQueuePanel from '../components/ContentReportQueuePanel';
import FeedbackInboxPanel from '../components/FeedbackInboxPanel';
import { CONSOLE_ACCOUNTS_PAGE } from '../lib/account-links';
import SecurityOperationsPanel from '../components/SecurityOperationsPanel';
import {
  describeAccountPlan,
  formatCreditAmount,
  formatDateTime,
  NOT_RECORDED,
} from '../lib/operator-format';
import {
  BULK_RESET_CONFIRMATION,
  RESET_ALL_STEP_UP_RESOURCE,
  grantMicrousdForCredits,
} from '../lib/operator-actions';
import { sendWithStepUp } from '../components/staff-admin-request';
import { creditGrantResource, usageResetResource } from '../lib/step-up-resources';
import { helpHref } from '@/lib/support/help-entry-points';
import { PageTitle } from '@shared/components/PaneTitle';

const TABS = [
  'today',
  'improvement',
  'feedback',
  'support',
  'accounts',
  'models',
  'plans',
  'features',
  'safety',
  'money',
  'operations',
] as const;

type Tab = (typeof TABS)[number];

const TAB_LABEL: Record<Tab, string> = {
  today: 'Today',
  improvement: 'Improvement',
  feedback: 'Feedback',
  support: 'Support',
  accounts: 'Accounts',
  models: 'Models and routing',
  plans: 'Plans and Free',
  features: 'Features',
  safety: 'Safety and trust',
  money: 'Money',
  operations: 'Operations',
};

/** Hashes the separate operator dashboard used, so old links land on the section that holds them. */
const LEGACY_TAB: Readonly<Record<string, Tab>> = {
  overview: 'today',
  users: 'accounts',
  waitlist: 'plans',
  product: 'operations',
  costs: 'money',
  routing: 'models',
  rollout: 'models',
  quota: 'models',
  flags: 'features',
  services: 'operations',
  dashboards: 'operations',
  routes: 'money',
  economics: 'money',
  content: 'safety',
  privacy: 'safety',
  jobs: 'operations',
};

const DATABASE_VIEWS: readonly Tab[] = ['today', 'accounts'];

const VIEW_FOR_TAB: Partial<Record<Tab, string>> = { today: 'overview', accounts: 'users' };

const DEFAULT_TAB: Tab = 'today';

/** Where an answer on the accounts tab is shown; a row's own place is its account id. */
const BULK_PLACE = 'bulk-reset';
const GRANT_PLACE = 'grant-form';

function isTab(value: string): value is Tab {
  return (TABS as readonly string[]).includes(value);
}

function tabFromHash(hash: string): Tab {
  const value = hash.replace(/^#/, '');
  if (isTab(value)) return value;
  return LEGACY_TAB[value] ?? DEFAULT_TAB;
}

function GrowthChart({ points }: { points: OperatorOverview['growth'] }) {
  if (points.length === 0) return null;
  const max = Math.max(1, ...points.map((p) => p.signups));
  const width = 640;
  const height = 120;
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const path = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${i * step} ${height - (p.signups / max) * height}`)
    .join(' ');
  const total = points.reduce((sum, p) => sum + p.signups, 0);

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-h5">Signups, last 30 days</h2>
        <span className="text-sm text-muted-foreground">
          {total} total, peak {max}/day
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-4 h-32 w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Signups per day over the last 30 days, ${total} in total`}
      >
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <p className="mt-2 text-sm text-muted-foreground">
        {points[0]?.day} to {points[points.length - 1]?.day}
      </p>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
      {sub ? <p className="mt-1 text-sm text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

export function OperatorDashboardPage() {
  const [tab, setTab] = useState<Tab>(DEFAULT_TAB);

  useEffect(() => {
    const applyHash = () => setTab(tabFromHash(window.location.hash));
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  const selectTab = useCallback((value: Tab) => {
    setTab(value);
    const url = new URL(window.location.href);
    url.hash = value;
    window.history.replaceState(null, '', url);
  }, []);
  const [overview, setOverview] = useState<OperatorOverview | null>(null);
  const [kpis, setKpis] = useState<FounderKpis | null>(null);
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const { answer, say, clear } = useActionAnswer();
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkConfirmation, setBulkConfirmation] = useState('');
  const [grantTarget, setGrantTarget] = useState<UserRow | null>(null);
  const [grantAmount, setGrantAmount] = useState('');
  const [grantReason, setGrantReason] = useState('');
  const { confirm: confirmDestructive, dialog: destructiveConfirmDialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  const load = useCallback(async (view: Tab) => {
    // Cleared for every view, not only the ones that fetch here: a failure from
    // the last tab must not sit above a panel that owns its own error surface.
    setError(null);
    if (!DATABASE_VIEWS.includes(view)) return;
    if (view === 'today') {
      void requestJson<{ kpis: FounderKpis }>('/api/operator?view=kpis')
        .then((body) => setKpis(body.kpis))
        .catch((e: unknown) => setError(toUserMessage(e, 'Could not load the key numbers.')));
    }
    try {
      const body = await requestJson<{
        overview: OperatorOverview;
        users: UserRow[];
      }>(`/api/operator?view=${VIEW_FOR_TAB[view] ?? view}`);
      if (view === 'today') setOverview(body.overview);
      if (view === 'accounts') setUsers(body.users);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load.'));
    }
  }, []);

  useEffect(() => {
    clear();
    void load(tab);
  }, [tab, load, clear]);

  async function operatorAction(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>('/api/operator', {
      method: 'POST',
      headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
  }

  // A change to usage or credits asks for a fresh proof bound to what it changes.
  function operatorWrite(
    body: Record<string, unknown>,
    resourceId: string,
  ): Promise<Record<string, unknown>> {
    return sendWithStepUp<Record<string, unknown>>(
      withStepUp,
      '/api/operator',
      'POST',
      body,
      resourceId,
      'Could not complete that change.',
    );
  }

  async function resetEveryone() {
    const typed = bulkConfirmation.trim();
    if (typed !== BULK_RESET_CONFIRMATION) return;
    setBulkBusy(true);
    clear();
    try {
      const preview = await operatorAction({ action: 'preview-reset-all' });
      const affected = Number(preview['affectedUsers'] ?? 0);
      const cleared = Number(preview['clearedCredits'] ?? 0);
      if (affected === 0) {
        say(BULK_PLACE, 'notice', 'No account has usage to clear right now.');
        return;
      }
      confirmDestructive({
        title: 'Clear usage for every account?',
        description: `This clears ${formatCreditAmount(cleared)} of usage across ${affected} account(s) and cannot be undone. Allocation is untouched. You will be asked to confirm it is you.`,
        confirmLabel: 'Clear usage',
        destructive: true,
        onConfirm: async () => {
          setBulkBusy(true);
          try {
            const result = await operatorWrite(
              { action: 'reset-all-usage', confirm: typed },
              RESET_ALL_STEP_UP_RESOURCE,
            );
            setBulkConfirmation('');
            say(
              BULK_PLACE,
              'notice',
              translateUiPlural(
                'settings',
                'counts.clearedAcrossAccounts',
                Number(result['affectedUsers'] ?? 0),
                {
                  one: 'Cleared {{credits}} across {{count}} account.',
                  other: 'Cleared {{credits}} across {{count}} accounts.',
                },
                { credits: formatCreditAmount(Number(result['clearedCredits'] ?? 0)) },
              ),
            );
            await load(tab);
          } catch (e) {
            if (isStepUpCancelled(e))
              say(BULK_PLACE, 'notice', 'Confirmation cancelled. Nothing was changed.');
            else say(BULK_PLACE, 'error', toUserMessage(e, 'Could not reset usage.'));
          } finally {
            setBulkBusy(false);
          }
        },
      });
    } catch (e) {
      say(BULK_PLACE, 'error', toUserMessage(e, 'Could not reset usage.'));
    } finally {
      setBulkBusy(false);
    }
  }

  function openGrant(user: UserRow) {
    setGrantTarget(user);
    setGrantAmount('');
    setGrantReason('');
    clear();
  }

  async function grantCredits(user: UserRow) {
    const label = user.email ?? user.id;
    const credits = Number(grantAmount);
    const amountMicrousd = grantMicrousdForCredits(credits);
    if (!grantAmount.trim() || amountMicrousd === null) {
      say(
        GRANT_PLACE,
        'error',
        'Enter a positive number of credits, to at most four decimal places.',
      );
      return;
    }
    const reason = grantReason.trim();
    if (!reason) {
      say(GRANT_PLACE, 'error', 'A reason is required so the grant is explainable later.');
      return;
    }
    // Credits are added at our cost and cannot be taken back, so it asks first
    // and names the account and the amount rather than only the form that was filled in.
    confirmDestructive({
      title: `Give ${formatCredits(credits)} to ${label}?`,
      description:
        'The account can spend these credits until they expire at the end of its credit period. They are added at our cost and cannot be taken back. The grant and your reason are recorded on the account, and you will be asked to confirm it is you.',
      confirmLabel: 'Give credits',
      onConfirm: async () => {
        setBusyUserId(user.id);
        clear();
        try {
          const result = await operatorWrite(
            { action: 'grant-credits', userId: user.id, amountMicrousd, reason },
            creditGrantResource(user.id, amountMicrousd),
          );
          setGrantTarget(null);
          const grantedCredits = typeof result['credits'] === 'number' ? result['credits'] : null;
          const expiresAt = typeof result['expiresAt'] === 'string' ? result['expiresAt'] : null;
          say(
            user.id,
            'notice',
            result['granted'] && grantedCredits !== null && expiresAt
              ? `Granted ${formatCredits(grantedCredits)} to ${label}. They expire ${formatDateTime(expiresAt)}.`
              : `${label} has no active credit period, so there was nothing to credit.`,
          );
          await load('accounts');
        } catch (e) {
          if (isStepUpCancelled(e))
            say(GRANT_PLACE, 'notice', 'Confirmation cancelled. Nothing was changed.');
          else say(GRANT_PLACE, 'error', toUserMessage(e, 'Could not grant credit.'));
        } finally {
          setBusyUserId(null);
        }
      },
    });
  }

  async function resetUsage(user: UserRow) {
    // A usage reset rewrites live billing state, so it asks first and names the
    // account it is about to touch rather than only the row that was clicked.
    const label = user.email ?? user.id;
    confirmDestructive({
      title: `Reset usage for ${label}?`,
      description:
        'This clears consumed credits for the current period. Allocation is untouched, the amount cleared is recorded against the account, and it cannot be undone. You will be asked to confirm it is you.',
      confirmLabel: 'Reset usage',
      destructive: true,
      onConfirm: async () => {
        setBusyUserId(user.id);
        clear();
        try {
          const result = await operatorWrite(
            { action: 'reset-usage', userId: user.id },
            usageResetResource(user.id),
          );
          say(
            user.id,
            'notice',
            result['reset']
              ? `Cleared ${formatCreditAmount(typeof result['clearedCredits'] === 'number' ? result['clearedCredits'] : null)} of usage for ${label}.`
              : `${label} has no active credit period, so there was nothing to reset.`,
          );
          await load('accounts');
        } catch (e) {
          if (isStepUpCancelled(e))
            say(user.id, 'notice', 'Confirmation cancelled. Nothing was changed.');
          else say(user.id, 'error', toUserMessage(e, 'Reset failed.'));
        } finally {
          setBusyUserId(null);
        }
      },
    });
  }

  return (
    <main id="main-content" className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <PageTitle>Founder console</PageTitle>
          <p className="mt-2 text-sm text-muted-foreground">
            What users send, the support queue, every account and the levers that run the platform,
            in one place.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/staff">Staff access</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={helpHref('operator')}>Get help</a>
          </Button>
        </div>
      </div>

      <div role="tablist" aria-label="Dashboard views" className="flex flex-wrap gap-2">
        {TABS.map((value) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            onClick={() => selectTab(value)}
            className={`rounded-md border px-4 py-1.5 text-sm transition-colors ${
              tab === value
                ? 'border-border bg-[var(--chat-surface-selected)] text-foreground'
                : 'border-border bg-card hover:border-input'
            }`}
          >
            {TAB_LABEL[value]}
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {destructiveConfirmDialog}
      {stepUpDialog}

      {tab === 'today' ? <ImprovementAttention /> : null}
      {tab === 'today' ? (
        overview ? (
          <div className="flex flex-col gap-5">
            {kpis ? <FounderKpiRow kpis={kpis} /> : null}
            <OverviewStatsPanel hide={['money']} />
            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard
                label="Reports"
                value={String(overview.feedback.total)}
                sub={`${overview.feedback.last7} in the last 7 days`}
              />
              <StatCard
                label="Beta applications"
                value={String(overview.beta.pending)}
                sub={`pending, ${overview.beta.approved} approved, ${overview.beta.rejected} rejected`}
              />
            </div>
            <GrowthChart points={overview.growth} />
          </div>
        ) : error ? (
          <button
            type="button"
            className="self-start text-sm underline"
            onClick={() => void load(tab)}
          >
            Try again
          </button>
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )
      ) : null}

      {tab === 'improvement' ? <ImprovementSummaryPanel /> : null}

      {tab === 'feedback' ? <FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} /> : null}

      {tab === 'support' ? <SupportTicketQueuePanel /> : null}

      {tab === 'accounts' ? <AccountLookupPanel /> : null}

      {tab === 'models' ? <KillSwitchesPanel /> : null}
      {tab === 'models' ? <MandatoryRestrictionsPanel /> : null}
      {tab === 'models' ? <RoutingHealthPanel /> : null}
      {tab === 'models' ? <ModelRolloutPanel /> : null}
      {tab === 'models' ? <RoutingControlPanel /> : null}
      {tab === 'models' ? <FreeQuotaAttestationPanel /> : null}

      {tab === 'plans' ? <FreeProgramPanel /> : null}
      {tab === 'plans' ? <UpgradeAccessPanel /> : null}
      {tab === 'plans' ? <UsagePromotionsPanel /> : null}
      {tab === 'plans' ? <WaitlistPanel /> : null}

      {tab === 'features' ? <PlatformLeversPanel /> : null}
      {tab === 'features' ? <AdsPanel /> : null}
      {tab === 'features' ? <FeatureFlagsPanel /> : null}
      {tab === 'features' ? <FlagMaintenancePanel /> : null}

      {tab === 'safety' ? <SecurityOperationsPanel /> : null}
      {tab === 'safety' ? <ContentReportQueuePanel /> : null}
      {tab === 'safety' ? <CopyrightNoticeQueuePanel /> : null}
      {tab === 'safety' ? <ContentTakedownPanel /> : null}
      {tab === 'safety' ? <PrivacyRequestsPanel /> : null}

      {tab === 'money' ? (
        <a
          href="/admin/refunds"
          className="self-start rounded-md border border-border px-4 py-1.5 text-sm transition-colors hover:border-input"
        >
          Refunds and disputes
        </a>
      ) : null}
      {tab === 'money' ? <OperatorCostsPanel /> : null}
      {tab === 'money' ? <CostOperationsPanel /> : null}
      {tab === 'money' ? <EconomicsSummaryPanel /> : null}
      {tab === 'money' ? <RouteEconomicsPanel /> : null}

      {tab === 'operations' ? <OperationsControlsPanel /> : null}
      {tab === 'operations' ? (
        // The council panel below links to this section's own hash, and the hash of the
        // open tab only moves the page when an element carries it.
        <div id="operations">
          <SettingsRegistryPanel />
        </div>
      ) : null}
      {tab === 'operations' ? <CouncilOperationsPanel /> : null}
      {tab === 'operations' ? <BackgroundJobsPanel /> : null}
      {tab === 'operations' ? <ServiceHealthPanel /> : null}
      {tab === 'operations' ? <ServiceDashboardsPanel /> : null}
      {tab === 'operations' ? <ProductMetricsPanel /> : null}

      {tab === 'accounts' ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Clear usage for everyone</p>
            <p className="text-sm text-muted-foreground">
              Goodwill reset after an incident. Type the confirmation, then see who it reaches
              before anything changes. Allocation is untouched; only consumption is cleared.
            </p>
          </div>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void resetEveryone();
            }}
          >
            <label htmlFor="operator-bulk-reset-confirmation" className="sr-only">
              Type {BULK_RESET_CONFIRMATION} to continue
            </label>
            <input
              id="operator-bulk-reset-confirmation"
              value={bulkConfirmation}
              onChange={(event) => setBulkConfirmation(event.target.value)}
              placeholder={BULK_RESET_CONFIRMATION}
              autoComplete="off"
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              disabled={bulkBusy || bulkConfirmation.trim() !== BULK_RESET_CONFIRMATION}
              className="rounded-md border border-border px-4 py-1.5 text-sm font-medium text-danger transition-colors hover:bg-muted disabled:opacity-50"
            >
              {bulkBusy ? 'Working…' : 'Reset all usage'}
            </button>
          </form>
          <div className={answer?.place === BULK_PLACE ? 'basis-full' : 'sr-only'}>
            <ActionAnswer answer={answer} place={BULK_PLACE} />
          </div>
        </div>
      ) : null}

      {tab === 'accounts' && grantTarget ? (
        <form
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void grantCredits(grantTarget);
          }}
        >
          <p className="text-sm font-medium">
            Grant goodwill credits to {grantTarget.email ?? grantTarget.id}
          </p>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Amount in credits
              <input
                type="number"
                min={1}
                inputMode="numeric"
                value={grantAmount}
                onChange={(event) => setGrantAmount(event.target.value)}
                className="w-40 rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground"
              />
            </label>
            <label className="flex min-w-44 flex-1 flex-col gap-1 text-sm text-muted-foreground">
              Reason, recorded on the grant
              <input
                value={grantReason}
                onChange={(event) => setGrantReason(event.target.value)}
                maxLength={280}
                className="rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busyUserId === grantTarget.id || !grantAmount.trim() || !grantReason.trim()}
              className="rounded-md border border-border px-4 py-1.5 text-sm font-medium transition-colors hover:border-input disabled:opacity-50"
            >
              {busyUserId === grantTarget.id ? 'Granting…' : 'Grant credit'}
            </button>
            <button
              type="button"
              onClick={() => setGrantTarget(null)}
              disabled={busyUserId === grantTarget.id}
              className="rounded-md px-4 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
          <ActionAnswer answer={answer} place={GRANT_PLACE} />
        </form>
      ) : null}

      {tab === 'accounts' ? (
        users ? (
          <div className="relative overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-card text-start">
                <tr>
                  <th className="p-3 font-medium">Account</th>
                  <th className="p-3 font-medium">Plan</th>
                  <th className="p-3 font-medium">Usage</th>
                  <th className="p-3 font-medium">Joined</th>
                  <th className="p-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr className="border-t border-border">
                    <td colSpan={5} className="p-3 text-muted-foreground">
                      No account to show.
                    </td>
                  </tr>
                ) : null}
                {users.map((user) => (
                  <Fragment key={user.id}>
                    <tr className="border-t border-border">
                      <td className="p-3">
                        <div>{user.email ?? NOT_RECORDED}</div>
                        <div className="text-sm text-muted-foreground">
                          {user.displayName ?? user.id}
                        </div>
                      </td>
                      <td className="p-3">{describeAccountPlan(user)}</td>
                      <td className="p-3 tabular-nums">
                        {formatCreditAmount(user.creditsUsed)} /{' '}
                        {formatCreditAmount(user.creditsAllocated)}
                      </td>
                      <td className="p-3 text-sm text-muted-foreground">
                        {formatDateTime(user.createdAt)}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => void resetUsage(user)}
                            disabled={busyUserId === user.id}
                            className="rounded-md border border-border px-3 py-1 text-sm transition-colors hover:border-input disabled:opacity-50"
                          >
                            {busyUserId === user.id ? 'Resetting…' : 'Reset usage'}
                          </button>
                          <button
                            onClick={() => openGrant(user)}
                            disabled={busyUserId === user.id}
                            className="rounded-md border border-border px-3 py-1 text-sm transition-colors hover:border-input disabled:opacity-50"
                          >
                            Grant credit
                          </button>
                        </div>
                      </td>
                    </tr>
                    {busyUserId === user.id || answer?.place === user.id ? (
                      <tr>
                        <td colSpan={5} className={answer?.place === user.id ? 'px-3 pb-3' : 'p-0'}>
                          <ActionAnswer answer={answer} place={user.id} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : error ? (
          <button
            type="button"
            className="self-start text-sm underline"
            onClick={() => void load(tab)}
          >
            Try again
          </button>
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )
      ) : null}
    </main>
  );
}
