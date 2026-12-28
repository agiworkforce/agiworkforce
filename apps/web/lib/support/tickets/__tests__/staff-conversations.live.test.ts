// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SupportConversationListState } from '@agiworkforce/cloud-contracts/support';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

/**
 * The list of all support conversations against PostgreSQL: ones the assistant handled
 * and that ended are found, page after page, with no row skipped or repeated. Same
 * database rules as case-service.live.test.ts.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));

const CUSTOMER = `conversations_live_${Date.now().toString(36)}`;

async function listMine(state: SupportConversationListState): Promise<string[]> {
  const { listStaffConversations } = await import('../desk-store');
  const mine: string[] = [];
  let cursor: { sortValue: string; id: string } | null = null;
  for (;;) {
    const rows = await listStaffConversations(db, {
      state,
      handler: undefined,
      canSeeEmail: false,
      limit: 25,
      cursor,
    });
    for (const row of rows) {
      if (row.customer.userId !== CUSTOMER) continue;
      expect(row.status).toBe(state === 'finished' ? 'closed' : row.status);
      mine.push(row.conversationId);
    }
    const last = rows.at(-1);
    if (rows.length < 25 || !last) return mine;
    cursor = { sortValue: last.sortKey, id: last.conversationId };
  }
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0489.
describe.skipIf(!connectionString)('all support conversations against PostgreSQL', () => {
  beforeAll(async () => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
    });
    const { createConversation } = await import('@/lib/support/conversation');
    await db.execute('insert into public.profiles (id, email) values ($1, $2)', [
      CUSTOMER,
      `${CUSTOMER}@example.test`,
    ]);
    for (let n = 0; n < 30; n += 1) {
      await createConversation(db, {
        ownerSessionKey: CUSTOMER,
        ownerUserId: CUSTOMER,
        clientConversationId: `list${CUSTOMER.slice(-8)}${String(n).padStart(4, '0')}`,
        surface: 'app',
        productSurface: 'web',
        pagePath: null,
      });
    }
    // All of them share one activity time, so only the id keeps the pages apart.
    await db.execute(
      `update public.support_handoff_sessions set last_activity_at = now() where owner_user_id = $1`,
      [CUSTOMER],
    );
    await db.execute(
      `update public.support_handoff_sessions set status = 'closed'
        where id in (select id from public.support_handoff_sessions
                      where owner_user_id = $1 order by id limit 28)`,
      [CUSTOMER],
    );
  });

  afterAll(async () => {
    await db.execute('delete from public.support_tickets where user_id = $1', [CUSTOMER]);
    await db.execute('delete from public.support_handoff_sessions where owner_user_id = $1', [
      CUSTOMER,
    ]);
    await db.execute('delete from public.profiles where id = $1', [CUSTOMER]);
  });

  it.each([
    ['active', 2],
    ['finished', 28],
    ['all', 30],
  ] as const)('pages through every %s conversation', async (state, expected) => {
    const ids = await listMine(state);
    expect(ids).toHaveLength(expected);
    expect(new Set(ids).size).toBe(expected);
  });

  it('lists a conversation whose case is finished as finished, though the customer can still write', async () => {
    const [row] = await db.query<{ id: string }>(
      `select id from public.support_handoff_sessions
        where owner_user_id = $1 and status <> 'closed' order by id limit 1`,
      [CUSTOMER],
    );
    const id = row!.id;
    const { openOrReopenCase } = await import('../case-service');
    const { ticketId } = await db.transaction((tx) =>
      openOrReopenCase(tx, {
        conversationId: id,
        escalationReason: 'user_requested',
        actor: { kind: 'customer', userId: CUSTOMER },
      }),
    );
    const setStatus = (status: string) =>
      db.execute('update public.support_tickets set status = $2 where id = $1', [ticketId, status]);
    expect(await listMine('active')).toContain(id);
    for (const status of ['resolved', 'closed']) {
      await setStatus(status);
      expect(await listMine('active')).not.toContain(id);
      expect(await listMine('finished')).toContain(id);
    }
    await setStatus('in_progress');
    expect(await listMine('active')).toContain(id);
  });
});
