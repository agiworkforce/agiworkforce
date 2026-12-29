import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  isIdentityRequestRejected,
  type IdentityEmailAddress,
  type IdentityUser,
} from '@agiworkforce/identity';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { readJsonBody } from '@/lib/read-json-body';
import { getIdentityProvider } from '@/lib/server/identity';
import { getSessionAccount, getSessionAccountDb } from '@/lib/server/session-account';
import { requireStepUp } from '@/lib/server/step-up-auth';
import { moveBillingEmail } from '@/lib/services/billing-account-email';
import {
  assessTwoFactorChange,
  emailChangeHeldUntil,
  recordTwoFactorChange,
  type TwoFactorSecurityEvent,
} from '@/lib/server/two-factor-security-events';

const ENDPOINT = '/api/settings/email';

const AddressSchema = z.object({ emailAddress: z.string().trim().email().max(254) }).strict();
const AddressIdSchema = z.object({ emailAddressId: z.string().trim().min(1).max(255) }).strict();

async function currentUser(subject: string): Promise<IdentityUser> {
  const user = await getIdentityProvider().getUser(subject);
  if (!user || user.id !== subject) throw createError.unauthorized();
  return user;
}

async function handleAccount(request: NextRequest) {
  if (!request.headers.get('authorization')?.startsWith('Bearer ')) {
    throw createError.unauthorized();
  }
  const { userId, sessionIdentity } = await getSessionAccount(request);
  const rateLimitResponse = await withRateLimit(request, 'auth-verify', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;
  return NextResponse.json(
    { accountId: userId, ...sessionIdentity },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

function rejected(error: unknown): never {
  if (isIdentityRequestRejected(error)) {
    throw createError.validation(error.message).asUserSafe();
  }
  throw error;
}

async function refuseWhileHeld(userId: string): Promise<void> {
  const until = await emailChangeHeldUntil(userId);
  if (!until) return;
  throw createError
    .forbidden(
      `Your email address cannot be changed until ${until.toISOString().slice(0, 16).replace('T', ' ')} UTC, because we signed out your sessions after a possible account takeover. If that was not you, reset your password now.`,
    )
    .asUserSafe();
}

async function handleAdd(request: NextRequest) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { db, userId, organizationId, sessionIdentity } = await getSessionAccountDb(request);

  const rateLimitResponse = await withRateLimit(request, 'auth-verify', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = AddressSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Enter a valid email address.', parsed.error.issues).asUserSafe();
  }
  const { emailAddress } = parsed.data;

  const user = await currentUser(sessionIdentity.subject);
  if (user.primaryEmail?.toLowerCase() === emailAddress.toLowerCase()) {
    const stored = await profileEmail(db, userId);
    if (user.primaryEmailAddressId && stored?.toLowerCase() !== emailAddress.toLowerCase()) {
      return NextResponse.json({ emailAddressId: user.primaryEmailAddressId, verified: true });
    }
    throw createError.validation('That is already your email address.').asUserSafe();
  }

  await requireStepUp({
    userId,
    action: 'email.change',
    organizationId,
    request,
    endpoint: ENDPOINT,
  });
  await refuseWhileHeld(userId);

  const confirmed = user.emailAddresses.find(
    (address) =>
      address.verified && address.emailAddress.toLowerCase() === emailAddress.toLowerCase(),
  );
  if (confirmed) {
    return NextResponse.json({ emailAddressId: confirmed.id, verified: true });
  }

  const identity = getIdentityProvider();
  // The provider refuses a second copy of an address, so a pending (unverified)
  // copy of this exact address is reused rather than removed before the add:
  // nothing is deleted until the new address is on the account.
  const pending = user.emailAddresses.find(
    (address) =>
      !address.verified &&
      address.id !== user.primaryEmailAddressId &&
      address.emailAddress.toLowerCase() === emailAddress.toLowerCase(),
  );
  const added =
    pending ??
    (await identity.addEmailAddress(sessionIdentity.subject, emailAddress).catch(rejected));

  // Cleanup comes after the add and never fails it: the address is on the
  // account by now, and a failed removal (refused, or the provider down) only leaves
  // an old pending address, which cannot sign in and is removed by the next change.
  for (const stale of user.emailAddresses) {
    if (stale.verified || stale.id === user.primaryEmailAddressId || stale.id === added.id)
      continue;
    try {
      await identity.removeEmailAddress(stale.id);
    } catch (error) {
      logger.warn(
        { userId, code: isIdentityRequestRejected(error) ? error.code : undefined },
        'Stale pending email address kept after an email change started',
      );
    }
  }
  logger.info({ userId }, 'Email change started');

  return NextResponse.json(
    { emailAddressId: added.id, verified: added.verified },
    { status: pending ? 200 : 201 },
  );
}

async function handleMakePrimary(request: NextRequest) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { db, userId, organizationId, sessionIdentity } = await getSessionAccountDb(request);

  const rateLimitResponse = await withRateLimit(request, 'auth-verify', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = AddressIdSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Invalid email change', parsed.error.issues);
  }
  const { emailAddressId } = parsed.data;

  const user = await currentUser(sessionIdentity.subject);
  const next = user.emailAddresses.find((address) => address.id === emailAddressId);
  if (!next) {
    throw createError.notFound('That address is no longer on your account. Start again.');
  }
  if (!next.verified) {
    throw createError.validation('Enter the code sent to the new address first.').asUserSafe();
  }
  const isPrimary = user.primaryEmailAddressId === emailAddressId;

  const grant = await requireStepUp({
    userId,
    action: 'email.change',
    resourceId: emailAddressId,
    organizationId,
    request,
    endpoint: ENDPOINT,
  });

  await refuseWhileHeld(userId);

  const previous = isPrimary
    ? await unfinishedPrevious(db, userId, user, next)
    : (user.emailAddresses.find((address) => address.id === user.primaryEmailAddressId) ?? null);
  if (isPrimary && !previous) {
    return NextResponse.json({
      emailAddress: next.emailAddress,
      previousAddressRemoved: !user.emailAddresses.some(
        (address) => address.verified && address.id !== emailAddressId,
      ),
    });
  }

  const change: TwoFactorSecurityEvent = {
    userId,
    identitySubject: sessionIdentity.subject,
    event: 'email_changed',
    noticeRef: emailAddressId,
    request,
    organizationId,
    detail: { source: grant.method, status: previous === null ? 'added' : 'replaced' },
  };

  const { response: takeover } = await assessTwoFactorChange(change);
  if (takeover) {
    throw createError
      .forbidden(
        `${isPrimary ? 'Your account details were not changed.' : 'Your email address was not changed.'} This request came from an unusual place, so we signed out your sessions to protect your account. If that was not you, reset your password now. You can change the address after 24 hours.`,
      )
      .asUserSafe();
  }
  if (!isPrimary) {
    await getIdentityProvider()
      .setPrimaryEmailAddress(sessionIdentity.subject, emailAddressId)
      .catch(rejected);
  }

  // The notice goes to the address on the profile, so it has to leave before that one is replaced:
  // the person who may have lost the account reads the old mailbox, not the new one.
  await recordTwoFactorChange(change);

  const updatedProfiles = await db.query<{ id: string }>(
    'update public.profiles set email = $2, updated_at = now() where id = $1 returning id',
    [userId, next.emailAddress],
  );
  if (
    !Array.isArray(updatedProfiles) ||
    updatedProfiles.length !== 1 ||
    updatedProfiles[0]?.id !== userId
  ) {
    throw createError
      .conflict(
        'You now sign in with the new address, but your account details still show the old one. Change to the same address again to finish.',
      )
      .asUserSafe();
  }

  await moveBillingEmail(db, {
    userId,
    previousEmail: previous?.emailAddress ?? null,
    nextEmail: next.emailAddress,
  });

  return NextResponse.json({
    emailAddress: next.emailAddress,
    previousAddressRemoved:
      !previous?.id || (await removePrevious(userId, sessionIdentity.subject, previous.id)),
  });
}

interface PreviousAddress {
  /** Null when the provider no longer holds the address. */
  id: string | null;
  emailAddress: string | null;
}

async function profileEmail(db: DatabaseAdapter, userId: string): Promise<string | null> {
  const [profile] = await db.query<{ email: string | null }>(
    'select email from public.profiles where id = $1',
    [userId],
  );
  return profile?.email ?? null;
}

/**
 * What a change that stopped halfway still has to replace. The profile is written after the
 * provider and before the old address goes, so a profile that still names another address is the
 * record of the unfinished rest.
 */
async function unfinishedPrevious(
  db: DatabaseAdapter,
  userId: string,
  user: IdentityUser,
  next: IdentityEmailAddress,
): Promise<PreviousAddress | null> {
  const stored = await profileEmail(db, userId);
  if (stored?.toLowerCase() === next.emailAddress.toLowerCase()) return null;
  const held = user.emailAddresses.find(
    (address) => address.emailAddress.toLowerCase() === stored?.toLowerCase(),
  );
  return { id: held?.id ?? null, emailAddress: stored };
}

/** The change is made by now, so an old address that stays is said, never an error. */
async function removePrevious(
  userId: string,
  subject: string,
  addressId: string,
): Promise<boolean> {
  const identity = getIdentityProvider();
  try {
    await identity.removeEmailAddress(addressId);
    return true;
  } catch (error) {
    const isHeld = await identity.getUser(subject).then(
      (user) => user?.emailAddresses.some((address) => address.id === addressId) ?? true,
      () => true,
    );
    if (!isHeld) return true;
    logger.warn(
      { userId, code: isIdentityRequestRejected(error) ? error.code : undefined },
      'Previous email address kept after an email change',
    );
    return false;
  }
}

export const GET = withErrorHandler(handleAccount);
export const POST = withErrorHandler(handleAdd);
export const PATCH = withErrorHandler(handleMakePrimary);

export function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
