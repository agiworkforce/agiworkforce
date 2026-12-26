import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { releaseUnresumedImageFailures } from '@/app/api/media/image/lib/image-job-executor';
import { deploymentEnvironment } from '@/lib/config/runtime-environment';
import { escapeHtml } from '@/lib/html-escape';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { clearIncident, notifyIncident } from '@/lib/server/incident/dispatch';
import { getNeonDb } from '@/lib/server/neon-db';
import { readStripeCostActivity } from '@/lib/server/payments/stripe-provider';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { CreditService, type CreditSettlementQueueSummary } from '@/lib/services/credit-service';
import { deliverDueVideoIncidentAlerts } from '@/lib/services/video-incident-alert-service';
import {
  reconcileStripeSettlement,
  STRIPE_RECONCILIATION_ALERT_RATIO,
  type StripeReconciliationSummary,
} from '@/lib/services/stripe-settlement-reconciliation-service';
import {
  recoverUnheldPaidSubscriptions,
  type PaidSubscriptionRecoverySummary,
} from '@/lib/services/paid-subscription-recovery-service';
import {
  importStripeCogsAdjustments,
  type StripeCogsImportSummary,
} from '@/lib/services/cogs-ledger-service';
import {
  claimCogsImportCoverage,
  cogsImportCoverageBehind,
  completeCogsImportCoverage,
  releaseCogsImportCoverage,
} from '@/lib/services/cogs-import-coverage';
import {
  resolveReconciliationOutcome,
  type AlertDelivery,
  type ReconciliationFailure,
} from '@/lib/services/reconciliation-outcome';
import { getHandoffConfig } from '@/lib/support/handoff/config';
import { sendSupportEmail } from '@/lib/support/handoff/resend-client';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * The SQL ceiling, not the default of 100.
 *
 * `process_credit_settlement_queue` clamps to 500 itself; asking for more
 * would be silently ignored.
 *
 * `/api/cron/recover-reservations` owns the cadence of
 * `recover_stale_managed_usage_requests` at a far shorter interval than a day, because a
 * daily run is too slow to be a reservation's path back to the user's quota.
 * The drain here is the daily backstop that runs alongside Stripe
 * reconciliation, and both are safe to overlap: rows are taken with
 * `for update skip locked` and settlement is idempotent by key.
 */
const SETTLEMENT_DRAIN_BATCH = 500;

const MAX_RECOVERED_SUBSCRIPTIONS_PER_RUN = 25;
/** Its share of maxDuration; the cost import after it needs the rest. */
const SUBSCRIPTION_RECOVERY_BUDGET_MS = 90_000;
const MAX_REPORTED_SUBSCRIPTIONS = 25;
const PAID_SUBSCRIPTION_INCIDENT_KEY = 'paid-plans-not-applied';

interface ReconcileSummary {
  processed: number;
  succeeded: number;
  pending: number;
  terminal: number;
  alerted: boolean;
  delivery: AlertDelivery;
  reason?: ReconciliationFailure;
  deliveryError?: string;
  stripe?: {
    examined: number;
    diverged: number;
    repaired: number;
    unrepaired: number;
    missingInStripe: number;
    alert: boolean;
  };
  paidSubscriptions?: {
    listed: number;
    unheld: number;
    applied: number;
    unresolved: number;
    deferred: number;
    listingTruncated: boolean;
  };
  cogs?: {
    examined: number;
    feesRecorded: number;
    adjustmentsRecorded: number;
    discountsRecorded: number;
    coveredSince: string;
    coveredUntil: string;
    behind: boolean;
  };
}

