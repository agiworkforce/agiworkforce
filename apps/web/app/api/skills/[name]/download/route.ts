import { NextRequest, NextResponse } from 'next/server';

import { getUserScopedDb } from '@/lib/server/rls-db';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { withErrorHandler } from '@/lib/error-handler';
import { withAdmittedRateLimitHeaders } from '@/lib/rate-limit-headers';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getBundledSkillDownloadForPlugins } from '@/lib/services/skill-catalog-service';
import { listPermittedPluginIds } from '@/lib/services/workspace-plugin-access';
import { requireSkillName } from '../../skill-name-param';

export const runtime = 'nodejs';

async function handleDownload(
  request: NextRequest,
  context: { params: Promise<{ name: string }> },
) {
  const rateLimit = await withRateLimit(request, 'skills-catalog-read');
  if (rateLimit) return rateLimit;
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const name = requireSkillName((await context.params).name);

  const enabledPluginIds = await listPermittedPluginIds(db, { userId, organizationId });
  const download = await getBundledSkillDownloadForPlugins(enabledPluginIds, name);
  if (download === null) {
    throw createError.notFound(`Bundled skill "${name}" not found`);
  }

  return new NextResponse(new Uint8Array(download.content), {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': 'attachment; filename="SKILL.md"',
      'Cache-Control': 'private, no-store',
      ETag: `"${download.contentHash}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export const GET = withCorsRoute(withAdmittedRateLimitHeaders(withErrorHandler(handleDownload)));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
