import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { readSessionStarts } from '@/lib/auth/session-age';
import { getIdentityProvider } from '@/lib/server/identity';
import { getSessionAccountDb } from '@/lib/server/session-account';
import { TWO_FACTOR_SCOPE } from '@/app/api/settings/2fa/lib/scope';
import { readJsonBody } from '@/lib/read-json-body';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  STEP_UP_ACTIONS,
  STEP_UP_VERIFICATION_REQUIRED,
  stepUpActionSpec,
  type StepUpAction,
  type StepUpLevel,
} from '@/lib/server/step-up/actions';
import { createStepUpGrant } from '@/lib/server/step-up/grant-token';
import { stepUpLevelFor } from '@/lib/server/step-up/second-factor';
import { freshVerificationMinutes, readSessionFactorAge } from '@/lib/server/step-up/session-proof';

const ENDPOINT = '/api/auth/step-up';
const SECONDS_PER_MINUTE = 60;
const MS_PER_MINUTE = 60_000;

const GrantRequestSchema = z
  .object({
    action: z.enum(Object.keys(STEP_UP_ACTIONS) as [StepUpAction, ...StepUpAction[]]),
    resourceId: z.string().trim().min(1).max(255).optional(),
  })
  .strict();

const VERIFICATION_PROMPT: Readonly<Record<StepUpLevel, string>> = {
  second_factor: 'Confirm it is you with your authenticator app or a backup code.',
  first_factor: 'Confirm it is you with your password, a passkey or a code sent to your email.',
};

/**
 * A session minted from a desktop sign-in grant began with a ticket sign-in,
 * which proves only that someone held the session that made the grant. On such
 * a session a verification counts only when it provably came after the session
 * began, which is a reverification and not the ticket. Factor ages are whole
 * minutes, so a verification may be up to a minute older than it reads.
 */
async function freshnessThisSessionEarned(
  verifiedMinutesAgo: number,
  sessionIdentity: { readonly subject: string; readonly sessionId: string },
): Promise<number | null> {
  const starts = await readSessionStarts(
    getIdentityProvider(),
    sessionIdentity.sessionId,
    sessionIdentity.subject,
  );
  if (!starts) {
    throw createError.serviceUnavailable('Your sign-in could not be checked just now. Try again.');
  }
  if (starts.effectiveStartedAt >= starts.startedAt) return verifiedMinutesAgo;
  const earliestVerifiedAt = Date.now() - (verifiedMinutesAgo + 1) * MS_PER_MINUTE;
  return earliestVerifiedAt > starts.startedAt ? verifiedMinutesAgo : null;
}

async function handleGrant(request: NextRequest) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { db, userId, organizationId, sessionIdentity } = await getSessionAccountDb(
    request,
    TWO_FACTOR_SCOPE,
  );

  const rateLimitResponse = await withRateLimit(request, 'auth-verify', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = GrantRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Invalid step-up request', parsed.error.issues);
  }
  const { action, resourceId = null } = parsed.data;

  const level = await stepUpLevelFor(db, userId, sessionIdentity.subject);
  const reportedMinutesAgo = freshVerificationMinutes(
    await readSessionFactorAge(request),
    level,
    action,
  );
  const verifiedMinutesAgo =
    reportedMinutesAgo === null
      ? null
      : await freshnessThisSessionEarned(reportedMinutesAgo, sessionIdentity);
  if (verifiedMinutesAgo === null) {
    return NextResponse.json(
      {
        error: {
          code: STEP_UP_VERIFICATION_REQUIRED,
          message: VERIFICATION_PROMPT[level],
          details: { action, level },
        },
      },
      { status: 403 },
    );
  }

  const grant = createStepUpGrant({
    userId,
    action,
    resourceId,
    method: level,
    verifiedSecondsAgo: verifiedMinutesAgo * SECONDS_PER_MINUTE,
  });

  await recordAuditEvent({
    userId,
    eventType: 'step_up_satisfied',
    severity: 'info',
    request,
    endpoint: ENDPOINT,
    organizationId,
    detail: {
      resourceType: 'step_up',
      resourceId: action,
      source: level,
      ...(resourceId ? { scope: resourceId } : {}),
    },
  });

  return NextResponse.json({
    token: grant.token,
    expiresAt: new Date(grant.expiresAt).toISOString(),
    method: level,
  });
}

async function handleReadiness(request: NextRequest) {
  const { db, userId, sessionIdentity } = await getSessionAccountDb(request, TWO_FACTOR_SCOPE);
  return NextResponse.json({
    level: await stepUpLevelFor(db, userId, sessionIdentity.subject),
    actions: Object.fromEntries(
      (Object.keys(STEP_UP_ACTIONS) as StepUpAction[]).map((action) => [
        action,
        stepUpActionSpec(action),
      ]),
    ),
  });
}

export const POST = withErrorHandler(handleGrant);
export const GET = withErrorHandler(handleReadiness);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