function buildDriftAlert(summary: {
  processed: number;
  succeeded: number;
  pending: number;
  terminal: number;
}): { subject: string; text: string; html: string } {
  const environment = deploymentEnvironment();
  const text = [
    `Environment: ${environment}`,
    `Observed at: ${new Date().toISOString()}`,
    `Terminal settlements this run: ${summary.terminal}`,
    `Processed: ${summary.processed} · succeeded: ${summary.succeeded} · still pending: ${summary.pending}`,
    '',
    'A terminal credit settlement is usage that was served and will never be',
    'debited. Balances are now higher than consumption for the affected accounts.',
    '',
    'NEXT STEP',
    "select id, user_id, amount_cents, last_error_code, last_error, completed_at\n  from credit_settlement_jobs\n where status = 'terminal'\n order by completed_at desc limit 50;",
    '',
    'Follow docs/runbooks/incident-response.md.',
  ].join('\n');

  return {
    subject: `[AGI WARNING] ${environment} credit settlement drift · ${summary.terminal} terminal`,
    text,
    html: `<pre style="font-family:ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
  };
}

function buildStripeDivergenceAlert(summary: StripeReconciliationSummary): {
  subject: string;
  text: string;
  html: string;
} {
  const environment = deploymentEnvironment();
  const percent = (summary.divergenceRatio * 100).toFixed(1);
  const threshold = (STRIPE_RECONCILIATION_ALERT_RATIO * 100).toFixed(1);
  const text = [
    `Environment: ${environment}`,
    `Observed at: ${new Date().toISOString()}`,
    `Subscriptions compared against Stripe: ${summary.examined}`,
    `Diverged: ${summary.diverged} (${percent}%, threshold ${threshold}%)`,
    `Repaired from Stripe: ${summary.repaired} · could not repair: ${summary.unrepaired}`,
    `Unknown to Stripe: ${summary.missingInStripe}`,
    '',
    'Stripe is the authoritative record of subscription state. Divergence above the',
    'threshold means this deployment is entitling accounts on terms Stripe does not',
    'agree with, in one direction or the other.',
    '',
    'AFFECTED',
    summary.drifts
      .slice(0, 25)
      .map(
        (drift) =>
          `${drift.stripeSubscriptionId} · user ${drift.userId} · ${drift.fields.join(', ')}` +
          (drift.repaired
            ? ' · repaired'
            : ` · NOT repaired${drift.repairError ? `: ${drift.repairError}` : ''}`),
      )
      .join('\n'),
    '',
    'Follow docs/runbooks/incident-response.md.',
  ].join('\n');

  return {
    subject: `[AGI WARNING] ${environment} Stripe subscription divergence · ${summary.diverged}/${summary.examined}`,
    text,
    html: `<pre style="font-family:ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
  };
}

async function runStripeReconciliation(): Promise<StripeReconciliationSummary | null> {
  const stripe = getStripeClientOrNull();
  if (!stripe) {
    logger.warn('STRIPE_SECRET_KEY is not set; subscription state was not compared against Stripe');
    return null;
  }

  return reconcileStripeSettlement({
    db: getNeonDb(),
    stripe,
  });
}

function buildUnappliedSubscriptionsAlert(summary: PaidSubscriptionRecoverySummary): {
  subject: string;
  text: string;
} {
  const environment = deploymentEnvironment();
  const listed = summary.unresolved.slice(0, MAX_REPORTED_SUBSCRIPTIONS);
  const rest = summary.unresolved.length - listed.length;
  const open = summary.unresolved.length + summary.deferred;
  // A repeated subject is held back for a day, so it names the latest case and a new one is always sent.
  const latest = summary.unresolved.at(-1)?.stripeSubscriptionId ?? 'left for the next run';
  return {
    subject: `[AGI WARNING] ${environment} paid plans not applied · ${open} · ${latest}`,
    text: [
      `Environment: ${environment}`,
      `Paid plans read from Stripe: ${summary.listed} · held by no account here: ${summary.unheld}`,
      `Applied: ${summary.applied.length} · not applied: ${summary.unresolved.length}`,
      `Left for the next run: ${summary.deferred}`,
      ...(summary.listingTruncated
        ? ['Stripe holds more paid plans than one run reads; only the newest were checked.']
        : []),
      '',
      'Each of these customers pays and may be without their plan. Nothing was',
      'changed for them: the reason says what a person has to settle.',
      '',
      'NOT APPLIED',
      ...listed.map(
        (entry) =>
          `${entry.stripeSubscriptionId} · user ${entry.userId ?? 'unknown'} · ${entry.code} · ${entry.message}`,
      ),
      ...(rest > 0 ? [`and ${rest} more`] : []),
      '',
      'NEXT STEP',
      'Open the subscription in the Stripe Dashboard and compare its customer with the account.',
    ].join('\n'),
  };
}

async function runPaidSubscriptionRecovery(): Promise<{
  summary: PaidSubscriptionRecoverySummary;
  failure: ReconciliationFailure | null;
} | null> {
  const stripe = getStripeClientOrNull();
  if (!stripe) return null;
  const summary = await recoverUnheldPaidSubscriptions({
    db: getNeonDb(),
    stripe,
    maxApplied: MAX_RECOVERED_SUBSCRIPTIONS_PER_RUN,
    deadlineMs: Date.now() + SUBSCRIPTION_RECOVERY_BUDGET_MS,
  });
  if (summary.unresolved.length === 0 && summary.deferred === 0 && !summary.listingTruncated) {
    await clearIncident(PAID_SUBSCRIPTION_INCIDENT_KEY);
    return { summary, failure: null };
  }
  const dispatched = await notifyIncident({
    key: PAID_SUBSCRIPTION_INCIDENT_KEY,
    severity: 'warning',
    ...buildUnappliedSubscriptionsAlert(summary),
    publishStatus: false,
  });
  logger.error(
    {
      event: 'paid_plans_not_applied',
      unresolved: summary.unresolved,
      deferred: summary.deferred,
      listingTruncated: summary.listingTruncated,
      delivery: dispatched.delivery,
    },
    'Plans paid for in Stripe could not be applied to an account',
  );
  return {
    summary,
    failure: dispatched.delivery === 'delivered' ? null : 'paid_subscription_report_undeliverable',
  };
}

