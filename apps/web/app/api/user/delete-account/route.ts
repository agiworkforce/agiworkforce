import 'server-only';

import { z } from 'zod';
import { AccountDeletionScheduleTimestampSchema } from '@agiworkforce/cloud-contracts';

import { NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/rate-limit';
import { handleCorsPreflightRequest, getCorsHeaders } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { logger } from '@/lib/logger';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import { getClerkAuthUser } from '@/lib/api-auth';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import {
  resolveDeletionStatus,
  scheduledDeletionProgress,
  type DeletionOutcome,
} from '@/lib/services/deletion-manifest';
import { recordAuditEvent } from '@/lib/security-audit';
import { notifyIdentitySecurityEvent } from '@/lib/services/account-activity-notifications';
import { pseudonymizeIdentifier } from '@/lib/server/pseudonymize';
import { CONTACT_EMAIL } from '@/lib/legal-constants';
import { ACCOUNT_DELETION_CANCELLATION_WINDOW_MS } from '@/lib/account-deletion-window';
import { SubscriptionService, type SubscriptionInfo } from '@/lib/services/subscription-service';
import {
  hasLiveBillingRelationship,
  subscriptionAccessRank,
} from '@/lib/services/subscription-access-policy';
import {
  BILLING_PLAN_PRICING,
  isBillingPlanTier,
  isFreeBillingPlanTier,
} from '@agiworkforce/types';
import { handleError } from '@/lib/error-handler';
import { isStepUpRequiredError, requireStepUp } from '@/lib/server/step-up-auth';
import {
  isOrganizationPlanTier,
  resolveSubscriptionBillingSource,
} from '@/lib/server/subscription-billing-owner';
import { readBillingOwnerRow, resolveBillingCustomerId } from '@/lib/server/billing-owner-row';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';
import {
  reversePlanRenewalStop,
  stopPlanRenewalForAccountDeletion,
} from '@/lib/server/account-deletion-plan-renewal';
import type { AccountDeletionRenewalStop } from '@/lib/server/payments/stripe-provider';
import {
  STORE_BILLING_NAME,
  STORE_SUBSCRIPTION_MANAGEMENT_URL,
  isStoreBillingSource,
  type StoreBillingSource,
} from '@/lib/billing/store-subscription-management';

/**
 * What the account holder is told. The audit row keeps the full reason; a count
 * of legal holds or of internal stores is not theirs to read, and whether a hold
 * may be disclosed at all is a legal question this route must not answer.
 */
function deletionReceiptReason(outcome: DeletionOutcome): string {
  switch (outcome.status) {
    case 'pending':
      return outcome.reason;
    case 'partial':
      return 'Deletion has started and is not finished. It is retried automatically until everything is gone.';
    case 'blocked':
      return `Some of your data has to be kept for a legal reason, so nothing was deleted. Write to ${CONTACT_EMAIL} to find out more.`;
    case 'complete':
      return 'Everything in your account has been deleted.';
  }
}

const CLOSED_WINDOW_REASON =
  'The cancellation deadline has passed. Erasure is processed after it and may take longer.';

/**
 * What a read of the schedule alone can say about progress. With no schedule
 * there is nothing to describe, and once the cancellation window has closed the
 * purge owns the deletion, so "not started" would be a claim this read cannot
 * check.
 */
function scheduleProgress(
  scheduledFor: string | null,
  canCancel: boolean,
): { status?: 'pending'; statusReason?: string } {
  if (scheduledFor === null) return {};
  if (!canCancel) return { status: 'pending', statusReason: CLOSED_WINDOW_REASON };
  const outcome = resolveDeletionStatus(scheduledDeletionProgress(scheduledFor));
  return { status: 'pending', statusReason: deletionReceiptReason(outcome) };
}

export const runtime = 'nodejs';

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'",
  'X-Content-Type-Options': 'nosniff',
};

