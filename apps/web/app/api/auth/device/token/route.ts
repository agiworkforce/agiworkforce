import 'server-only';

import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { DeviceTokenError, DeviceTokenResponse } from '@agiworkforce/cloud-contracts';

import { handleCorsPreflightRequest, withCorsAndSecurityHeaders } from '@/lib/cors';
import { createError } from '@/lib/errors';
import { withErrorHandler } from '@/lib/error-handler';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { requireDeviceSignInsNewerThanPassword } from '@/lib/server/device-password-change';
import { issueDeveloperToken } from '@/lib/server/developer-token';
import {
  createDeviceRefreshCredential,
  DEVICE_REFRESH_TOKEN_EXPIRES_SECONDS,
} from '@/lib/server/device-refresh-token';
import { pseudonymizeIdentifier } from '@/lib/server/pseudonymize';
import { resolveActiveOrganizationId } from '@/lib/services/active-workspace-service';
import { CURRENT_TERMS_VERSION, mustAcceptTerms } from '@/lib/server/terms';
import { deviceAdultEligibilityRefusal } from '../adult-eligibility-refusal';
import { accountAccessDecision } from '@/lib/auth/account-status';
import { devicePairingFlow } from '@/lib/validations/device';
import { DEVICE_POLL_INTERVAL_SECONDS } from '../grant-policy';
import { publicOrigin } from '@/lib/server/public-origin';

export const runtime = 'nodejs';

const TokenPollSchema = z.object({ device_code: z.string().uuid() });

interface DeviceRow {
  device_id: string;
  device_name: string | null;
  user_code: string;
  expires_at: string;
  status: string;
  user_id: string | null;
  user_email: string | null;
}

const noStore = { headers: { 'Cache-Control': 'no-store' } };

function termsAcceptanceUrl(request: NextRequest, userCode: string): string {
  const returnTo = `/auth/device?${new URLSearchParams({ user_code: userCode }).toString()}`;
  const url = new URL('/login/complete', publicOrigin(request));
  url.searchParams.set('redirectTo', returnTo);
  return url.toString();
}

/**
 * RFC 8628 answers a client that polls too fast with slow_down and the interval
 * to use, not with a bare throttle the client can only read as a transport fault.
 */
function slowDown(throttled: NextResponse): NextResponse {
  const retryAfter = throttled.headers.get('Retry-After');
  return NextResponse.json(
    {
      error: 'slow_down',
      interval: Math.max(DEVICE_POLL_INTERVAL_SECONDS, Number(retryAfter) || 0),
    } satisfies DeviceTokenError,
    {
      status: throttled.status,
      headers: { ...noStore.headers, ...(retryAfter ? { 'Retry-After': retryAfter } : {}) },
    },
  );
}

