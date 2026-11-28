import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { parseSourceFaviconDomain } from '@agiworkforce/types';

import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { withErrorHandler } from '@/lib/error-handler';
import { clientIpRateLimitIdentifier, withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { getIconForUrl } from '@/lib/connectors/directory/icon-fetch';
import { probeSiteFavicon } from '@/lib/connectors/directory/favicon-probe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ICON_DISPOSITION = 'attachment';
const ICON_DOCUMENT_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimited = await withRateLimit(
    request,
    'source-favicon',
    clientIpRateLimitIdentifier(request),
  );
  if (rateLimited) return rateLimited;

  const domain = parseSourceFaviconDomain(new URL(request.url).searchParams);
  if (!domain) {
    throw createError.validation('domain query parameter must be a hostname');
  }

  const iconUrl = await probeSiteFavicon(`https://${domain}`);
  if (!iconUrl) throw createError.notFound('No icon found for this site');

  const icon = await getIconForUrl(iconUrl);
  if (!icon) throw createError.notFound('Icon could not be fetched');

  return new NextResponse(Buffer.from(icon.base64, 'base64'), {
    status: 200,
    headers: {
      'Content-Type': icon.contentType,
      'Content-Disposition': ICON_DISPOSITION,
      'Content-Security-Policy': ICON_DOCUMENT_POLICY,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=86400',
      'Vercel-CDN-Cache-Control': 'max-age=86400',
      Vary: 'Origin',
    },
  });
}

export const GET = withCorsRoute(withErrorHandler(handleGet));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
