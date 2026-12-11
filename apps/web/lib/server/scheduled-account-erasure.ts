import 'server-only';

import { isIdentityRequestRejected, subjectIsStoredUserId } from '@agiworkforce/identity';

import { logger } from '@/lib/logger';

import {
  type AccountErasureReport,
  advanceErasureTombstone,
  closeErasureTombstone,
  eraseProfileRow,
  eraseUserAccountData,
  openErasureTombstone,
  readStripeBillingOwner,
} from './account-erasure';
import { getIdentityProvider } from './identity';
import { getNeonDb } from './neon-db';
import { cancelLiveStripeSubscriptionsNow } from './payments/stripe-provider';
import { invalidateAccountStatusCache } from './request-context-cache';

export type ScheduledErasureStage = 'billing' | 'tombstone' | 'erasure' | 'identity';

export type ScheduledErasureResult =
  | { status: 'purged'; resurrected: boolean }
  | { status: 'not_due' }
  | { status: 'failed'; stage: ScheduledErasureStage; detail: string };

export class ScheduledErasureError extends Error {
  constructor(
    readonly stage: ScheduledErasureStage,
    message: string,
  ) {
    super(message);
    this.name = 'ScheduledErasureError';
  }
}

function incompleteStores(report: AccountErasureReport): string {
  const failures = Object.entries(report.tables)
    .filter(([table, outcome]) => table !== 'profiles' && !outcome.deleted)
    .map(([table, outcome]) => `${table}${outcome.error ? ` (${outcome.error})` : ''}`);
  failures.push(
    ...Object.entries(report.anonymized ?? {})
      .filter(([, outcome]) => !outcome.updated)
      .map(([table, outcome]) => `${table}${outcome.error ? ` (${outcome.error})` : ''}`),
  );
  for (const [store, count] of [
    ['media objects', report.mediaObjectsFailed],
    ['backup objects', report.backupObjectsFailed],
    ['knowledge objects', report.knowledgeObjectsFailed],
    ['export archive objects', report.exportObjectsFailed],
    ['avatar objects', report.avatarObjectsFailed],
    ['screenshot objects', report.feedbackObjectsFailed],
    ['sandbox cache keys', report.cacheKeysFailed],
  ] as const) {
    if ((count ?? 0) > 0) failures.push(`${store} (${count} failed)`);
  }
  return failures.join(', ').slice(0, 500);
}

async function readProviderSubjects(userId: string, provider: string): Promise<string[]> {
  const rows = await getNeonDb().query<{ subject: string }>(
    `select subject from public.identities where user_id = $1 and provider = $2`,
    [userId, provider],
  );
  const mapped = rows.map((row) => row.subject);
  if (mapped.length > 0) return mapped;
  return subjectIsStoredUserId(provider) ? [userId] : [];
}

async function deleteProviderSubject(
  subject: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await getIdentityProvider().deleteUser(subject);
    return { ok: true };
  } catch (deleteError) {
    const message = deleteError instanceof Error ? deleteError.message : String(deleteError);
    // Absence is the adapter's typed finding, not an HTTP status or message text: a 503 that
    // mentions a 404 request id, or a missing configuration, must keep the profile for a retry.
    if (isIdentityRequestRejected(deleteError) && deleteError.absent) return { ok: true };
    return { ok: false, error: message };
  }
}

async function deleteProviderIdentity(
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let subjects: string[];
  try {
    subjects = await readProviderSubjects(userId, getIdentityProvider().name);
  } catch (lookupError) {
    const message = lookupError instanceof Error ? lookupError.message : String(lookupError);
    return { ok: false, error: message };
  }
  for (const subject of subjects) {
    const deleted = await deleteProviderSubject(subject);
    if (!deleted.ok) return deleted;
  }
  return { ok: true };
}

async function isStillDue(userId: string): Promise<boolean> {
  const [row] = await getNeonDb().query<{ due: boolean }>(
    `select (deletion_scheduled_for is not null and deletion_scheduled_for <= now()) as due
       from public.profiles
      where id = $1
      limit 1`,
    [userId],
  );
  return row?.due === true;
}

