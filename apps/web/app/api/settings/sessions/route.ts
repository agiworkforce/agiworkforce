import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { recordAuditEvent } from '@/lib/security-audit';
import { requireStepUp } from '@/lib/server/step-up-auth';
import { emitIdentitySecurityEvent } from '@/lib/services/identity-events';
import { revokeSignedOutPushDelivery } from '@/lib/services/push-notification-service';
import { resolveSessionsPrincipal } from './session-principal';
import type { IdentitySession } from '@agiworkforce/identity';
import { getIdentityProvider } from '@/lib/server/identity';
import {
  listActiveIdentitySessions,
  revokeEveryOtherSession,
  unfinishedSweep,
  revokeInBatches,
  type IdentitySessionOperations,
} from '@/lib/server/session-revocation';
import { revokeEveryDeviceRefreshCredential } from '@/lib/server/refresh-token-family';
import { readInheritedSessionStart } from '@/lib/server/desktop-sign-in';
import {
  isFiniteSessionTimestamp,
  sessionAbsoluteDeadline,
  sessionLifetimeExceeded,
  SESSION_LIFETIME_AUDIT_SOURCE,
  type SessionLifetimeBound,
} from '@/lib/auth/session-policy';

function toIsoTimestamp(timestamp: number | null): string | null {
  if (timestamp === null) return null;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * The provider's activity record carries a device type but no OS and no
 * surface; the registry (0207) holds both, keyed by the identity session.
 */
interface SessionDevice {
  os: string;
  osVersion: string | null;
  surface: string;
}

const SESSION_DEVICES = `
  select identity_session_id, surface, os, os_version
    from device_registrations
   where user_id = $1
     and identity_session_id is not null`;

const WEB_SURFACE = 'web';

async function readSessionDevices(
  db: Awaited<ReturnType<typeof resolveSessionsPrincipal>>['db'],
  userId: string,
): Promise<Map<string, SessionDevice>> {
  const rows = await db.query<{
    identity_session_id: string;
    surface: string;
    os: string;
    os_version: string | null;
  }>(SESSION_DEVICES, [userId]);
  return new Map(
    rows.map((row) => [
      row.identity_session_id,
      { os: row.os, osVersion: row.os_version, surface: row.surface },
    ]),
  );
}

const INHERITED_START_READ_BATCH = 10;

/**
 * When each session's absolute lifetime began. A session minted from a desktop
 * sign-in grant counts from the start of the session that made the grant, as
 * every request's lifetime check does; when the grant record cannot be read the
 * provider start is used, as that check does too.
 */
async function readEffectiveStarts(
  userId: string,
  sessions: IdentitySession[],
): Promise<Map<string, number>> {
  const starts = new Map<string, number>();
  for (let index = 0; index < sessions.length; index += INHERITED_START_READ_BATCH) {
    await Promise.all(
      sessions.slice(index, index + INHERITED_START_READ_BATCH).map(async (session) => {
        const startedAt = session.createdAt;
        if (!isFiniteSessionTimestamp(startedAt)) return;
        let inherited: number | null = null;
        try {
          inherited = await readInheritedSessionStart(userId, startedAt);
        } catch (error) {
          logger.warn({ error }, '[sessions] inherited session start unreadable');
        }
        starts.set(session.id, inherited === null ? startedAt : Math.min(startedAt, inherited));
      }),
    );
  }
  return starts;
}

function serializeSession(
  session: IdentitySession,
  currentSessionId: string | null,
  device: SessionDevice | undefined,
  effectiveStart: number | null,
) {
  const activity = session.latestActivity;
  const deviceName =
    activity?.deviceType?.trim() || (activity?.isMobile ? 'Mobile device' : 'Browser');
  const browser = [activity?.browserName?.trim(), activity?.browserVersion?.trim()]
    .filter(Boolean)
    .join(' ');
  const location = [activity?.city?.trim(), activity?.country?.trim()].filter(Boolean).join(', ');

  return {
    id: session.id,
    status: session.status,
    device: deviceName,
    os: device?.os ?? null,
    osVersion: device?.osVersion ?? null,
    // Every other surface registers before use, so an unclaimed session is not
    // an unknown surface: it is the web app, the one that does not register.
    surface: device?.surface ?? WEB_SURFACE,
    browser: browser || null,
    location: location || null,
    createdAt: toIsoTimestamp(session.createdAt),
    lastActiveAt: toIsoTimestamp(session.lastActiveAt),
    expiresAt: toIsoTimestamp(session.expireAt),
    absoluteExpiresAt: toIsoTimestamp(sessionAbsoluteDeadline(effectiveStart)),
    isCurrent: currentSessionId !== null && session.id === currentSessionId,
  };
}

/**
 * The provider's expiry renews on use, so only this ends a sign-in that is
 * older than policy allows but still active.
 */
async function endSessionsPastLifetime(
  identity: IdentitySessionOperations,
  userId: string,
  sessions: IdentitySession[],
  now: number,
): Promise<{
  live: IdentitySession[];
  endedIds: string[];
  bounds: SessionLifetimeBound[];
  effectiveStarts: Map<string, number>;
}> {
  for (const session of sessions) {
    if (
      (session.createdAt !== null && !isFiniteSessionTimestamp(session.createdAt)) ||
      (session.expireAt !== null && !isFiniteSessionTimestamp(session.expireAt))
    ) {
      throw new Error(
        'Identity provider returned nonnumeric or nonfinite session lifetime evidence',
      );
    }
  }

  const effectiveStarts = await readEffectiveStarts(userId, sessions);
  const expired: IdentitySession[] = [];
  const bounds = new Set<SessionLifetimeBound>();
  for (const session of sessions) {
    const bound = sessionLifetimeExceeded(
      {
        createdAt: effectiveStarts.get(session.id) ?? session.createdAt,
        expireAt: session.expireAt,
      },
      now,
    );
    if (bound === null) continue;
    expired.push(session);
    bounds.add(bound);
  }
  if (expired.length === 0) {
    return { live: sessions, endedIds: [], bounds: [], effectiveStarts };
  }

  const outcome = await revokeInBatches(identity, expired);
  const ended = new Set([...outcome.ended, ...outcome.alreadyGone]);
  return {
    live: sessions.filter((session) => !ended.has(session.id)),
    endedIds: [...ended],
    bounds: [...bounds],
    effectiveStarts,
  };
}

async function handleList(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'settings-sessions-list');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, currentSessionId } = await resolveSessionsPrincipal(request);
  const identity = getIdentityProvider();
  const { sessions, totalCount, truncated } = await listActiveIdentitySessions(identity, userId);

  const { live, endedIds, bounds, effectiveStarts } = await endSessionsPastLifetime(
    identity,
    userId,
    sessions,
    Date.now(),
  );
  const endedCount = endedIds.length;
  const lifetimeSource = bounds.map((bound) => SESSION_LIFETIME_AUDIT_SOURCE[bound]).join(',');
  await revokeSignedOutPushDelivery(db, {
    userId,
    scope: { kind: 'sessions', sessionIds: endedIds },
    request,
    source: lifetimeSource,
  });
  const devices = await readSessionDevices(db, userId);

  const projected = live
    .map((session) =>
      serializeSession(
        session,
        currentSessionId,
        devices.get(session.id),
        effectiveStarts.get(session.id) ?? null,
      ),
    )
    .sort((left, right) => {
      if (left.isCurrent !== right.isCurrent) return left.isCurrent ? -1 : 1;
      return (right.lastActiveAt ?? '').localeCompare(left.lastActiveAt ?? '');
    });

  if (endedCount > 0) {
    await recordAuditEvent({
      userId,
      eventType: 'session_revoked',
      request,
      detail: {
        source: lifetimeSource,
        resourceType: 'session',
        count: endedCount,
      },
    });
  }

  return NextResponse.json({
    sessions: projected,
    totalCount: Math.max(0, totalCount - endedCount),
    returnedCount: projected.length,
    truncated,
    endedByLifetime: endedCount,
    endedByLifetimeBounds: bounds,
    currentSessionKnown: currentSessionId !== null,
  });
}

