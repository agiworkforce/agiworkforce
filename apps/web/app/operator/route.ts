import { NextResponse, type NextRequest } from 'next/server';
import { publicOrigin } from '@/lib/server/public-origin';

export const dynamic = 'force-dynamic';

/**
 * The operator dashboard is now the founder console at /admin, which gates
 * itself and its API to platform administrators. An HTTP redirect, not a page
 * calling redirect(), because only a real 3xx keeps the old tab hash in the
 * browser, and the console maps those old tab names to its sections.
 */
export function GET(request: NextRequest): NextResponse {
  return NextResponse.redirect(new URL('/admin', publicOrigin(request)), 308);
}
