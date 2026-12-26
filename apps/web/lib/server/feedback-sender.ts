import 'server-only';

import type { NextRequest } from 'next/server';
import { getClerkAuthUser, getOptionalAuthUser } from '@/lib/api-auth';
import { isApiKeyScopeError } from '@/lib/api-key-scope-error';
import { createError, isAppError } from '@/lib/errors';
import { getRequestIdentity } from '@/lib/server/identity';
import { resolveAuthenticatedAccount } from '@/lib/server/identity-account';

/** A real session whose account may not be used now: suspended, or behind a second factor. */
function isRestrictedAccount(error: unknown): boolean {
  return isAppError(error) && error.statusCode === 403 && !isApiKeyScopeError(error);
}

async function isRestrictedSessionOf(request: NextRequest, accountId: string): Promise<boolean> {
  try {
    await getClerkAuthUser(request);
    return false;
  } catch (error) {
    if (!isRestrictedAccount(error)) return false;
  }
  const { subject } = await getRequestIdentity();
  if (subject === null) return false;
  const resolution = await resolveAuthenticatedAccount(subject);
  return resolution.outcome === 'resolved' && resolution.account.accountId === accountId;
}

/**
 * Whose account a report is stored under, null for nobody's. A person whose account is restricted
 * can still report a problem, and nothing is put on the account.
 *
 * A report kept in a browser or an app outlives the session it was written in. Stored for whoever
 * is signed in now it would become another person's words, so it waits for its author instead:
 * `writtenBy` is that author, null for a visitor, absent when the sender is the author.
 */
export async function reportSender(
  request: NextRequest,
  writtenBy?: string | null,
): Promise<string | null> {
  let userId: string | null;
  try {
    userId = (await getOptionalAuthUser(request))?.userId ?? null;
  } catch (error) {
    if (!isRestrictedAccount(error)) throw error;
    return null;
  }
  if (writtenBy === undefined || writtenBy === userId) return userId;
  if (userId !== null) throw createError.conflict('This was written under another account');
  if (writtenBy !== null && (await isRestrictedSessionOf(request, writtenBy))) return null;
  throw createError.unauthorized('Sign in again to send this');
}
