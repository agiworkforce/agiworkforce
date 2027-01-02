import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
type OriginalModule1 = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  getNeonDb: () => undefined,
}));

const { readPromptCacheReuse } = await import('../prompt-cache-reuse');

function fakeDb(personal: number[], shared: number[]) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) =>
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
        {
          userId: 'user-a',
          organizationId: null,
          model: 'model-a',
          dialect: 'openai',
          privacyClass: 'standard',
        },
        db,
        1_000,
      ),
    ).resolves.toEqual({ personal: 3, shared: 1 });
  });

  it('reuses a reading for a few minutes instead of querying every turn', async () => {
    const { db, query } = fakeDb([1], [1]);
    const input = {
      userId: 'user-b',
      organizationId: null,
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
          {
            userId: 'user-c',
            organizationId: null,
            model: 'model-c',
            dialect: 'openai',
            privacyClass,
          },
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
        {
          userId: 'user-d',
          organizationId: null,
          model: 'model-d',
          dialect: 'openai',
          privacyClass: 'standard',
        },
        db,
        1_000,
      ),
    ).resolves.toBeUndefined();
  });

  it('counts only the replies this model gave in this workspace', async () => {
    const { db, query } = fakeDb([1], [1]);
    await readPromptCacheReuse(
      {
        userId: 'user-e',
        organizationId: '6f1c2d3e-4a5b-4c6d-8e7f-001122334455',
        model: 'model-e',
        dialect: 'openai',
        privacyClass: 'standard',
      },
      db,
      1_000,
    );
    const personal = query.mock.calls.find(([sql]) => String(sql).includes('web_messages'))!;
    expect(personal[0]).toContain('c.organization_id is not distinct from $4::uuid');
    expect(personal[0]).toContain('m.deleted_at is null');
    expect(personal[0]).toContain("m.role = 'assistant'");
    expect(personal[0]).toContain('m.model = $5');
    // The visit being served has no stored reply yet and counts as one.
    expect(personal[0]).toContain('extract(epoch from now()) / $2::numeric');
    expect(personal[1]).toEqual([
      'user-e',
      expect.any(Number),
      expect.any(Number),
      '6f1c2d3e-4a5b-4c6d-8e7f-001122334455',
      'model-e',
    ]);
  });

  it('keeps one reading per model, since a cache belongs to one', async () => {
    const { db, query } = fakeDb([1, 4], [1]);
    const input = {
      userId: 'user-f',
      organizationId: null,
      dialect: 'anthropic' as const,
      privacyClass: 'standard' as const,
    };
    await readPromptCacheReuse({ ...input, model: 'model-f' }, db, 1_000);
    await readPromptCacheReuse({ ...input, model: 'model-g' }, db, 1_000);
    const read = query.mock.calls.filter(([sql]) => String(sql).includes('web_messages'));
    expect(read.map(([, params]) => (params as unknown[]).at(-1))).toEqual(['model-f', 'model-g']);
  });
});
