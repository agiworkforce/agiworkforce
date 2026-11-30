import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => undefined }));

const { readPromptCacheReuse } = await import('../prompt-cache-reuse');

function fakeDb(personal: number[], shared: number[]) {
  const query = vi.fn(async (sql: string) =>
    (sql.includes('web_messages') ? personal : shared).map((bucket) => ({
      bucket: String(bucket),
    })),
  );
  return { db: { query } as unknown as DatabaseAdapter, query };
}

describe('reading how often a turn’s cached prefixes were needed afresh', () => {
  it('counts each run of activity as one session, for the user and for the model', async () => {
    const { db } = fakeDb([3, 4, 9, 20], [1, 2, 3, 4, 5]);
    await expect(
      readPromptCacheReuse(
        { userId: 'user-a', model: 'model-a', dialect: 'openai', privacyClass: 'standard' },
        db,
        1_000,
      ),
    ).resolves.toEqual({ personal: 3, shared: 1 });
  });

  it('reuses a reading for a few minutes instead of querying every turn', async () => {
    const { db, query } = fakeDb([1], [1]);
    const input = {
      userId: 'user-b',
      model: 'model-b',
      dialect: 'anthropic' as const,
      privacyClass: 'standard' as const,
    };
    await readPromptCacheReuse(input, db, 1_000);
    await readPromptCacheReuse(input, db, 2_000);
    expect(query).toHaveBeenCalledTimes(2);
    await readPromptCacheReuse(input, db, 1_000 + 6 * 60 * 1000);
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('reads nothing for a temporary or zero-retention turn', async () => {
    const { db, query } = fakeDb([1], [1]);
    for (const privacyClass of ['temporary', 'zero_retention'] as const) {
      await expect(
        readPromptCacheReuse(
          { userId: 'user-c', model: 'model-c', dialect: 'openai', privacyClass },
          db,
        ),
      ).resolves.toBeUndefined();
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('never fails the turn when the reading fails', async () => {
    const db = {
      query: vi.fn(async () => {
        throw new Error('database unavailable');
      }),
    } as unknown as DatabaseAdapter;
    await expect(
      readPromptCacheReuse(
        { userId: 'user-d', model: 'model-d', dialect: 'openai', privacyClass: 'standard' },
        db,
        1_000,
      ),
    ).resolves.toBeUndefined();
  });
});
