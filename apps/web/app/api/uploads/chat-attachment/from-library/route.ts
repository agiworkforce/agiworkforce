import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  ManagedCloudChatAttachmentReferenceSchema,
  type ManagedCloudChatAttachmentCompleteResponse,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { isPrivateObjectStorageConfigured } from '@/lib/server/object-storage';
import { attachLibraryChatFile } from '@/lib/server/chat-attachment-completion';

async function handleAttach(request: NextRequest): Promise<NextResponse> {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'uploads-presign');
  if (rateLimitResponse) return rateLimitResponse;

  if (!isPrivateObjectStorageConfigured()) {
    throw createError.internal('Private object storage is not configured');
  }

  const parsed = ManagedCloudChatAttachmentReferenceSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) throw createError.validation('Choose a file from your Library');

  const attachment = await attachLibraryChatFile({
    db,
    userId,
    organizationId,
    assetId: parsed.data.assetId,
  });
  if (!attachment) throw createError.notFound('That file cannot be attached from your Library');
  const attached: ManagedCloudChatAttachmentCompleteResponse = { attachment };
  return NextResponse.json(attached);
}

export const POST = withCorsRoute(withErrorHandler(handleAttach));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