type DeletionPlan =
  | { kind: 'ending'; subscription: SubscriptionInfo; fundedForOthers?: SoleOwnedWorkspace[] }
  | { kind: 'renewal_stopped'; subscription: SubscriptionInfo; subscriptionId: string }
  | { kind: 'store_billed'; subscription: SubscriptionInfo; store: StoreBillingSource }
  | { kind: 'granted'; subscription: SubscriptionInfo };

function scheduledDeletionResponse(
  request: NextRequest,
  scheduledFor: string,
  alreadyScheduled = false,
  plan: DeletionPlan | null = null,
): NextResponse {
  const outcome = resolveDeletionStatus(scheduledDeletionProgress(scheduledFor));
  const planNotice = plan ? ` ${deletionPlanNotice(plan)}` : '';
  return NextResponse.json(
    {
      message: `Account deletion ${alreadyScheduled ? 'is already scheduled' : 'scheduled'}. To keep your account, sign in and cancel in Settings > Account before ${scheduledFor}. After that, deletion can't be undone and may take some time. If you signed in with Apple, also remove this app on your iPhone: Settings, your name, Sign in with Apple.${planNotice}`,
      scheduledFor,
      status: outcome.status,
      statusReason: deletionReceiptReason(outcome),
      ...(plan?.kind === 'store_billed'
        ? {
            storeBilling: {
              store: plan.store,
              manageUrl: STORE_SUBSCRIPTION_MANAGEMENT_URL[plan.store],
            },
          }
        : {}),
    },
    { status: 200, headers: { ...getCorsHeaders(request), ...SECURITY_HEADERS } },
  );
}

function isPaidSubscription(
  subscription: SubscriptionInfo | null,
): subscription is SubscriptionInfo {
  if (!subscription) return false;
  const planTier = (subscription.plan_tier || 'free').trim().toLowerCase();
  // A subscription to a removed plan reads as Free while Stripe can still charge
  // for it, so its Stripe id decides, not the plan name.
  if (
    isFreeBillingPlanTier(planTier) &&
    !isStripeSubscriptionId(subscription.stripe_subscription_id)
  ) {
    return false;
  }
  return hasLiveBillingRelationship(subscription.status);
}

const PAUSED_STATUS = 'paused';

/**
 * A plan paused at the store gives no access, so it does not read as paid, but the store resumes
 * charging for it when the pause ends whether or not this account still exists.
 */
function pausedStorePlan(subscription: SubscriptionInfo): DeletionPlan | null {
  if (subscription.status !== PAUSED_STATUS) return null;
  if (isFreeBillingPlanTier(subscription.plan_tier.trim().toLowerCase())) return null;
  const source = resolveSubscriptionBillingSource(subscription);
  return isStoreBillingSource(source)
    ? { kind: 'store_billed', subscription, store: source }
    : null;
}

/**
 * A plan already set to end with nothing left to collect cannot charge again,
 * so deleting gives up only its remaining paid time. Erasure ends it through
 * the same Stripe cancellation every due deletion runs before any row goes.
 */
function isEndingPaidPlan(subscription: SubscriptionInfo): boolean {
  return (
    subscription.cancel_at_period_end === true && subscriptionAccessRank(subscription.status) === 2
  );
}

function planLabel(subscription: SubscriptionInfo): string {
  const tier = subscription.plan_tier.trim().toLowerCase();
  return isBillingPlanTier(tier) ? BILLING_PLAN_PRICING[tier].label : subscription.plan_tier;
}

