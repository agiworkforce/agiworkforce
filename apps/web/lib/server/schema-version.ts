/**
 * Says once per server start that this version is ahead of its database. A deploy
 * by hand runs no check of its own, and a missing migration shows up otherwise as
 * a billing error on somebody's turn. It never stops the start: the pages that do
 * not need the migration work.
 */
export async function reportMissingMigrations(
  builtWith: string | undefined = process.env['AGI_NEWEST_MIGRATION'],
): Promise<'current' | 'behind' | 'unknown'> {
  const newest = Number(builtWith);
  if (!Number.isInteger(newest) || newest <= 0) return 'unknown';
  const [{ getNeonDb }, { logger }, { recordConfigurationState }] = await Promise.all([
    import('@/lib/server/neon-db'),
    import('@/lib/logger'),
    import('@/lib/observability/metrics'),
  ]);
  try {
    const [row] = await getNeonDb().query<{ applied: number | string | null }>(
      'select max(sequence) as applied from public.schema_migrations',
      [],
    );
    const applied = Number(row?.applied ?? 0);
    const behind = applied < newest;
    recordConfigurationState({ component: 'database-schema', state: behind ? 'invalid' : 'ok' });
    if (!behind) return 'current';
    logger.error(
      { event: 'migrations_missing', applied, newest },
      `This version needs migrations up to ${newest}, but its database has them up to ${applied} only. Paid turns and billing can fail. Apply them now, or roll this version back (docs/runbooks/release-rollback.md).`,
    );
    return 'behind';
  } catch (error) {
    logger.warn({ error }, 'The migration ledger could not be read at start');
    return 'unknown';
  }
}
