import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
const { loggerError } = vi.hoisted(() => ({ loggerError: vi.fn() }));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: loggerError, info: vi.fn(), warn: vi.fn() },
}));

const {
  EXPIRED_SHARE_ROW_RETENTION_DAYS,
  expiredShareHeldPredicate,
  revokeConversationShares,
  revokeShareLink,
  revokeSharesOfDeletedConversations,
  sweepExpiredSharedSessions,
} = await import('./shared-session-revocation');

/** What the database answers for a run's start: its own clock, to the microsecond. */
const DATABASE_START = '2026-12-01T00:00:00.000456Z';

function isStartRead(sql: string): boolean {
  return /^\s*select to_char\(clock_timestamp\(\)/i.test(sql);
}

function isRevoke(sql: string): boolean {
  return /set expires_at = now\(\)/i.test(sql);
}

function dbReturning(counts: { revoke?: number[]; redact: number[]; remove: number[] }) {
  const revoke = counts.revoke ?? [];
  const query = vi.fn(
    async (sql: string, _params?: unknown[]): Promise<Array<Record<string, unknown>>> => {
      if (isStartRead(sql)) return [{ started_at: DATABASE_START }];
      const queue = isRevoke(sql)
        ? revoke
        : /set messages = /i.test(sql)
          ? counts.redact
          : counts.remove;
      return [{ count: queue.shift() ?? 0 }];
    },
  );
  return Object.assign({ query } as unknown as Pick<DatabaseAdapter, 'query'>, { query });
}

const BUDGET = { maxBatches: 5, stepBudgetMs: 15_000 };

function statements(db: ReturnType<typeof dbReturning>): Array<[string, unknown[]]> {
  return db.query.mock.calls as unknown as Array<[string, unknown[]]>;
}

/** The emptying and the removal, the two steps that destroy a copy. */
function destroyingStatements(db: ReturnType<typeof dbReturning>): Array<[string, unknown[]]> {
  return statements(db).filter(([sql]) => /set messages = |delete from/i.test(sql));
}

/** Every batch of every step, without the one read of the database clock that opens a run. */
function batchStatements(db: ReturnType<typeof dbReturning>): Array<[string, unknown[]]> {
  return statements(db).filter(([sql]) => !isStartRead(sql));
}

// WEB-EXPIRED-SHARE-RETAINS-TRANSCRIPT-01
describe('sweepExpiredSharedSessions', () => {
  it('empties the transcript of links that expired recently and keeps their rows', async () => {
    const db = dbReturning({ redact: [3], remove: [0] });

    const result = await sweepExpiredSharedSessions(db, BUDGET);

    expect(result).toEqual({
      revokedForDeletedChats: 0,
      redacted: 3,
      removed: 0,
      remaining: false,
      failures: [],
    });
    const [redactSql, redactParams] = destroyingStatements(db)[0]!;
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

    expect(result).toEqual({
      revokedForDeletedChats: 0,
      redacted: 0,
      removed: 2,
      remaining: false,
      failures: [],
    });
    const [removeSql, removeParams] = destroyingStatements(db)[1]!;
    expect(removeSql).toMatch(/delete from public\.shared_sessions/i);
    expect(removeSql).toMatch(/expires_at <= now\(\) - make_interval\(days => \$1\)/);
    expect(removeSql).toMatch(/limit \$2/);
    expect(removeParams).toEqual([EXPIRED_SHARE_ROW_RETENTION_DAYS, 500]);
  });

  // WEB-SHARE-REVOKE-LEGAL-HOLD-01: a chat deleted while the cleanup was a DELETE
  // on a connection with no delete policy left its link serving.
  it('first expires the live links of chats in Recently deleted, and only those', async () => {
    const db = dbReturning({ revoke: [4], redact: [0], remove: [0] });

    const result = await sweepExpiredSharedSessions(db, BUDGET);

    expect(result).toEqual({
      revokedForDeletedChats: 4,
      redacted: 0,
      removed: 0,
      remaining: false,
      failures: [],
    });
    const [revokeSql, revokeParams] = batchStatements(db)[0]!;
    expect(revokeSql).toMatch(/update public\.shared_sessions session\s+set expires_at = now\(\)/);
    expect(revokeSql).toMatch(/candidate\.expires_at > now\(\)/);
    expect(revokeSql).toMatch(/chat\.id = candidate\.conversation_id/);
    expect(revokeSql).toMatch(/chat\.user_id = candidate\.owner_id/);
    // Only a chat deleted before the run began: a run is bounded by its own start.
    expect(revokeSql).toMatch(/chat\.deleted_at < \$2::timestamptz/);
    expect(revokeSql).toMatch(/limit \$1/);
    expect(revokeSql).toMatch(/for update of candidate skip locked/);
    expect(revokeSql).not.toMatch(/delete from|set messages|\$3/i);
    // Expiring a held link destroys nothing, so this step asks no hold.
    expect(revokeSql).not.toMatch(/legal_hold_preserves/);
    // Its own parameters: a statement that never names $3 cannot be sent three.
    expect(revokeParams).toEqual([500, DATABASE_START]);
  });

  // deleted_at is written by the database's now() to the microsecond. A start taken from this
  // process's clock, another machine's and a millisecond at best, lands before a chat deleted in
  // that millisecond, so its link stayed live for another day.
  it('bounds that step by the database clock, read once, and never by this process’s clock', async () => {
    const db = dbReturning({ revoke: [500, 3], redact: [0], remove: [0] });

    await sweepExpiredSharedSessions(db, {
      ...BUDGET,
      now: () => Date.parse('2031-05-05T05:05:05.005Z'),
    });

    const [startSql, startParams] = statements(db)[0]!;
    expect(isStartRead(startSql)).toBe(true);
    // Not now(): a caller's transaction freezes that at its own start.
    expect(startSql).toMatch(/clock_timestamp\(\) at time zone 'UTC'/);
    expect(startSql).toMatch(/SS\.US"Z"/);
    expect(startSql).not.toMatch(/\bnow\(\)|\bupdate\b|\bdelete\b|\binsert\b|\$1/i);
    expect(startParams ?? []).toEqual([]);
    expect(statements(db).filter(([sql]) => isStartRead(sql))).toHaveLength(1);
    expect(
      statements(db)
        .filter(([sql]) => isRevoke(sql))
        .map(([, params]) => params),
    ).toEqual([
      [500, DATABASE_START],
      [500, DATABASE_START],
    ]);
  });

  it.each<[string, () => Promise<Array<Record<string, unknown>>>]>([
    [
      'cannot be read',
      async () => {
        throw Object.assign(new Error('terminating connection'), { code: '57P01' });
      },
    ],
    ['answers no row', async () => []],
    ['answers no timestamp', async () => [{ started_at: null }]],
  ])(
    'sends no revoke, names the step and still empties and removes when the database clock %s',
    async (_name, answer) => {
      const db = dbReturning({ revoke: [9], redact: [3], remove: [2] });
      const query = db.query.getMockImplementation()!;
      db.query.mockImplementation(async (sql: string, params?: unknown[]) =>
        isStartRead(sql) ? answer() : query(sql, params),
      );
      loggerError.mockClear();

      const result = await sweepExpiredSharedSessions(db, BUDGET);

      expect(result).toEqual({
        revokedForDeletedChats: 0,
        redacted: 3,
        removed: 2,
        remaining: false,
        failures: ['revokedForDeletedChats'],
      });
      expect(statements(db).some(([sql]) => isRevoke(sql))).toBe(false);
      expect(destroyingStatements(db)).toHaveLength(2);
      expect(loggerError).toHaveBeenCalledWith(
        expect.objectContaining({ step: 'revokedForDeletedChats' }),
        expect.any(String),
      );
    },
  );

  it('never destroys a link that has not expired', async () => {
    const db = dbReturning({ redact: [0], remove: [0] });

    await sweepExpiredSharedSessions(db, BUDGET);

    expect(batchStatements(db)).toHaveLength(3);
    expect(statements(db)).toHaveLength(4);
    expect(destroyingStatements(db)).toHaveLength(2);
    for (const [sql] of destroyingStatements(db)) {
      expect(sql).toMatch(/expires_at <= now\(\)/);
      expect(sql).not.toMatch(/expires_at > now\(\)\s*$/m);
    }
  });

  it('leaves a link alone while a legal hold covers its owner in the chat’s workspace', async () => {
    const db = dbReturning({ redact: [0], remove: [0] });

    await sweepExpiredSharedSessions(db, BUDGET);

    for (const [sql] of destroyingStatements(db)) {
      expect(sql).toMatch(
        /and not public\.legal_hold_preserves\(coalesce\([\s\S]*web_conversations conversation[\s\S]*conversation\.id = candidate\.conversation_id[\s\S]*organization_shared_sessions grant_row[\s\S]*\)::uuid, candidate\.owner_id::text, null::text\)/,
      );
    }
  });

  it('keeps taking batches while they come back full, and caps each step on its own', async () => {
    const db = dbReturning({ revoke: [500, 500, 500], redact: [500, 500, 500], remove: [1] });

    const result = await sweepExpiredSharedSessions(db, { maxBatches: 2, stepBudgetMs: 15_000 });

    expect(result).toEqual({
      revokedForDeletedChats: 1000,
      redacted: 1000,
      removed: 1,
      remaining: true,
      failures: [],
    });
    expect(batchStatements(db)).toHaveLength(5);
  });

  it('stops a step when its budget has passed and says work remains', async () => {
    const db = dbReturning({ redact: [500, 500], remove: [] });
    let clock = 0;
    db.query.mockImplementation(async (sql: string) => {
      if (isStartRead(sql)) return [{ started_at: DATABASE_START }];
      clock += 20_000;
      return [{ count: 500 }];
    });

    const result = await sweepExpiredSharedSessions(db, {
      maxBatches: 5,
      stepBudgetMs: 15_000,
      now: () => clock,
    });

    expect(result.remaining).toBe(true);
    // One batch per step: each overruns its own budget, and none starves the next.
    expect(batchStatements(db)).toHaveLength(3);
  });

  it('still removes old rows when the redact backlog spends its whole budget', async () => {
    const db = dbReturning({ redact: [500, 500, 500], remove: [7] });
    let clock = 0;
    const query = db.query.getMockImplementation()!;
    db.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (/set messages = /i.test(sql)) clock += 20_000;
      return query(sql, params);
    });

    const result = await sweepExpiredSharedSessions(db, {
      maxBatches: 5,
      stepBudgetMs: 15_000,
      now: () => clock,
    });

    expect(result).toEqual({
      revokedForDeletedChats: 0,
      redacted: 500,
      removed: 7,
      remaining: true,
      failures: [],
    });
    expect(destroyingStatements(db).map(([sql]) => /delete from/i.test(sql))).toEqual([
      false,
      true,
    ]);
  });

  it('still empties and removes expired copies when the first step throws, and names it', async () => {
    const db = dbReturning({ redact: [3], remove: [2] });
    const query = db.query.getMockImplementation()!;
    db.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (isRevoke(sql)) {
        throw Object.assign(new Error('canceling statement due to statement timeout'), {
          code: '57014',
        });
      }
      return query(sql, params);
    });

    const result = await sweepExpiredSharedSessions(db, BUDGET);

    expect(result).toEqual({
      revokedForDeletedChats: 0,
      redacted: 3,
      removed: 2,
      remaining: false,
      failures: ['revokedForDeletedChats'],
    });
    expect(destroyingStatements(db)).toHaveLength(2);
    expect(loggerError).toHaveBeenCalledWith(
      expect.objectContaining({ step: 'revokedForDeletedChats', sqlState: '57014' }),
      expect.any(String),
    );
  });

  it('keeps the counts of batches that finished before a step failed', async () => {
    const db = dbReturning({ revoke: [500], redact: [500], remove: [4] });
    const query = db.query.getMockImplementation()!;
    let redactCalls = 0;
    db.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (/set messages = /i.test(sql) && ++redactCalls === 2) {
        throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
      }
      return query(sql, params);
    });

    const result = await sweepExpiredSharedSessions(db, BUDGET);

    expect(result).toEqual({
      revokedForDeletedChats: 500,
      redacted: 500,
      removed: 4,
      remaining: false,
      failures: ['redacted'],
    });
  });
});

