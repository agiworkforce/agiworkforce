import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withRateLimit } from '@/lib/rate-limit';
import { logSecurityEvent } from '@/lib/security-audit';
import { logger } from '@/lib/logger';
import { requireCsrfToken } from '@/lib/csrf';
import type { SSOConnectionRow } from '@/lib/server/neon-types';
import { SSO_CONNECTION_SELECT_COLUMNS, toConnectionView } from '@/lib/server/sso/connection-view';
import {
  domainVerificationInstructions,
  isDomainChallengeExpired,
  issueDomainVerificationToken,
  verifyDomainOwnership,
} from '@/lib/server/sso/domain-verification';
import {
  authorizeSSORequest,
  requireOrgRole,
  ssoErrorResponse,
} from '@/lib/server/sso/sso-route-guard';

export const runtime = 'nodejs';

const ENDPOINT = '/api/admin/sso/verify-domain';

const BodySchema = z.object({ connectionId: z.string().uuid() }).strict();

async function loadOwnedConnection(
  request: NextRequest,
  body: unknown,
): Promise<
  | { error: Response }
  | {
      error?: never;
      principal: NonNullable<Awaited<ReturnType<typeof authorizeSSORequest>>['principal']>;
      row: SSOConnectionRow;
    }
> {
  const { principal, response } = await authorizeSSORequest(request, ENDPOINT);
  if (!principal) return { error: response };

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      error: NextResponse.json(
        { error: 'Invalid request body', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      ),
    };
  }

  try {
    const rows = await principal.db.query<SSOConnectionRow>(
      `select ${SSO_CONNECTION_SELECT_COLUMNS} from sso_connections where id = $1 limit 1`,
      [parsed.data.connectionId],
    );

    const row = rows[0];
    if (!row) {
      return { error: NextResponse.json({ error: 'SSO connection not found' }, { status: 404 }) };
    }

    const forbidden = await requireOrgRole(
      principal,
      row.organization_id,
      ['owner'],
      ENDPOINT,
      'verify-sso-domain',
    );
    if (forbidden) return { error: forbidden };

    return { principal, row };
  } catch (error) {
    return {
      error: ssoErrorResponse(error, {
        userId: principal.userId,
        connectionId: parsed.data.connectionId,
        endpoint: ENDPOINT,
        action: 'load-sso-connection',
      }),
    };
  }
}

async function readJson(request: NextRequest): Promise<unknown | symbol> {
  try {
    return await request.json();
  } catch {
    return Symbol.for('invalid-json');
  }
}

const INVALID_JSON = Symbol.for('invalid-json');