function deletionPlanNotice(plan: DeletionPlan): string {
  const label = planLabel(plan.subscription);
  switch (plan.kind) {
    case 'ending':
      return `Your ${label} plan, already cancelled, ends when erasure runs instead of on ${periodEndLabel(plan.subscription)}.${plan.fundedForOthers?.length ? ` It also pays for ${fundedWorkspaceLabel(plan.fundedForOthers)}, so everyone there loses the plan at the same moment.` : ''} Deleting does not refund the unused time, and you will not be charged again.`;
    case 'renewal_stopped':
      return `Your ${label} plan no longer renews and ends when erasure runs instead of on ${periodEndLabel(plan.subscription)}. Deleting does not refund the unused time, and you will not be charged again. Cancelling the deletion turns renewal back on.`;
    case 'store_billed':
      if (plan.subscription.status === PAUSED_STATUS) {
        return `Your ${label} plan is paused at ${STORE_BILLING_NAME[plan.store]}, and deleting your account does not cancel it. ${STORE_BILLING_NAME[plan.store]} charges you again when the pause ends, unless you cancel it there: ${STORE_SUBSCRIPTION_MANAGEMENT_URL[plan.store]}`;
      }
      return `Your ${label} plan is billed by ${STORE_BILLING_NAME[plan.store]}, and deleting your account does not cancel it. ${STORE_BILLING_NAME[plan.store]} keeps charging you until you cancel it there: ${STORE_SUBSCRIPTION_MANAGEMENT_URL[plan.store]}`;
    case 'granted':
      return `Your ${label} plan was given without a purchase, so it ends when erasure runs and nothing is charged or refunded.`;
  }
}

function periodEndLabel(subscription: SubscriptionInfo): string {
  const end = subscription.current_period_end;
  return end instanceof Date && !Number.isNaN(end.getTime())
    ? end.toISOString().slice(0, 10)
    : 'the end of the current billing period';
}

interface SoleOwnedWorkspace {
  id: string;
  name: string | null;
}

/**
 * Workspaces this account is the ONLY owner of.
 *
 * Read through the privileged connection on purpose: `organization_members`
 * allows a user to see their own membership row and nothing else, so a scoped
 * read can say "I am an owner" but can never say whether anyone else is. The
 * question here is about the other rows.
 *
 * A workspace already scheduled for deletion is not counted: the owner has
 * already done the thing this guard would ask them to do, and both schedules
 * run down to their own purge.
 */
const SOLE_OWNED_WORKSPACES_SQL = `select o.id::text as id, o.name
       from public.organization_members mine
       join public.organizations o on o.id = mine.organization_id
      where mine.user_id = $1
        and mine.role = 'owner'
        and o.deletion_scheduled_for is null
        and not exists (
          select 1
            from public.organization_members others
           where others.organization_id = mine.organization_id
             and others.role = 'owner'
             and others.user_id <> $1
        )`;

async function listSoleOwnedWorkspaces(userId: string): Promise<SoleOwnedWorkspace[]> {
  return getNeonDb().query<SoleOwnedWorkspace>(SOLE_OWNED_WORKSPACES_SQL, [userId]);
}

/**
 * Workspaces this account's plan pays for although someone else owns them, which
 * an ownership transfer leaves behind. Erasure ends the plan at once, and with it
 * every member's seat, so the payer cancels a renewing plan knowingly first and
 * is told what a cancelled one still pays for.
 */
const FUNDED_FOR_OTHERS_SQL = `select o.id::text as id, o.name
       from public.subscriptions s
       join public.organizations o on o.stripe_subscription_id = s.stripe_subscription_id
      where s.user_id = $1
        and o.owner_user_id is distinct from $1
        and o.deletion_scheduled_for is null`;

async function listWorkspacesFundedForOthers(userId: string): Promise<SoleOwnedWorkspace[]> {
  return getNeonDb().query<SoleOwnedWorkspace>(FUNDED_FOR_OTHERS_SQL, [userId]);
}

function fundedWorkspaceLabel(workspaces: SoleOwnedWorkspace[]): string {
  const name = workspaces[0]?.name?.trim();
  return name ? `the workspace ${name}` : 'a workspace someone else owns';
}

function fundedForOthersMessage(plan: string, workspaces: SoleOwnedWorkspace[]): string {
  const name = workspaces[0]?.name?.trim();
  return `Your ${plan} plan pays for ${name ? `the workspace ${name}` : 'a workspace'}, which someone else now owns. Nothing was deleted. Tell its owner and cancel the plan in Settings > Billing. Everyone in the workspace then keeps the plan until it ends. Erasing your account ends it at once, so delete your account after the plan has ended if they should keep the time you paid for.`;
}