// WEB-SHARE-REVOKE-LEGAL-HOLD-01
describe('expiredShareHeldPredicate', () => {
  it('still finds the workspace of a chat in Recently deleted, which a public link needs', () => {
    const predicate = expiredShareHeldPredicate('share');
    const chatLookup = predicate.slice(
      predicate.indexOf('from public.web_conversations'),
      predicate.indexOf('organization_shared_sessions'),
    );
    expect(chatLookup).toMatch(/conversation\.id = share\.conversation_id/);
    expect(chatLookup).not.toMatch(/deleted_at/);
  });
});

function recordingDb(rows: unknown[]) {
  const query = vi.fn(async (_sql: string, _params?: unknown[]) => rows);
  return { db: { query } as unknown as Pick<DatabaseAdapter, 'query'>, query };
}

function only(query: ReturnType<typeof recordingDb>['query']): [string, unknown[]] {
  expect(query).toHaveBeenCalledTimes(1);
  return query.mock.calls[0] as unknown as [string, unknown[]];
}

function part(sql: string, name: 'doomed' | 'cut'): string {
  const parts = sql.split(/\b(?=doomed as \(|cut as \()/);
  return parts.find((text) => text.startsWith(`${name} as (`)) ?? '';
}

/**
 * Every revocation is one statement. `doomed` deletes only what no hold covers,
 * through the predicate the sweep uses, so the two never disagree about which
 * copy a hold keeps. `cut` expires what is still live and was not deleted, with
 * no hold predicate of its own, so a held link stops opening too, and it skips
 * expired rows, so an expired held copy keeps its expiry and the sweep's clock.
 */
function expectHeldAwareDeleteAndCut(sql: string) {
  const doomed = part(sql, 'doomed');
  const cut = part(sql, 'cut');
  expect(doomed).toMatch(/delete from (public\.)?shared_sessions share/);
  expect(doomed).toContain(`and not ${expiredShareHeldPredicate('share')}`);
  expect(cut).toMatch(/update public\.shared_sessions share\s+set expires_at = now\(\)/);
  expect(cut).toMatch(/and share\.expires_at > now\(\)/);
  expect(cut).toMatch(/and share\.id not in \(select doomed\.id from doomed\)/);
  expect(cut).not.toMatch(/legal_hold_preserves/);
}

// WEB-SHARE-REVOKE-LEGAL-HOLD-01
describe('revokeShareLink', () => {
  it('deletes the owner’s link unless a hold keeps it, and otherwise expires it', async () => {
    const { db, query } = recordingDb([
      { id: 'share-1', deleted: true, kept: false, workspace_id: 'org-1' },
    ]);

    expect(await revokeShareLink(db, { userId: 'owner-1', token: 'tok' })).toEqual({
      id: 'share-1',
      outcome: 'deleted',
    });

    const [sql, params] = only(query);
    expectHeldAwareDeleteAndCut(sql);
    for (const name of ['doomed', 'cut'] as const) {
      expect(part(sql, name)).toMatch(/share\.token = \$1/);
      expect(part(sql, name)).toMatch(/share\.owner_id = \$2/);
    }
    // The answer comes from the owner's row as it was, so a held copy the delete
    // kept still answers revoked, and it says which part took the row.
    expect(sql).toMatch(/owned as \([\s\S]*share\.owner_id = \$2[\s\S]*\), doomed as/);
    expect(sql).toMatch(/owned\.id in \(select doomed\.id from doomed\) as deleted/);
    expect(sql).toMatch(/owned\.id in \(select cut\.id from cut\) as kept/);
    expect(sql).toMatch(/\s+from owned\s*$/);
    expect(params).toEqual(['tok', 'owner-1']);
  });

  it('names the workspace the hold was asked about when it kept the copy', async () => {
    const { db, query } = recordingDb([
      { id: 'share-1', deleted: false, kept: true, workspace_id: 'org-1' },
    ]);

    expect(await revokeShareLink(db, { userId: 'owner-1', token: 'tok' })).toEqual({
      id: 'share-1',
      outcome: 'kept',
      legalHoldOrganizationId: 'org-1',
    });
    const [sql] = only(query);
    const owned = sql.slice(0, sql.indexOf('doomed as ('));
    expect(owned).toContain(expiredShareHeldPredicate('share').match(/coalesce\([\s\S]*\)\)/)![0]);
  });

  it('says nothing changed when the link had already stopped opening and a hold keeps it', async () => {
    const { db } = recordingDb([
      { id: 'share-1', deleted: false, kept: false, workspace_id: null },
    ]);

    expect(await revokeShareLink(db, { userId: 'owner-1', token: 'tok' })).toEqual({
      id: 'share-1',
      outcome: 'unchanged',
    });
  });

  it('tells a caller who does not own the link nothing', async () => {
    const { db } = recordingDb([]);

    expect(await revokeShareLink(db, { userId: 'stranger', token: 'tok' })).toBeNull();
  });
});

// WEB-EXPIRED-SHARE-RETAINS-TRANSCRIPT-01, WEB-SHARE-REVOKE-LEGAL-HOLD-01
describe('revokeConversationShares', () => {
  it('deletes the chat’s links no hold keeps and expires the held live ones, all counted', async () => {
    const rows = [
      { id: 'share-live', was_live: true, kept: false, legal_hold_organization_id: null },
      { id: 'share-expired', was_live: false, kept: false, legal_hold_organization_id: null },
      { id: 'share-held-live', was_live: true, kept: true, legal_hold_organization_id: 'org-1' },
    ];
    const { db, query } = recordingDb(rows);

    expect(
      await revokeConversationShares(db, { userId: 'user-1', conversationId: 'conversation-1' }),
    ).toEqual(rows);

    const [sql, params] = only(query);
    expectHeldAwareDeleteAndCut(sql);
    for (const name of ['doomed', 'cut'] as const) {
      expect(part(sql, name)).toMatch(/share\.owner_id = \$1/);
      expect(part(sql, name)).toMatch(/share\.conversation_id = \$2/);
    }
    expect(part(sql, 'doomed')).toMatch(
      /returning share\.id, share\.expires_at > now\(\) as was_live/,
    );
    expect(part(sql, 'cut')).toMatch(/returning share\.id, true as was_live,/);
    expect(part(sql, 'cut')).toMatch(/::text as legal_hold_organization_id/);
    expect(sql).toMatch(
      /select id, was_live, false as kept, null::text as legal_hold_organization_id from doomed/,
    );
    expect(sql).toMatch(/select id, was_live, true as kept, legal_hold_organization_id from cut/);
    expect(params).toEqual(['user-1', 'conversation-1']);
  });
});

// WEB-SHARE-REVOKE-LEGAL-HOLD-01
describe('revokeSharesOfDeletedConversations', () => {
  it('expires the deleted chat’s live links with an UPDATE, the one write its connection may make', async () => {
    const { db, query } = recordingDb([{ token: 'tok-live' }, { token: 'tok-held-live' }]);

    expect(
      await revokeSharesOfDeletedConversations(db, {
        userId: 'user-1',
        organizationId: 'org-1',
        conversationId: 'conversation-1',
      }),
    ).toBe(2);

    const [sql, params] = only(query);
    // app_rls has an owner UPDATE policy on shared_sessions and no DELETE policy,
    // so a DELETE there removes nothing; a held copy is kept either way.
    expect(sql).not.toMatch(/delete from/i);
    expect(sql).toMatch(/update public\.shared_sessions share\s+set expires_at = now\(\)/);
    expect(sql).toMatch(/share\.owner_id = \$1/);
    expect(sql).toMatch(/share\.conversation_id = conversation\.id/);
    expect(sql).toMatch(/conversation\.user_id = \$1/);
    expect(sql).toMatch(/conversation\.organization_id is not distinct from \$2/);
    expect(sql).toMatch(/conversation\.deleted_at is not null/);
    // An expired link keeps its expiry, the sweep's retention clock.
    expect(sql).toMatch(/and share\.expires_at > now\(\)/);
    expect(params).toEqual(['user-1', 'org-1', 'conversation-1']);
  });

  it('asks nothing without a user', async () => {
    const { db, query } = recordingDb([]);

    expect(
      await revokeSharesOfDeletedConversations(db, { userId: ' ', organizationId: null }),
    ).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });
});
