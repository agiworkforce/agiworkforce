import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * The gate the live voice tests share: a loopback database named by
 * AGI_LIVE_DATABASE_URL, as CI provides a freshly migrated one, and the flag
 * that opts this group in. Anything else skips them.
 */
export const voiceLiveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

export const voiceLiveDatabaseEnabled =
  process.env['AGI_TEST_LIVE_VOICE_CLOCK'] === '1' && isLoopbackDatabase(voiceLiveDatabaseUrl);

if (
  voiceLiveDatabaseEnabled &&
  !/^\/[a-z0-9_]+_test$/.test(new URL(voiceLiveDatabaseUrl).pathname)
) {
  throw new Error(
    'The live voice tests run only against a local database whose name ends in _test.',
  );
}

/**
 * Every table a live voice case writes under its own fresh account, children
 * before the rows they reference. The database is shared with other suites, so
 * a case removes exactly the accounts it opened and nothing else.
 *
 * managed_usage_plan_daily_accounts stays. The plan breaker (0441, 0459) sums
 * those rows into the day's legitimate spend and keeps what the accounts spent
 * in its plan-day counter, which no per-account delete reaches; removing them
 * leaves that spend against a smaller ceiling, and the next reservation on the
 * plan that day, any suite's, is refused as the daily limit.
 */
const ACCOUNT_TABLES = [
  'credit_settlement_jobs',
  'credit_idempotency_keys',
  'credit_transactions',
  'provider_cost_events',
  'usage_events',
  'background_jobs',
  'managed_usage_plan_breaker_holds',
  'managed_usage_requests',
  'live_voice_admissions',
  'voice_sessions',
  'retrieval_documents',
  'web_conversations',
  'token_credits',
] as const;

export async function removeVoiceTestAccounts(
  db: DatabaseAdapter,
  userIds: readonly string[],
): Promise<void> {
  if (userIds.length === 0) return;
  await db.transaction(async (tx) => {
    for (const table of ACCOUNT_TABLES) {
      await tx.execute(`delete from public.${table} where user_id = any($1::text[])`, [
        [...userIds],
      ]);
    }
    await tx.execute(`delete from public.profiles where id = any($1::text[])`, [[...userIds]]);
  });
}
