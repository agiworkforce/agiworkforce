import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

const {
  EXPIRED_SHARE_ROW_RETENTION_DAYS,
  expiredShareHeldPredicate,
  revokeConversationShares,
  sweepExpiredSharedSessions,
} = await import('./shared-session-revocation');

function dbReturning(counts: { redact: number[]; remove: number[] }) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    const queue = /update public\.shared_sessions/i.test(sql) ? counts.redact : counts.remove;
    return [{ count: queue.shift() ?? 0 }];
  });
  return Object.assign({ query } as unknown as Pick<DatabaseAdapter, 'query'>, { query });
}

const BUDGET = { maxBatches: 5, stepBudgetMs: 15_000 };

function statements(db: ReturnType<typeof dbReturning>): Array<[string, unknown[]]> {
  return db.query.mock.calls as unknown as Array<[string, unknown[]]>;
}

// WEB-EXPIRED-SHARE-RETAINS-TRANSCRIPT-01
describe('sweepExpiredSharedSessions', () => {
  it('empties the transcript of links that expired recently and keeps their rows', async () => {
    const db = dbReturning({ redact: [3], remove: [0] });

    const result = await sweepExpiredSharedSessions(db, BUDGET);

    expect(result).toEqual({ redacted: 3, removed: 0, remaining: false });
    const [redactSql, redactParams] = statements(db)[0]!;
    expect(redactSql).toMatch(/set messages = '\[\]'::jsonb/);
    expect(redactSql).toMatch(/expires_at <= now\(\)/);
    expect(redactSql).toMatch(/messages <> '\[\]'::jsonb/);
    expect(redactSql).toMatch(/limit \$2/);
    expect(redactSql).not.toMatch(/delete from/i);
    expect(redactParams).toEqual([EXPIRED_SHARE_ROW_RETENTION_DAYS, 500]);
  });

  it('removes the rows of links that expired before the retention window', async () => {
    const db = dbReturning({ redact: [0], remove: [2] });

    const result = await sweepExpiredSharedSessions(db, BUDGET);

    expect(result).toEqual({ redacted: 0, removed: 2, remaining: false });
    const [removeSql] = statements(db)[1]!;
    expect(removeSql).toMatch(/delete from public\.shared_sessions/i);
    expect(removeSql).toMatch(/expires_at <= now\(\) - make_interval\(days => \$1\)/);
    expect(removeSql).toMatch(/limit \$2/);
  });

  it('never touches a link that has not expired', async () => {
    const db = dbReturning({ redact: [0], remove: [0] });

    await sweepExpiredSharedSessions(db, BUDGET);

    expect(statements(db)).toHaveLength(2);
    for (const [sql] of statements(db)) {
      expect(sql).toMatch(/expires_at <= now\(\)/);
      expect(sql).not.toMatch(/expires_at > now\(\)\s*$/m);
    }
  });

  it('leaves a link alone while a legal hold covers its owner in the chat’s workspace', async () => {
    const db = dbReturning({ redact: [0], remove: [0] });

    await sweepExpiredSharedSessions(db, BUDGET);

    for (const [sql] of statements(db)) {
      expect(sql).toMatch(
        /and not public\.legal_hold_preserves\(coalesce\([\s\S]*web_conversations conversation[\s\S]*conversation\.id = candidate\.conversation_id[\s\S]*organization_shared_sessions grant_row[\s\S]*\)::uuid, candidate\.owner_id::text, null::text\)/,
      );
    }
  });

  it('keeps taking batches while they come back full, and caps each step on its own', async () => {
    const db = dbReturning({ redact: [500, 500, 500], remove: [1] });

    const result = await sweepExpiredSharedSessions(db, { maxBatches: 2, stepBudgetMs: 15_000 });

    expect(result).toEqual({ redacted: 1000, removed: 1, remaining: true });
    expect(db.query).toHaveBeenCalledTimes(3);
  });

  it('stops a step when its budget has passed and says work remains', async () => {
    const db = dbReturning({ redact: [500, 500], remove: [] });
    let clock = 0;
    db.query.mockImplementation(async () => {
      clock += 20_000;
      return [{ count: 500 }];
    });

    const result = await sweepExpiredSharedSessions(db, {
      maxBatches: 5,
      stepBudgetMs: 15_000,
      now: () => clock,
    });

    expect(result.remaining).toBe(true);
    expect(db.query).toHaveBeenCalledTimes(2);
  });

  it('still removes old rows when the redact backlog spends its whole budget', async () => {
    const db = dbReturning({ redact: [500, 500, 500], remove: [7] });
    let clock = 0;
    const query = db.query.getMockImplementation()!;
    db.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (/update public\.shared_sessions/i.test(sql)) clock += 20_000;
      return query(sql, params);
    });

    const result = await sweepExpiredSharedSessions(db, {
      maxBatches: 5,
      stepBudgetMs: 15_000,
      now: () => clock,
    });

    expect(result).toEqual({ redacted: 500, removed: 7, remaining: true });
    expect(statements(db).map(([sql]) => /delete from/i.test(sql))).toEqual([false, true]);
  });
});

// WEB-EXPIRED-SHARE-RETAINS-TRANSCRIPT-01
describe('revokeConversationShares', () => {
  it('deletes the caller’s links of one chat, sparing only a held expired copy', async () => {
    const rows = [
      { id: 'share-live', was_live: true },
      { id: 'share-expired', was_live: false },
    ];
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => rows);
    const db = { query } as unknown as Pick<DatabaseAdapter, 'query'>;

    const result = await revokeConversationShares(db, {
      userId: 'user-1',
      conversationId: 'conversation-1',
    });

    expect(result).toEqual(rows);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    const where = sql.split('returning')[0]!;
    expect(where).toMatch(/delete from shared_sessions share/);
    expect(where).toMatch(/share\.owner_id = \$1/);
    expect(where).toMatch(/share\.conversation_id = \$2/);
    expect(where).toContain(
      `and (share.expires_at > now() or not ${expiredShareHeldPredicate('share')})`,
    );
    expect(sql).toMatch(/returning share\.id, share\.expires_at > now\(\) as was_live/);
    expect(params).toEqual(['user-1', 'conversation-1']);
  });
});
