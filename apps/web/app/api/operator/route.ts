import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { creditsFromMicrousd, formatCredits, MICROUSD_PER_USD } from '@agiworkforce/types';
import { getPrivateObject } from '@/lib/server/object-storage';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError, isAppError, type AppError } from '@/lib/errors';
import { requirePlatformAdmin } from '@/lib/auth-guards';
import { readJsonBody } from '@/lib/read-json-body';
import { logSecurityEvent, recordAuditEvent } from '@/lib/security-audit';
import { isFeedbackTriageStatus } from '@/features/admin/lib/feedback-triage';
import {
  openTicketFromFeedback,
  setFeedbackTriageStatus,
} from '@/features/admin/services/founder-feedback';
import {
  grantOperatorBankedResets,
  listResetPromotionOptions,
  lookupFounderAccount,
  applyBankedResetForAccount,
} from '@/features/admin/services/founder-accounts';
import { BULK_RESET_CONFIRMATION } from '@/features/admin/lib/operator-actions';
import {
  readOperatorOverview,
  readRecentFeedback,
  readRecentUsers,
  resetUserUsage,
  previewBulkUsageReset,
  resetAllUsersUsage,
  grantBonusCredits,
} from '@/features/admin/services/operator-metrics';
import { readOperatorCosts } from '@/features/admin/services/operator-cost-metrics';
import { readFounderKpis } from '@/features/admin/services/founder-kpis';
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
    { error: { code: err.code, message: err.message } },
    { status: err.statusCode },
  );
}

const FEEDBACK_SCREENSHOT_PREFIX = 'feedback';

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

export async function GET(request: NextRequest): Promise<NextResponse> {
  const limited = await withRateLimit(request, 'admin-operator');
  if (limited) return limited;

  try {
    rejectBearerOperator(request);
    const { userId: actorId } = await requirePlatformAdmin(request);
    const view = request.nextUrl.searchParams.get('view') ?? 'overview';

    // Reading what a user sent, or their account, is staff access to user data:
    // every such read is on the audit trail with who read it.
    if (view === 'feedback') {
      const feedback = await readRecentFeedback(100);
      await recordAuditEvent({
        userId: actorId,
        eventType: 'data_accessed',
        request,
        surface: 'operator',
        detail: { resourceType: 'feedback', count: feedback.length },
      });
      return NextResponse.json({ feedback });
    }
    if (view === 'account') {
      const account = await lookupFounderAccount(request.nextUrl.searchParams.get('q') ?? '');
      if (!account) return NextResponse.json({ error: 'No account matches' }, { status: 404 });
      await recordAuditEvent({
        userId: actorId,
        eventType: 'data_accessed',
        request,
        surface: 'operator',
        detail: { resourceType: 'account', resourceId: account.id, targetUserId: account.id },
      });
      return NextResponse.json({ account, resetPromotions: await listResetPromotionOptions() });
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
        request,
        surface: 'operator',
        detail: { resourceType: 'feedback_screenshot', resourceId: key },
      });
      return new NextResponse(new Uint8Array(stored.data), {
        headers: {
          'Content-Type': stored.contentType ?? 'application/octet-stream',
          'Cache-Control': 'private, no-store',
        },
      });
    }
    if (view === 'users') {
      return NextResponse.json({ users: await readRecentUsers(100) });
    }
    if (view === 'kpis') {
      return NextResponse.json({ kpis: await readFounderKpis() });
    }
    if (view === 'costs') {
      return NextResponse.json({ costs: await readOperatorCosts() });
    }
    return NextResponse.json({ overview: await readOperatorOverview() });
  } catch (error) {
    if (isAppError(error)) return errorResponse(error);
    logger.error({ error }, 'Operator dashboard read failed');
    return errorResponse(createError.internal('Could not load the dashboard.'));
  }
}

