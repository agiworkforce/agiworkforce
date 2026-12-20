// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { decodeKeysetCursor, encodeKeysetCursor } from '@/lib/identity/pagination';

/**
 * Paging the two support lists against PostgreSQL when the rows around a page
 * boundary share one timestamp. One assistant turn writes all its review items
 * in one transaction, so they share a created_at to the microsecond; a cursor
 * that loses precision leaves the rest of that group off the next page.
 */
const connectionString = process.env['AGI_SUPPORT_CONVERSATION_TEST_DATABASE_URL'];
if (connectionString) {
  const address = new URL(connectionString);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(address.hostname) ||
    !/_test$/.test(address.pathname)
  ) {
    throw new Error('The list paging fixture runs only against a local database ending in _test.');
  }
}

let db: DatabaseAdapter;

vi.mock('server-only', () => ({}));

const owners: string[] = [];
// Older than anything another fixture writes, so these rows sit at the end of the
// shared review list and never crowd another test's rows off its first page.
const REVIEW_STAMP = '2001-01-01T00:00:00.123456Z';
const ACTIVITY_STAMP = '2001-01-01T00:00:00.654321Z';
const REVIEW_GROUP = 52;

beforeAll(() => {
  if (!connectionString) return;
  db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 4 });
});

afterAll(async () => {
  if (!db) return;
  await db.execute(
    `delete from public.support_handoff_sessions where owner_session_key = any($1::text[])`,
    [owners],
  );
  await db.dispose();
});

async function modules() {
  return {
    store: await import('../store'),
    review: await import('../review'),
    listCursor: await import('../list-cursor'),
  };
}

async function startConversation(owner: string): Promise<string> {
  const { store } = await modules();
  const { conversationId } = await store.createConversation(db, {
    ownerSessionKey: owner,
    ownerUserId: null,
    clientConversationId: `conv-${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    surface: 'app',
    productSurface: 'web',
    pagePath: '/help',
  });
  return conversationId;
}

// llm-guardrail-allow: needs AGI_SUPPORT_CONVERSATION_TEST_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)(
  'support list paging (live PostgreSQL)',
  { timeout: 60_000 },
  () => {
    it('shows every review item when a page ends inside a group sharing one timestamp', async () => {
      const { review } = await modules();
      const owner = `anon-${randomUUID()}`;
      owners.push(owner);
      const conversationId = await startConversation(owner);
      await db.execute(
        `insert into public.support_review_items (session_id, kind, reason, created_at)
         select $1::uuid, 'tool_failure', 'paging_probe_' || n, $2::timestamptz
           from generate_series(1, $3::int) as n`,
        [conversationId, REVIEW_STAMP, REVIEW_GROUP],
      );

      const shown: string[] = [];
      const cursorsInsideGroup: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page = await review.listReviewItems(db, {
          status: 'open',
          ...(cursor ? { cursor } : {}),
        });
        const mine = page.items.filter((item) => item.conversationId === conversationId);
        shown.push(...mine.map((item) => item.id));
        if (page.nextCursor && page.items.at(-1)?.conversationId === conversationId) {
          cursorsInsideGroup.push(page.nextCursor);
        }
        cursor = page.nextCursor;
        pages += 1;
      } while (cursor && pages < 500);

      expect(cursor).toBeNull();
      // 52 rows in a row always straddle a page of 50, so the case under test ran.
      expect(cursorsInsideGroup.length).toBeGreaterThanOrEqual(1);
      expect(shown).toHaveLength(REVIEW_GROUP);
      expect(new Set(shown).size).toBe(REVIEW_GROUP);
      for (const issued of cursorsInsideGroup) {
        expect(decodeKeysetCursor(issued)?.sortValue).toBe(REVIEW_STAMP);
      }
    });

    it("shows every conversation when a customer's conversations share one activity time", async () => {
      const { store, listCursor } = await modules();
      const owner = `anon-${randomUUID()}`;
      owners.push(owner);
      const ids = [
        await startConversation(owner),
        await startConversation(owner),
        await startConversation(owner),
      ];
      await db.execute(
        `update public.support_handoff_sessions set last_activity_at = $2::timestamptz
          where id = any($1::uuid[])`,
        [ids, ACTIVITY_STAMP],
      );

      const limit = 2;
      const first = await store.listOwnedConversations(db, owner, { limit, cursor: null });
      expect(first).toHaveLength(limit + 1);
      const last = first[limit - 1]!;

      // The cursor exactly as the list route issues and reads it.
      const cursor = listCursor.decodeListCursor(
        encodeKeysetCursor({ sortValue: last.activity_sort_key, id: last.id }),
      );
      const second = await store.listOwnedConversations(db, owner, { limit, cursor });

      const shown = [...first.slice(0, limit), ...second].map((row) => row.id);
      expect(shown).toHaveLength(ids.length);
      expect(new Set(shown)).toEqual(new Set(ids));
      expect(last.activity_sort_key).toBe(ACTIVITY_STAMP);
    });
  },
);
