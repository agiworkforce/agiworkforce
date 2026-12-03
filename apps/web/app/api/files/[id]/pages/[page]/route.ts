import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  FILE_PAGE_PREVIEW_CONTENT_TYPE,
  FilePagePreviewPathParamsSchema,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { getActiveWorkspaceMediaAssetById } from '@/lib/server/media-assets';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { isMediaStorageConfigured, streamPagePreviewRange } from '@/lib/server/media-storage';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { recordEgressBytes } from '@/lib/services/infrastructure-cost';
import { resolveProductAnalyticsSurface } from '@/lib/server/product-analytics';
import {
  aiGeneratedHeaders,
  hasAiGeneratedProvenance,
  type AiGeneratedProvenance,
} from '@/lib/compliance/ai-act';
import { pagePreviewByteRange, readPagePreviewRecord } from '@/lib/server/page-previews';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string; page: string }> };

async function handleGetPagePreview(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'files-serve');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const params = FilePagePreviewPathParamsSchema.safeParse(await context.params);
  if (!params.success) throw createError.notFound('Page not found');
  const { id, page } = params.data;

  const asset = await getActiveWorkspaceMediaAssetById(userId, id, db, { organizationId });
  if (!asset || asset.deletedAt) throw createError.notFound('File not found');

  const record = readPagePreviewRecord(asset.metadata);
  const range = record ? pagePreviewByteRange(record, page) : null;
  if (!record || !range) throw createError.notFound('Page not found');
  if (!isMediaStorageConfigured() || !asset.storagePathname) {
    throw createError.notFound('Page not found');
  }

  const streamed = await streamPagePreviewRange(asset.storagePathname, range);
  if (!streamed || streamed.contentLength !== range.end - range.start + 1) {
    await streamed?.body.cancel().catch(() => undefined);
    throw createError.notFound('Page not found');
  }

  recordEgressBytes({
    userId,
    bytes: streamed.contentLength,
    surface: resolveProductAnalyticsSurface(request),
    provider: 'object_storage',
    downloadAllowanceExempt: true,
    sessionId: asset.conversationId,
  });

  const claim = asset.metadata['aiAct'];
  return new NextResponse(streamed.body, {
    status: 200,
    headers: {
      'Content-Type': FILE_PAGE_PREVIEW_CONTENT_TYPE,
      'Content-Length': String(streamed.contentLength),
      'Content-Disposition': 'inline',
      ...(hasAiGeneratedProvenance(claim)
        ? aiGeneratedHeaders(claim as AiGeneratedProvenance)
        : {}),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export const GET = withCorsRoute(withErrorHandler(handleGetPagePreview));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
