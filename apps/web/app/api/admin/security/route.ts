import { randomUUID } from 'node:crypto';

import { NextRequest, NextResponse } from 'next/server';
import { getNeonDb } from '@/lib/server/neon-db';
import { SecurityMonitoringService } from '@/lib/services/security-monitoring-service';
import { logSecurityEvent } from '@/lib/security-audit';
import { purgeExpiredSecurityAuditLogs } from '@/lib/server/security-log-retention';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { isDbUnavailableError } from '@/lib/db-error';
import { createError, isAppError, type AppError } from '@/lib/errors';
import { withErrorHandler } from '@/lib/error-handler';
import { requirePlatformAdmin } from '@/lib/auth-guards';
import { readJsonBody } from '@/lib/read-json-body';
import { requireStepUp } from '@/lib/server/step-up-auth';
import { accountStatusResource } from '@/features/admin/lib/step-up-resources';
import { setCachedAccountStatus } from '@/lib/server/request-context-cache';
import { getIdentityProvider } from '@/lib/server/identity';
import {
  queueAccountProviderStepRetry,
  recordAdminAccountAction,
  settleAccountProviderStep,
} from '@/lib/server/admin-account-actions';
import { settlePlanRenewalForAccountStatus } from '@/lib/server/account-status-plan-renewal';
import {
  liftTenantLockdown,
  listLockedDownTenants,
  lockdownTenant,
  type TenantLockdownInput,
} from '@/lib/feature-flags/tenant-lockdown';
import { validateOrganizationKeySetup } from '@/lib/server/organization-encryption-keys';
import { CMEK_PROVIDER_IDS, type CmekKeyDescriptor, type CmekProviderId } from '@/lib/crypto/cmek';
import { isUuid } from '@/lib/uuid';

const MAX_REASON_LENGTH = 1000;

function parseLockdownBody(body: unknown): TenantLockdownInput | AppError {
  const { organizationId, reason, secondApproverUserId } = (body ?? {}) as {
    organizationId?: string;
    reason?: string;
    secondApproverUserId?: string;
  };
  if (typeof organizationId !== 'string' || !isUuid(organizationId)) {
    return createError.badRequest('organizationId is required and must be a workspace id');
  }
  if (typeof reason !== 'string' || !reason.trim() || reason.length > MAX_REASON_LENGTH) {
    return createError.badRequest(
      `reason is required and must be at most ${MAX_REASON_LENGTH} characters`,
    );
  }
  if (typeof secondApproverUserId !== 'string' || !secondApproverUserId.trim()) {
    return createError.badRequest('secondApproverUserId is required');
  }
  return {
    organizationId,
    reason: reason.trim(),
    secondApproverUserId: secondApproverUserId.trim(),
  };
}

const MAX_KEY_URI_LENGTH = 2048;

function parseKeySetupBody(
  body: unknown,
): { organizationId: string; descriptor: CmekKeyDescriptor } | AppError {
  const { organizationId, provider, keyUri, region } = (body ?? {}) as {
    organizationId?: string;
    provider?: string;
    keyUri?: string;
    region?: string;
  };
  if (typeof organizationId !== 'string' || !isUuid(organizationId)) {
    return createError.badRequest('organizationId is required and must be a workspace id');
  }
  if (
    typeof provider !== 'string' ||
    !(CMEK_PROVIDER_IDS as readonly string[]).includes(provider)
  ) {
    return createError.badRequest(`provider must be one of ${CMEK_PROVIDER_IDS.join(', ')}`);
  }
  if (typeof keyUri !== 'string' || !keyUri.trim() || keyUri.length > MAX_KEY_URI_LENGTH) {
    return createError.badRequest(
      `keyUri is required and must be at most ${MAX_KEY_URI_LENGTH} characters`,
    );
  }
  if (typeof region !== 'string' || !region.trim() || region.length > 64) {
    return createError.badRequest('region is required');
  }
  return {
    organizationId,
    descriptor: {
      provider: provider as CmekProviderId,
      keyUri: keyUri.trim(),
      region: region.trim(),
    },
  };
}

/**
 * The one answer the gateway cannot shape: a 503 carrying Retry-After, which
 * tells an operator's tooling to come back rather than to escalate.
 */
