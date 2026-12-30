import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { IdentityProvider } from '@agiworkforce/identity';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { resolveSessionsPrincipal } from '../session-principal';
import { getIdentityProvider } from '@/lib/server/identity';
import { revokeSessionMobileIntentTokens } from '@/lib/server/mobile-intent-tokens';
import { getNeonDb } from '@/lib/server/neon-db';
import { handleIdentitySecurityEvent } from '@/lib/services/identity-events';
import { revokeSignedOutPushDelivery } from '@/lib/services/push-notification-service';
import { isAlreadyGone } from '@/lib/server/session-revocation';
import { SESSION_STATUS_ACTIVE } from '@/lib/server/session-status';

const PROVIDER_SESSION_ID = /^sess_[A-Za-z0-9]+$/;

/**
 * Ends a session and says whether this request did it. A refusal does not say whether the session
 * still runs, so it is read again: one that ended meanwhile is what the person asked for.
 */
async function endSession(
  identity: Pick<IdentityProvider, 'getSession' | 'revokeSession'>,
  sessionId: string,
  userId: string,
): Promise<boolean> {
  try {
    await identity.revokeSession(sessionId);
    return true;
  } catch (error) {
    const isActive = await identity.getSession(sessionId).then(
      (session) => session?.status === SESSION_STATUS_ACTIVE,
      (readError: unknown) => !isAlreadyGone(readError),
    );
    if (!isActive) return false;
    logger.warn({ error, userId }, 'Account session could not be revoked');
    throw createError
      .serviceUnavailable('This session could not be signed out just now. Try again in a moment.')
      .asUserSafe();
  }
}

async function handleRevoke(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const rateLimitResponse = await withRateLimit(request, 'settings-session-revoke');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, currentSessionId } = await resolveSessionsPrincipal(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { sessionId } = await context.params;
  if (!PROVIDER_SESSION_ID.test(sessionId) || sessionId.length > 128) {
    throw createError.validation('Invalid session ID');
  }

  const identity = getIdentityProvider();
  let target;
  try {
    target = await identity.getSession(sessionId);
  } catch (error) {
    if (isAlreadyGone(error)) throw createError.notFound('Session not found');
    logger.warn({ error, userId }, 'Account session could not be read');
    throw createError
      .serviceUnavailable('This session could not be checked just now. Try again in a moment.')
      .asUserSafe();
  }
  if (!target || target.userId !== userId || target.id !== sessionId) {
    throw createError.notFound('Session not found');
  }

  const wasRevoked =
    target.status === SESSION_STATUS_ACTIVE && (await endSession(identity, target.id, userId));
  await revokeSessionMobileIntentTokens(getNeonDb(), userId, target.id);
  await revokeSignedOutPushDelivery(db, {
    userId,
    scope: { kind: 'sessions', sessionIds: [target.id] },
    request,
    source: 'revoke_session',
  });

  const isCurrent = currentSessionId !== null && target.id === currentSessionId;
  logger.info({ userId, sessionId: target.id, isCurrent }, 'Account session revoked');

  await handleIdentitySecurityEvent(getNeonDb(), identity, {
    userId,
    event: 'session_revoked',
    request,
    subjectRef: target.id,
    detail: {
      isCurrent,
      status: wasRevoked ? 'revoked' : 'already_inactive',
    },
  });

  return NextResponse.json({
    message: wasRevoked ? 'Session revoked' : 'Session was already inactive',
    isCurrent,
  });
}

export const DELETE = withErrorHandler(handleRevoke);

export function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
