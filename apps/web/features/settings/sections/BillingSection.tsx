'use client';

import { useEffect, useRef, useState } from 'react';
import { Switch, useConfirmAction } from '@agiworkforce/ui';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { ENGLISH_ONLY } from '@shared/lib/english-only';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { openBillingPortal } from '@/features/billing/services/stripe-payments';
import {
  fetchOpenDispute,
  fetchPlanChangeState,
  keepCurrentPlan,
  scheduleDowngrade,
} from '@/features/billing/services/billing-account';
import type { OpenDispute, PlanChangeState } from '@/features/billing/lib/billing-account-types';
import {
  formatBillingDate,
  formatBillingDateFromSeconds,
  formatBillingMoney,
  formatRecurringMoney,
  formatUsdAmount,
} from '@/features/billing/lib/billing-format';
import { RECEIPT_TABLE } from '@/features/billing/lib/receipt-table-layout';
import { planUsageComparisonLabel } from '@/features/billing/lib/plan-display';
import {
  BillingPlanNotices,
  type OpenInvoiceLink,
} from '@/features/billing/components/BillingPlanNotices';
import { OwnPlanPanel } from '@/features/billing/components/OwnPlanPanel';
import { BillingPaymentHistory } from '@/features/billing/components/BillingPaymentHistory';
import { DowngradeReviewDialog } from '@/features/billing/components/DowngradeReviewDialog';
import { TopUpPanel } from '@/features/billing/components/TopUpPanel';
import { AutoReloadPanel } from '@/features/billing/components/AutoReloadPanel';
import { useUpgradeWaitlistStatus } from '@/features/billing/hooks/use-upgrade-waitlist';
import { resolveUpgradeAccess } from '@/features/billing/services/upgrade-waitlist';
import {
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  getBillingPlanPricing,
  getPlanPriceUsd,
  isTeamPlanTier,
  subscriptionPlanTierOf,
  teamSeatPlanTier,
  isBillingPlanTier,
  isContractPricedPlan,
  isPerSeatBillingPlan,
  isFreeBillingPlanTier,
  isSelfServeIndividualPlanTier,
  creditsFromCents,
  creditsFromMicrousd,
  formatCreditAmount,
  COMPANY_SITE_NAME,
} from '@agiworkforce/types';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { ServiceNotices } from '@shared/components/ServiceNotices';
import { SettingsPageLink } from '../components/SettingsSectionLink';
import { EnterpriseCollectionBanner } from '../components/EnterpriseCollectionBanner';
import { toUserMessage } from '@/lib/user-error-message';
import {
  STORE_SUBSCRIPTION_MANAGEMENT_URL,
  isStoreBillingSource,
} from '@/lib/billing/store-subscription-management';
import { HelpArticleLink } from '@/features/support/components/HelpArticleLink';
import {
  PERSONAL_GRANT_PLAN_SENTENCE,
  PERSONAL_GRANT_SUPPORT_PATH,
  isPersonalGrantPlan,
  planPeriodEndKind,
  type PlanPeriodEndKind,
} from '@/features/billing/lib/subscription-owner-presentation';
import { PaneTitle } from '@shared/components/PaneTitle';

const PERIOD_END_ROW_LABEL: Record<PlanPeriodEndKind, string> = {
  trial: 'Trial ends on',
  ends: 'Ends on',
  renews: 'Renews on',
  period: 'Current period ends',
  lapsed: 'Period ended on',
};

interface PaymentMethod {
  id: string;
  type: string;
  is_default: boolean;
  card?: { brand: string; last4: string; exp_month: number; exp_year: number };
}

interface Invoice {
  id: string;
  number: string;
  status: string;
  amount: number;
  currency: string;
  created_at: string;
  hosted_invoice_url: string | null;
  invoice_pdf: string | null;
}

type CreditTransactionType = 'purchase' | 'adjustment' | 'refund' | 'bonus' | 'deduction';

interface CreditHistoryEntry {
  id: string;
  transaction_type: CreditTransactionType | string;
  amount_cents: number;
  balance_effect_cents: number;
  label?: string | null;
  credits?: number;
  feature?: string | null;
  model?: string | null;
  created_at: string;
}

const CREDIT_CHANGE_FALLBACK_LABEL = 'Credit balance change';

const CREDIT_CENT_FRACTION = 100;

function roundedCredits(credits: number): number {
  return Math.round(credits * CREDIT_CENT_FRACTION) / CREDIT_CENT_FRACTION;
}

function formatCredits(cents: number): string {
  return formatCreditAmount(roundedCredits(creditsFromCents(Math.abs(cents))));
}

function formatSignedCredits(cents: number): string {
  if (roundedCredits(creditsFromCents(cents)) === 0) return formatCreditAmount(0);
  return `${cents < 0 ? '-' : '+'}${formatCredits(cents)}`;
}

/** A ledger entry's exact credits when the server states them, else its whole cents. */
function formatEntryCredits(entry: { credits?: number; balance_effect_cents: number }): string {
  if (typeof entry.credits !== 'number' || !Number.isFinite(entry.credits))
    return formatSignedCredits(entry.balance_effect_cents);
  const rounded = roundedCredits(Math.abs(entry.credits));
  if (rounded === 0) return formatCreditAmount(0);
  return `${entry.credits < 0 ? '-' : '+'}${formatCreditAmount(rounded)}`;
}

type BillingListState<T> =
  | { status: 'idle' | 'loading'; items: T[] }
  | { status: 'ready'; items: T[] }
  | { status: 'error'; items: T[]; message: string };

const BILLING_SOURCE_LABEL: Record<string, string> = {
  stripe: `${COMPANY_SITE_NAME} (card on file)`,
  apple: 'the Apple App Store',
  google: 'Google Play',
  manual: 'your organization',
};