async function handleDeviceCodePoll(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'device-poll');
  if (rateLimitResponse) return slowDown(rateLimitResponse);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw createError.validation('Invalid JSON in request body');
  }
  const parsed = TokenPollSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.validation('Invalid request body', parsed.error);
  }
  const deviceCode = parsed.data.device_code;

  const db = getNeonDb();
  const rows = await db.query<DeviceRow>(
    `SELECT device_id, device_name, user_code, expires_at, status, user_id, user_email
       FROM device_authorization_codes
      WHERE device_id = $1`,
    [deviceCode],
  );

  if (!rows.length) {
    return NextResponse.json({ error: 'invalid_grant' } satisfies DeviceTokenError, {
      status: 400,
      ...noStore,
    });
  }
  const record = rows[0]!;

  // Only this flow's own XXXX-XXXX rows may be exchanged here: a row in
  // device_authorization_codes that this flow did not issue carries no approval it can honour.
  if (devicePairingFlow(record.user_code) !== 'cli') {
    return NextResponse.json({ error: 'invalid_grant' } satisfies DeviceTokenError, {
      status: 400,
      ...noStore,
    });
  }

  const nowIso = new Date().toISOString();

  if (new Date(record.expires_at) < new Date()) {
    await db.execute(
      `UPDATE device_authorization_codes SET status = 'expired', updated_at = $1 WHERE device_id = $2`,
      [nowIso, record.device_id],
    );
    return NextResponse.json({ error: 'expired_token' } satisfies DeviceTokenError, {
      status: 400,
      ...noStore,
    });
  }

  if (record.status === 'denied' || record.status === 'revoked') {
    return NextResponse.json({ error: 'access_denied' } satisfies DeviceTokenError, {
      status: 400,
      ...noStore,
    });
  }
  if (record.status === 'consumed') {
    return NextResponse.json({ error: 'expired_token' } satisfies DeviceTokenError, {
      status: 400,
      ...noStore,
    });
  }
  if (record.status === 'pending') {
    return NextResponse.json({ error: 'authorization_pending' } satisfies DeviceTokenError, {
      status: 403,
      ...noStore,
    });
  }
  // Every state the schema allows is named above, so anything left is a row no
  // approval produced: refusing ends the wait instead of polling for ever.
  if (record.status !== 'approved' || !record.user_id) {
    return NextResponse.json({ error: 'access_denied' } satisfies DeviceTokenError, {
      status: 400,
      ...noStore,
    });
  }

  // Approval can precede the poll by up to the code's lifetime, so the account's status is read
  // again here, as the refresh route reads it: a suspension in between issues no credential.
  const [owner] = await db.query<{ account_status: string | null }>(
    `SELECT account_status FROM profiles WHERE id = $1`,
    [record.user_id],
  );
  const access = accountAccessDecision(owner?.account_status ?? null);
  if (!access.allowed) {
    return NextResponse.json(
      {
        error: 'account_unavailable',
        error_description: access.message,
        reason: access.reason,
        ...(access.recoveryPath
          ? { recovery_url: new URL(access.recoveryPath, publicOrigin(request)).toString() }
          : {}),
      } satisfies DeviceTokenError,
      { status: 403, ...noStore },
    );
  }

  // The code stays approved and unconsumed so the client can keep polling while the account
  // re-accepts on web, rather than losing an in-flight sign-in to a terms revision.
  if (await mustAcceptTerms(record.user_id, 'device-token')) {
    return NextResponse.json(
      {
        error: 'terms_acceptance_required',
        terms_version: CURRENT_TERMS_VERSION,
        acceptance_url: termsAcceptanceUrl(request, record.user_code),
      } satisfies DeviceTokenError,
      { status: 403, ...noStore },
    );
  }

  const ageRefusal = await deviceAdultEligibilityRefusal({
    userId: record.user_id,
    acceptanceUrl: termsAcceptanceUrl(request, record.user_code),
    gate: 'device-token',
  });
  if (ageRefusal) return ageRefusal;

  // An approval from before the last password change is withdrawn here, and the claim below
  // then finds nothing to consume.
  await requireDeviceSignInsNewerThanPassword(record.user_id);

  let accessToken: string;
  let expiresIn: number;
  const familyId = crypto.randomUUID();
  const refreshCredential = createDeviceRefreshCredential();
  try {
    ({ accessToken, expiresIn } = issueDeveloperToken({
      userId: record.user_id,
      ...(record.user_email ? { email: record.user_email } : {}),
      sessionFamilyId: familyId,
    }));
  } catch (error) {
    logger.error({ error }, 'Device token: signing is not configured');
    throw createError.internal('Token signing is not configured');
  }

  const organizationId = await resolveActiveOrganizationId(db, record.user_id);

  const consumed = await db.transaction(async (tx) => {
    const consumedRows = await tx.query<{ status: string }>(
      `UPDATE device_authorization_codes
          SET status = 'consumed', consumed_at = $1, updated_at = $1
        WHERE device_id = $2 AND status = 'approved'
        RETURNING status`,
      [nowIso, record.device_id],
    );
    if (!consumedRows.length) return false;

    await tx.execute(
      `INSERT INTO device_refresh_tokens
         (family_id, user_id, user_email, token_hash, expires_at, device_id, device_name,
          organization_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        familyId,
        record.user_id,
        record.user_email,
        refreshCredential.tokenHash,
        refreshCredential.expiresAt,
        record.device_id,
        record.device_name,
        organizationId,
      ],
    );
    return true;
  });
  if (!consumed) {
    return NextResponse.json({ error: 'expired_token' } satisfies DeviceTokenError, {
      status: 400,
      ...noStore,
    });
  }

  const deviceRef = pseudonymizeIdentifier(record.device_id, 'device-id', 12);
  logger.info({ deviceRef, userId: record.user_id }, 'Device token issued');
  await recordAuditEvent({
    userId: record.user_id,
    eventType: 'login',
    request,
    detail: { resourceType: 'device', subjectRef: deviceRef, source: 'device_code' },
  });
  return NextResponse.json(
    {
      access_token: accessToken,
      refresh_token: refreshCredential.token,
      token_type: 'Bearer',
      expires_in: expiresIn,
      refresh_token_expires_in: DEVICE_REFRESH_TOKEN_EXPIRES_SECONDS,
    } satisfies DeviceTokenResponse,
    noStore,
  );
}

const postDeviceCodePoll = withErrorHandler(handleDeviceCodePoll);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const response = await postDeviceCodePoll(request);
  return withCorsAndSecurityHeaders(response as NextResponse, request);
}

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