function soleOwnerMessage(workspaces: SoleOwnedWorkspace[]): string {
  const named = workspaces
    .map((workspace) => workspace.name?.trim())
    .filter((name): name is string => Boolean(name));
  const subject =
    named.length > 0
      ? named.length === 1
        ? `the workspace ${named[0]}`
        : `these workspaces: ${named.join(', ')}`
      : workspaces.length === 1
        ? 'a workspace'
        : `${workspaces.length} workspaces`;
  return `You are the only owner of ${subject}. Nothing was deleted. Make someone else an owner in your workspace settings, or delete the workspace there first, then delete your account.`;
}

/**
 * Tells the account holder on every channel, because whoever asked may be someone else in their
 * session. The deletion is already scheduled, so a notice that fails never fails the request.
 */
async function announceScheduledDeletion(
  db: DatabaseAdapter,
  userId: string,
  scheduledFor: string,
): Promise<void> {
  const startsAt = new Date(scheduledFor).toLocaleString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  });
  try {
    await notifyIdentitySecurityEvent(db, {
      userId,
      event: 'account_deletion_scheduled',
      subjectRef: scheduledFor,
      context: `Deletion starts on ${startsAt}. To cancel before then, open Settings > Account.`,
    });
  } catch (error) {
    logger.error({ userId, error }, 'Scheduled account deletion could not be announced');
  }
}

type PlanAdmission =
  | { kind: 'none' }
  | { kind: 'plan'; plan: DeletionPlan }
  | { kind: 'stop_web_renewal'; subscription: SubscriptionInfo; subscriptionId: string }
  | { kind: 'refused'; subscription: SubscriptionInfo; message: string };

function isPersonalCatalogPlan(subscription: SubscriptionInfo): boolean {
  const tier = subscription.plan_tier.trim().toLowerCase();
  return isBillingPlanTier(tier) && !isOrganizationPlanTier(tier);
}

/**
 * A personal plan with no purchase recorded anywhere was granted by us, so
 * nothing outside this account can keep charging for it. A Stripe customer on
 * either row means a web purchase may exist that the row does not name.
 */
async function hasNoStripeCustomer(db: DatabaseAdapter, userId: string): Promise<boolean> {
  const row = await readBillingOwnerRow(db, userId);
  return (await resolveBillingCustomerId(db, userId, row)) === null;
}

async function admitPlan(
  db: DatabaseAdapter,
  userId: string,
  subscription: SubscriptionInfo | null,
): Promise<PlanAdmission> {
  const pausedStore = subscription ? pausedStorePlan(subscription) : null;
  if (pausedStore) return { kind: 'plan', plan: pausedStore };
  if (!isPaidSubscription(subscription)) return { kind: 'none' };
  const plan = planLabel(subscription);
  if (subscriptionAccessRank(subscription.status) !== 2) {
    return {
      kind: 'refused',
      subscription,
      message: `A payment for your ${plan} plan is still in progress, so nothing was deleted. Try again once it's settled, or email ${CONTACT_EMAIL}.`,
    };
  }
  if (isEndingPaidPlan(subscription))
    return { kind: 'plan', plan: { kind: 'ending', subscription } };
  const source = resolveSubscriptionBillingSource(subscription);
  if (isStoreBillingSource(source)) {
    return { kind: 'plan', plan: { kind: 'store_billed', subscription, store: source } };
  }
  if (source === 'stripe' && isStripeSubscriptionId(subscription.stripe_subscription_id)) {
    return {
      kind: 'stop_web_renewal',
      subscription,
      subscriptionId: subscription.stripe_subscription_id,
    };
  }
  if (
    source === 'manual' &&
    isPersonalCatalogPlan(subscription) &&
    (await hasNoStripeCustomer(db, userId))
  ) {
    return { kind: 'plan', plan: { kind: 'granted', subscription } };
  }
  return {
    kind: 'refused',
    subscription,
    message: `We couldn't find the purchase of your ${plan} plan to cancel it, so nothing was deleted. Email ${CONTACT_EMAIL} to end it, then delete your account.`,
  };
}