function withDatabaseAvailability(
  handler: (request: NextRequest) => Promise<NextResponse | Response>,
) {
  return async (request: NextRequest): Promise<NextResponse | Response> => {
    try {
      return await handler(request);
    } catch (error) {
      if (!isDbUnavailableError(error)) throw error;
      logger.error({ error }, 'Security monitoring API: database unavailable');
      return NextResponse.json(
        {
          error: {
            code: createError.serviceUnavailable().code,
            message: 'Database temporarily unavailable',
          },
        },
        { status: 503, headers: { 'Retry-After': '30' } },
      );
    }
  };
}

/**
 * Security Monitoring API
 *
 * GET /api/admin/security - Get security dashboard summary
 * GET /api/admin/security?action=metrics - Get security metrics only
 * GET /api/admin/security?action=alerts - Check alert thresholds
 * GET /api/admin/security?action=events&severity=critical&limit=50 - Get recent events
 * GET /api/admin/security?action=user&userId=xxx - Get events for specific user
 * GET /api/admin/security?action=ips - Get top IP addresses
 * POST /api/admin/security?action=cleanup - Trigger log cleanup
 *
 * This surface reads and writes across every tenant, so it requires a platform
 * operator on the AGI_PLATFORM_ADMIN_USER_IDS allowlist, not the self-service
 * organisation admin/owner role.
 */

async function handleGet(request: NextRequest): Promise<NextResponse | Response> {
  const rateLimitResponse = await withRateLimit(request, 'admin-security');
  if (rateLimitResponse) return rateLimitResponse;

  await requirePlatformAdmin(request);

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action') || 'dashboard';

  switch (action) {
    case 'dashboard': {
      const summary = await SecurityMonitoringService.getDashboardSummary();
      return NextResponse.json(summary);
    }

    case 'metrics': {
      const metrics = await SecurityMonitoringService.getMetrics();
      return NextResponse.json({ metrics });
    }

    case 'alerts': {
      const alerts = await SecurityMonitoringService.checkAlerts();
      return NextResponse.json({ alerts });
    }

    case 'events': {
      const rawSeverity = searchParams.get('severity');
      const validSeverities = ['low', 'medium', 'high', 'critical'] as const;
      const severity = validSeverities.includes(rawSeverity as (typeof validSeverities)[number])
        ? (rawSeverity as 'low' | 'medium' | 'high' | 'critical')
        : null;
      if (rawSeverity && !severity) {
        throw createError
          .badRequest(`Invalid severity. Must be one of: ${validSeverities.join(', ')}`)
          .asUserSafe();
      }
      const eventType = searchParams.get('eventType') as string | null;
      const limit = readBoundedInteger(searchParams.get('limit'), 'limit', 100, 500);

      const events = await SecurityMonitoringService.getRecentEvents(
        limit,
        severity || undefined,
        eventType as Parameters<typeof SecurityMonitoringService.getRecentEvents>[2],
      );
      return NextResponse.json({ events, count: events.length });
    }

    case 'user': {
      const userId = searchParams.get('userId');
      if (!userId) {
        throw createError.badRequest('userId parameter required').asUserSafe();
      }
      const events = await SecurityMonitoringService.getEventsByUser(userId);
      return NextResponse.json({ events, count: events.length });
    }

    case 'ips': {
      const hours = readBoundedInteger(searchParams.get('hours'), 'hours', 24, 168);
      const limit = readBoundedInteger(searchParams.get('limit'), 'limit', 10, 50);
      const topIps = await SecurityMonitoringService.getTopIpAddresses(hours, limit);
      return NextResponse.json({ top_ips: topIps });
    }

    case 'lockdowns': {
      const tenants = await listLockedDownTenants();
      return NextResponse.json({ locked_down_tenants: tenants, count: tenants.length });
    }

    default:
      throw createError
        .badRequest(
          'Unknown action. Supported: dashboard, metrics, alerts, events, user, ips, lockdowns',
        )
        .asUserSafe();
  }
}

const ACCOUNT_STATUS_CHANGES = {
  'suspend-user': {
    status: 'suspended',
    update: "update profiles set account_status = 'suspended' where id = $1",
    severity: 'high',
    outcome: 'suspended',
    providerSuspended: null,
    providerFailure: null,
  },
  'ban-user': {
    status: 'banned',
    update: "update profiles set account_status = 'banned' where id = $1",
    severity: 'critical',
    outcome: 'banned',
    providerSuspended: true,
    providerFailure: 'Failed to set Clerk ban, relying on middleware check',
  },
  'reactivate-user': {
    status: 'active',
    update: "update profiles set account_status = 'active' where id = $1",
    severity: 'high',
    outcome: 'reactivated',
    providerSuspended: false,
    providerFailure: 'Failed to remove Clerk ban',
  },
} as const;