export async function POST(request: NextRequest): Promise<Response> {
  const rateLimitResponse = await withRateLimit(request, 'sso-domain-verify');
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError;

  const body = await readJson(request);
  if (body === INVALID_JSON) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const loaded = await loadOwnedConnection(request, body);
  if (loaded.error) return loaded.error;

  const { principal, row } = loaded;

  try {
    if (row.domain_verified_at) {
      return NextResponse.json({
        verified: true,
        connection: toConnectionView(row),
        message: `Domain "${row.domain}" is already verified.`,
      });
    }

    if (!row.domain_verification_token) {
      return NextResponse.json(
        {
          error:
            'This connection has no verification challenge. Reissue one with PUT /api/admin/sso/verify-domain.',
          code: 'NO_CHALLENGE',
        },
        { status: 409 },
      );
    }

    const challengeToken = row.domain_verification_token;
    const lookup = await verifyDomainOwnership(row.domain, challengeToken);
    const outcome: Awaited<ReturnType<typeof verifyDomainOwnership>> =
      lookup.verified && isDomainChallengeExpired(challengeToken)
        ? { verified: false, reason: 'challenge_expired' }
        : lookup;

    if (!outcome.verified) {
      await logSecurityEvent({
        userId: principal.userId,
        eventType: 'authorization_failed',
        severity: 'low',
        endpoint: ENDPOINT,
        details: {
          action: 'sso-domain-verification-failed',
          connectionId: row.id,
          organization_id: row.organization_id,
          domain: row.domain,
          reason: outcome.reason,
        },
      });

      const status = outcome.reason === 'lookup_failed' ? 503 : 409;
      const message =
        outcome.reason === 'lookup_failed'
          ? 'The DNS lookup failed. This is a resolver problem, not a missing record, retry shortly.'
          : outcome.reason === 'challenge_expired'
            ? 'This verification challenge has expired. Reissue one with PUT /api/admin/sso/verify-domain, publish the new TXT record, then verify again.'
            : outcome.reason === 'token_mismatch'
              ? 'A verification record exists but its value does not match this connection’s challenge.'
              : 'The verification TXT record was not found. DNS changes can take several minutes to propagate.';

      return NextResponse.json(
        {
          verified: false,
          reason: outcome.reason,
          error: message,
          domainVerification:
            outcome.reason === 'challenge_expired'
              ? null
              : domainVerificationInstructions(row.domain, row.domain_verification_token),
        },
        { status },
      );
    }

    let updated: SSOConnectionRow[];
    try {
      updated = await principal.db.query<SSOConnectionRow>(
        `update sso_connections
           set domain_verified_at = now(), domain_verification_token = null
         where id = $1
           and domain_verification_token = $2
           and domain_verified_at is null
         returning ${SSO_CONNECTION_SELECT_COLUMNS}`,
        [row.id, challengeToken],
      );
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '23505') {
        return NextResponse.json(
          {
            error: `Domain "${row.domain}" has already been verified by another organization. If you believe this is your domain, contact support.`,
          },
          { status: 409 },
        );
      }
      throw err;
    }

    const result = updated[0];
    if (!result) {
      const [current] = await principal.db.query<SSOConnectionRow>(
        `select ${SSO_CONNECTION_SELECT_COLUMNS} from sso_connections where id = $1 limit 1`,
        [row.id],
      );
      if (!current) {
        return NextResponse.json({ error: 'SSO connection not found' }, { status: 404 });
      }
      if (current.domain_verified_at) {
        return NextResponse.json({
          verified: true,
          connection: toConnectionView(current),
          message: `Domain "${current.domain}" is already verified.`,
        });
      }
      return NextResponse.json(
        {
          verified: false,
          error:
            'A new verification challenge was issued while this check was running. Publish the new TXT record, then verify again.',
          code: 'CHALLENGE_REPLACED',
          domainVerification: current.domain_verification_token
            ? domainVerificationInstructions(current.domain, current.domain_verification_token)
            : null,
        },
        { status: 409 },
      );
    }

    logger.info(
      { userId: principal.userId, connectionId: row.id, domain: row.domain },
      'SSO domain ownership verified',
    );

    await logSecurityEvent({
      userId: principal.userId,
      eventType: 'admin_action',
      severity: 'medium',
      endpoint: ENDPOINT,
      details: {
        action: 'sso-domain-verified',
        connectionId: row.id,
        organization_id: row.organization_id,
        domain: row.domain,
      },
    });

    return NextResponse.json({
      verified: true,
      connection: toConnectionView(result),
      nextStep: 'configure_and_activate',
    });
  } catch (error) {
    return ssoErrorResponse(error, {
      userId: principal.userId,
      connectionId: row.id,
      method: 'POST',
    });
  }
}

export async function PUT(request: NextRequest): Promise<Response> {
  const rateLimitResponse = await withRateLimit(request, 'sso-domain-verify');
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError;

  const body = await readJson(request);
  if (body === INVALID_JSON) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const loaded = await loadOwnedConnection(request, body);
  if (loaded.error) return loaded.error;

  const { principal, row } = loaded;

  try {
    if (row.is_active) {
      return NextResponse.json(
        {
          error:
            'Deactivate this connection before reissuing a domain challenge, so sign-in is never routed to an IdP whose domain claim is being re-proved.',
          code: 'CONNECTION_ACTIVE',
        },
        { status: 409 },
      );
    }

    const token = issueDomainVerificationToken();

    const updated = await principal.db.query<SSOConnectionRow>(
      `update sso_connections
         set domain_verification_token = $2, domain_verified_at = null
       where id = $1
         and is_active = false
       returning ${SSO_CONNECTION_SELECT_COLUMNS}`,
      [row.id, token],
    );

    const result = updated[0];
    if (!result) {
      return NextResponse.json(
        {
          error:
            'This connection changed while the challenge was being reissued. Reload it, and deactivate it before reissuing a domain challenge.',
          code: 'CONNECTION_CHANGED',
        },
        { status: 409 },
      );
    }

    await logSecurityEvent({
      userId: principal.userId,
      eventType: 'admin_action',
      severity: 'low',
      endpoint: ENDPOINT,
      details: {
        action: 'sso-domain-challenge-issued',
        connectionId: row.id,
        organization_id: row.organization_id,
        domain: row.domain,
      },
    });

    return NextResponse.json({
      connection: toConnectionView(result),
      domainVerification: domainVerificationInstructions(row.domain, token),
    });
  } catch (error) {
    return ssoErrorResponse(error, {
      userId: principal.userId,
      connectionId: row.id,
      method: 'PUT',
    });
  }
}