function renewalStopPlan(
  stop: AccountDeletionRenewalStop,
  subscription: SubscriptionInfo,
  subscriptionId: string,
): DeletionPlan | null {
  switch (stop.outcome) {
    case 'stopped':
      return { kind: 'renewal_stopped', subscription, subscriptionId };
    case 'not_renewing':
      return { kind: 'ending', subscription };
    case 'ended':
    case 'scheduled_change':
      return null;
  }
}

function activeSubscriptionRefusal(
  request: NextRequest,
  subscription: SubscriptionInfo,
  message: string,
): NextResponse {
  return NextResponse.json(
    {
      error: message,
      reason: 'active_subscription',
      planTier: subscription.plan_tier,
      status: subscription.status,
      cancelAtPeriodEnd: subscription.cancel_at_period_end ?? false,
    },
    { status: 409, headers: { ...getCorsHeaders(request), ...SECURITY_HEADERS } },
  );
}

const DeletionScheduleRowsSchema = z
  .array(
    z.object({
      deletion_requested_at: AccountDeletionScheduleTimestampSchema.nullable(),
      deletion_scheduled_for: AccountDeletionScheduleTimestampSchema.nullable(),
      can_cancel: z.boolean(),
    }),
  )
  .max(1);

type DeletionScheduleRow = z.infer<typeof DeletionScheduleRowsSchema>[number];

async function handleGet(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'account-deletion-status');
  if (rateLimitResponse) return rateLimitResponse;

  let userId: string;
  try {
    const authResult = await getClerkAuthUser(request);
    userId = authResult.userId;
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return unauthorizedResponseFor(authError);
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  }

  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
  let row: DeletionScheduleRow | undefined;
  try {
    const rows = await db.query<DeletionScheduleRow>(
      `select case when deletion_requested_at is null then null
                   when deletion_requested_at >= '0001-01-01T00:00:00Z'::timestamptz
                    and deletion_requested_at < '10000-01-01T00:00:00Z'::timestamptz
                   then to_char(deletion_requested_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                   else 'unsupported' end as deletion_requested_at,
              case when deletion_scheduled_for is null then null
                   when deletion_scheduled_for >= '0001-01-01T00:00:00Z'::timestamptz
                    and deletion_scheduled_for < '10000-01-01T00:00:00Z'::timestamptz
                   then to_char(deletion_scheduled_for at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                   else 'unsupported' end as deletion_scheduled_for,
              coalesce(deletion_scheduled_for > clock_timestamp(), false) as can_cancel
         from profiles where id = $1`,
      [userId],
    );
    row = DeletionScheduleRowsSchema.parse(rows)[0];
  } catch (error) {
    logger.error(
      { userId, error: error instanceof Error ? error.message : String(error) },
      'Could not read account deletion status',
    );
    return NextResponse.json(
      { error: 'Could not read account deletion status.' },
      { status: 500, headers: SECURITY_HEADERS },
    );
  }

  const scheduledFor = row?.deletion_scheduled_for ?? null;
  const pending = scheduledFor !== null;
  const canCancel = pending && row?.can_cancel === true;
  const progress = scheduleProgress(scheduledFor, canCancel);

  return NextResponse.json(
    {
      ...(pending ? { cancellationPrecondition: 'schedule-pair-v1' } : {}),
      pending,
      canCancel,
      requestedAt: pending ? (row?.deletion_requested_at ?? null) : null,
      scheduledFor,
      ...progress,
    },
    { status: 200, headers: { ...getCorsHeaders(request), ...SECURITY_HEADERS } },
  );
}

