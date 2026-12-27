import 'server-only';

import type { NextRequest } from 'next/server';

import { createError } from '@/lib/errors';
import { getUserScopedDb, type UserScopedDb } from '@/lib/server/rls-db';
import { getRequestIdentity } from '@/lib/server/identity';
import { verifyRequestSessionToken } from '@/lib/server/native-session-token';

export interface SessionsPrincipal extends UserScopedDb {
  currentSessionId: string | null;
  /** The provider's own id for whoever holds `currentSessionId`. */
  currentSubject: string | null;
}

async function sessionIdFromBearer(
  request: NextRequest,
  token: string,
  userId: string,
): Promise<string | null> {
  if (token.startsWith('sk_live_') || token.startsWith('sk_test_')) return null;

  try {
    const claims = await verifyRequestSessionToken(request, token);
    if (!claims || claims.subject !== userId) return null;
    return claims.sessionId;
  } catch {
    return null;
  }
}

export async function resolveSessionsPrincipal(request: NextRequest): Promise<SessionsPrincipal> {
  const authHeader = request.headers.get('authorization');

  const scoped = await getUserScopedDb(request);

  if (authHeader?.startsWith('Bearer ')) {
    const currentSessionId = await sessionIdFromBearer(request, authHeader.slice(7), scoped.userId);
    return { ...scoped, currentSessionId, currentSubject: currentSessionId && scoped.userId };
  }

  const { sessionId, subject } = await getRequestIdentity();
  if (!sessionId) {
    throw createError.unauthorized('Authentication required');
  }
  return { ...scoped, currentSessionId: sessionId, currentSubject: subject };
}
