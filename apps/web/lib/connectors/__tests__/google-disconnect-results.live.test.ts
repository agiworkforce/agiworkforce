// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const current = vi.hoisted(() => ({ db: null as unknown }));
type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => current.db,
}));

import {
  CONNECTOR_RESULT_REMOVED_TEXT,
  removeDisconnectedGoogleResults,
  sweepDisconnectedGoogleResults,
} from '../google-disconnect-results';

const connectionString = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = connectionString !== '' && LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
const pool = live ? createDatabaseClient({ provider: 'postgres', connectionString }) : null;

afterAll(async () => {
  await pool?.dispose();
});

class RollBack extends Error {}

async function rolledBack(work: (db: DatabaseAdapter) => Promise<void>): Promise<void> {
  await pool!
    .transaction(async (tx) => {
      const db: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
        transaction: <T>(run: (inner: DatabaseAdapter) => Promise<T>) => run(db),
      });
      current.db = db;
      await work(db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

const SECRET = 'mail-body-of-the-fixture';
const GMAIL_TOOL = 'mcp__gmail__search_threads';
const OTHER_TOOL = 'mcp__notion__search';

async function one(db: DatabaseAdapter, sql: string, params: unknown[]): Promise<string> {
  const [row] = await db.query<{ id: string }>(sql, params);
  return row!.id;
}

async function grant(
  db: DatabaseAdapter,
  userId: string,
  connectorId: string,
  options: { revokedMinutesAgo: number | null; mcpUrl?: string },
): Promise<void> {
  await db.execute(
    `insert into public.connector_oauth_grants
       (user_id, connector_id, token_endpoint, mcp_url, account_label, access_token_enc, revoked_at)
     values ($1, $2, 'https://provider.example/token', $3, 'someone@example.test',
             case when $4::int is null then 'sealed' end,
             now() - make_interval(mins => $4::int))`,
    [
      userId,
      connectorId,
      options.mcpUrl ?? 'https://gmailmcp.googleapis.com/mcp',
      options.revokedMinutesAgo,
    ],
  );
}

interface Seeded {
  conversationId: string;
  messageId: string;
  runId: string;
}

async function seed(
  db: DatabaseAdapter,
  userId: string,
  tool = GMAIL_TOOL,
  organizationId: string | null = null,
): Promise<Seeded> {
  await db.execute(
    `insert into public.profiles (id, email) values ($1, $2) on conflict (id) do nothing`,
    [userId, `${userId}@example.test`],
  );
  const conversationId = await one(
    db,
    `insert into public.web_conversations
       (user_id, organization_id, title, google_user_data_at, updated_at)
     values ($1, $2::uuid, 'Fixture', now(), '2026-01-01') returning id`,
    [userId, organizationId],
  );
  const metadata = {
    model: 'fixture',
    tools: [
      { id: 'c1', name: tool, status: 'completed', args: { query: 'invoice' }, result: SECRET },
      { id: 'c2', name: OTHER_TOOL, status: 'completed', args: {}, result: 'a page' },
    ],
    agentActivity: {
      entries: [
        { kind: 'tool', id: 'a1', toolCallId: 'c1', name: tool, summary: 'Search', output: SECRET },
      ],
    },
  };
  const messageId = await one(
    db,
    `insert into public.web_messages (conversation_id, role, content, metadata)
     values ($1, 'assistant', 'You have one invoice.', $2::jsonb) returning id`,
    [conversationId, JSON.stringify(metadata)],
  );
  await db.execute(`update public.web_conversations set updated_at = '2026-01-01' where id = $1`, [
    conversationId,
  ]);
  const runId = await one(
    db,
    `insert into public.cloud_agent_runs
       (user_id, organization_id, request_id, origin_surface, work_mode, provider, model)
     values ($1, $2::uuid, $3, 'web', 'chat', 'fixture-provider', 'fixture-model') returning id`,
    [userId, organizationId, `agi.chat.web.send.${randomUUID()}`],
  );
  const event = { type: 'tool-execution-end', toolCallId: 'c1', name: tool, output: SECRET };
  await db.execute(
    `insert into public.cloud_agent_events
       (run_id, user_id, sequence, emitted_at, event_type, envelope)
     values ($1, $2, 0, now(), 'tool-execution-end', $3::jsonb)`,
    [runId, userId, JSON.stringify({ event })],
  );
  await db.execute(
    `insert into public.cloud_agent_execution_operations
       (run_id, user_id, operation_key, operation_kind, input_hash, retry_safety, status,
        result, completed_at)
     values ($1, $2, 'tool:c1', 'tool', repeat('a', 64), 'safe', 'completed', $3::jsonb, now())`,
    [runId, userId, JSON.stringify({ content: SECRET, isError: false, pngResults: [SECRET] })],
  );
  await db.execute(
    `insert into public.cloud_agent_approval_checkpoints
       (run_id, user_id, version, session_id, turn_id, next_event_sequence, request, messages,
        pending_tool_calls)
     values ($1, $2, 1, 's', 't', 1, '{}', $3::jsonb, '[{}]')`,
    [
      runId,
      userId,
      JSON.stringify([
        { role: 'user', content: 'Find the invoice' },
        { role: 'assistant', tool_calls: [{ id: 'c1', function: { name: tool } }] },
        { role: 'tool', tool_call_id: 'c1', content: SECRET },
      ]),
    ],
  );
  await db.execute(
    `insert into public.mcp_app_payloads
       (id, user_id, connector_id, resource_uri, tool_name, tool_input, tool_result, expires_at)
     values ($1, $2, $3, 'ui://x', 'search_threads', '{}', $4::jsonb, now() + interval '1 day')`,
    [randomUUID(), userId, tool.split('__')[1], JSON.stringify({ text: SECRET })],
  );
  await db.execute(
    `insert into public.background_jobs
       (user_id, queue, kind, payload, status, max_attempts)
     values ($1, 'event-triggers', 'event-triggers.fire', $2::jsonb, 'succeeded', 3)`,
    [
      userId,
      JSON.stringify({ event: { source: 'gmail', type: 'message', data: { snippet: SECRET } } }),
    ],
  );
  return { conversationId, messageId, runId };
}

/** Every stored row of this person, as one text, so a store nobody thought of still shows. */
async function everythingStored(db: DatabaseAdapter, userId: string): Promise<string> {
  const [row] = await db.query<{ stored: string }>(
    `select concat_ws(E'\\n',
       (select string_agg(m.metadata::text || m.content, E'\\n') from public.web_messages m
          join public.web_conversations c on c.id = m.conversation_id where c.user_id = $1),
       (select string_agg(envelope::text, E'\\n') from public.cloud_agent_events where user_id = $1),
       (select string_agg(result::text, E'\\n')
          from public.cloud_agent_execution_operations where user_id = $1),
       (select string_agg(messages::text, E'\\n')
          from public.cloud_agent_approval_checkpoints where user_id = $1),
       (select string_agg(tool_result::text, E'\\n')
          from public.mcp_app_payloads where user_id = $1),
       (select string_agg(payload::text, E'\\n')
          from public.background_jobs where user_id = $1)) as stored`,
    [userId],
  );
  return row!.stored;
}

const erasedAt = async (db: DatabaseAdapter, userId: string) =>
  (
    await db.query<{ results_erased_at: string | null }>(
      `select results_erased_at from public.connector_oauth_grants
        where user_id = $1 and revoked_at is not null`,
      [userId],
    )
  )[0]!.results_erased_at;

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('what a disconnected Google connector had returned', () => {
  let userId: string;
  beforeEach(() => {
    userId = `qa-disconnect-${randomUUID()}`;
  });

  it('is gone from every store, and the words of the chat stay', async () => {
    await rolledBack(async (db) => {
      const { conversationId, messageId } = await seed(db, userId);
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 0 });
      expect(await everythingStored(db, userId)).toContain(SECRET);

      expect(await removeDisconnectedGoogleResults(userId, 'gmail')).toBe('removed');

      expect(await everythingStored(db, userId)).not.toContain(SECRET);
      const [message] = await db.query<{
        content: string;
        metadata: { tools: Record<string, unknown>[] };
      }>(`select content, metadata from public.web_messages where id = $1`, [messageId]);
      expect(message!.content).toBe('You have one invoice.');
      expect(message!.metadata.tools).toEqual([
        {
          id: 'c1',
          name: GMAIL_TOOL,
          status: 'completed',
          args: { query: 'invoice' },
          result: CONNECTOR_RESULT_REMOVED_TEXT,
        },
        { id: 'c2', name: OTHER_TOOL, status: 'completed', args: {}, result: 'a page' },
      ]);
      const [chat] = await db.query<{ unmoved: boolean }>(
        `select updated_at = '2026-01-01' as unmoved from public.web_conversations where id = $1`,
        [conversationId],
      );
      expect(chat!.unmoved).toBe(true);
    });
  });

  it('writes nothing the second time, so no other device syncs again', async () => {
    await rolledBack(async (db) => {
      const { messageId } = await seed(db, userId);
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 0 });
      const version = async () =>
        (
          await db.query<{ v: string }>(
            `select server_version::text as v from public.web_messages where id = $1`,
            [messageId],
          )
        )[0]!.v;
      const before = await version();
      await removeDisconnectedGoogleResults(userId, 'gmail');
      const first = await version();
      expect(first).not.toBe(before);
      await removeDisconnectedGoogleResults(userId, 'gmail');
      expect(await version()).toBe(first);
    });
  });

  it('stays for another person, another connector and an account still connected', async () => {
    await rolledBack(async (db) => {
      const other = `${userId}-other`;
      await seed(db, other);
      await seed(db, userId, OTHER_TOOL);
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 0 });
      await removeDisconnectedGoogleResults(userId, 'gmail');
      expect(await everythingStored(db, other)).toContain(SECRET);
      expect(await everythingStored(db, userId)).toContain(SECRET);

      await grant(db, other, 'gmail', { revokedMinutesAgo: null });
      expect(await removeDisconnectedGoogleResults(other, 'gmail')).toBeNull();
      expect(await everythingStored(db, other)).toContain(SECRET);
    });
  });

  it('covers a custom server on a Google address and no other custom server', async () => {
    await rolledBack(async (db) => {
      await seed(db, userId, 'mcp__custom-abc__search');
      await grant(db, userId, 'custom-abc', {
        revokedMinutesAgo: 0,
        mcpUrl: 'https://googleapis.com.attacker.example/mcp',
      });
      expect(await removeDisconnectedGoogleResults(userId, 'custom-abc')).toBeNull();
      await db.execute(
        `update public.connector_oauth_grants set mcp_url = 'https://drivemcp.googleapis.com/mcp'
          where user_id = $1`,
        [userId],
      );
      expect(await removeDisconnectedGoogleResults(userId, 'custom-abc')).toBe('removed');
      expect((await everythingStored(db, userId)).split(SECRET)).toHaveLength(2);
    });
  });

  it('is kept by a legal hold and removed by a later pass once the hold ends', async () => {
    await rolledBack(async (db) => {
      const organizationId = await one(
        db,
        `insert into public.organizations (name, slug, owner_user_id)
         values ('Fixture', $1, $2) returning id`,
        [`fixture-${randomUUID()}`, userId],
      );
      await db.execute(
        `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
         values ($1, 'Matter', 'organization', $2)`,
        [organizationId, userId],
      );
      await seed(db, userId, GMAIL_TOOL, organizationId);
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 120 });

      expect(await removeDisconnectedGoogleResults(userId, 'gmail')).toBe('pending');
      expect(await everythingStored(db, userId)).toContain(SECRET);
      await sweepDisconnectedGoogleResults(db);
      expect(await erasedAt(db, userId)).toBeNull();

      await db.execute(
        `update public.legal_holds set released_at = now(), released_by_user_id = $2
                         where organization_id = $1`,
        [organizationId, userId],
      );
      await sweepDisconnectedGoogleResults(db);
      expect(await everythingStored(db, userId)).not.toContain(SECRET);
      expect(await erasedAt(db, userId)).not.toBeNull();
    });
  });

  it('looks again for a turn that saved its result after the disconnect', async () => {
    await rolledBack(async (db) => {
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 5 });
      await sweepDisconnectedGoogleResults(db);
      expect(await erasedAt(db, userId)).toBeNull();

      await seed(db, userId);
      await db.execute(
        `update public.connector_oauth_grants set revoked_at = now() - interval '2 hours'
          where user_id = $1`,
        [userId],
      );
      await sweepDisconnectedGoogleResults(db);
      expect(await everythingStored(db, userId)).not.toContain(SECRET);
      expect(await erasedAt(db, userId)).not.toBeNull();
      expect((await sweepDisconnectedGoogleResults(db)).connections).toBe(0);
      const [row] = await db.query<{ account_label: string | null }>(
        `select account_label from public.connector_oauth_grants where user_id = $1`,
        [userId],
      );
      expect(row!.account_label).toBeNull();
    });
  });
});
