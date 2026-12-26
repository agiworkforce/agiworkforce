import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  ManagedCloudStagedChatAttachmentDiscardRequestSchema,
  type ManagedCloudStagedChatAttachmentDiscardResponse,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { discardStagedChatCopy } from '@/lib/server/staged-chat-copies';

async function handleDiscard(request: NextRequest): Promise<NextResponse> {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = ManagedCloudStagedChatAttachmentDiscardRequestSchema.safeParse({
    assetId: request.nextUrl.searchParams.get('assetId'),
    draftId: request.nextUrl.searchParams.get('draftId') ?? undefined,
  });
  if (!parsed.success) throw createError.validation('Choose a file to remove from the draft');

  const discarded: ManagedCloudStagedChatAttachmentDiscardResponse = {
    removed: await discardStagedChatCopy(
      db,
      { userId, organizationId },
      parsed.data.assetId,
      parsed.data.draftId,
    ),
  };
  return NextResponse.json(discarded);
}

export const DELETE = withCorsRoute(withErrorHandler(handleDiscard));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
