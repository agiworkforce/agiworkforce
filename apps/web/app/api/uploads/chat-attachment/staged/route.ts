import 'server-only';

import { NextRequest, NextResponse, after } from 'next/server';
import {
  ManagedCloudStagedChatAttachmentDiscardRequestSchema,
  type ManagedCloudStagedChatAttachmentDiscardResponse,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { discardStagedChatCopy } from '@/lib/server/staged-chat-copies';

export const maxDuration = 30;

/**
 * A page that was closed while its file was still being checked asks for the discard before the
 * upload has stored the file, and cannot ask again.
 */
const UNSTORED_COPY_RETRY_DELAYS_MS = [2_000, 5_000, 10_000];

async function handleDiscard(request: NextRequest): Promise<NextResponse> {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = ManagedCloudStagedChatAttachmentDiscardRequestSchema.safeParse({
    assetId: request.nextUrl.searchParams.get('assetId') ?? undefined,
    draftId: request.nextUrl.searchParams.get('draftId') ?? undefined,
  });
  if (!parsed.success) throw createError.validation('Choose a file to remove from the draft');

  const discard = () => discardStagedChatCopy(db, { userId, organizationId }, parsed.data);
  const removed = await discard();
  if (!removed && !parsed.data.assetId) {
    after(async () => {
      try {
        for (const delay of UNSTORED_COPY_RETRY_DELAYS_MS) {
          await new Promise((resolve) => setTimeout(resolve, delay));
          if (await discard()) return;
        }
      } catch (error) {
        logger.warn({ error }, 'A copy its draft let go of could not be looked for again');
      }
    });
  }
  const discarded: ManagedCloudStagedChatAttachmentDiscardResponse = { removed };
  return NextResponse.json(discarded);
}

export const DELETE = withCorsRoute(withErrorHandler(handleDiscard));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
