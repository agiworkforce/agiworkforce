// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { EMPTY_SUPPORT_ASSISTANT_PAYLOAD } from '@agiworkforce/cloud-contracts/support';

vi.mock('server-only', () => ({}));

import {
  appendAssistantMessage,
  appendConversationEvent,
  appendCustomerMessage,
  claimAnonymousConversation,
  listClaimableConversations,
  claimAssistantTurn,
  createConversation,
  expireStaleAssistantTurn,
  failAssistantTurn,
  getOwnedConversation,
  listMessageRows,
  releaseAssistantTurn,
  setConversationHandler,
} from '../store';
import { SupportConversationError } from '../errors';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

/**
 * The conversation store against PostgreSQL with the 0477 to 0479 schema.
 * Concurrency is real: writers run in separate transactions on a pool, and
 * rows are committed, so every case uses its own owner keys and cleans up.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;
const owners: string[] = [];

function owner(): string {
  const key = `anon-${randomUUID()}`;
  owners.push(key);
  return key;
}

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 8 });
  }
});

afterAll(async () => {
  if (!db) return;
  await db.execute(
    `delete from public.support_tickets
      where handoff_session_id in (
        select id from public.support_handoff_sessions where owner_session_key = any($1::text[]))`,
    [owners],
  );
  await db.execute(
    `delete from public.support_handoff_sessions where owner_session_key = any($1::text[])`,
    [owners],
  );
  await db.dispose();
});

async function start(ownerKey: string): Promise<string> {
  const created = await createConversation(db, {
    ownerSessionKey: ownerKey,
    ownerUserId: null,
    clientConversationId: `conv-${randomUUID().slice(0, 8)}`,
    surface: 'app',
    productSurface: 'web',
    pagePath: '/help',
  });
  return created.conversationId;
}

function send(conversationId: string, ownerKey: string, clientMessageId: string, body: string) {
  return db.transaction((tx) =>
    appendCustomerMessage(tx, { conversationId, ownerSessionKey: ownerKey, clientMessageId, body }),
  );
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)('support conversation store (live PostgreSQL)', () => {
  it('gives concurrent writers distinct, gap-free seqs from the conversation row', async () => {
    const key = owner();
    const id = await start(key);
    const sends = Array.from({ length: 12 }, (_, index) =>
      send(id, key, `concurrent-${String(index).padStart(2, '0')}`, `message ${index}`),
    );
    const events = Array.from({ length: 4 }, (_, index) =>
      db.transaction((tx) =>
        appendConversationEvent(tx, {
          conversationId: id,
          eventType: 'test_event',
          body: `event ${index}`,
          payload: {},
        }),
      ),
    );
    await Promise.all([...sends, ...events]);

    const rows = await listMessageRows(db, id, { after: 0, limit: 100 });
    expect(rows.map((row) => Number(row.seq))).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    const conversation = await getOwnedConversation(db, key, id);
    expect(Number(conversation?.message_seq)).toBe(16);
  });

  it('returns the same row for a retried send and refuses the id with another body', async () => {
    const key = owner();
    const id = await start(key);
    const [first, second] = await Promise.all([
      send(id, key, 'retry-0001', 'my card was charged twice'),
      send(id, key, 'retry-0001', 'my card was charged twice'),
    ]);
    expect(first.message.seq).toBe(second.message.seq);
    expect([first.replayed, second.replayed].sort()).toEqual([false, true]);

    await expect(send(id, key, 'retry-0001', 'something else')).rejects.toMatchObject({
      reason: 'client_id_reused',
    });
    expect(await listMessageRows(db, id, { after: 0, limit: 10 })).toHaveLength(1);
  });

  it.each([
    'AKIAABCDEFGHIJ123456',
    `ghp_${'a1B2'.repeat(9)}`,
    'postgres://user:password@db.example.com:5432',
  ])('keeps no secret a customer pastes: %s', async (secret) => {
    const key = owner();
    const id = await start(key);
    await send(id, key, 'secret-0001', `my key ${secret} fails`);
    const [row] = await listMessageRows(db, id, { after: 0, limit: 10 });
    expect(row?.body).toMatch(/^my key .+ fails$/);
    expect(row?.body).not.toContain(secret);
  });

  it('never shows or writes a conversation for another owner', async () => {
    const key = owner();
    const stranger = owner();
    const id = await start(key);
    expect(await getOwnedConversation(db, stranger, id)).toBeNull();
    await expect(send(id, stranger, 'stranger-01', 'hello')).rejects.toBeInstanceOf(
      SupportConversationError,
    );
    expect(await listMessageRows(db, id, { after: 0, limit: 10 })).toHaveLength(0);
  });

  it('starts one conversation when two tabs send the same client id at once', async () => {
    const key = owner();
    const input = {
      ownerSessionKey: key,
      ownerUserId: null,
      clientConversationId: 'two-tabs-0001',
      surface: 'app' as const,
      productSurface: null,
      pagePath: null,
    };
    const [a, b] = await Promise.all([
      createConversation(db, input),
      createConversation(db, input),
    ]);
    expect(a.conversationId).toBe(b.conversationId);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
  });

  it('discards an assistant reply written after a specialist took over', async () => {
    const key = owner();
    const id = await start(key);
    await send(id, key, 'takeover-01', 'I need help with a refund');
    const lease = await claimAssistantTurn(db, id);
    expect(lease).not.toBeNull();

    await db.transaction((tx) =>
      setConversationHandler(tx, { conversationId: id, to: 'human', changedBy: 'staff_test' }),
    );
    const stored = await db.transaction((tx) =>
      appendAssistantMessage(tx, {
        conversationId: id,
        lease: lease!,
        body: 'Here is how refunds work',
        payload: EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
      }),
    );
    expect(stored).toBeNull();
    const authors = (await listMessageRows(db, id, { after: 0, limit: 10 })).map((r) => r.author);
    expect(authors).toEqual(['user', 'system']);
    expect((await getOwnedConversation(db, key, id))?.assistant_pending).toBe(false);
  });

  it('holds one live turn and hands newer messages to the next one', async () => {
    const key = owner();
    const id = await start(key);
    await send(id, key, 'lease-0001', 'first question');
    const [a, b] = await Promise.all([claimAssistantTurn(db, id), claimAssistantTurn(db, id)]);
    const lease = a ?? b;
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(lease?.throughSeq).toBe(1);
    expect((await getOwnedConversation(db, key, id))?.assistant_pending).toBe(true);

    await send(id, key, 'lease-0002', 'and a second one');
    expect(await claimAssistantTurn(db, id)).toBeNull();

    const stored = await db.transaction((tx) =>
      appendAssistantMessage(tx, {
        conversationId: id,
        lease: lease!,
        body: 'answer to the first',
        payload: EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
      }),
    );
    expect(stored).not.toBeNull();
    const next = await releaseAssistantTurn(db, { conversationId: id, lease: lease! });
    expect(next?.throughSeq).toBe(2);
    expect(await releaseAssistantTurn(db, { conversationId: id, lease: next! })).toBeNull();
    expect((await getOwnedConversation(db, key, id))?.assistant_pending).toBe(false);
  });

  it('turns a failed or stale turn into one assistant_unavailable event', async () => {
    const key = owner();
    const id = await start(key);
    await send(id, key, 'stale-0001', 'hello?');
    const lease = await claimAssistantTurn(db, id);
    await db.execute(
      `update public.support_handoff_sessions
          set ai_turn_started_at = now() - interval '1 hour' where id = $1`,
      [id],
    );
    expect((await getOwnedConversation(db, key, id))?.assistant_pending).toBe(false);
    const expired = await Promise.all([
      expireStaleAssistantTurn(db, id),
      expireStaleAssistantTurn(db, id),
      expireStaleAssistantTurn(db, id),
    ]);
    expect(expired.filter(Boolean)).toHaveLength(1);
    const events = (await listMessageRows(db, id, { after: 0, limit: 10 })).filter(
      (row) => row.event_type === 'assistant_unavailable',
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toEqual({ answeringSeq: 1, retryable: true });

    // The expired turn can no longer write.
    const late = await db.transaction((tx) =>
      appendAssistantMessage(tx, {
        conversationId: id,
        lease: lease!,
        body: 'too late',
        payload: EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
      }),
    );
    expect(late).toBeNull();
    expect(
      await failAssistantTurn(db, { conversationId: id, token: lease!.token, retryable: true }),
    ).toBeNull();
  });

  it('moves one anonymous conversation into the account only when asked, clearing its contact', async () => {
    const anonymous = owner();
    const stranger = owner();
    const account = `user_${randomUUID().slice(0, 12)}`;
    owners.push(account);
    const id = await start(anonymous);
    await send(id, anonymous, 'claim-0001', 'before sign-in');
    await db.query(
      `update public.support_handoff_sessions set contact_email = 'anon@example.test' where id = $1`,
      [id],
    );
    expect((await listClaimableConversations(db, anonymous)).map((row) => row.id)).toEqual([id]);

    // Another browser's cookie cannot claim it.
    expect(
      await claimAnonymousConversation(db, {
        conversationId: id,
        anonymousSessionKey: stranger,
        userId: account,
      }),
    ).toBeNull();
    expect(
      await claimAnonymousConversation(db, {
        conversationId: id,
        anonymousSessionKey: anonymous,
        userId: account,
      }),
    ).toBe('claimed');
    expect(await getOwnedConversation(db, anonymous, id)).toBeNull();
    const claimed = await getOwnedConversation(db, account, id);
    expect(claimed?.owner_user_id).toBe(account);
    expect(claimed?.contact_email).toBeNull();
    const rows = await listMessageRows(db, id, { after: 0, limit: 10 });
    expect(rows.at(-1)?.event_type).toBe('conversation_claimed');
    expect(
      await claimAnonymousConversation(db, {
        conversationId: id,
        anonymousSessionKey: null,
        userId: account,
      }),
    ).toBe('already');
    expect(await listClaimableConversations(db, anonymous)).toEqual([]);
  });
});
