import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const log = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }));
type NeonDbModule = typeof import('@/lib/server/neon-db');
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query }),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: log,
}));

import { newestMigrationIn } from './newest-migration';
import { reportMissingMigrations } from './schema-version';

describe('the version of the schema at start', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads the newest migration of the build', () => {
    expect(Number(newestMigrationIn(path.resolve('db/neon')))).toBeGreaterThanOrEqual(488);
  });

  it('says loudly that migrations are missing', async () => {
    query.mockResolvedValue([{ applied: '486' }]);
    await expect(reportMissingMigrations('488')).resolves.toBe('behind');
    expect(log.error).toHaveBeenCalledWith(
      { event: 'migrations_missing', applied: 486, newest: 488 },
      expect.stringContaining('up to 488'),
    );
  });

  it('is silent when the database is level or ahead, as after a rollback', async () => {
    query.mockResolvedValue([{ applied: 489 }]);
    await expect(reportMissingMigrations('488')).resolves.toBe('current');
    expect(log.error).not.toHaveBeenCalled();
  });

  it('never throws at start', async () => {
    query.mockRejectedValue(new Error('no such table'));
    await expect(reportMissingMigrations('488')).resolves.toBe('unknown');
    await expect(reportMissingMigrations('')).resolves.toBe('unknown');
  });
});
