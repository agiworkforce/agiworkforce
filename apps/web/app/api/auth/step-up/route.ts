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
  STEP_UP_EARLIER_CODE_REJECTED,
  STEP_UP_EARLIER_CODE_REQUIRED,
  STEP_UP_VERIFICATION_REQUIRED,
  stepUpActionSpec,
  type StepUpAction,
  type StepUpLevel,
} from '@/lib/server/step-up/actions';
import { createStepUpGrant } from '@/lib/server/step-up/grant-token';
import { confirmEarlierEnrollment, stepUpRequirementFor } from '@/lib/server/step-up/second-factor';
import { freshVerificationMinutes, readSessionFactorAge } from '@/lib/server/step-up/session-proof';

const ENDPOINT = '/api/auth/step-up';
const SECONDS_PER_MINUTE = 60;
const MS_PER_MINUTE = 60_000;

const GrantRequestSchema = z
  .object({
    action: z.enum(Object.keys(STEP_UP_ACTIONS) as [StepUpAction, ...StepUpAction[]]),
    resourceId: z.string().trim().min(1).max(255).optional(),
    earlierCode: z.string().trim().min(1).max(32).optional(),
  })
  .strict();

const VERIFICATION_PROMPT: Readonly<Record<StepUpLevel, string>> = {
  second_factor: 'Confirm it is you with your authenticator app or a backup code.',
  first_factor: 'Confirm it is you with your password, a passkey or a code sent to your email.',
};

/** Clients that cannot ask for the code show the first text as it is, so it has to stand alone. */
const EARLIER_CODE_REFUSALS = {
  [STEP_UP_EARLIER_CODE_REQUIRED]:
    'Your authenticator app was set up before our sign-in changed, so this needs its code or a backup code. On the web, open Settings, Account, Security, and turn that authenticator off with either code. If you have neither, contact support.',
  [STEP_UP_EARLIER_CODE_REJECTED]:
    'That code was not accepted. Wait for a new code in your authenticator app, or use a backup code you have not used. If you have neither, contact support.',
} as const;

function earlierCodeRefusal(code: keyof typeof EARLIER_CODE_REFUSALS): NextResponse {
  return NextResponse.json(
    { error: { code, message: EARLIER_CODE_REFUSALS[code] } },
    { status: 403 },
  );
}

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
  const { action, resourceId = null, earlierCode } = parsed.data;

  const requirement = await stepUpRequirementFor(db, userId, sessionIdentity.subject);
  const { level } = requirement;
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

  if (requirement.earlierCode) {
    if (!earlierCode) return earlierCodeRefusal(STEP_UP_EARLIER_CODE_REQUIRED);
    const attemptsLimited = await withRateLimit(request, '2fa-verify', `user:${userId}`);
    if (attemptsLimited) return attemptsLimited;
    if (!(await confirmEarlierEnrollment(db, userId, earlierCode))) {
      await recordAuditEvent({
        userId,
        eventType: 'step_up_failed',
        severity: 'warning',
        request,
        endpoint: ENDPOINT,
        organizationId,
        detail: { resourceType: 'step_up', resourceId: action, source: 'second_factor' },
      });
      return earlierCodeRefusal(STEP_UP_EARLIER_CODE_REJECTED);
    }
  }
  const method: StepUpLevel = requirement.earlierCode ? 'second_factor' : level;

  const grant = createStepUpGrant({
    userId,
    action,
    resourceId,
    method,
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
      source: method,
      ...(resourceId ? { scope: resourceId } : {}),
    },
  });

  return NextResponse.json({
    token: grant.token,
    expiresAt: new Date(grant.expiresAt).toISOString(),
    method,
  });
}

async function handleReadiness(request: NextRequest) {
  const { db, userId, sessionIdentity } = await getSessionAccountDb(request, TWO_FACTOR_SCOPE);
  const { level } = await stepUpRequirementFor(db, userId, sessionIdentity.subject);
  return NextResponse.json({
    level,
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
