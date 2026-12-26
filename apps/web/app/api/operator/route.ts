import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { creditsFromMicrousd, formatCredits, MICROUSD_PER_USD } from '@agiworkforce/types';
import { getPrivateObject } from '@/lib/server/object-storage';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createError, isAppError, type AppError } from '@/lib/errors';
import {
  requirePlatformAdmin,
  requireStaffCapability,
  type StaffAuthResult,
} from '@/lib/auth-guards';
import { readJsonBody } from '@/lib/read-json-body';
import { logSecurityEvent, recordAuditEvent } from '@/lib/security-audit';
import {
  assertTargetIsNotStaff,
  assertWithinAmountLimit,
  type LimitDecision,
} from '@/lib/server/staff-limits';
import { isStepUpRequiredError } from '@/lib/server/step-up-auth';
import {
  CAPABILITIES,
  ORG_ADMIN,
  PLATFORM_ADMIN_ONLY,
  ROLE_CAPABILITIES,
  operatorActionKey,
  operatorViewKey,
  requirementFor,
  type Capability,
} from '@/features/admin/lib/staff-capabilities';
import {
  actorHolds,
  actorRoleOf,
  auditStaffChange,
  field,
  limitedActorOf,
  requireAdminStepUp,
} from '@/app/api/admin/staff-actor';
import {
  creditGrantResource,
  grantBankedResetResource,
  usageResetResource,
  spendBankedResetResource,
} from '@/features/admin/lib/step-up-resources';
import { FeedbackInboxQuerySchema } from '@/features/admin/lib/feedback-inbox';
import { isFeedbackTriageStatus } from '@/features/admin/lib/feedback-triage';
import { readFeedbackInbox } from '@/features/admin/services/feedback-inbox';
import {
  openTicketFromFeedback,
  setFeedbackTriageStatus,
} from '@/features/admin/services/founder-feedback';
import {
  grantOperatorBankedResets,
  listResetPromotionOptions,
  lookupFounderAccount,
  applyBankedResetForAccount,
  MAX_OPERATOR_RESETS_PER_GRANT,
} from '@/features/admin/services/founder-accounts';
import {
  BULK_RESET_CONFIRMATION,
  RESET_ALL_STEP_UP_RESOURCE,
} from '@/features/admin/lib/operator-actions';
import {
  readOperatorOverview,
  readRecentUsers,
  resetUserUsage,
  previewBulkUsageReset,
  resetAllUsersUsage,
  grantBonusCredits,
} from '@/features/admin/services/operator-metrics';
import { readOperatorCosts } from '@/features/admin/services/operator-cost-metrics';
import { readFounderKpis } from '@/features/admin/services/founder-kpis';
import {
  inTransaction,
  joinTransaction,
  runCountedWrite,
} from '@/features/admin/services/operator-counted-write';
import {
  filterAccount,
  filterCosts,
  filterKpis,
  filterOverview,
} from '@/features/admin/services/operator-field-filters';
import { dispatchSupportNotificationsAfterResponse } from '@/lib/support/notifications/after-response';
import {
  ingestBudgetForMaxDuration,
  ingestConnectorDirectory,
} from '@/lib/connectors/directory/ingest';
import {
  ingestBudgetForMaxDuration as pluginIngestBudgetForMaxDuration,
  ingestPluginDirectory,
} from '@/features/plugins/server/directory/ingest';

export const dynamic = 'force-dynamic';
export const maxDuration = 800;

const CONNECTOR_DIRECTORY_INGEST_BUDGET = ingestBudgetForMaxDuration(maxDuration);
const CONNECTOR_DIRECTORY_REBUILD_MODE = 'rebuild';
const PLUGIN_DIRECTORY_INGEST_BUDGET = pluginIngestBudgetForMaxDuration(maxDuration);
const PLUGIN_DIRECTORY_REBUILD_MODE = 'rebuild';
const PLUGIN_DIRECTORY_REFRESH_ACTION = 'refresh-plugin-directory';

function errorResponse(err: AppError): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: err.code,
        message: err.message,
        // The page reads which action to confirm from the step-up refusal; no
        // other refusal exposes its details.
        ...(isStepUpRequiredError(err) ? { details: err.details } : {}),
      },
    },
    { status: err.statusCode },
  );
}

const FEEDBACK_SCREENSHOT_PREFIX = 'feedback';

const OPERATOR_VIEWS = [
  'overview',
  'kpis',
  'costs',
  'users',
  'account',
  'feedback',
  'feedback-screenshot',
] as const;
type OperatorView = (typeof OPERATOR_VIEWS)[number];

