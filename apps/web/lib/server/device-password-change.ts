import 'server-only';

import type { IdentityUser } from '@agiworkforce/identity';
import { withTimeout } from '@agiworkforce/utils';

import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { getIdentityUser } from '@/lib/server/identity';
import { IDENTITY_SIGN_IN_LOOKUP_TIMEOUT_MS } from '@/lib/server/identity-timeouts';
import { getNeonDb } from '@/lib/server/neon-db';
import { revokeDeviceCredentialsIssuedBefore } from '@/lib/server/refresh-token-family';

/**
 * A forgotten password is reset between the browser and the identity provider, which
 * knows nothing of the device sign-ins issued here. The page that did it can be closed
 * before it tells us, so the date the provider holds decides, not that page.
 */
export async function endDeviceSignInsOlderThanPassword(
  userId: string,
  account: Pick<IdentityUser, 'passwordUpdatedAt'> | null,
): Promise<void> {
  if (!account?.passwordUpdatedAt) return;
  const ended = await revokeDeviceCredentialsIssuedBefore(
    getNeonDb(),
    userId,
    new Date(account.passwordUpdatedAt),
  );
  if (ended === 0) return;
  await recordAuditEvent({
    userId,
    eventType: 'session_revoked',
    detail: { resourceType: 'device', source: 'password_change', count: ended },
  });
}

/** The same, for a device asking for a credential: refused while the provider cannot say. */
export async function requireDeviceSignInsNewerThanPassword(userId: string): Promise<void> {
  let account: IdentityUser | null;
  try {
    account = await withTimeout(() => getIdentityUser(userId), IDENTITY_SIGN_IN_LOOKUP_TIMEOUT_MS);
  } catch (error) {
    logger.warn({ error, userId }, 'Device sign-in not checked against the last password change');
    throw createError
      .serviceUnavailable('Your sign-in could not be checked just now. Try again in a moment.')
      .asUserSafe();
  }
  await endDeviceSignInsOlderThanPassword(userId, account);
}