const TERMINAL_BILLING_STATUSES = new Set([
  'none',
  'canceled',
  'cancelled',
  'expired',
  'incomplete_expired',
]);

const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = {
  active: 'Active',
  trialing: 'Free trial',
  past_due: 'Past due',
  unpaid: 'Unpaid',
  canceled: 'Canceled',
  cancelled: 'Canceled',
  incomplete: 'Incomplete',
  incomplete_expired: 'Incomplete (expired)',
  paused: 'Paused',
  expired: 'Expired',
  none: 'Inactive',
};

function humanizeStatus(status: string): string {
  return (
    SUBSCRIPTION_STATUS_LABEL[status] ??
    status.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
  );
}

interface OverageBody {
  enabled?: boolean;
  available_microusd?: number;
  self_serve?: boolean;
  on_hold?: boolean;
}

function overageAvailableCreditsOf(body: OverageBody): number {
  return creditsFromMicrousd(Number(body.available_microusd ?? 0));
}

type SavedCard = NonNullable<PaymentMethod['card']>;

function cardBrandName(card: SavedCard): string {
  return `${card.brand.charAt(0).toUpperCase()}${card.brand.slice(1)}`;
}

function describeCard(card: SavedCard): string {
  return `${cardBrandName(card)} ending in ${card.last4}`;
}

function cardExpiry(card: SavedCard): string {
  return `${String(card.exp_month).padStart(2, '0')}/${card.exp_year}`;
}

function PlanIcon({ tier }: { tier: string }) {
  return (
    <div
      style={{
        width: 48,
        height: 48,
        borderRadius: '50%',
        background: 'var(--bg-hover)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <AgiMark
        size={26}
        mono
        ariaLabel=""
        style={{ color: isFreeBillingPlanTier(tier) ? 'var(--text-3)' : 'var(--text-1)' }}
      />
    </div>
  );
}

const SECTION_HEADING_STYLE: React.CSSProperties = {
  margin: '0 0 var(--space-2)',
  fontSize: 16,
  fontWeight: 600,
  color: 'var(--text-1)',
};

const TABLE_HEADER_CELL_STYLE: React.CSSProperties = {
  padding: 'var(--space-3) var(--space-4)',
  fontSize: 14,
  fontWeight: 500,
  color: 'var(--text-3)',
  whiteSpace: 'nowrap',
};

const TABLE_CELL_CLASS = 'px-[var(--space-4)] py-[var(--space-3)]';
/** An invoice row names no number here, so on a phone its link takes that place, beside the status. */
const INVOICE_ACTION_CLASS = `${RECEIPT_TABLE.detail} max-md:text-start`;

function SectionHeader({ title }: { title: string }) {
  return (
    <h2
      style={{
        ...SECTION_HEADING_STYLE,
        margin: 0,
        padding: 'var(--space-4) var(--space-5)',
        borderBottom: '1px solid var(--settings-border)',
      }}
    >
      {title}
    </h2>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 'var(--space-4)',
        minHeight: 32,
      }}
    >
      <span style={{ fontSize: 14, color: 'var(--text-3)', flexShrink: 0 }}>{label}</span>
      {children}
    </div>
  );
}

const OUTLINE_BUTTON_STYLE: React.CSSProperties = {
  padding: 'var(--space-2) var(--space-4)',
  background: 'transparent',
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius)',
  color: 'var(--text-2)',
  fontSize: 14,
};