function isOperatorView(value: string): value is OperatorView {
  return (OPERATOR_VIEWS as readonly string[]).includes(value);
}

/**
 * A bearer credential skips CSRF, and GET has no CSRF of its own. It must not
 * become the operator. The shared platform-admin gate then applies the cookie
 * session's lifetime, passkey, MFA and IP controls.
 */
function rejectBearerOperator(request: NextRequest): void {
  if (request.headers.get('authorization')) {
    throw createError.notFound('Not found.');
  }
}

/**
 * Lets the CEO in, and a staff member whose role holds the capability the
 * registry maps this view or action to. Anything the registry does not map is
 * the CEO's alone, so an action added without a mapping stays closed to staff.
 * Every refusal is a 404.
 */
async function authorize(request: NextRequest, key: string): Promise<StaffAuthResult> {
  const requirement = requirementFor(key);
  if (requirement === PLATFORM_ADMIN_ONLY || requirement === ORG_ADMIN) {
    const auth = await requirePlatformAdmin(request);
    return { ...auth, staff: { kind: 'platform_admin' } };
  }
  return requireStaffCapability(request, requirement);
}

/** Who is looking and what they hold, so a page shows only the controls the server would accept. */
function viewerOf(auth: StaffAuthResult): { role: string; capabilities: Capability[] } {
  return {
    role: actorRoleOf(auth),
    capabilities:
      auth.staff.kind === 'platform_admin'
        ? [...CAPABILITIES]
        : [...ROLE_CAPABILITIES[auth.staff.role]],
  };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requested = request.nextUrl.searchParams.get('view') ?? 'overview';
  const view = isOperatorView(requested) ? requested : 'overview';
  const limited = await withRateLimit(
    request,
    view === 'feedback' || view === 'feedback-screenshot' ? 'admin-feedback' : 'admin-operator',
  );
  if (limited) return limited;

  try {
    rejectBearerOperator(request);
    const auth = await authorize(request, operatorViewKey(view));
    const actorId = auth.userId;
    const actorRole = actorRoleOf(auth);
    const holds = (capability: Capability) => actorHolds(auth, capability);

    // Reading what a user sent, or their account, is staff access to user data:
    // every such read is on the audit trail with who read it and in which role.
    if (view === 'feedback') {
      const { view: _view, ...filters } = Object.fromEntries(request.nextUrl.searchParams);
      const query = FeedbackInboxQuerySchema.safeParse(filters);
      if (!query.success) {
        throw createError.validation('The feedback filters are not valid.', query.error.flatten());
      }
      const page = await readFeedbackInbox(query.data);
      await recordAuditEvent({
        userId: actorId,
        eventType: 'data_accessed',
        required: true,
        request,
        surface: 'operator',
        detail: {
          resourceType: 'feedback',
          ...(query.data.id ? { resourceId: query.data.id } : {}),
          count: page.feedback.length,
          actorRole,
        },
      });
      return NextResponse.json(page);
    }
    if (view === 'account') {
      const account = await lookupFounderAccount(request.nextUrl.searchParams.get('q') ?? '');
      if (!account) return NextResponse.json({ error: 'No account matches' }, { status: 404 });
      await recordAuditEvent({
        userId: actorId,
        eventType: 'data_accessed',
        required: true,
        request,
        surface: 'operator',
        detail: {
          resourceType: 'account',
          resourceId: account.id,
          targetUserId: account.id,
          scope: holds('account.lookup_full') ? 'full' : 'billing',
          actorRole,
        },
      });
      return NextResponse.json({
        account: filterAccount(account, holds),
        resetPromotions: holds('usage.reset_one') ? await listResetPromotionOptions() : [],
        viewer: viewerOf(auth),
      });
    }
    if (view === 'feedback-screenshot') {
      const key = request.nextUrl.searchParams.get('key') ?? '';
      if (!key.startsWith(`${FEEDBACK_SCREENSHOT_PREFIX}/`) || key.includes('..')) {
        return NextResponse.json({ error: 'unknown screenshot' }, { status: 404 });
      }
      const stored = await getPrivateObject(key);
      if (!stored) return NextResponse.json({ error: 'unknown screenshot' }, { status: 404 });
      await recordAuditEvent({
        userId: actorId,
        eventType: 'data_accessed',
        required: true,
        request,
        surface: 'operator',
        detail: { resourceType: 'feedback_screenshot', resourceId: key, actorRole },
      });
      return new NextResponse(new Uint8Array(stored.data), {
        headers: {
          'Content-Type': stored.contentType ?? 'application/octet-stream',
          'Cache-Control': 'private, no-store',
        },
      });
    }
    if (view === 'users') {
      const users = await readRecentUsers(100);
      await recordAuditEvent({
        userId: actorId,
        eventType: 'data_accessed',
        required: true,
        request,
        surface: 'operator',
        detail: { resourceType: 'account_list', count: users.length, actorRole },
      });
      return NextResponse.json({ users });
    }
    if (view === 'kpis') {
      return NextResponse.json({ kpis: filterKpis(await readFounderKpis(), holds) });
    }
    if (view === 'costs') {
      return NextResponse.json({ costs: filterCosts(await readOperatorCosts(), holds) });
    }
    return NextResponse.json({ overview: filterOverview(await readOperatorOverview(), holds) });
  } catch (error) {
    if (isAppError(error)) return errorResponse(error);
    logger.error({ error }, 'Operator dashboard read failed');
    return errorResponse(createError.internal('Could not load the dashboard.'));
  }
}

