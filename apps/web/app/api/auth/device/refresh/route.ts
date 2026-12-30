import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { DeviceTokenError, DeviceTokenResponse } from '@agiworkforce/cloud-contracts';

import { handleCorsPreflightRequest, withCorsAndSecurityHeaders } from '@/lib/cors';
import { accountAccessDecision, type AccountDenialReason } from '@/lib/auth/account-status';
import { createError } from '@/lib/errors';
import { withErrorHandler } from '@/lib/error-handler';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import {
  createDeviceRefreshCredential,
  DEVICE_REFRESH_TOKEN_EXPIRES_SECONDS,
  hashDeviceRefreshToken,
} from '@/lib/server/device-refresh-token';
import { requireDeviceSignInsNewerThanPassword } from '@/lib/server/device-password-change';
import { issueDeveloperToken } from '@/lib/server/developer-token';
import { getNeonDb } from '@/lib/server/neon-db';
import { recordAuditEvent } from '@/lib/security-audit';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { pseudonymizeIdentifier } from '@/lib/server/pseudonymize';
import {
  finishFamilyAsCompromised,
  lockRefreshFamilyForRotation,
} from '@/lib/server/refresh-token-family';
import { notifyDeviceCredentialCompromised } from '@/lib/services/account-activity-notifications';
import {
  CURRENT_TERMS_VERSION,
  termsNoticeHeaders,
  termsStandingFor,
  type TermsStanding,
} from '@/lib/server/terms';
import { adultEligibilityStateOf } from '@/lib/server/adult-eligibility';
import type { AdultEligibilityState } from '@agiworkforce/cloud-contracts';
import { deviceAdultEligibilityResponse } from '../adult-eligibility-refusal';
import { publicOrigin } from '@/lib/server/public-origin';

export const runtime = 'nodejs';

const RefreshSchema = z.object({
  refresh_token: z.string().min(40).max(512),
});

interface RefreshTokenRow {
  id: string;
  family_id: string;
  user_id: string;
  user_email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  device_id: string | null;
  device_name: string | null;
  organization_id: string | null;
  owner_missing: boolean;
  owner_deletion_scheduled_for: string | null;
  owner_account_status: string | null;
  owner_terms_version: string | null;
  owner_terms_accepted_at: string | null;
  owner_adult_eligibility_outcome: string | null;
  owner_adult_eligibility_minimum_age: number | null;
}

function termsAcceptanceUrl(request: NextRequest, returnTo = '/'): string {
  const url = new URL('/login/complete', publicOrigin(request));
  url.searchParams.set('redirectTo', returnTo);
  return url.toString();
}

type RotationResult =
  | {
      kind: 'rotated';
      termsStanding: TermsStanding;
      accessToken: string;
      accessExpiresIn: number;
      refreshToken: string;
    }
  | {
      kind: 'replayed';
      userId: string;
      familyId: string;
      deviceName: string | null;
      revoked: number;
      compromiseRecorded: boolean;
    }
  | {
      kind: 'account_unavailable';
      message: string;
      reason: AccountDenialReason;
      recoveryPath: string | null;
    }
  | { kind: 'invalid' | 'expired' | 'erased' | 'terms_required' }
  | { kind: 'age_review_required'; state: Exclude<AdultEligibilityState, 'confirmed'> };

