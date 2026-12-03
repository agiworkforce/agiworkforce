import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { FilePagePreviewsPathParamsSchema } from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { getActiveWorkspaceMediaAssetById } from '@/lib/server/media-assets';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { pagePreviewManifest, readPagePreviewRecord } from '@/lib/server/page-previews';

export const runtime = 'nodejs';

const SANDBOX_ORIGIN = 'e2b-execution';

type RouteContext = { params: Promise<{ id: string }> };

async function handleGetPagePreviews(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'files-serve');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const params = FilePagePreviewsPathParamsSchema.safeParse(await context.params);
  if (!params.success) throw createError.notFound('File not found');

  const asset = await getActiveWorkspaceMediaAssetById(userId, params.data.id, db, {
    organizationId,
  });
  if (!asset || asset.deletedAt) throw createError.notFound('File not found');

  const manifest = pagePreviewManifest(
    readPagePreviewRecord(asset.metadata),
    asset.metadata['origin'] === SANDBOX_ORIGIN,
  );
  return NextResponse.json(manifest, {
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export const GET = withCorsRoute(withErrorHandler(handleGetPagePreviews));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