interface CogsImportRun {
  summary: StripeCogsImportSummary;
  coveredSince: Date;
  coveredUntil: Date;
  behind: boolean;
}

async function runCogsImport(now: Date): Promise<CogsImportRun | null> {
  if (!getStripeClientOrNull()) return null;
  const db = getNeonDb();
  const claim = await claimCogsImportCoverage(db, now);
  if (!claim) {
    logger.info(
      { event: 'cogs_stripe_import_in_progress' },
      'Another run holds the Stripe cost import; this run left it alone',
    );
    return null;
  }

  try {
    const activity = await readStripeCostActivity(claim.window);
    if (!activity) {
      await releaseCogsImportCoverage(db, claim, null);
      return null;
    }
    const summary = await importStripeCogsAdjustments({ activity, db });
    const advanced = await completeCogsImportCoverage(db, claim, now);
    if (!advanced) {
      throw new Error('The Stripe cost import lease expired before its coverage was recorded');
    }
    return {
      summary,
      coveredSince: claim.window.since,
      coveredUntil: claim.window.until,
      behind: cogsImportCoverageBehind(claim.window.until, now),
    };
  } catch (error) {
    try {
      await releaseCogsImportCoverage(
        db,
        claim,
        error instanceof Error ? error.message : String(error),
      );
    } catch (releaseError) {
      logger.error(
        {
          event: 'cogs_stripe_import_release_failed',
          error: releaseError instanceof Error ? releaseError.message : String(releaseError),
        },
        'The Stripe cost import lease could not be released; it expires on its own',
      );
    }
    throw error;
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized credit settlement cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let summary: CreditSettlementQueueSummary | null = null;
  let creditError: unknown;
  try {
    await releaseUnresumedImageFailures(getNeonDb(), SETTLEMENT_DRAIN_BATCH);
    summary = await CreditService.processPendingSettlements(SETTLEMENT_DRAIN_BATCH, getNeonDb());
  } catch (error) {
    creditError = error;
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Credit settlement recovery cron failed',
    );
  }

  let videoAlertFailure: ReconciliationFailure | null = null;
  try {
    const videoAlerts = await deliverDueVideoIncidentAlerts(getNeonDb());
    if (videoAlerts.pending > 0 || videoAlerts.exhausted > 0) {
      logger.error(
        { event: 'video_billing_incident_alerts_pending', ...videoAlerts },
        'One or more video billing incident alerts remain undelivered',
      );
      videoAlertFailure =
        videoAlerts.exhausted > 0
          ? 'video_incident_alert_exhausted'
          : 'video_incident_alert_pending';
    }
  } catch (error) {
    logger.error(
      {
        event: 'video_billing_incident_alert_recovery_failed',
        error: error instanceof Error ? error.message : String(error),
      },
      'Video billing incident alert recovery failed',
    );
    videoAlertFailure = 'video_incident_alert_recovery_failed';
  }

  let stripeSummary: StripeReconciliationSummary | null = null;
  let stripeFailure: ReconciliationFailure | null = null;
  let stripeDivergenceAlertDelivered: boolean | null = null;
  try {
    stripeSummary = await runStripeReconciliation();
  } catch (error) {
    logger.error(
      {
        event: 'stripe_settlement_reconciliation_failed',
        error: error instanceof Error ? error.message : String(error),
      },
      'Subscription state could not be compared against Stripe',
    );
    stripeFailure = 'stripe_reconciliation_failed';
  }

  let recovery: Awaited<ReturnType<typeof runPaidSubscriptionRecovery>> = null;
  let paidSubscriptionFailure: ReconciliationFailure | null = null;
  try {
    recovery = await runPaidSubscriptionRecovery();
    paidSubscriptionFailure = recovery?.failure ?? null;
  } catch (error) {
    logger.error(
      {
        event: 'paid_subscription_recovery_failed',
        error: error instanceof Error ? error.message : String(error),
      },
      'Stripe could not be searched for paid plans no account holds',
    );
    paidSubscriptionFailure = 'paid_subscription_recovery_failed';
  }

  let cogsRun: CogsImportRun | null = null;
  let cogsCoverageBehind: ReconciliationFailure | null = null;
  try {
    cogsRun = await runCogsImport(new Date());
    if (cogsRun?.behind) {
      logger.error(
        {
          event: 'cogs_stripe_import_coverage_behind',
          coveredUntil: cogsRun.coveredUntil.toISOString(),
        },
        'Stripe cost import is still catching up; the COGS ledger is incomplete after the covered time',
      );
      cogsCoverageBehind = 'cogs_import_coverage_behind';
    }
  } catch (error) {
    logger.error(
      {
        event: 'cogs_stripe_import_failed',
        error: error instanceof Error ? error.message : String(error),
      },
      'Stripe fees, refunds and chargebacks were not imported into the COGS ledger',
    );
    stripeFailure ??= 'cogs_import_failed';
  }
  stripeFailure ??= cogsCoverageBehind;

  if (stripeSummary?.alert) {
    const alert = buildStripeDivergenceAlert(stripeSummary);
    const sent = await sendSupportEmail({
      to: getHandoffConfig().fallbackEmail,
      subject: alert.subject,
      text: alert.text,
      html: alert.html,
    });
    logger.error(
      {
        event: 'stripe_subscription_divergence',
        examined: stripeSummary.examined,
        diverged: stripeSummary.diverged,
        repaired: stripeSummary.repaired,
        unrepaired: stripeSummary.unrepaired,
        missingInStripe: stripeSummary.missingInStripe,
        delivered: sent.delivered,
      },
      sent.delivered
        ? 'Stripe subscription divergence alert dispatched'
        : 'Stripe subscription divergence alert could NOT be delivered · no human has been told',
    );
    stripeDivergenceAlertDelivered = sent.delivered;
  }

  let driftAlertDelivered: boolean | null = null;
  let driftAlertError: string | undefined;
  if (summary && !creditError && summary.terminal > 0) {
    const { subject, text, html } = buildDriftAlert(summary);
    const sent = await sendSupportEmail({
      to: getHandoffConfig().fallbackEmail,
      subject,
      text,
      html,
    });
    driftAlertDelivered = sent.delivered;
    if (!sent.delivered) driftAlertError = sent.reason;
    logger.error(
      {
        event: 'credit_settlement_drift',
        ...summary,
        ...(sent.delivered ? {} : { reason: sent.reason }),
      },
      sent.delivered
        ? 'Credit settlement drift alert dispatched'
        : 'Credit settlement drift alert could NOT be delivered · no human has been told',
    );
  }

  const outcome = resolveReconciliationOutcome({
    settlement: creditError ? null : summary,
    settlementFailed: Boolean(creditError),
    driftAlertDelivered,
    videoAlertFailure,
    stripeFailure,
    stripeDivergenceAlertDelivered,
    paidSubscriptionFailure,
  });

  if (outcome.settlement === null) {
    return NextResponse.json(
      {
        error: 'Internal server error',
        ...(outcome.reason ? { reason: outcome.reason } : {}),
      },
      { status: outcome.status },
    );
  }

  const responseBody: ReconcileSummary = {
    ...outcome.settlement,
    alerted: outcome.alerted,
    delivery: outcome.delivery,
    ...(outcome.reason ? { reason: outcome.reason } : {}),
    ...(driftAlertError ? { deliveryError: driftAlertError } : {}),
  };

  if (stripeSummary) {
    responseBody.stripe = {
      examined: stripeSummary.examined,
      diverged: stripeSummary.diverged,
      repaired: stripeSummary.repaired,
      unrepaired: stripeSummary.unrepaired,
      missingInStripe: stripeSummary.missingInStripe,
      alert: stripeSummary.alert,
    };
  }

  if (recovery) {
    const { summary: found } = recovery;
    responseBody.paidSubscriptions = {
      listed: found.listed,
      unheld: found.unheld,
      applied: found.applied.length,
      unresolved: found.unresolved.length,
      deferred: found.deferred,
      listingTruncated: found.listingTruncated,
    };
  }

  if (cogsRun) {
    responseBody.cogs = {
      examined: cogsRun.summary.examined,
      feesRecorded: cogsRun.summary.feesRecorded,
      adjustmentsRecorded: cogsRun.summary.adjustmentsRecorded,
      discountsRecorded: cogsRun.summary.discountsRecorded,
      coveredSince: cogsRun.coveredSince.toISOString(),
      coveredUntil: cogsRun.coveredUntil.toISOString(),
      behind: cogsRun.behind,
    };
  }

  return NextResponse.json(responseBody, { status: outcome.status });
}
