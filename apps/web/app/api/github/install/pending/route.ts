import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  GitHubInstallPendingRequestSchema,
  type GitHubInstallPendingResponse,
} from '@agiworkforce/cloud-contracts';
import { getClerkAuthUser } from '@/lib/api-auth';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { withErrorHandler } from '@/lib/error-handler';
import { pendingAppInstallation, verifyAppInstall } from '@/lib/github-install-app-return';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { publicOrigin } from '@/lib/server/public-origin';

function respond(body: GitHubInstallPendingResponse): NextResponse {
  return NextResponse.json(body, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function handlePost(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'default');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getClerkAuthUser(request);

  const csrfResponse = await requireCsrfToken(request, userId);
  if (csrfResponse) return csrfResponse as NextResponse;

  const parsed = GitHubInstallPendingRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    throw createError.validation('Invalid GitHub install request', parsed.error.flatten());
  }

  const { state, code } = parsed.data;
  try {
    if (code) {
      const callbackUrl = new URL('/api/github/oauth/callback', publicOrigin(request)).toString();
      const outcome = await verifyAppInstall(userId, state, code, callbackUrl);
      if (outcome !== 'verified') {
        logger.warn({ userId, outcome }, 'GitHub app install proof was not recorded');
        return respond({ status: 'invalid_state' });
      }
    }
    const account = await pendingAppInstallation(userId, state);
    return respond(account ? { status: 'ready', ...account } : { status: 'invalid_state' });
  } catch (error) {
    logger.error({ error, userId }, 'GitHub install proof failed');
    return respond({ status: 'unavailable' });
  }
}

export const POST = withErrorHandler(handlePost);