async function handleDelete(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'user-data-delete');
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request);
  if (csrfError) {
    return csrfError as NextResponse;
  }

  let userId: string;
  try {
    const authResult = await getClerkAuthUser(request);
    userId = authResult.userId;
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return unauthorizedResponseFor(authError);
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  }

  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });

  let admission: PlanAdmission;
  try {
    const subscription = await SubscriptionService.getSubscription(db, userId);
    admission = await admitPlan(db, userId, subscription);
  } catch (err) {
    logger.error({ userId, err }, 'Account deletion halted: subscription lookup failed');
    return NextResponse.json(
      {
        error: `Couldn't check your billing, so nothing was deleted. Try again, or contact ${CONTACT_EMAIL}.`,
      },
      { status: 503, headers: SECURITY_HEADERS },
    );
  }

  if (admission.kind === 'refused') {
    logger.warn(
      {
        userId,
        planTier: admission.subscription.plan_tier,
        status: admission.subscription.status,
      },
      'Account deletion refused while a paid subscription is active',
    );
    return activeSubscriptionRefusal(request, admission.subscription, admission.message);
  }

  let soleOwned: SoleOwnedWorkspace[];
  let fundedForOthers: SoleOwnedWorkspace[];
  try {
    soleOwned = await listSoleOwnedWorkspaces(userId);
    fundedForOthers =
      admission.kind === 'stop_web_renewal' ||
      (admission.kind === 'plan' && admission.plan.kind === 'ending')
        ? await listWorkspacesFundedForOthers(userId)
        : [];
  } catch (err) {
    logger.error({ userId, err }, 'Account deletion halted: workspace ownership lookup failed');
    return NextResponse.json(
      {
        error: `Couldn't check your workspaces, so nothing was deleted. Try again, or contact ${CONTACT_EMAIL}.`,
      },
      { status: 503, headers: SECURITY_HEADERS },
    );
  }

  if (soleOwned.length > 0) {
    logger.warn(
      { userId, workspaceCount: soleOwned.length },
      'Account deletion refused while the account is the sole owner of a workspace',
    );
    return NextResponse.json(
      {
        error: soleOwnerMessage(soleOwned),
        reason: 'sole_organization_owner',
        workspaces: soleOwned.map((workspace) => ({ id: workspace.id, name: workspace.name })),
      },
      { status: 409, headers: { ...getCorsHeaders(request), ...SECURITY_HEADERS } },
    );
  }

  if (admission.kind === 'stop_web_renewal' && fundedForOthers.length > 0) {
    logger.warn(
      { userId, workspaceCount: fundedForOthers.length },
      'Account deletion refused while the plan pays for a workspace someone else owns',
    );
    return activeSubscriptionRefusal(
      request,
      admission.subscription,
      fundedForOthersMessage(planLabel(admission.subscription), fundedForOthers),
    );
  }

  try {
    await requireStepUp({
      userId,
      action: 'account.delete',
      request,
      endpoint: '/api/user/delete-account',
    });
  } catch (error) {
    if (!isStepUpRequiredError(error)) throw error;
    const refusal = handleError(error);
    for (const [name, value] of Object.entries({
      ...getCorsHeaders(request),
      ...SECURITY_HEADERS,
    })) {
      refusal.headers.set(name, value);
    }
    return refusal;
  }

  const subjectRef = pseudonymizeIdentifier(userId, 'delete-account-subject', 16);
  const scheduledFor = new Date(Date.now() + ACCOUNT_DELETION_CANCELLATION_WINDOW_MS).toISOString();

  let plan: DeletionPlan | null = admission.kind === 'plan' ? admission.plan : null;
  if (plan?.kind === 'ending') plan = { ...plan, fundedForOthers };
  if (admission.kind === 'stop_web_renewal') {
    let stop: AccountDeletionRenewalStop;
    try {
      stop = await stopPlanRenewalForAccountDeletion(
        db,
        userId,
        admission.subscriptionId,
        scheduledFor,
      );
    } catch (err) {
      logger.error({ userId, err }, 'Account deletion halted: plan renewal could not be stopped');
      return NextResponse.json(
        {
          error: `Couldn't stop your plan from renewing, so nothing was deleted. Try again, or contact ${CONTACT_EMAIL}.`,
        },
        { status: 503, headers: SECURITY_HEADERS },
      );
    }
    if (stop.outcome === 'scheduled_change') {
      logger.warn({ userId }, 'Account deletion refused while a plan change is scheduled');
      return activeSubscriptionRefusal(
        request,
        admission.subscription,
        `Your ${planLabel(admission.subscription)} plan has a scheduled change, so nothing was deleted. Keep your current plan in Settings > Billing, then delete your account.`,
      );
    }
    plan = renewalStopPlan(stop, admission.subscription, admission.subscriptionId);
  }

  const reverseRenewalStop = async () => {
    if (plan?.kind !== 'renewal_stopped') return;
    await reversePlanRenewalStop(db, userId, plan.subscriptionId, scheduledFor);
    plan = null;
  };

  let scheduled = false;
  try {
    let scheduledRows: number;
    try {
      scheduledRows = await db.execute(
        `update profiles
         set deletion_requested_at = $1,
             deletion_scheduled_for = $2
         where id = $3
           and deletion_scheduled_for is null`,
        [new Date().toISOString(), scheduledFor, userId],
      );
    } catch (updateErr: unknown) {
      logger.error(
        { userId, error: updateErr instanceof Error ? updateErr.message : String(updateErr) },
        'Account deletion scheduling failed',
      );
      await reverseRenewalStop();
      return NextResponse.json(
        {
          error: `Couldn't schedule the deletion, so nothing was deleted. Try again, or contact ${CONTACT_EMAIL}.`,
        },
        { status: 500, headers: SECURITY_HEADERS },
      );
    }
    if (scheduledRows === 0) {
      await reverseRenewalStop();
      const [existing] = await db.query<{ deletion_scheduled_for: string | Date | null }>(
        `select deletion_scheduled_for from profiles where id = $1`,
        [userId],
      );
      if (existing) {
        const existingDeadline = existing.deletion_scheduled_for;
        if (existingDeadline !== null) {
          const deadlineMs =
            existingDeadline instanceof Date
              ? existingDeadline.getTime()
              : Date.parse(existingDeadline);
          if (Number.isFinite(deadlineMs) && deadlineMs > Date.now()) {
            return scheduledDeletionResponse(
              request,
              existingDeadline instanceof Date ? existingDeadline.toISOString() : existingDeadline,
              true,
              plan,
            );
          }
          return NextResponse.json(
            {
              error: Number.isFinite(deadlineMs)
                ? 'Deletion is already scheduled and can no longer be cancelled. It may not be finished yet.'
                : "Couldn't check the deletion schedule. Nothing changed.",
            },
            { status: 409, headers: { ...getCorsHeaders(request), ...SECURITY_HEADERS } },
          );
        }
        return NextResponse.json(
          { error: 'Account deletion state changed. Refresh before trying again.' },
          { status: 409, headers: { ...getCorsHeaders(request), ...SECURITY_HEADERS } },
        );
      }
      logger.error({ userId }, 'Account deletion matched no profiles row; nothing was scheduled');
      return NextResponse.json(
        {
          error: `Couldn't find your profile, so nothing was deleted. Contact ${CONTACT_EMAIL}.`,
        },
        { status: 500, headers: SECURITY_HEADERS },
      );
    }

    scheduled = true;
    logger.info({ userId, plan: plan?.kind ?? 'none' }, 'Account deletion scheduled');

    const scheduledOutcome = resolveDeletionStatus(scheduledDeletionProgress(scheduledFor));
    await recordAuditEvent({
      userId: null,
      eventType: 'account_deletion_requested',
      severity: 'warning',
      request,
      detail: {
        resourceType: 'account',
        subjectRef,
        status: scheduledOutcome.status,
        reason: scheduledOutcome.reason,
      },
    });

    await announceScheduledDeletion(db, userId, scheduledFor);

    return scheduledDeletionResponse(request, scheduledFor, false, plan);
  } catch (err) {
    logger.error({ userId, err }, 'Unexpected error during account deletion');
    if (!scheduled) await reverseRenewalStop();
    return NextResponse.json(
      { error: `An unexpected error occurred. Please contact ${CONTACT_EMAIL}.` },
      { status: 500, headers: SECURITY_HEADERS },
    );
  }
}

export const GET = withPrivateNoStore(handleGet);
export const DELETE = withPrivateNoStore(handleDelete);

export function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
