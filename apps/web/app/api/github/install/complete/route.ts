import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  GitHubInstallCompleteRequestSchema,
  type GitHubInstallCompleteResponse,
  type GitHubInstallCompleteStatus,
} from '@agiworkforce/cloud-contracts';
import { getClerkAuthUser } from '@/lib/api-auth';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { withErrorHandler } from '@/lib/error-handler';
import {
  consumeAppInstall,
  linkVerifiedGitHubInstallation,
  verifyAppInstall,
} from '@/lib/github-install-app-return';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { recordAuditEvent } from '@/lib/security-audit';
import { publicOrigin } from '@/lib/server/public-origin';

function respond(status: GitHubInstallCompleteStatus): NextResponse {
  return NextResponse.json({ status } satisfies GitHubInstallCompleteResponse, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function handlePost(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'default');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getClerkAuthUser(request);

  const csrfResponse = await requireCsrfToken(request, userId);
  if (csrfResponse) return csrfResponse as NextResponse;

  const parsed = GitHubInstallCompleteRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    throw createError.validation('Invalid GitHub install response', parsed.error.flatten());
  }
  const { state, code, error } = parsed.data;

  if (code && !error) {
    try {
      const callbackUrl = new URL('/api/github/oauth/callback', publicOrigin(request)).toString();
      await verifyAppInstall(userId, state, code, callbackUrl);
    } catch (caught) {
      logger.error({ error: caught, userId }, 'GitHub app install proof failed at completion');
      return respond('failed');
    }
  }

  const consumed = await consumeAppInstall(userId, state);
  if (consumed === null) {
    logger.warn('[github-install] app completion rejected: no open app install for this state');
    return respond('invalid_state');
  }
  if (error) return respond('denied');
  const { verified } = consumed;
  if (!verified) {
    logger.warn({ userId }, 'GitHub app install completed without a recorded ownership proof');
    return respond('ownership_failed');
  }

  try {
    const linked = await linkVerifiedGitHubInstallation(userId, verified);
    if (!linked) return respond('already_linked');
    await recordAuditEvent({
      userId,
      eventType: 'connector_added',
      request,
      outcome: 'success',
      detail: {
        resourceType: 'github_installation',
        resourceId: String(verified.installationId),
        resourceName: verified.accountLogin,
        source: 'github',
        status: 'connected',
      },
    });
    return respond('connected');
  } catch (caught) {
    logger.error(
      { error: caught, userId, installationId: verified.installationId },
      'GitHub app install completion failed',
    );
    return respond('failed');
  }
}

export const POST = withErrorHandler(handlePost);