// $500 of usage, in the micro-dollars the bonus ledger stores.
const MAX_GRANT_MICROUSD = 500 * MICROUSD_PER_USD;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resetting usage rewrites live billing state, so it is a POST behind CSRF and
 * it writes a security-audit entry naming the operator who did it. A reset that
 * cannot be attributed afterwards is indistinguishable from usage that was
 * never recorded.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = await withRateLimit(request, 'admin-operator');
  if (limited) return limited;

  try {
    rejectBearerOperator(request);
    const { userId: actorId } = await requirePlatformAdmin(request);
    const csrf = await requireCsrfToken(request);
    if (csrf) return NextResponse.json(await csrf.json(), { status: csrf.status });

    const body = await readJsonBody<{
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
    }>(request);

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
      const result = await resetAllUsersUsage(actorId);
      await logSecurityEvent({
        userId: actorId,
        eventType: 'admin_action',
        severity: 'critical',
        endpoint: '/api/operator',
        details: {
          action: 'reset-all-usage',
          affected_users: result.affectedUsers,
          cleared_credits: result.clearedCredits,
        },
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

      const result = await grantBonusCredits(targetUserId, amountMicrousd, actorId);
      await logSecurityEvent({
        userId: actorId,
        eventType: 'admin_action',
        severity: 'high',
        endpoint: '/api/operator',
        details: {
          action: 'grant-credits',
          target_user_id: targetUserId,
          amount_microusd: amountMicrousd,
          reason,
          granted: result.granted,
          grant_id: result.grantId,
          credits: result.credits,
          expires_at: result.expiresAt,
        },
      });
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
        },
      });
      return NextResponse.json(change);
    }

    if (body?.action === 'feedback-ticket') {
      const feedbackId = typeof body.feedbackId === 'string' ? body.feedbackId.trim() : '';
      if (!UUID.test(feedbackId)) throw createError.validation('feedbackId is required.');
      const ticket = await openTicketFromFeedback(feedbackId, actorId);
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
      const result = await grantOperatorBankedResets({ userId: targetUserId, promotionId, count });
      await recordAuditEvent({
        userId: actorId,
        eventType: 'usage_limit_reset_applied',
        severity: 'warning',
        request,
        surface: 'operator',
        detail: {
          resourceType: 'usage_promotion',
          resourceId: promotionId,
          targetUserId,
          status: 'granted',
          count: result.granted,
          reason,
          expiresAt: result.expiresAt,
        },
      });
      return NextResponse.json(result);
    }

    if (body?.action === 'use-banked-reset') {
      const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!targetUserId) throw createError.validation('userId is required.');
      const outcome = await applyBankedResetForAccount(targetUserId);
      await recordAuditEvent({
        userId: actorId,
        eventType: 'usage_limit_reset_applied',
        outcome: outcome.status === 'refused' ? 'denied' : 'success',
        severity: 'warning',
        request,
        surface: 'operator',
        detail:
          outcome.status === 'refused'
            ? {
                resourceType: 'usage_reset',
                targetUserId,
                status: 'refused',
                reason: outcome.reason,
              }
            : {
                resourceType: 'usage_reset',
                resourceId: outcome.grantId,
                targetUserId,
                status: outcome.status,
              },
      });
      return NextResponse.json(outcome);
    }

    if (body?.action !== 'reset-usage') {
      throw createError.validation('Unknown action.');
    }

    const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (!targetUserId) throw createError.validation('userId is required.');

    const result = await resetUserUsage(targetUserId, actorId);

    await logSecurityEvent({
      userId: actorId,
      eventType: 'admin_action',
      severity: 'high',
      endpoint: '/api/operator',
      details: {
        action: 'reset-usage',
        target_user_id: targetUserId,
        cleared_credits: result.clearedCredits,
        found_period: result.reset,
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    if (isAppError(error)) return errorResponse(error);
    logger.error({ error }, 'Operator action failed');
    return errorResponse(createError.internal('Could not complete the operator action.'));
  }
}