async function changeAccountStatus(
  request: NextRequest,
  adminUserId: string,
  action: keyof typeof ACCOUNT_STATUS_CHANGES,
): Promise<NextResponse> {
  const change = ACCOUNT_STATUS_CHANGES[action];
  const body = await readJsonBody(request);
  const { userId: targetUserId, reason } = body as {
    userId?: string;
    reason?: string;
  };

  if (typeof targetUserId !== 'string' || !targetUserId.trim()) {
    throw createError.badRequest('userId is required and must be a string').asUserSafe();
  }

  if (typeof reason !== 'string' || !reason.trim()) {
    throw createError.badRequest('reason is required and must be a string').asUserSafe();
  }

  if (reason.length > 1000) {
    throw createError.badRequest('reason exceeds the 1000 character limit').asUserSafe();
  }

  if (targetUserId === adminUserId) {
    throw createError.badRequest('Cannot modify your own account').asUserSafe();
  }

  // Sign-in for a person on every app turns on this, so the proof names the change
  // and the account, like a usage reset or a credit grant.
  await requireStepUp({
    userId: adminUserId,
    action: 'admin.account_status',
    resourceId: accountStatusResource(action, targetUserId),
    request,
    endpoint: `/api/admin/security?action=${action}`,
  });

  await logSecurityEvent(
    {
      userId: adminUserId,
      eventType: 'admin_action',
      severity: change.severity,
      endpoint: `/api/admin/security?action=${action}`,
      details: { action, targetUserId, reason },
    },
    { required: true },
  );

  const db = getNeonDb();
  let updated: number;
  try {
    updated = await db.execute(change.update, [targetUserId]);
    if (updated !== 0) await setCachedAccountStatus(targetUserId, change.status);
  } catch (updateError) {
    logger.error({ error: updateError, targetUserId, action }, 'Failed to update account status');
    throw createError.internal('Failed to update account status').asUserSafe();
  }
  if (updated === 0) throw createError.notFound('No account has that user id').asUserSafe();

  const step = await recordAdminAccountAction(db, {
    userId: targetUserId,
    action,
    accountStatus: change.status,
    providerSuspended: change.providerSuspended,
    requestedByUserId: adminUserId,
  });
  const actionId = step?.actionId ?? null;

  let providerStatus: 'completed' | 'failed' | 'not_required' = 'not_required';
  if (change.providerSuspended !== null) {
    try {
      await getIdentityProvider().setUserSuspended(targetUserId, change.providerSuspended);
      providerStatus = 'completed';
      if (step) await settleAccountProviderStep(db, step, { ok: true });
    } catch (providerError) {
      providerStatus = 'failed';
      logger.warn({ error: providerError, targetUserId }, change.providerFailure);
      if (step) await settleAccountProviderStep(db, step, { ok: false, error: providerError });
    }
  }

  const plan = await settlePlanRenewalForAccountStatus(
    db,
    targetUserId,
    change.status,
    actionId ?? randomUUID(),
  );
  const withPlan = (message: string): string =>
    plan.message ? `${message}${message.endsWith('.') ? '' : '.'} ${plan.message}` : message;
  const planOutcome = { plan_status: plan.status, plan_message: plan.message };

  if (providerStatus === 'failed') {
    const retryQueued = step ? await queueAccountProviderStepRetry(db, step) : false;
    await logSecurityEvent({
      userId: adminUserId,
      eventType: 'admin_action',
      severity: change.severity,
      endpoint: `/api/admin/security?action=${action}`,
      details: {
        action,
        targetUserId,
        accountStatus: change.status,
        providerStatus,
        planStatus: plan.status,
        actionId,
        retryQueued,
      },
    });
    logger.warn(
      { adminUserId, targetUserId, reason, actionId, retryQueued },
      `User account ${change.outcome} locally but the identity provider step failed`,
    );
    const retry = retryQueued ? 'It is retried automatically.' : 'Submit again to retry it.';
    return NextResponse.json({
      success: false,
      complete: false,
      provider_status: providerStatus,
      retry_queued: retryQueued,
      action_id: actionId,
      message: withPlan(
        change.providerSuspended
          ? `User ${targetUserId} is banned here, but the sign-in provider ban failed. ${retry}`
          : `User ${targetUserId} is active here, but the sign-in provider still blocks them. ${retry}`,
      ),
      account_status: change.status,
      ...planOutcome,
    });
  }

  logger.info(
    { adminUserId, targetUserId, reason, planStatus: plan.status },
    `User account ${change.outcome} by admin`,
  );

  const planDone = plan.status !== 'failed';
  return NextResponse.json({
    success: planDone,
    complete: planDone,
    provider_status: providerStatus,
    retry_queued: false,
    action_id: actionId,
    message: withPlan(`User ${targetUserId} has been ${change.outcome}`),
    account_status: change.status,
    ...planOutcome,
  });
}

