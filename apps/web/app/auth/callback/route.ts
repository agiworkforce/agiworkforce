import { NextRequest, NextResponse } from 'next/server';
import { AUTH_ERROR_QUERY_PARAM, type AuthErrorCode } from '../error/auth-error-codes';

const RETIRED_CALLBACK_CODE: AuthErrorCode = 'auth_route_removed';

export async function GET(request: NextRequest) {
  const errorUrl = new URL('/auth/error', request.url);
  errorUrl.searchParams.set(AUTH_ERROR_QUERY_PARAM, RETIRED_CALLBACK_CODE);

  return NextResponse.redirect(errorUrl, { status: 307 });
}
