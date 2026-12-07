import { after, NextRequest, NextResponse } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { normalizeDiagnostics, safePath } from '@/lib/support/diagnostics/schema';
import { deployEnvironment, releaseSha } from '@/lib/server/hosting';
import { logger } from '@/lib/logger';
import { requireHumanCaller } from '@/lib/security/bot-challenge';
import { BOT_CHALLENGED_ENDPOINTS } from '@/lib/security/bot-challenge-routes';
import {
  escalateToHuman,
  getHandoffStatusForOwner,
  MissingContactEmailError,
} from '@/lib/support/handoff/handoff-service';
import { getCurrentUserRlsDb } from '@/lib/server/rls-db';
import { resolveHandoffIdentity } from '@/lib/support/handoff/request-identity';
import {
  SupportHandoffRequestSchema,
  type HandoffCreateResponse,
} from '@agiworkforce/cloud-contracts/support';

export const maxDuration = 300;

/** Room left in the invocation after the wait for the email itself to go out. */
const TIMEOUT_EMAIL_SEND_RESERVE_MS = 30_000;
/** How long after the deadline the server asks, so a poll at the deadline settles it first. */
const TIMEOUT_EMAIL_GRACE_MS = 2_000;

/**
 * The screen promises that a live wait nobody answers is emailed to support
 * when the deadline passes. Polling does that while the page is open; this
 * keeps the promise when the tab or the widget is closed first, or the
 * browser's clock is wrong, by asking the same status path from the server
 * once the deadline has passed. The claim there is atomic, so a poll that got
 * there first, an agent who picked up, or a cancellation leaves nothing to
 * send. A wait longer than this invocation can stay open for is left to the
 * expiry sweep (WEB-SUPPORT-TIMEOUT-EMAIL-SKIPPED-01).
 */
function emailWhenLiveWaitExpires(result: HandoffCreateResponse, ownerSessionKey: string): void {
  if (result.mode !== 'live') return;
  const dueInMs = Date.parse(result.waitExpiresAt) - Date.now() + TIMEOUT_EMAIL_GRACE_MS;
  if (!Number.isFinite(dueInMs)) return;
  if (dueInMs > maxDuration * 1_000 - TIMEOUT_EMAIL_SEND_RESERVE_MS) return;
  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, dueInMs)));
    try {
      await getHandoffStatusForOwner(result.sessionId, ownerSessionKey);
    } catch (error) {
      logger.error(
        { error, referenceId: result.referenceId },
        'Support handoff wait expired but the timeout email could not be sent from the server',
      );
    }
  });
}

async function handleCreateHandoff(request: NextRequest) {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const limited = await withRateLimit(request, 'support-handoff-create');
  if (limited) return limited;

  await requireHumanCaller(BOT_CHALLENGED_ENDPOINTS.supportHandoffCreate);

  const body = await request.json().catch(() => null);
  const parsed = SupportHandoffRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.badRequest('Invalid support handoff payload', parsed.error.flatten());
  }

  const identity = await resolveHandoffIdentity(request, { needEmail: true });
  const ownerScope = identity.userId ? await getCurrentUserRlsDb() : null;

  try {
    // A client can send anything under `diagnostics`, so the bundle is parsed,
    // clamped and re-redacted here rather than trusted. A payload that fails
    // validation is dropped, never rejected: losing the machine context is not
    // a reason to refuse someone's support request.
    const diagnostics = normalizeDiagnostics(parsed.data.diagnostics, {
      releaseSha: releaseSha() ?? null,
      deployEnv: deployEnvironment() ?? null,
    });

    const { diagnostics: _unvalidated, pagePath: claimedPagePath, ...payload } = parsed.data;
    // A page path can carry a share token or a pasted query string, so only the path is stored.
    const pagePath = safePath(claimedPagePath ?? null);

    const result = await escalateToHuman({
      ...payload,
      ...(pagePath ? { pagePath } : {}),
      ...(diagnostics ? { diagnostics } : {}),
      ownerDb: ownerScope?.db ?? null,
      ownerUserId: identity.userId,
      ownerSessionKey: identity.ownerSessionKey,
      verifiedEmail: identity.verifiedEmail,
    });

    emailWhenLiveWaitExpires(result, identity.ownerSessionKey);

    const response = NextResponse.json(result);
    if (identity.newCookie) response.headers.append('set-cookie', identity.newCookie);
    return response;
  } catch (error) {
    if (error instanceof MissingContactEmailError) {
      throw createError.badRequest('Add an email address so support can reply to you.', {
        field: 'contactEmail',
      });
    }
    logger.error({ error }, 'Support handoff creation failed');
    throw createError.internal('Could not raise a support request');
  }
}

export const POST = withErrorHandler(handleCreateHandoff);
