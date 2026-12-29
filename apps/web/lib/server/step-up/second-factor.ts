import 'server-only';

import { createHash, createHmac } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isIdentityRequestRejected } from '@agiworkforce/identity';
import { verifyTOTPStep } from '@/features/settings/services/user-preferences';
import { openTotpSecret } from '@/lib/crypto/totp-envelope';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { rememberMfaEnrollment } from '@/lib/mfa-policy-gate';
import { getIdentityProvider } from '@/lib/server/identity';
import type { StepUpLevel } from './actions';

export interface SecondFactorStatus {
  authenticator: boolean;
  backupCodes: boolean;
  anySecondFactor: boolean;
  earlierEnrollmentPending: boolean;
}

async function authenticatorRegistered(subject: string): Promise<boolean> {
  const user = await getIdentityProvider()
    .getUser(subject)
    .catch(() => null);
  return user?.id === subject && user.totpEnabled === true;
}

async function registerEarlierEnrollment(
  db: DatabaseAdapter,
  userId: string,
  subject: string,
  status: SecondFactorStatus,
): Promise<SecondFactorStatus> {
  const [earlier] = await db.query<{ totp_secret_enc: string }>(
    'select totp_secret_enc from user_two_factor where user_id = $1 and enabled = true limit 1',
    [userId],
  );
  if (!earlier) return status;

  let registered = status;
  if (!status.authenticator) {
    try {
      await getIdentityProvider().registerSecondFactor(subject, {
        totpSecret: openTotpSecret(earlier.totp_secret_enc),
      });
    } catch (error) {
      if (!(await authenticatorRegistered(subject))) {
        logger.error(
          isIdentityRequestRejected(error)
            ? { userId, code: error.code, message: error.message }
            : { userId, error: error instanceof Error ? error.message : String(error) },
          'An earlier authenticator enrollment could not be registered as a sign-in factor yet',
        );
        return { ...status, earlierEnrollmentPending: true };
      }
    }
    registered = { ...status, authenticator: true, anySecondFactor: true };
    await rememberMfaEnrollment(userId, true);
    logger.info({ userId }, 'Registered an earlier authenticator enrollment as a sign-in factor');
  }

  await db.query('delete from user_two_factor where user_id = $1 and enabled = true', [userId]);
  return registered;
}

export async function readSecondFactorStatus(
  db: DatabaseAdapter,
  userId: string,
  subject: string = userId,
): Promise<SecondFactorStatus> {
  const user = await getIdentityProvider().getUser(subject);
  if (!user || user.id !== subject) throw createError.unauthorized();
  return registerEarlierEnrollment(db, userId, subject, {
    authenticator: user.totpEnabled === true,
    backupCodes: user.backupCodesEnabled === true,
    anySecondFactor: user.twoFactorEnabled === true,
    earlierEnrollmentPending: false,
  });
}

export interface StepUpRequirement {
  /** What the session itself has to prove. */
  level: StepUpLevel;
  /** The provider does not hold this authenticator, so its code is checked here as well. */
  earlierCode: boolean;
}

export async function stepUpRequirementFor(
  db: DatabaseAdapter,
  userId: string,
  subject: string = userId,
): Promise<StepUpRequirement> {
  const status = await readSecondFactorStatus(db, userId, subject);
  return {
    level: status.anySecondFactor ? 'second_factor' : 'first_factor',
    earlierCode: status.earlierEnrollmentPending,
  };
}

const KEYED_BACKUP_CODE_PREFIX = 'h1.';

function earlierBackupCodeHashes(code: string): string[] {
  const normalized = code.replace(/[-\s]/g, '').toUpperCase();
  const pepper = process.env['TOTP_ENCRYPTION_KEY'];
  return [
    createHash('sha256').update(normalized).digest('hex'),
    ...(pepper
      ? [
          `${KEYED_BACKUP_CODE_PREFIX}${createHmac('sha256', pepper).update(normalized).digest('hex')}`,
        ]
      : []),
  ];
}

async function claimEarlierAuthenticatorCode(
  db: DatabaseAdapter,
  userId: string,
  secretEnvelope: string,
  code: string,
): Promise<boolean> {
  let step: number | null;
  try {
    step = await verifyTOTPStep(openTotpSecret(secretEnvelope), code);
  } catch (error) {
    logger.error(
      { userId, error: error instanceof Error ? error.message : String(error) },
      'An earlier authenticator secret could not be opened',
    );
    return false;
  }
  if (step === null) return false;
  const claimed = await db.query(
    `update user_two_factor
        set last_totp_step = $2, last_verified_at = now(), updated_at = now()
      where user_id = $1 and enabled = true and (last_totp_step is null or last_totp_step < $2)
      returning user_id`,
    [userId, step],
  );
  return claimed.length > 0;
}

/**
 * Checks a code from an authenticator that only this product holds. An authenticator step is
 * claimed and a backup code is spent, so one code never answers two requests.
 */
export async function confirmEarlierEnrollment(
  db: DatabaseAdapter,
  userId: string,
  code: string,
): Promise<boolean> {
  const [earlier] = await db.query<{ totp_secret_enc: string }>(
    'select totp_secret_enc from user_two_factor where user_id = $1 and enabled = true limit 1',
    [userId],
  );
  if (!earlier) return false;
  if (await claimEarlierAuthenticatorCode(db, userId, earlier.totp_secret_enc, code)) return true;

  const spent = await db.query(
    `update user_two_factor
        set backup_codes_hashed = array(
              select stored from unnest(backup_codes_hashed) stored where stored <> all($2::text[])
            ),
            last_verified_at = now(), updated_at = now()
      where user_id = $1 and enabled = true and backup_codes_hashed && $2::text[]
      returning user_id`,
    [userId, earlierBackupCodeHashes(code)],
  );
  return spent.length > 0;
}