async function handleDeviceRefresh(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'device-poll');
  if (rateLimitResponse) return rateLimitResponse;

  const body = await request.json().catch(() => null);
  const parsed = RefreshSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_grant' } satisfies DeviceTokenError, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const db = getNeonDb();
  const tokenHash = hashDeviceRefreshToken(parsed.data.refresh_token);
  // Before the transaction, so no row stays locked while the provider answers. A family this
  // ends is refused by the rotation below like any other ended one.
  const [renewable] = await db.query<{ user_id: string }>(
    `select token.user_id
       from public.device_refresh_tokens token
       join public.profiles owner on owner.id = token.user_id
      where token.token_hash = $1
        and token.used_at is null
        and token.revoked_at is null
        and token.expires_at > now()
        and owner.deletion_scheduled_for is null`,
    [tokenHash],
  );
  if (renewable) await requireDeviceSignInsNewerThanPassword(renewable.user_id);

  const nowIso = new Date().toISOString();
  const result = await db.transaction<RotationResult>(async (tx) => {
    const family = await lockRefreshFamilyForRotation(tx, tokenHash);
    if (!family) return { kind: 'invalid' };
    const rows = await tx.query<RefreshTokenRow>(
      `SELECT t.id, t.family_id, t.user_id, t.user_email, t.expires_at, t.used_at, t.revoked_at,
              t.device_id, t.device_name, t.organization_id,
              p.id IS NULL AS owner_missing,
              p.deletion_scheduled_for AS owner_deletion_scheduled_for,
              p.account_status AS owner_account_status,
              p.terms_version AS owner_terms_version,
              p.terms_accepted_at AS owner_terms_accepted_at,
              p.adult_eligibility_outcome AS owner_adult_eligibility_outcome,
              p.adult_eligibility_minimum_age AS owner_adult_eligibility_minimum_age
         FROM device_refresh_tokens t
         LEFT JOIN profiles p ON p.id = t.user_id
        WHERE t.token_hash = $1
        FOR UPDATE OF t`,
      [tokenHash],
    );
    const current = rows[0];
    if (!current) return { kind: 'invalid' };

    if (current.owner_missing || current.owner_deletion_scheduled_for) {
      await tx.execute(
        `UPDATE public.device_refresh_token_families
            SET revoked_at = COALESCE(revoked_at, $2)
          WHERE family_id = $1
            AND user_id = $3`,
        [current.family_id, nowIso, current.user_id],
      );
      await tx.execute(
        `UPDATE device_refresh_tokens
            SET revoked_at = COALESCE(revoked_at, $2)
          WHERE family_id = $1`,
        [current.family_id, nowIso],
      );
      return { kind: 'erased' };
    }

    if (current.used_at) {
      const outcome = await finishFamilyAsCompromised(tx, {
        familyId: current.family_id,
        userId: current.user_id,
        reason: 'replayed',
        at: nowIso,
      });
      return {
        kind: 'replayed',
        userId: current.user_id,
        familyId: current.family_id,
        deviceName: current.device_name,
        revoked: outcome.revoked,
        compromiseRecorded: outcome.compromiseRecorded,
      };
    }
    if (current.revoked_at) return { kind: 'invalid' };
    if (family.revoked) {
      await tx.execute(
        `UPDATE device_refresh_tokens
            SET revoked_at = COALESCE(revoked_at, $2)
          WHERE family_id = $1
            AND user_id = $3
            AND revoked_at IS NULL`,
        [current.family_id, nowIso, current.user_id],
      );
      return { kind: 'invalid' };
    }
    if (new Date(current.expires_at) <= new Date()) {
      await tx.execute('UPDATE device_refresh_tokens SET revoked_at = $2 WHERE id = $1', [
        current.id,
        nowIso,
      ]);
      return { kind: 'expired' };
    }

    const access = accountAccessDecision(current.owner_account_status);
    if (!access.allowed) {
      return {
        kind: 'account_unavailable',
        message: access.message,
        reason: access.reason,
        recoveryPath: access.recoveryPath,
      };
    }

    // The chat gateway's rule: an owner with no acceptance on record, or one past the effective
    // date of a material revision, has to accept first; an older but valid version is renewed with
    // a notice. A refusal is a consent gate, not a compromise signal: withhold the token but leave
    // the family intact and unused so the same device resumes once the account accepts on web.
    // Revoking here makes every published terms bump destroy every live device session.
    const termsStanding = termsStandingFor(
      current.owner_terms_version && current.owner_terms_accepted_at
        ? { version: current.owner_terms_version }
        : null,
    );
    if (termsStanding.kind === 'required') {
      return { kind: 'terms_required' };
    }

    // Withheld the same way and for the same reason: the family stays intact and unused, so
    // the device resumes once the account has answered the age question on web.
    const adultEligibility = adultEligibilityStateOf({
      adult_eligibility_outcome: current.owner_adult_eligibility_outcome,
      adult_eligibility_minimum_age: current.owner_adult_eligibility_minimum_age,
    });
    if (adultEligibility !== 'confirmed') {
      return { kind: 'age_review_required', state: adultEligibility };
    }

    const nextCredential = createDeviceRefreshCredential();
    const { accessToken, expiresIn } = issueDeveloperToken({
      userId: current.user_id,
      ...(current.user_email ? { email: current.user_email } : {}),
      sessionFamilyId: current.family_id,
    });
    const inserted = await tx.query<{ id: string }>(
      `INSERT INTO device_refresh_tokens
         (family_id, user_id, user_email, token_hash, expires_at, device_id, device_name,
          organization_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        current.family_id,
        current.user_id,
        current.user_email,
        nextCredential.tokenHash,
        nextCredential.expiresAt,
        current.device_id,
        current.device_name,
        current.organization_id,
      ],
    );
    const nextId = inserted[0]?.id;
    if (!nextId) throw createError.internal('Could not rotate device session');

    await tx.execute(
      `UPDATE device_refresh_tokens
          SET used_at = $2, replaced_by = $3
        WHERE id = $1
          AND used_at IS NULL
          AND revoked_at IS NULL`,
      [current.id, nowIso, nextId],
    );
    return {
      kind: 'rotated',
      termsStanding,
      accessToken,
      accessExpiresIn: expiresIn,
      refreshToken: nextCredential.token,
    };
  });

  if (result.kind === 'terms_required') {
    logger.warn(
      { reason: result.kind },
      'Device refresh withheld until current terms are accepted',
    );
    return NextResponse.json(
      {
        error: 'terms_acceptance_required',
        error_description: `Accept the Terms of Service at ${termsAcceptanceUrl(request)} to keep using AGI on this device.`,
        terms_version: CURRENT_TERMS_VERSION,
        acceptance_url: termsAcceptanceUrl(request),
      } satisfies DeviceTokenError,
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (result.kind === 'age_review_required') {
    logger.warn(
      { reason: result.kind, state: result.state },
      'Device refresh withheld until the account has an 18 and over decision',
    );
    return deviceAdultEligibilityResponse(result.state, termsAcceptanceUrl(request));
  }

  if (result.kind === 'account_unavailable') {
    logger.warn(
      { reason: result.kind },
      'Device refresh withheld while the account is unavailable',
    );
    return NextResponse.json(
      {
        error: 'account_unavailable',
        error_description: result.message,
        reason: result.reason,
        ...(result.recoveryPath
          ? { recovery_url: new URL(result.recoveryPath, publicOrigin(request)).toString() }
          : {}),
      } satisfies DeviceTokenError,
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (result.kind === 'replayed') {
    const sessionRef = pseudonymizeIdentifier(result.familyId, 'device-session', 12);
    logger.warn(
      {
        reason: result.kind,
        sessionRef,
        revoked: result.revoked,
        compromiseRecorded: result.compromiseRecorded,
      },
      'Device refresh credential replayed; family finished as compromised',
    );
    try {
      await notifyDeviceCredentialCompromised(
        createClaimedUserScopedDb(db, { userId: result.userId, organizationId: null }),
        { userId: result.userId, sessionRef, deviceName: result.deviceName },
      );
    } catch (error) {
      logger.warn({ error, sessionRef }, 'Device compromise notice could not be recorded');
    }
    await recordAuditEvent({
      userId: result.userId,
      eventType: 'refresh_family_compromised',
      request,
      severity: 'critical',
      detail: {
        resourceType: 'session',
        resourceId: sessionRef,
        source: 'device_refresh_replay',
        reason: 'replayed',
        count: result.revoked,
        status: result.compromiseRecorded ? 'recorded' : 'revoked_only',
      },
    });
    return NextResponse.json({ error: 'invalid_grant' } satisfies DeviceTokenError, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  if (result.kind !== 'rotated') {
    logger.warn({ reason: result.kind }, 'Device refresh credential rejected');
    return NextResponse.json({ error: 'invalid_grant' } satisfies DeviceTokenError, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  return NextResponse.json(
    {
      access_token: result.accessToken,
      refresh_token: result.refreshToken,
      token_type: 'Bearer',
      expires_in: result.accessExpiresIn,
      refresh_token_expires_in: DEVICE_REFRESH_TOKEN_EXPIRES_SECONDS,
    } satisfies DeviceTokenResponse,
    { headers: { 'Cache-Control': 'no-store', ...termsNoticeHeaders(result.termsStanding) } },
  );
}

const postDeviceRefresh = withErrorHandler(handleDeviceRefresh);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const response = await postDeviceRefresh(request);
  return withCorsAndSecurityHeaders(response as NextResponse, request);
}

export async function OPTIONS(request: NextRequest): Promise<NextResponse> {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