export function BillingSection() {
  const subscription = useBillingStore((s) => s.subscription);
  const billingInitialized = useBillingStore((s) => s.initialized);
  const billingLoading = useBillingStore((s) => s.isLoading);
  const billingError = useBillingStore((s) => s.error);
  const billingUnauthenticated = useBillingStore((s) => s.unauthenticated);
  const refreshUser = useBillingStore((s) => s.refreshUser);

  const [portalPending, setPortalPending] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [billingDetailsRefresh, setBillingDetailsRefresh] = useState(0);
  const [overageEnabled, setOverageEnabled] = useState(false);
  const [overageAvailableCredits, setOverageAvailableCredits] = useState(0);
  const [overageRead, setOverageRead] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [overagePending, setOveragePending] = useState(false);
  const [creditsSoldOnFree, setCreditsSoldOnFree] = useState(false);
  const [creditsOnHold, setCreditsOnHold] = useState(false);
  const [overageError, setOverageError] = useState<string | null>(null);
  const [planState, setPlanState] = useState<PlanChangeState | null>(null);
  const [dispute, setDispute] = useState<OpenDispute | null>(null);
  const [disputeUnknown, setDisputeUnknown] = useState(false);
  const [planStateError, setPlanStateError] = useState<string | null>(null);
  const [planActionPending, setPlanActionPending] = useState(false);
  const [planActionError, setPlanActionError] = useState<string | null>(null);
  const [downgradeOpen, setDowngradeOpen] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirmAction(ENGLISH_ONLY);
  const planStateRevision = useRef(0);

  function adoptPlanState(state: PlanChangeState) {
    planStateRevision.current += 1;
    setPlanState(state);
  }

  async function setOverage(next: boolean) {
    if (overagePending) return;
    setOveragePending(true);
    setOverageError(null);
    const previous = overageEnabled;
    setOverageEnabled(next);
    try {
      const response = await fetch('/api/billing/overage', {
        method: 'PUT',
        credentials: 'include',
        headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ enabled: next }),
      });
      const body = (await response.json().catch(() => null)) as
        (OverageBody & { error?: { message?: string } }) | null;
      if (!response.ok) throw new Error(body?.error?.message ?? 'Could not update the setting.');
      setOverageEnabled(body?.enabled === true);
      setOverageAvailableCredits(overageAvailableCreditsOf(body ?? {}));
    } catch (error) {
      setOverageEnabled(previous);
      setOverageError(toUserMessage(error, 'Could not update the setting.'));
    } finally {
      setOveragePending(false);
    }
  }

  async function openPortal(flow?: 'cancel') {
    if (portalPending) return;
    setPortalPending(true);
    setPortalError(null);
    try {
      if ((await openBillingPortal(undefined, flow)) === 'handed-off') setPortalPending(false);
    } catch (error) {
      setPortalError(toUserMessage(error, 'Could not open billing portal.'));
      setPortalPending(false);
    }
  }

  async function resumePlan() {
    if (planActionPending) return;
    setPlanActionPending(true);
    setPlanActionError(null);
    try {
      adoptPlanState(await keepCurrentPlan());
    } catch (error) {
      setPlanActionError(
        toUserMessage(error, 'Your plan could not be resumed. Nothing was changed.'),
      );
    } finally {
      setPlanActionPending(false);
    }
  }

  function requestSwitchToMonthly() {
    const target = planState?.cadenceSwitch;
    if (!target || planActionPending) return;
    const label = getBillingPlanPricing(target.plan).label;
    const switchOn = formatBillingDate(planState?.periodEnd);
    const monthlyPrice = formatRecurringMoney(
      target.price.amountCents,
      target.price.currency,
      target.price.interval,
    );
    confirm({
      title: `Switch ${label} to monthly billing?`,
      description: `${label} switches to monthly billing ${switchOn ? `on ${switchOn}, ` : ''}when your yearly term ends, and then renews at ${monthlyPrice} plus tax. Nothing is charged today. Once the switch happens, yearly billing is no longer available for ${label}.`,
      confirmLabel: 'Switch to monthly',
      destructive: false,
      onConfirm: async () => {
        setPlanActionPending(true);
        setPlanActionError(null);
        try {
          adoptPlanState(await scheduleDowngrade(target.plan));
        } catch (error) {
          setPlanActionError(
            toUserMessage(error, 'The switch to monthly billing could not be scheduled.'),
          );
        } finally {
          setPlanActionPending(false);
        }
      },
    });
  }

  const entitledTier: string = String(
    subscription?.billing_tier ?? subscription?.tier ?? 'free',
  ).toLowerCase();
  const tier: string = isBillingPlanTier(entitledTier)
    ? subscriptionPlanTierOf(entitledTier)
    : entitledTier;
  const planLabel = isBillingPlanTier(tier) ? getBillingPlanPricing(tier).label : undefined;
  const displayPlanLabel = planLabel ?? subscription?.display_name ?? '';
  const listPriceUsd = getPlanPriceUsd(tier, 'monthly');
  const premiumSeatPriceUsd = isTeamPlanTier(tier)
    ? getPlanPriceUsd(teamSeatPlanTier('premium'), 'monthly')
    : null;
  const yearlyPrice = planState?.price?.interval === 'yearly' ? planState.price : null;
  const planPriceLabel = isContractPricedPlan(tier)
    ? 'Custom, set by your contract'
    : yearlyPrice
      ? formatRecurringMoney(yearlyPrice.amountCents, yearlyPrice.currency, yearlyPrice.interval)
      : listPriceUsd !== null && listPriceUsd > 0
        ? premiumSeatPriceUsd !== null
          ? `${formatUsdAmount(listPriceUsd)}/mo per Standard seat, ${formatUsdAmount(premiumSeatPriceUsd)}/mo per Premium seat`
          : `${formatUsdAmount(listPriceUsd)}/mo${isPerSeatBillingPlan(tier) ? ' per seat' : ''}`
        : null;

  const isFreeTier = isFreeBillingPlanTier(tier);
  const { status: upgradeWaitlistStatus, checking: checkingUpgradeAccess } =
    useUpgradeWaitlistStatus({ enabled: isFreeTier });
  const hidesBillingTrouble =
    isFreeTier &&
    (checkingUpgradeAccess || resolveUpgradeAccess(upgradeWaitlistStatus) === 'waitlist');

  const billingSource = subscription?.subscription_source ?? null;
  const storeManagementUrl = isStoreBillingSource(billingSource)
    ? STORE_SUBSCRIPTION_MANAGEMENT_URL[billingSource]
    : null;
  const isStoreBilled = storeManagementUrl !== null;
  const personalGrant = isPersonalGrantPlan(subscription);
  const billingSourceLabel = personalGrant
    ? COMPANY_SITE_NAME
    : billingSource
      ? (BILLING_SOURCE_LABEL[billingSource] ?? billingSource)
      : null;

  const isManagedPaid = !isFreeTier && ['active', 'trialing'].includes(subscription?.status ?? '');
  const billingStatus = (subscription?.status ?? 'none').trim().toLowerCase();
  const billingOwnerTerminal = TERMINAL_BILLING_STATUSES.has(billingStatus);
  const canAdjustPlan =
    isFreeTier ||
    billingOwnerTerminal ||
    (billingSource === 'stripe' && ['active', 'trialing'].includes(billingStatus));
  const planChangeBlockedCopy = personalGrant ? (
    <>
      {PERSONAL_GRANT_PLAN_SENTENCE}{' '}
      <SettingsPageLink
        href={PERSONAL_GRANT_SUPPORT_PATH}
        style={{ color: 'var(--chat-accent-primary-text)', textDecoration: 'underline' }}
      >
        Contact support
      </SettingsPageLink>{' '}
      to change it.
    </>
  ) : billingSource === 'apple' ? (
    'Change or cancel this subscription with Apple before starting web billing.'
  ) : billingSource === 'google' ? (
    'Change or cancel this subscription with Google Play before starting web billing.'
  ) : billingSource === 'manual' ? (
    'This plan is managed by your organization. Contact an administrator to change it.'
  ) : billingSource === 'stripe' ? (
    'Resolve the current billing status in Manage billing before changing plans.'
  ) : (
    'Billing ownership is not verified. Refresh your account before changing plans.'
  );
  const hasStripeBilling = billingInitialized && billingSource === 'stripe';
  const ownPlan = billingInitialized ? (subscription?.own_subscription ?? null) : null;
  const paysThroughStripe = hasStripeBilling || ownPlan?.subscription_source === 'stripe';
  const canBuyTopUps =
    (isFreeTier && creditsSoldOnFree) ||
    (isManagedPaid &&
      (billingSource === 'stripe' || billingSource === 'apple' || billingSource === 'google'));
  const holdsCredits = overageAvailableCredits > 0 || creditsOnHold;
  const readsPlanState = hasStripeBilling && isManagedPaid;
  const endingSoon = planState
    ? planState.cancelAt !== null
    : subscription?.cancel_at_period_end === true;
  const scheduledChange = planState?.scheduledChange ?? null;
  const canScheduleDowngrade = planState
    ? !planState.downgradeBlock && planState.downgradeTargets.length > 0
    : isSelfServeIndividualPlanTier(tier) &&
      SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.indexOf(tier) > 0 &&
      !endingSoon;

  const [paymentMethods, setPaymentMethods] = useState<BillingListState<PaymentMethod>>({
    status: 'idle',
    items: [],
  });
  const [invoices, setInvoices] = useState<BillingListState<Invoice>>({
    status: 'idle',
    items: [],
  });
  const [creditHistory, setCreditHistory] = useState<BillingListState<CreditHistoryEntry>>({
    status: 'idle',
    items: [],
  });

  useEffect(() => {
    let cancelled = false;
    if (!billingInitialized || billingLoading) {
      setPaymentMethods({ status: 'idle', items: [] });
      setInvoices({ status: 'idle', items: [] });
      return;
    }
    setOverageRead('loading');
    void fetch('/api/billing/overage', { credentials: 'include' })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<OverageBody>;
      })
      .then((body) => {
        if (cancelled) return;
        setOverageEnabled(body.enabled === true);
        setOverageAvailableCredits(overageAvailableCreditsOf(body));
        setCreditsSoldOnFree(body.self_serve === true);
        setCreditsOnHold(body.on_hold === true);
        setOverageRead('ready');
      })
      .catch(() => {
        if (!cancelled) setOverageRead('failed');
      });
    if (!paysThroughStripe) {
      setPaymentMethods({ status: 'ready', items: [] });
      setInvoices({ status: 'ready', items: [] });
      return;
    }
    setPaymentMethods({ status: 'loading', items: [] });
    setInvoices({ status: 'loading', items: [] });
    void (async () => {
      const [paymentResult, invoiceResult] = await Promise.allSettled([
        fetch('/api/billing/payment-methods', { credentials: 'include' }).then(async (response) => {
          if (!response.ok) {
            throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
          }
          const json = (await response.json()) as { payment_methods?: PaymentMethod[] };
          return json.payment_methods ?? [];
        }),
        fetch('/api/billing/invoices', { credentials: 'include' }).then(async (response) => {
          if (!response.ok) {
            throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
          }
          const json = (await response.json()) as { invoices?: Invoice[] };
          return json.invoices ?? [];
        }),
      ]);
      if (cancelled) return;
      setPaymentMethods(
        paymentResult.status === 'fulfilled'
          ? { status: 'ready', items: paymentResult.value }
          : {
              status: 'error',
              items: [],
              message: toUserMessage(paymentResult.reason, 'Payment methods could not be loaded.'),
            },
      );
      setInvoices(
        invoiceResult.status === 'fulfilled'
          ? { status: 'ready', items: invoiceResult.value }
          : {
              status: 'error',
              items: [],
              message: toUserMessage(invoiceResult.reason, 'Invoices could not be loaded.'),
            },
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [billingDetailsRefresh, billingInitialized, billingLoading, paysThroughStripe]);

  useEffect(() => {
    let cancelled = false;
    if (!paysThroughStripe || billingLoading) {
      setDispute(null);
      setDisputeUnknown(false);
      return;
    }
    fetchOpenDispute()
      .then((open) => {
        if (cancelled) return;
        setDispute(open);
        setDisputeUnknown(false);
      })
      .catch(() => {
        if (cancelled) return;
        setDispute(null);
        setDisputeUnknown(true);
      });
    return () => {
      cancelled = true;
    };
  }, [billingDetailsRefresh, billingLoading, paysThroughStripe]);

  useEffect(() => {
    let cancelled = false;
    const revision = ++planStateRevision.current;
    setPlanStateError(null);
    if (!readsPlanState || billingLoading) {
      setPlanState(null);
      return;
    }
    fetchPlanChangeState()
      .then((state) => {
        if (!cancelled && revision === planStateRevision.current) setPlanState(state);
      })
      .catch((error: unknown) => {
        if (cancelled || revision !== planStateRevision.current) return;
        setPlanState(null);
        setPlanStateError(
          toUserMessage(error, 'Your trial, renewal and plan change details could not be loaded.'),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [billingDetailsRefresh, billingLoading, readsPlanState]);

  useEffect(() => {
    let cancelled = false;
    if (!billingInitialized || billingLoading) {
      setCreditHistory({ status: 'idle', items: [] });
      return;
    }
    setCreditHistory({ status: 'loading', items: [] });
    void fetch('/api/billing/credit-history', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(`Credit history could not be loaded (${response.status}).`);
        const json = (await response.json()) as { transactions?: CreditHistoryEntry[] };
        return json.transactions ?? [];
      })
      .then((items) => {
        if (!cancelled) setCreditHistory({ status: 'ready', items });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setCreditHistory({
          status: 'error',
          items: [],
          message: toUserMessage(error, 'Credit history could not be loaded.'),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [billingDetailsRefresh, billingInitialized, billingLoading]);

  const defaultCard =
    paymentMethods.items.find((pm) => pm.is_default)?.card ?? paymentMethods.items[0]?.card;
  const savedCards = paymentMethods.items
    .filter((pm): pm is PaymentMethod & { card: SavedCard } => Boolean(pm.card))
    .sort((a, b) => Number(b.is_default) - Number(a.is_default));
  const openInvoice: OpenInvoiceLink | null = (() => {
    const invoice = invoices.items.find(
      (candidate) => candidate.status === 'open' && candidate.hosted_invoice_url,
    );
    return invoice?.hosted_invoice_url
      ? { amountCents: invoice.amount, currency: invoice.currency, url: invoice.hosted_invoice_url }
      : null;
  })();

  const usageComparison = planUsageComparisonLabel(tier);
  const periodEndKind = planPeriodEndKind(subscription, { endingSoon });
  const periodEndLabel = periodEndKind
    ? formatBillingDateFromSeconds(subscription?.current_period_end ?? null)
    : null;
  const periodEndRowLabel = periodEndKind ? PERIOD_END_ROW_LABEL[periodEndKind] : null;

  if (!billingInitialized || billingLoading) {
    return (
      <div
        {...ENGLISH_ONLY}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}
      >
        <span role="status" aria-live="polite" className="sr-only">
          Loading your billing account…
        </span>
        <div aria-hidden="true" className="flex items-center gap-4">
          <div className="h-12 w-12 shrink-0 animate-pulse rounded-full bg-muted" />
          <div className="flex flex-col gap-2">
            <div className="h-4 w-40 animate-pulse rounded-compact bg-muted" />
            <div className="h-3 w-56 animate-pulse rounded-compact bg-foreground/[0.07]" />
          </div>
        </div>
        <div
          aria-hidden="true"
          className="h-20 w-full animate-pulse rounded-compact bg-foreground/[0.07]"
        />
        <div
          aria-hidden="true"
          className="h-20 w-full animate-pulse rounded-compact bg-foreground/[0.07]"
        />
      </div>
    );
  }

  if (billingUnauthenticated && !subscription) {
    return (
      <div
        {...ENGLISH_ONLY}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
      >
        <PaneTitle>Billing</PaneTitle>
        <p
          role="alert"
          style={{ margin: 0, color: 'var(--settings-destructive-text)', fontSize: 14 }}
        >
          Your session expired before we could read your plan. Your subscription has not changed.
          Sign in again to see it.
        </p>
        <button
          type="button"
          onClick={() => void refreshUser()}
          style={{
            alignSelf: 'flex-start',
            padding: 'var(--space-2) var(--space-4)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!subscription) {
    return (
      <div
        {...ENGLISH_ONLY}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
      >
        <PaneTitle>Billing</PaneTitle>
        <p
          role="alert"
          style={{ margin: 0, color: 'var(--settings-destructive-text)', fontSize: 14 }}
        >
          {billingError
            ? 'We couldn’t load your billing account. Your plan has not been changed.'
            : 'We couldn’t read your plan just now. Your subscription has not changed.'}
        </p>
        <button
          type="button"
          onClick={() => void refreshUser()}
          style={{
            alignSelf: 'flex-start',
            padding: 'var(--space-2) var(--space-4)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div
      {...ENGLISH_ONLY}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}
    >
      <div>
        <PaneTitle className="mb-1">Billing</PaneTitle>
        <p style={{ fontSize: 12, color: 'var(--text-3)', margin: 0 }}>
          Your plan, credits, and payment details.
        </p>
        <div style={{ marginTop: 'var(--space-2)' }}>
          <HelpArticleLink docId="billing-and-plans" label="How plans and billing work" />
        </div>
      </div>

      {hidesBillingTrouble ? null : <ServiceNotices scope="billing" />}

      <EnterpriseCollectionBanner />

      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--space-4)',
            padding: 'var(--space-4) 0',
            borderBottom: '1px solid var(--settings-border)',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
            <PlanIcon tier={tier} />
            <div>
              <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-1)' }}>
                {isFreeTier ? 'Free plan' : `${displayPlanLabel} plan`}
              </div>
              {isFreeTier ? null : (
                <div style={{ fontSize: 14, color: 'var(--text-3)', marginTop: 'var(--space-1)' }}>
                  {usageComparison ?? humanizeStatus(subscription.status ?? 'none')}
                </div>
              )}
            </div>
          </div>
          {canAdjustPlan ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-2)',
                flexShrink: 0,
              }}
            >
              {isFreeTier ? null : (
                <SettingsPageLink
                  href="/pricing"
                  style={{
                    ...OUTLINE_BUTTON_STYLE,
                    borderRadius: 'var(--corner-control)',
                    fontSize: 14,
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  Compare plans
                </SettingsPageLink>
              )}
              <SettingsPageLink
                href="/upgrade"
                style={{
                  flexShrink: 0,
                  padding: 'var(--space-2) var(--space-4)',
                  background: 'var(--chat-text-primary)',
                  border: 'none',
                  borderRadius: 'var(--radius)',
                  color: 'var(--chat-bg)',
                  fontSize: 14,
                  fontWeight: 600,
                  textDecoration: 'none',
                  cursor: 'pointer',
                }}
              >
                {isFreeTier ? 'Upgrade plan' : 'Adjust plan'}
              </SettingsPageLink>
            </div>
          ) : (
            <span
              role="status"
              style={{
                flexShrink: 1,
                minWidth: 0,
                color: 'var(--text-3)',
                fontSize: 14,
                lineHeight: 1.4,
              }}
            >
              {planChangeBlockedCopy}
            </span>
          )}
        </div>

        {!isFreeTier && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-3)',
              padding: 'var(--space-4) 0',
              borderBottom: '1px solid var(--settings-border)',
            }}
          >
            <Row label="Status">
              <span style={{ fontSize: 14, color: 'var(--text-2)' }}>
                {dispute && !ownPlan
                  ? 'Payment disputed'
                  : humanizeStatus(subscription.status ?? 'none')}
              </span>
            </Row>
            {billingSource && billingSource !== 'none' && (
              <Row label="Billed through">
                <span style={{ fontSize: 14, color: 'var(--text-2)' }}>{billingSourceLabel}</span>
              </Row>
            )}
            {periodEndLabel && periodEndRowLabel && (
              <Row label={periodEndRowLabel}>
                <span style={{ fontSize: 14, color: 'var(--text-2)' }}>{periodEndLabel}</span>
              </Row>
            )}
            {planPriceLabel !== null && (
              <Row label="Price">
                <span style={{ fontSize: 14, color: 'var(--text-2)' }}>{planPriceLabel}</span>
              </Row>
            )}
            <BillingPlanNotices
              planLabel={displayPlanLabel}
              status={billingStatus}
              billingSource={billingSource}
              isEnterprise={isContractPricedPlan(tier)}
              periodEndSeconds={subscription.current_period_end ?? null}
              cancelAtPeriodEnd={subscription.cancel_at_period_end === true}
              planState={planState}
              catalogPriceLabel={planPriceLabel}
              paymentMethodLabel={defaultCard ? describeCard(defaultCard) : null}
              openInvoice={openInvoice}
              dispute={ownPlan ? null : dispute}
              disputeUnknown={ownPlan ? false : disputeUnknown}
              actionPending={planActionPending}
              actionError={planActionError}
              portalPending={portalPending}
              onResume={() => void resumePlan()}
              onOpenPortal={() => void openPortal()}
              onSwitchToMonthly={requestSwitchToMonthly}
            />
            {planStateError ? (
              <p
                role="alert"
                style={{ margin: 0, fontSize: 14, color: 'var(--settings-destructive-text)' }}
              >
                {planStateError}{' '}
                <button
                  type="button"
                  onClick={() => setBillingDetailsRefresh((value) => value + 1)}
                >
                  Try again
                </button>
              </p>
            ) : null}
          </div>
        )}

        {!isFreeTier && (isStoreBilled || hasStripeBilling) ? (
          <div
            style={{
              padding: 'var(--space-4) 0',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 'var(--space-2)',
            }}
          >
            {isStoreBilled && (
              <a
                href={storeManagementUrl as string}
                target="_blank"
                rel="noopener noreferrer"
                style={{ ...OUTLINE_BUTTON_STYLE, textDecoration: 'none' }}
              >
                {billingSource === 'apple' ? 'Manage in the App Store' : 'Manage on Google Play'}
              </a>
            )}
            {hasStripeBilling && (
              <button
                type="button"
                onClick={() => void openPortal()}
                disabled={portalPending}
                style={{ ...OUTLINE_BUTTON_STYLE, cursor: portalPending ? 'progress' : 'pointer' }}
              >
                {portalPending ? 'Opening…' : 'Manage billing'}
              </button>
            )}
            {hasStripeBilling && canScheduleDowngrade && !scheduledChange && (
              <button
                type="button"
                onClick={() => setDowngradeOpen(true)}
                style={{ ...OUTLINE_BUTTON_STYLE, cursor: 'pointer' }}
              >
                Switch to a smaller plan
              </button>
            )}
            {hasStripeBilling && isManagedPaid && !endingSoon && !scheduledChange && (
              <button
                type="button"
                onClick={() => void openPortal('cancel')}
                disabled={portalPending}
                style={{
                  ...OUTLINE_BUTTON_STYLE,
                  color: 'var(--settings-destructive-text)',
                  cursor: portalPending ? 'progress' : 'pointer',
                }}
              >
                Cancel plan
              </button>
            )}
          </div>
        ) : null}
        {ownPlan ? (
          <OwnPlanPanel
            plan={ownPlan}
            statusLabel={humanizeStatus(ownPlan.status)}
            openInvoice={openInvoice}
            disputed={dispute !== null}
            disputeUnknown={disputeUnknown}
            portalPending={portalPending}
            onOpenPortal={() => void openPortal()}
            onCancel={() => void openPortal('cancel')}
          />
        ) : null}
        {portalError && (
          <p
            role="alert"
            style={{
              margin: 0,
              padding: '0 0 var(--space-4)',
              fontSize: 14,
              color: 'var(--settings-destructive-text)',
            }}
          >
            {portalError}
          </p>
        )}
      </div>

      {paysThroughStripe && (
        <div>
          <h2 style={SECTION_HEADING_STYLE}>Payment</h2>
          {paymentMethods.status === 'loading' || paymentMethods.status === 'idle' ? (
            <div
              aria-hidden="true"
              className="flex items-center gap-3 border-b border-[var(--settings-border)] py-3.5"
            >
              <div className="h-6 w-9 shrink-0 animate-pulse rounded-compact bg-muted" />
              <div className="h-3 w-40 animate-pulse rounded-compact bg-foreground/[0.07]" />
            </div>
          ) : (
            <div>
              {savedCards.map((pm) => (
                <div
                  key={pm.id}
                  style={{
                    padding: 'var(--space-4) 0',
                    borderBottom: '1px solid var(--settings-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 'var(--space-4)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--space-3)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>
                      {cardBrandName(pm.card)}
                    </span>
                    <span style={{ fontSize: 14, color: 'var(--text-2)' }}>
                      •••• {pm.card.last4}
                    </span>
                    {pm.is_default ? (
                      <span
                        style={{
                          padding: 'var(--space-1) var(--space-3)',
                          background: 'var(--bg-hover)',
                          border: '1px solid var(--settings-border)',
                          borderRadius: 'var(--corner-control)',
                          color: 'var(--text-2)',
                          fontSize: 14,
                          lineHeight: 1.2,
                        }}
                      >
                        Default
                      </span>
                    ) : null}
                  </div>
                  <span style={{ fontSize: 14, color: 'var(--text-3)' }}>
                    Expires {cardExpiry(pm.card)}
                  </span>
                </div>
              ))}
              <div
                style={{
                  padding: 'var(--space-4) 0',
                  borderBottom: '1px solid var(--settings-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 'var(--space-4)',
                }}
              >
                <span style={{ fontSize: 14, color: 'var(--text-2)' }}>
                  {paymentMethods.status === 'error'
                    ? 'Payment method unavailable'
                    : savedCards.length === 0
                      ? 'No card on file'
                      : null}
                </span>
                <button
                  type="button"
                  onClick={() => void openPortal()}
                  disabled={portalPending}
                  style={{
                    ...OUTLINE_BUTTON_STYLE,
                    borderRadius: 'var(--radius-md)',
                    fontSize: 14,
                    cursor: portalPending ? 'progress' : 'pointer',
                  }}
                >
                  {portalPending
                    ? 'Opening…'
                    : paymentMethods.status === 'error'
                      ? 'Open billing portal'
                      : savedCards.length > 0
                        ? 'Manage cards'
                        : 'Add payment method'}
                </button>
              </div>
            </div>
          )}
          {paymentMethods.status === 'error' && (
            <p
              role="alert"
              style={{
                margin: 0,
                padding: 'var(--space-2) 0 0',
                color: 'var(--settings-destructive-text)',
                fontSize: 14,
              }}
            >
              {paymentMethods.message}{' '}
              <button type="button" onClick={() => setBillingDetailsRefresh((value) => value + 1)}>
                Try again
              </button>
            </p>
          )}
        </div>
      )}

      <div>
        <h2 style={SECTION_HEADING_STYLE}>Invoices</h2>
        {invoices.status === 'loading' || invoices.status === 'idle' ? (
          <div aria-hidden="true" className="flex flex-col gap-2 py-1">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="h-8 w-full animate-pulse rounded-compact bg-foreground/[0.07]"
              />
            ))}
          </div>
        ) : invoices.status === 'ready' && invoices.items.length > 0 ? (
          <div className="relative overflow-x-auto max-md:rounded-lg max-md:border max-md:border-border">
            <table
              role="table"
              className={RECEIPT_TABLE.table}
              style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}
            >
              <thead role="rowgroup" className={RECEIPT_TABLE.head}>
                <tr
                  role="row"
                  style={{
                    borderBottom: '1px solid var(--settings-border)',
                    background: 'var(--bg-hover)',
                  }}
                >
                  {['Date', 'Total', 'Status', 'Actions'].map((col, i) => (
                    <th
                      key={col}
                      role="columnheader"
                      scope="col"
                      style={{
                        ...TABLE_HEADER_CELL_STYLE,
                        textAlign: i === 3 ? 'right' : 'left',
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup" className={RECEIPT_TABLE.body}>
                {invoices.items.map((inv, idx) => (
                  <tr
                    key={inv.id}
                    role="row"
                    className={RECEIPT_TABLE.row}
                    style={{
                      borderBottom:
                        idx < invoices.items.length - 1
                          ? '1px solid var(--settings-border)'
                          : 'none',
                    }}
                  >
                    <td
                      role="cell"
                      className={`${TABLE_CELL_CLASS} ${RECEIPT_TABLE.date}`}
                      style={{
                        color: 'var(--text-1)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatBillingDate(inv.created_at) ?? ''}
                    </td>
                    <td
                      role="cell"
                      className={`${TABLE_CELL_CLASS} ${RECEIPT_TABLE.amount}`}
                      style={{
                        color: 'var(--text-2)',
                        fontFamily: 'var(--mono)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatBillingMoney(inv.amount, inv.currency)}
                    </td>
                    <td
                      role="cell"
                      className={`${TABLE_CELL_CLASS} ${RECEIPT_TABLE.status}`}
                      style={{
                        color: 'var(--text-3)',
                        textTransform: 'capitalize',
                      }}
                    >
                      {inv.status}
                    </td>
                    <td
                      role="cell"
                      className={`${TABLE_CELL_CLASS} text-right ${INVOICE_ACTION_CLASS}`}
                      style={{
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {inv.hosted_invoice_url ? (
                        <a
                          href={inv.hosted_invoice_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            fontSize: 14,
                            color: 'var(--chat-accent-primary-text)',
                            textDecoration: 'underline',
                          }}
                        >
                          {inv.status === 'open' ? 'Pay' : 'View'}
                        </a>
                      ) : (
                        <span style={{ fontSize: 14, color: 'var(--text-3)' }}>Not issued yet</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : invoices.status === 'error' ? (
          <p
            role="alert"
            style={{ margin: 0, color: 'var(--settings-destructive-text)', fontSize: 14 }}
          >
            {invoices.message}{' '}
            <button type="button" onClick={() => setBillingDetailsRefresh((value) => value + 1)}>
              Try again
            </button>
          </p>
        ) : (
          <p style={{ fontSize: 14, color: 'var(--text-3)', margin: 0 }}>
            {isStoreBilled
              ? `Receipts for this plan are issued by ${BILLING_SOURCE_LABEL[billingSource as string]} and are not available here.`
              : personalGrant
                ? 'Invoices for this plan are not available here.'
                : billingSource === 'manual'
                  ? 'Invoices for this plan are provided by your organization and are not available here.'
                  : isFreeTier
                    ? 'Invoices appear here once you are billed on a paid plan.'
                    : 'No invoices yet. Invoices appear here once your first billing cycle closes.'}
          </p>
        )}
      </div>

      {canBuyTopUps || isFreeTier ? <TopUpPanel tier={tier} canBuy={canBuyTopUps} /> : null}

      {canBuyTopUps && billingSource === 'stripe' ? (
        <AutoReloadPanel
          onAddPaymentMethod={() => void openPortal()}
          portalPending={portalPending}
        />
      ) : null}

      {overageRead === 'failed' ? (
        <p
          role="alert"
          style={{ margin: 0, color: 'var(--settings-destructive-text)', fontSize: 14 }}
        >
          Your credit balance could not be read. What you bought has not changed.{' '}
          <button type="button" onClick={() => setBillingDetailsRefresh((value) => value + 1)}>
            Try again
          </button>
        </p>
      ) : null}

      {overageRead !== 'failed' && (canBuyTopUps || holdsCredits) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 'var(--space-4)',
            paddingTop: 'var(--space-4)',
            borderTop: '1px solid var(--settings-border)',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <p
              id="overage-toggle-label"
              style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}
            >
              {isFreeTier ? 'Use credits on Free' : 'Keep going after a usage limit'}
            </p>
            <p style={{ margin: 'var(--space-1) 0 0', fontSize: 12, color: 'var(--text-3)' }}>
              {creditsOnHold
                ? 'Your credits are on hold while we check a purchase. Contact support if this looks wrong.'
                : isFreeTier && !creditsSoldOnFree
                  ? `Free cannot spend credits right now. They stay on your account until they expire, and a paid plan can use them. ${formatCreditAmount(overageAvailableCredits)} available.`
                  : isFreeTier
                    ? `Credits pay for what Free does not include, and when your Free usage is used up. ${formatCreditAmount(overageAvailableCredits)} available.`
                    : overageAvailableCredits > 0
                      ? `Spend your credits when a usage limit stops you. ${formatCreditAmount(overageAvailableCredits)} available.`
                      : 'Spend your credits when a usage limit stops you. Buy credits above to use this.'}
            </p>
            {overageError && (
              <p
                role="alert"
                style={{
                  margin: 'var(--space-2) 0 0',
                  fontSize: 14,
                  color: 'var(--settings-destructive-text)',
                }}
              >
                {overageError}
              </p>
            )}
          </div>
          <Switch
            aria-labelledby="overage-toggle-label"
            checked={overageEnabled}
            disabled={overagePending}
            onCheckedChange={(next) => void setOverage(next)}
          />
        </div>
      )}

      <section
        style={{
          border: '1px solid var(--settings-border)',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--bg-elev)',
          overflow: 'hidden',
        }}
      >
        <SectionHeader title="Credit history" />
        {creditHistory.status === 'ready' && creditHistory.items.length > 0 ? (
          <div className="relative overflow-x-auto">
            <table
              role="table"
              className={RECEIPT_TABLE.table}
              style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}
            >
              <thead role="rowgroup" className={RECEIPT_TABLE.head}>
                <tr
                  role="row"
                  style={{
                    borderBottom: '1px solid var(--settings-border)',
                    background: 'var(--bg-hover)',
                  }}
                >
                  {['Date', 'Description', 'Amount'].map((col) => (
                    <th
                      key={col}
                      role="columnheader"
                      scope="col"
                      style={{
                        ...TABLE_HEADER_CELL_STYLE,
                        textAlign: col === 'Amount' ? 'right' : 'left',
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup" className={RECEIPT_TABLE.body}>
                {creditHistory.items.map((entry, idx) => {
                  const cents = entry.balance_effect_cents;
                  const signed = typeof entry.credits === 'number' ? entry.credits : cents;
                  return (
                    <tr
                      key={entry.id}
                      role="row"
                      className={RECEIPT_TABLE.row}
                      style={{
                        borderBottom:
                          idx < creditHistory.items.length - 1
                            ? '1px solid var(--settings-border)'
                            : 'none',
                      }}
                    >
                      <td
                        role="cell"
                        className={`${TABLE_CELL_CLASS} ${RECEIPT_TABLE.date}`}
                        style={{
                          color: 'var(--text-1)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatBillingDate(entry.created_at) ?? ''}
                      </td>
                      <td
                        role="cell"
                        className={`${TABLE_CELL_CLASS} ${RECEIPT_TABLE.detail}`}
                        style={{ color: 'var(--text-2)' }}
                      >
                        {entry.label ?? CREDIT_CHANGE_FALLBACK_LABEL}
                      </td>
                      <td
                        role="cell"
                        className={`${TABLE_CELL_CLASS} text-right ${RECEIPT_TABLE.amount}`}
                        style={{
                          color: signed < 0 ? 'var(--text-2)' : 'var(--text-1)',
                          fontFamily: 'var(--mono)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatEntryCredits(entry)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : creditHistory.status === 'error' ? (
          <div
            role="alert"
            style={{
              padding: 'var(--space-4) var(--space-5)',
              color: 'var(--settings-destructive-text)',
              fontSize: 14,
            }}
          >
            {creditHistory.message}{' '}
            <button type="button" onClick={() => setBillingDetailsRefresh((value) => value + 1)}>
              Try again
            </button>
          </div>
        ) : (
          <div style={{ padding: 'var(--space-4) var(--space-5)' }}>
            <p style={{ fontSize: 14, color: 'var(--text-3)', margin: 0 }}>
              {creditHistory.status === 'loading' || creditHistory.status === 'idle'
                ? 'Loading credit history…'
                : 'No credit activity yet.'}
            </p>
          </div>
        )}
      </section>

      <BillingPaymentHistory
        refreshKey={billingDetailsRefresh}
        onlyWithPurchases={!hasStripeBilling}
      />

      <DowngradeReviewDialog
        open={downgradeOpen}
        onClose={() => setDowngradeOpen(false)}
        onScheduled={(state) => {
          adoptPlanState(state);
          setDowngradeOpen(false);
        }}
      />
      {confirmDialog}
    </div>
  );
}