function readBoundedInteger(
  raw: string | null,
  name: string,
  fallback: number,
  max: number,
): number {
  if (raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw createError.badRequest(`${name} must be a positive whole number`).asUserSafe();
  }
  return Math.min(value, max);
}

async function handlePost(request: NextRequest): Promise<NextResponse | Response> {
  const rateLimitResponse = await withRateLimit(request, 'admin-security');
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError;

  const { userId: adminUserId } = await requirePlatformAdmin(request);

  const contentLength = parseInt(request.headers.get('content-length') ?? '0', 10);
  if (contentLength > 8192) {
    throw createError.payloadTooLarge().asUserSafe();
  }

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action');

  switch (action) {
    case 'cleanup': {
      const run = await purgeExpiredSecurityAuditLogs('admin');
      return NextResponse.json({
        success: true,
        message: `Cleaned up ${run.deleted} old security log entries`,
        deleted_count: run.deleted,
        retention_days: run.retentionDays,
        oldest_remaining_age_days: run.oldestRemainingAgeDays,
        retention_holds: run.retentionHolds,
      });
    }

    case 'suspend-user':
    case 'ban-user':
    case 'reactivate-user':
      return changeAccountStatus(request, adminUserId, action);

    case 'lockdown-tenant':
    case 'lift-tenant-lockdown': {
      const input = parseLockdownBody(await readJsonBody(request));
      if (isAppError(input)) throw input.asUserSafe();

      const actor = { userId: adminUserId, request };
      if (action === 'lockdown-tenant') {
        await lockdownTenant(actor, input);
      } else {
        await liftTenantLockdown(actor, input);
      }

      await logSecurityEvent({
        userId: adminUserId,
        eventType: 'admin_action',
        severity: 'critical',
        endpoint: `/api/admin/security?action=${action}`,
        details: {
          action,
          organizationId: input.organizationId,
          secondApproverUserId: input.secondApproverUserId,
          reason: input.reason,
        },
      });

      return NextResponse.json({
        success: true,
        organization_id: input.organizationId,
        locked_down: action === 'lockdown-tenant',
        message:
          action === 'lockdown-tenant'
            ? `Workspace ${input.organizationId} is locked out of every route, agent and model`
            : `Workspace ${input.organizationId} has its access back`,
      });
    }

    case 'validate-encryption-key': {
      const input = parseKeySetupBody(await readJsonBody(request));
      if (isAppError(input)) throw input.asUserSafe();

      // Read-only on purpose: a workspace can fix its grant and try again
      // without a half-provisioned association left in the table.
      const validation = await validateOrganizationKeySetup(
        getNeonDb(),
        input.organizationId,
        input.descriptor,
      );

      await logSecurityEvent({
        userId: adminUserId,
        eventType: 'admin_action',
        severity: validation.ok ? 'low' : 'medium',
        endpoint: '/api/admin/security?action=validate-encryption-key',
        details: {
          action,
          organizationId: input.organizationId,
          keyProvider: input.descriptor.provider,
          region: input.descriptor.region,
          outcome: validation.ok ? 'usable' : 'not usable',
        },
      });

      return NextResponse.json({
        success: true,
        organization_id: input.organizationId,
        usable: validation.ok,
        checks: validation.checks,
      });
    }

    default:
      throw createError
        .badRequest(
          'Unknown action. Supported: cleanup, suspend-user, ban-user, reactivate-user, lockdown-tenant, lift-tenant-lockdown, validate-encryption-key',
        )
        .asUserSafe();
  }
}

export const GET = withErrorHandler(withDatabaseAvailability(handleGet));
export const POST = withErrorHandler(withDatabaseAvailability(handlePost));