async function handleRevokeAll(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'settings-sessions-revoke-all');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId, currentSessionId } = await resolveSessionsPrincipal(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  await requireStepUp({
    userId,
    action: 'session.revoke_all',
    organizationId,
    request,
    endpoint: '/api/settings/sessions',
  });

  const identity = getIdentityProvider();
  const result = await revokeEveryOtherSession(identity, userId, currentSessionId).catch(
    (error: unknown) => unfinishedSweep(error, userId),
  );
  const currentSession = result.currentSession;
  const deviceCredentialsRevoked = await revokeEveryDeviceRefreshCredential(db, userId);

  const settled = result.ended.length + result.alreadyGone.length;

  if (result.failed.length > 0 || result.incomplete) {
    // Only the sessions that ended: a phone whose revoke failed is still signed in.
    await revokeSignedOutPushDelivery(db, {
      userId,
      scope: { kind: 'sessions', sessionIds: [...result.ended, ...result.alreadyGone] },
      request,
      source: 'revoke_all_sessions',
    });
    logger.error(
      {
        userId,
        endedCount: result.ended.length,
        alreadyGoneCount: result.alreadyGone.length,
        failedCount: result.failed.length,
        targetCount: result.targetCount,
        incomplete: result.incomplete,
      },
      'Some non-current sessions could not be revoked',
    );
    return NextResponse.json(
      {
        // What actually happened, not a generic apology: the provider rate
        // limits a large account part way through, and the caller needs to know
        // the run made progress and that another one finishes it.
        error:
          result.targetCount === 0 && settled + result.failed.length === 0
            ? 'Your sessions could not be read, so none of them ended. Try again.'
            : `Ended ${settled} of ${Math.max(result.targetCount, settled + result.failed.length)} sessions, try again to finish.`,
        revokedCount: result.ended.length,
        failedCount: result.failed.length,
        currentSessionRevoked: false,
      },
      { status: 502 },
    );
  }

  const revokedIds = [...result.ended];
  if (currentSession) {
    await identity.revokeSession(currentSession.id);
    revokedIds.push(currentSession.id);
  }

  const pushRegistrationsRevoked = await revokeSignedOutPushDelivery(db, {
    userId,
    scope: { kind: 'all' },
    request,
    source: 'revoke_all_sessions',
  });

  logger.info(
    {
      userId,
      revokedCount: revokedIds.length,
      alreadyGoneCount: result.alreadyGone.length,
      pushRegistrationsRevoked,
    },
    'All active sessions revoked',
  );

  // The catalogued notice, not only a log line: whoever holds this session can
  // end every other one, and the account holder has to hear that it happened.
  await emitIdentitySecurityEvent(db, {
    userId,
    event: 'all_sessions_revoked',
    request,
    context: `${revokedIds.length} session${revokedIds.length === 1 ? '' : 's'} ended, including this one.`,
    detail: {
      source: 'revoke_all_sessions',
      count: revokedIds.length,
      isCurrent: currentSession !== undefined,
      deleted: deviceCredentialsRevoked,
    },
  });

  return NextResponse.json({
    message: 'All active sessions revoked',
    revokedCount: revokedIds.length,
    deviceCredentialsRevoked,
    currentSessionRevoked: currentSession !== undefined,
  });
}

export const GET = withErrorHandler(handleList);
export const DELETE = withErrorHandler(handleRevokeAll);

export function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
