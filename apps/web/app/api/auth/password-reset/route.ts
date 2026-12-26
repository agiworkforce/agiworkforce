import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { PasswordResetResponse } from '@agiworkforce/cloud-contracts';

import { getSessionHolder } from '@/lib/api-auth';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { revokeEveryDeviceRefreshCredential } from '@/lib/server/refresh-token-family';

/**
 * A forgotten password is reset between the browser and the identity provider,
 * which ends its own sessions and knows nothing of the device sign-ins issued
 * here. The sign-in page calls this from the new session before it moves on.
 */
async function handlePasswordReset(request: NextRequest): Promise<NextResponse> {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'settings-session-revoke');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getSessionHolder(request);
  const deviceCredentialsRevoked = await revokeEveryDeviceRefreshCredential(getNeonDb(), userId);

  await recordAuditEvent({
    userId,
    eventType: 'session_revoked',
    request,
    detail: { resourceType: 'device', source: 'password_reset', count: deviceCredentialsRevoked },
  });

  return NextResponse.json({ deviceCredentialsRevoked } satisfies PasswordResetResponse, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export const POST = withErrorHandler(handlePasswordReset);

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
