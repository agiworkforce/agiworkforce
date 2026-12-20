import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

const { findPublicTarget } = await import('./public-target');

function recordingDb() {
  const query = vi.fn(async (_sql: string, _params?: unknown[]) => [] as unknown[]);
  return { db: { query } as unknown as DatabaseAdapter, query };
}

// WEB-SHARE-REVOKE-LEGAL-HOLD-01: a revoked link a legal hold keeps is an expired
// row, and a notice about it must answer as one about a link that is gone.
describe('findPublicTarget', () => {
  it('finds a share link only while it is live', async () => {
    const { db, query } = recordingDb();

    expect(await findPublicTarget(db, 'a'.repeat(24))).toBeNull();

    const [shareSql, shareParams] = query.mock.calls[0]!;
    expect(shareSql).toMatch(/from public\.shared_sessions/);
    expect(shareSql).toMatch(/where token = \$1\s+and expires_at > now\(\)/);
    expect(shareParams).toEqual(['a'.repeat(24)]);
  });
});
