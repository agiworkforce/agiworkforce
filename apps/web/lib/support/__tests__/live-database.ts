const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Where the support live tests run: the migrated PostgreSQL the web test job
 * already provides in AGI_LIVE_DATABASE_URL, when AGI_TEST_LIVE_SUPPORT=1.
 * These fixtures commit rows and delete them afterwards, so the database must
 * be a local disposable one whose name ends in _test. Undefined means skip; the
 * flag without a usable database is an error, never a silent skip.
 */
export function supportLiveDatabaseUrl(): string | undefined {
  if (process.env['AGI_TEST_LIVE_SUPPORT'] !== '1') return undefined;
  const url = process.env['AGI_LIVE_DATABASE_URL'];
  if (!url) throw new Error('AGI_TEST_LIVE_SUPPORT=1 needs AGI_LIVE_DATABASE_URL.');
  const address = new URL(url);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error('The support fixtures run only against a local database ending in _test.');
  }
  return url;
}