// $500 of usage, in the micro-dollars the bonus ledger stores. This is the most
// any one request may carry, for every role including the CEO, so a slipped
// zero cannot hand out $5,000. A role's own limit (`staff_limits`) applies
// below it and is read from the store, never from here.
const MAX_GRANT_MICROUSD = 500 * MICROUSD_PER_USD;
type LimitReservation = Extract<LimitDecision, { limited: true }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface OperatorActionBody {
  action?: string;
  userId?: string;
  amountMicrousd?: number;
  amountCents?: unknown;
  reason?: string;
  confirm?: string;
  mode?: string;
  feedbackId?: string;
  status?: string;
  promotionId?: string;
  count?: number;
}

/**
 * Resetting usage rewrites live billing state, so it is a POST behind CSRF, a
 * capability the registry maps to the action, a fresh step-up proof and the
 * role's limit, and it writes an audit entry naming the operator, their role,
 * the target and the values before and after. A reset that cannot be attributed
 * afterwards is indistinguishable from usage that was never recorded.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = await withRateLimit(request, 'admin-operator');
  if (limited) return limited;

  try {
    rejectBearerOperator(request);

    // Which capability applies depends on the action, so the body is read first;
    // a malformed one is reported only after the caller has passed the guard, so
    // a customer still gets the same 404 for a bad body as for a good one.
    let body: OperatorActionBody | null = null;
    let bodyError: unknown = null;
    try {
      body = await readJsonBody<OperatorActionBody>(request);
    } catch (error) {
      bodyError = error;
    }
    const claimed: unknown = body?.action;
    const requestedAction = typeof claimed === 'string' ? claimed : '';
    const auth = await authorize(request, operatorActionKey(requestedAction));
    const actorId = auth.userId;
    const actorRole = actorRoleOf(auth);
    const csrf = await requireCsrfToken(request);
    if (csrf) return NextResponse.json(await csrf.json(), { status: csrf.status });
    if (bodyError) throw bodyError;

    // A preview mutates nothing, so it answers before any confirmation gate.
    if (body?.action === 'preview-reset-all') {
      return NextResponse.json(await previewBulkUsageReset());
    }

    if (body?.action === 'reset-all-usage') {
      // The blast radius is every active account, and re-running does not undo
      // it, so the operator has to type the phrase rather than land on a
      // button. Cheap friction against an irreversible fleet-wide write.
      if (body.confirm !== BULK_RESET_CONFIRMATION) {
        throw createError.validation(
          `Type "${BULK_RESET_CONFIRMATION}" to confirm a fleet-wide usage reset.`,
        );
      }
      await requireAdminStepUp(auth, request, 'admin.usage_reset', RESET_ALL_STEP_UP_RESOURCE);
      // The reset and its audit record commit together: no record, no reset.
      const result = await inTransaction(async (tx) => {
        const cleared = await resetAllUsersUsage(actorId, tx);
        await auditStaffChange(
          auth,
          request,
          {
            action: 'reset-all-usage',
            resourceType: 'usage_window',
            resourceId: RESET_ALL_STEP_UP_RESOURCE,
            before: [
              field('accounts_with_usage', cleared.affectedUsers),
              field('credits_used', cleared.clearedCredits),
            ],
            after: [field('accounts_with_usage', 0), field('credits_used', 0)],
            severity: 'critical',
            extra: {
              affected_users: cleared.affectedUsers,
              cleared_credits: cleared.clearedCredits,
            },
          },
          { db: tx },
        );
        return cleared;
      });
      return NextResponse.json(result);
    }

    if (body?.action === 'grant-credits') {
      const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!targetUserId) throw createError.validation('userId is required.');
      // A credit is half a cent, so the amount travels in micro-dollars, exactly
      // as the ledger stores it. The old whole-cent field is refused rather than
      // read, because it rounded every odd number of credits up.
      if (body.amountCents !== undefined) {
        throw createError.validation('Send amountMicrousd; amountCents is no longer accepted.');
      }
      const amountMicrousd = body.amountMicrousd;
      if (
        typeof amountMicrousd !== 'number' ||
        !Number.isSafeInteger(amountMicrousd) ||
        amountMicrousd <= 0
      ) {
        throw createError.validation('amountMicrousd must be a positive whole number.');
      }
      if (amountMicrousd > MAX_GRANT_MICROUSD) {
        throw createError.validation(
          `A single grant is capped at ${formatCredits(creditsFromMicrousd(MAX_GRANT_MICROUSD))}. Split a larger goodwill award.`,
        );
      }
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 280) : '';
      if (!reason) throw createError.validation('reason is required so the grant is explainable.');

      await assertTargetIsNotStaff(limitedActorOf(auth), targetUserId);
      // A grant over the role's amount is refused before a proof is asked for.
      await assertWithinAmountLimit({
        actor: limitedActorOf(auth),
        action: 'credit_grant',
        quantity: amountMicrousd,
      });
      await requireAdminStepUp(
        auth,
        request,
        'admin.credit_grant',
        creditGrantResource(targetUserId, amountMicrousd),
      );

      // The role's per-grant amount and its daily total are counted in the
      // transaction that writes the grant, so a refused or failed grant counts
      // for nothing. An account with no credit period gets nothing and counts nothing.
      const grantAudit = (
        result: Awaited<ReturnType<typeof grantBonusCredits>>,
        limit: LimitReservation | null,
      ) => ({
        action: 'grant-credits',
        resourceType: 'bonus_credit_grant',
        resourceId: targetUserId,
        before: [field('bonus_grant', null)],
        after: [
          field('bonus_grant', {
            granted: result.granted,
            credits: result.credits,
            grantId: result.grantId,
            expiresAt: result.expiresAt,
          }),
        ],
        extra: {
          target_user_id: targetUserId,
          amount_microusd: amountMicrousd,
          reason,
          granted: result.granted,
          grant_id: result.grantId,
          credits: result.credits,
          expires_at: result.expiresAt,
          ...(limit
            ? {
                limit_key: limit.key,
                limit_max: limit.max,
                ...(limit.dailyTotal
                  ? {
                      daily_total_key: limit.dailyTotal.key,
                      daily_total_used_microusd: limit.dailyTotal.used,
                      daily_total_max_microusd: limit.dailyTotal.max,
                    }
                  : {}),
              }
            : {}),
        },
      });
      const { value: result } = await runCountedWrite(
        { actor: limitedActorOf(auth), action: 'credit_grant', quantity: amountMicrousd },
        async (tx, limit) => {
          const grant = await grantBonusCredits(targetUserId, amountMicrousd, actorId, tx);
          // The record is written on the grant's own transaction, so a grant never
          // exists without it. A grant that gave nothing rolls both back.
          if (grant.granted)
            await auditStaffChange(auth, request, grantAudit(grant, limit), { db: tx });
          return { value: grant, changed: grant.granted };
        },
      );
      if (!result.granted) await auditStaffChange(auth, request, grantAudit(result, null));
      return NextResponse.json(result);
    }

    if (body?.action === 'refresh-connector-directory') {
      const summary = await ingestConnectorDirectory({
        budget: CONNECTOR_DIRECTORY_INGEST_BUDGET,
        rebuild: body.mode === CONNECTOR_DIRECTORY_REBUILD_MODE,
      });
      await logSecurityEvent({
        userId: actorId,
        eventType: 'admin_action',
        severity: 'medium',
        endpoint: '/api/operator',
        details: {
          action: 'refresh-connector-directory',
          mode: summary.mode,
          entries_upserted: summary.entriesUpserted,
          entries_removed: summary.entriesRemoved,
          total_records: summary.totalRecords,
          bootstrap_complete: summary.bootstrapComplete,
          duration_ms: summary.durationMs,
        },
      });
      return NextResponse.json(summary);
    }

    if (body?.action === PLUGIN_DIRECTORY_REFRESH_ACTION) {
      const summary = await ingestPluginDirectory({
        budget: PLUGIN_DIRECTORY_INGEST_BUDGET,
        rebuild: body.mode === PLUGIN_DIRECTORY_REBUILD_MODE,
      });
      await logSecurityEvent({
        userId: actorId,
        eventType: 'admin_action',
        severity: 'medium',
        endpoint: '/api/operator',
        details: {
          action: PLUGIN_DIRECTORY_REFRESH_ACTION,
          manifest_plugins: summary.manifestPlugins,
          public_cards: summary.publicCards,
          inspections_run: summary.inspectionsRun,
          inspections_pending: summary.inspectionsPending,
          total_records: summary.totalRecords,
          duration_ms: summary.durationMs,
        },
      });
      return NextResponse.json(summary);
    }

    if (body?.action === 'feedback-status') {
      const feedbackId = typeof body.feedbackId === 'string' ? body.feedbackId.trim() : '';
      if (!UUID.test(feedbackId)) throw createError.validation('feedbackId is required.');
      if (!isFeedbackTriageStatus(body.status)) {
        throw createError.validation('status must be new, read or resolved.');
      }
      const change = await setFeedbackTriageStatus(feedbackId, body.status, actorId);
      await recordAuditEvent({
        userId: actorId,
        eventType: 'admin_policy_changed',
        request,
        surface: 'operator',
        detail: {
          resourceType: 'feedback',
          resourceId: feedbackId,
          status: 'triaged',
          changesBefore: [change.previous],
          changesAfter: [change.status],
          actorRole,
        },
      });
      return NextResponse.json(change);
    }

    if (body?.action === 'feedback-ticket') {
      const feedbackId = typeof body.feedbackId === 'string' ? body.feedbackId.trim() : '';
      if (!UUID.test(feedbackId)) throw createError.validation('feedbackId is required.');
      const ticket = await openTicketFromFeedback(feedbackId, actorId);
      if (ticket.created) dispatchSupportNotificationsAfterResponse();
      await recordAuditEvent({
        userId: actorId,
        eventType: 'admin_policy_changed',
        request,
        surface: 'operator',
        detail: {
          resourceType: 'feedback',
          resourceId: feedbackId,
          targetUserId: ticket.targetUserId,
          status: ticket.created ? 'ticket_opened' : 'ticket_existing',
          changesBefore: [ticket.previous],
          changesAfter: [ticket.ticketId],
          actorRole,
        },
      });
      return NextResponse.json(ticket);
    }

    if (body?.action === 'grant-banked-reset') {
      const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const promotionId = typeof body.promotionId === 'string' ? body.promotionId.trim() : '';
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 280) : '';
      if (!targetUserId || !promotionId) {
        throw createError.validation('userId and promotionId are required.');
      }
      if (!reason) throw createError.validation('reason is required so the grant is explainable.');
      const count = Number(body.count);
      if (!Number.isInteger(count) || count < 1) {
        throw createError.validation('Give at least one reset.');
      }
      if (count > MAX_OPERATOR_RESETS_PER_GRANT) {
        throw createError.validation(
          `One grant gives at most ${MAX_OPERATOR_RESETS_PER_GRANT} resets.`,
        );
      }
      await assertTargetIsNotStaff(limitedActorOf(auth), targetUserId);
      await requireAdminStepUp(
        auth,
        request,
        'admin.usage_reset',
        grantBankedResetResource(targetUserId, promotionId, count),
      );
      // Each reset banked is one of the day's usage resets, counted with the
      // write, so granting ten cannot get past a limit of twenty a day twice.
      const bankedAudit = (
        granted: Awaited<ReturnType<typeof grantOperatorBankedResets>>,
        limitKey: string | null,
        tx?: DatabaseAdapter,
      ) =>
        recordAuditEvent({
          userId: actorId,
          eventType: 'usage_limit_reset_applied',
          severity: 'warning',
          request,
          surface: 'operator',
          required: true,
          ...(tx ? { db: tx } : {}),
          detail: {
            resourceType: 'usage_promotion',
            resourceId: promotionId,
            targetUserId,
            status: 'granted',
            count: granted.granted,
            reason,
            expiresAt: granted.expiresAt,
            changesBefore: ['banked_resets_granted=0'],
            changesAfter: [`banked_resets_granted=${granted.granted}`],
            actorRole,
            ...(limitKey ? { changedKeys: [limitKey] } : {}),
          },
        });
      const { value: result } = await runCountedWrite(
        { actor: limitedActorOf(auth), action: 'usage_reset', quantity: count },
        async (tx, limit) => {
          const granted = await grantOperatorBankedResets(
            { userId: targetUserId, promotionId, count },
            tx,
          );
          if (granted.granted > 0) await bankedAudit(granted, limit?.key ?? null, tx);
          return { value: granted, changed: granted.granted > 0 };
        },
      );
      if (result.granted === 0) await bankedAudit(result, null);
      return NextResponse.json(result);
    }

    if (body?.action === 'use-banked-reset') {
      const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!targetUserId) throw createError.validation('userId is required.');
      await assertTargetIsNotStaff(limitedActorOf(auth), targetUserId);
      await requireAdminStepUp(
        auth,
        request,
        'admin.usage_reset',
        spendBankedResetResource(targetUserId),
      );
      // The reset service opens its own transaction; it joins this one so the
      // day's count and the reset commit together, and a refused reset, which
      // changes nothing, gives its slot back.
      const usedAudit = (
        outcome: Awaited<ReturnType<typeof applyBankedResetForAccount>>,
        limitKey: string | null,
        tx?: DatabaseAdapter,
      ) =>
        recordAuditEvent({
          userId: actorId,
          eventType: 'usage_limit_reset_applied',
          outcome: outcome.status === 'refused' ? 'denied' : 'success',
          severity: 'warning',
          request,
          surface: 'operator',
          required: true,
          ...(tx ? { db: tx } : {}),
          detail:
            outcome.status === 'refused'
              ? {
                  resourceType: 'usage_reset',
                  targetUserId,
                  status: 'refused',
                  reason: outcome.reason,
                  actorRole,
                }
              : {
                  resourceType: 'usage_reset',
                  resourceId: outcome.grantId,
                  targetUserId,
                  status: outcome.status,
                  changesBefore: ['banked_reset_used=false'],
                  changesAfter: ['banked_reset_used=true'],
                  actorRole,
                  ...(limitKey ? { changedKeys: [limitKey] } : {}),
                },
        });
      const { value: outcome } = await runCountedWrite(
        { actor: limitedActorOf(auth), action: 'usage_reset' },
        async (tx, limit) => {
          const applied = await applyBankedResetForAccount(targetUserId, joinTransaction(tx));
          const changed = applied.status === 'applied';
          if (changed) await usedAudit(applied, limit?.key ?? null, tx);
          return { value: applied, changed };
        },
      );
      if (outcome.status !== 'applied') await usedAudit(outcome, null);
      return NextResponse.json(outcome);
    }

    if (body?.action !== 'reset-usage') {
      throw createError.validation('Unknown action.');
    }

    const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (!targetUserId) throw createError.validation('userId is required.');

    await assertTargetIsNotStaff(limitedActorOf(auth), targetUserId);
    await requireAdminStepUp(auth, request, 'admin.usage_reset', usageResetResource(targetUserId));
    const resetAudit = (
      cleared: { reset: boolean; clearedCredits: number },
      limit: LimitReservation | null,
      tx?: DatabaseAdapter,
    ) =>
      auditStaffChange(
        auth,
        request,
        {
          action: 'reset-usage',
          resourceType: 'usage_window',
          resourceId: targetUserId,
          before: [field('credits_used', cleared.clearedCredits)],
          after: [field('credits_used', cleared.reset ? 0 : cleared.clearedCredits)],
          extra: {
            target_user_id: targetUserId,
            cleared_credits: cleared.clearedCredits,
            found_period: cleared.reset,
            ...(limit
              ? { limit_key: limit.key, limit_used: limit.used, limit_max: limit.max }
              : {}),
          },
        },
        tx ? { db: tx } : {},
      );
    const { value: result } = await runCountedWrite(
      { actor: limitedActorOf(auth), action: 'usage_reset' },
      async (tx, limit) => {
        const cleared = await resetUserUsage(targetUserId, actorId, tx);
        if (cleared.reset) await resetAudit(cleared, limit, tx);
        return { value: cleared, changed: cleared.reset };
      },
    );
    // An account with no credit period changed nothing, so the attempt is recorded on its own.
    if (!result.reset) await resetAudit(result, null);

    return NextResponse.json(result);
  } catch (error) {
    if (isAppError(error)) return errorResponse(error);
    logger.error({ error }, 'Operator action failed');
    return errorResponse(createError.internal('Could not complete the operator action.'));
  }
}