async function profileExists(userId: string): Promise<boolean> {
  const [row] = await getNeonDb().query<{ id: string }>(
    `select id from public.profiles where id = $1 limit 1`,
    [userId],
  );
  return Boolean(row);
}

/**
 * Billing ends before any row goes: the rows are the only record of which
 * Stripe customer to stop, so a refusal here leaves them for the next run.
 */
async function endStripeBilling(userId: string): Promise<void> {
  try {
    const owner = await readStripeBillingOwner(userId);
    if (!owner.subscriptionReference && !owner.customerReference) return;
    const canceled = await cancelLiveStripeSubscriptionsNow(owner);
    if (canceled.length > 0) {
      logger.warn(
        { userId, canceledSubscriptions: canceled },
        'Canceled Stripe billing that was still live when the account deletion came due',
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(
      { userId, error: message },
      'Account erasure halted: Stripe billing could not be canceled, so the billing linkage is kept for a retry',
    );
    throw new ScheduledErasureError('billing', `Stripe billing could not be canceled: ${message}`);
  }
}

/**
 * The tombstone is opened before anything is deleted and settled after, so an
 * erasure interrupted halfway is visible as an open tombstone and swept again.
 */
async function erase(userId: string): Promise<void> {
  await endStripeBilling(userId);
  const tombstone = await openErasureTombstone(userId);
  // The gate caches the effective status for five minutes; an erased account must stop at once.
  await invalidateAccountStatusCache(userId);
  if (!tombstone.recorded) {
    throw new ScheduledErasureError(
      'tombstone',
      tombstone.error ?? 'The erasure tombstone could not be written',
    );
  }

  const report = await eraseUserAccountData(userId, { retainProfile: true });
  if (!report.complete) {
    throw new ScheduledErasureError(
      'erasure',
      `Account data was only partly erased: ${incompleteStores(report) || 'see the erasure report'}`,
    );
  }

  const settled = await closeErasureTombstone(userId);
  if (!settled.recorded) {
    logger.warn(
      { userId, error: settled.error },
      'Erasure tombstone left open; the sweep will settle it',
    );
  }

  const identity = await deleteProviderIdentity(userId);
  if (!identity.ok) throw new ScheduledErasureError('identity', identity.error);

  await eraseProfileRow(userId);
}

export async function eraseScheduledAccount(userId: string): Promise<ScheduledErasureResult> {
  if (!(await isStillDue(userId))) return { status: 'not_due' };
  try {
    await erase(userId);
  } catch (error) {
    if (error instanceof ScheduledErasureError) {
      return { status: 'failed', stage: error.stage, detail: error.message };
    }
    throw error;
  }
  logger.info({ userId }, 'Scheduled account deletion completed');
  return { status: 'purged', resurrected: false };
}

/**
 * A tombstoned subject whose rows came back (a restore, a replayed import) is
 * erased again. A profile row that is present means the account itself was
 * resurrected, which also has to lose its identity-provider user.
 */
export async function reEraseTombstonedAccount(userId: string): Promise<ScheduledErasureResult> {
  const resurrected = await profileExists(userId);
  try {
    if (resurrected) {
      await erase(userId);
    } else {
      const tombstone = await advanceErasureTombstone(userId);
      await invalidateAccountStatusCache(userId);
      if (!tombstone.recorded) {
        throw new ScheduledErasureError(
          'tombstone',
          tombstone.error ?? 'The erasure tombstone could not be advanced',
        );
      }
      const report = await eraseUserAccountData(userId, {
        retainProfile: true,
        scope: 'tombstone',
      });
      if (!report.complete) {
        throw new ScheduledErasureError(
          'erasure',
          `Tombstoned account could not be fully re-erased: ${incompleteStores(report) || 'see the erasure report'}`,
        );
      }
      await closeErasureTombstone(userId);
    }
  } catch (error) {
    if (error instanceof ScheduledErasureError) {
      return { status: 'failed', stage: error.stage, detail: error.message };
    }
    throw error;
  }
  if (resurrected) {
    logger.warn({ userId }, 'Resurrected account re-erased from the suppression list');
  }
  return { status: 'purged', resurrected };
}
