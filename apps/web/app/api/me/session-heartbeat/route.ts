import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  SessionHeartbeatResponseSchema,
  type SessionHeartbeatResponse,
} from '@agiworkforce/cloud-contracts/account-security';

import { getClerkAuthUser } from '@/lib/api-auth';
import { recordSessionHeartbeat } from '@/lib/auth/session-age';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { getKeyValueStore } from '@/lib/server/key-value';

export const runtime = 'nodejs';

/**
 * A page whose person picked a sign-out limit reports here, on real input, that someone is using
 * it. That record is what lets the server end a session whose tab is gone without ever ending one
 * that is open and in use (`lib/auth/session-age.ts`). Authentication runs first, and it refuses a
 * session already past its limit, so a heartbeat can renew a session but never revive one.
 */
async function handleHeartbeat(request: NextRequest): Promise<NextResponse> {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'me');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId, sessionIdentity } = await getClerkAuthUser(request);
  const sessionId = sessionIdentity?.sessionId ?? null;
  const recorded =
    sessionId !== null &&
    (await recordSessionHeartbeat(getKeyValueStore(), userId, sessionId, Date.now()));

  const body: SessionHeartbeatResponse = SessionHeartbeatResponseSchema.parse({ recorded });
  return NextResponse.json(body);
}

export const POST = withPrivateNoStore(withErrorHandler(handleHeartbeat));
