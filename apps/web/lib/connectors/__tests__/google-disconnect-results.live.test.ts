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

interface Statement {
  sql: string;
  params: unknown[];
}

/** What the database was asked, and something to do right after the ended connections were listed. */
const watched: { statements: Statement[]; afterListing: (() => Promise<void>) | null } = {
  statements: [],
  afterListing: null,
};

async function rolledBack(work: (db: DatabaseAdapter) => Promise<void>): Promise<void> {
  watched.statements = [];
  watched.afterListing = null;
  await pool!
    .transaction(async (tx) => {
      const db: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
        query: async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
          watched.statements.push({ sql, params });
          const rows = await tx.query<T>(sql, params);
          const { afterListing } = watched;
          if (afterListing && sql.includes('array_agg(ended.account_key)')) {
            watched.afterListing = null;
            await afterListing();
          }
          return rows;
        },
        execute: (sql: string, params: unknown[] = []): Promise<number> => {
          watched.statements.push({ sql, params });
          return tx.execute(sql, params);
        },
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
      {
        id: 'c1',
        name: tool,
        status: 'completed',
        args: { query: 'invoice' },
        result: SECRET,
        approvalRequest: { reason: 'tool_set_to_ask', mail: { text: SECRET } },
      },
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
  await db.execute(
    `update public.web_conversations
        set compaction_summary = $2, compaction_summary_through_message_id = $3,
            compaction_summary_digest = repeat('a', 64), updated_at = '2026-01-01'
      where id = $1`,
    [conversationId, `The person has one invoice: ${SECRET}`, messageId],
  );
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
    `insert into public.mcp_background_tasks
       (user_id, organization_id, turn_id, tool_call_id, connector_id, tool_name, task_id, status,
        result_text)
     values ($1, $2::uuid, 't', 'c1', $3, 'search_threads', $4, 'completed', $5)`,
    [userId, organizationId, tool.split('__')[1], randomUUID(), SECRET],
  );
  await db.execute(
    `insert into public.background_jobs
       (user_id, organization_id, queue, kind, payload, status, max_attempts)
     values ($1, $2::uuid, 'event-triggers', 'event-triggers.fire', $3::jsonb, 'succeeded', 3)`,
    [
      userId,
      organizationId,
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
       (select string_agg(compaction_summary, E'\\n')
          from public.web_conversations where user_id = $1),
       (select string_agg(envelope::text, E'\\n') from public.cloud_agent_events where user_id = $1),
       (select string_agg(result::text, E'\\n')
          from public.cloud_agent_execution_operations where user_id = $1),
       (select string_agg(messages::text, E'\\n')
          from public.cloud_agent_approval_checkpoints where user_id = $1),
       (select string_agg(tool_result::text, E'\\n')
          from public.mcp_app_payloads where user_id = $1),
       (select string_agg(result_text, E'\\n')
          from public.mcp_background_tasks where user_id = $1),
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
          approvalRequest: { reason: 'tool_set_to_ask' },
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

  it('goes from the summary of a long chat, and a summary of other tools stays', async () => {
    await rolledBack(async (db) => {
      const gmail = await seed(db, userId);
      const other = await seed(db, userId, OTHER_TOOL);
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 0 });

      await removeDisconnectedGoogleResults(userId, 'gmail');

      const summaries = await db.query<Record<string, string | null>>(
        `select id::text as id, compaction_summary, compaction_summary_through_message_id as through,
                compaction_summary_digest as digest
           from public.web_conversations where user_id = $1`,
        [userId],
      );
      const of = (id: string) => summaries.find((row) => row['id'] === id);
      expect(of(gmail.conversationId)).toMatchObject({
        compaction_summary: null,
        through: null,
        digest: null,
      });
      expect(of(other.conversationId)?.['compaction_summary']).toContain(SECRET);
    });
  });

  it('goes from a call that went on after the server asked the person', async () => {
    await rolledBack(async (db) => {
      const { runId } = await seed(db, userId);
      await db.execute(
        `insert into public.cloud_agent_execution_operations
           (run_id, user_id, operation_key, operation_kind, input_hash, retry_safety, status,
            result, completed_at)
         values ($1, $2, 'tool:c1:input:1', 'tool', repeat('b', 64), 'safe', 'completed',
                 $3::jsonb, now())`,
        [runId, userId, JSON.stringify({ content: SECRET, isError: false })],
      );
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 0 });

      expect(await removeDisconnectedGoogleResults(userId, 'gmail')).toBe('removed');
      expect(await everythingStored(db, userId)).not.toContain(SECRET);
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
      // The mail a Gmail trigger carried is not this server's.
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
      await db.execute(
        `insert into public.organization_members (organization_id, user_id, role, status)
         values ($1, $2, 'member', 'active') on conflict do nothing`,
        [organizationId, userId],
      );
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 120 });

      expect(await removeDisconnectedGoogleResults(userId, 'gmail')).toBe('pending');
      expect(await everythingStored(db, userId)).toContain(SECRET);
      const [held] = await db.query<{ views: number; mail: number }>(
        `select (select count(*)::int from public.mcp_app_payloads where user_id = $1) as views,
                (select count(*)::int from public.background_jobs
                  where user_id = $1 and payload #>> '{event,data,snippet}' = $2) as mail`,
        [userId, SECRET],
      );
      expect(held).toEqual({ views: 1, mail: 1 });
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

  it.each([
    ['the disconnect', () => removeDisconnectedGoogleResults(userId, 'gmail')],
    ['the daily pass', () => sweepDisconnectedGoogleResults(current.db as DatabaseAdapter)],
  ])('stays whole when the person connects again during %s', async (_during, remove) => {
    await rolledBack(async (db) => {
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 120 });
      let fresh = '';
      watched.afterListing = async () => {
        await db.execute(
          `update public.connector_oauth_grants
              set revoked_at = null, access_token_enc = 'sealed' where user_id = $1`,
          [userId],
        );
        await seed(db, userId);
        fresh = await everythingStored(db, userId);
      };
      expect(await remove()).not.toBe('removed');
      expect(fresh).toContain(SECRET);
      expect(await everythingStored(db, userId)).toBe(fresh);
      const [row] = await db.query<{ results_erased_at: string | null }>(
        `select results_erased_at from public.connector_oauth_grants where user_id = $1`,
        [userId],
      );
      expect(row!.results_erased_at).toBeNull();
    });
  });

  it('goes from a message with a number JavaScript cannot hold, and the number stays', async () => {
    await rolledBack(async (db) => {
      const { messageId, runId } = await seed(db, userId);
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 0 });
      await db.execute(
        `update public.web_messages
            set metadata = jsonb_set(metadata, '{tools,0,args,thread}', '9007199254740993')
          where id = $1`,
        [messageId],
      );
      await db.execute(
        `update public.cloud_agent_approval_checkpoints
            set messages = jsonb_set(messages, '{0,thread}', '9007199254740993') where run_id = $1`,
        [runId],
      );
      expect(await removeDisconnectedGoogleResults(userId, 'gmail')).toBe('removed');
      const stored = await everythingStored(db, userId);
      expect(stored).not.toContain(SECRET);
      expect(stored.split('9007199254740993')).toHaveLength(3);
    });
  });

  it('goes with every copy of it, and what was asked and written stays', async () => {
    await rolledBack(async (db) => {
      const { messageId, runId } = await seed(db, userId);
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 0 });
      const draft = { to: ['a@example.test'], body: 'Written by the person' };
      const name = 'mcp__gmail__create_draft';
      const page = { id: '3', name: 'web_search', status: 'completed', result: 'a page' };
      const thought = { kind: 'reasoning', text: 'thinking' };
      await db.execute(`update public.web_messages set metadata = $2::jsonb where id = $1`, [
        messageId,
        JSON.stringify({
          model: 'm',
          tools: [
            {
              id: '1',
              name,
              status: 'completed',
              args: draft,
              result: SECRET,
              resultImage: SECRET,
              inputRequests: { x: SECRET },
              aFieldAddedLater: SECRET,
            },
            { id: '2', name: GMAIL_TOOL, status: 'running', args: {} },
            { id: '4', name: 'search', connectorId: 'gmail', status: 'failed', result: SECRET },
            page,
            'not an object',
          ],
          agentActivity: {
            status: 'done',
            entries: [
              {
                kind: 'tool',
                name,
                input: draft,
                output: SECRET,
                sources: [SECRET],
                error: SECRET,
              },
              thought,
            ],
          },
        }),
      ]);
      const transcript = [
        { role: 'user', content: 'hi' },
        {
          role: 'assistant',
          tool_calls: [
            { id: 'a', function: { name: GMAIL_TOOL } },
            { id: 'b', function: { name: 'web_search' } },
          ],
        },
        { role: 'tool', tool_call_id: 'a', content: SECRET, __retainedToolResultReference: 'r' },
        { role: 'tool', tool_call_id: 'b', content: 'page' },
      ];
      await db.execute(
        `update public.cloud_agent_approval_checkpoints set messages = $2::jsonb where run_id = $1`,
        [runId, JSON.stringify(transcript)],
      );

      expect(await removeDisconnectedGoogleResults(userId, 'gmail')).toBe('removed');

      const [message] = await db.query<{ metadata: unknown }>(
        `select metadata from public.web_messages where id = $1`,
        [messageId],
      );
      const result = CONNECTOR_RESULT_REMOVED_TEXT;
      expect(message!.metadata).toEqual({
        model: 'm',
        tools: [
          { id: '1', name, status: 'completed', args: draft, result },
          { id: '2', name: GMAIL_TOOL, status: 'running', args: {} },
          { id: '4', name: 'search', connectorId: 'gmail', status: 'failed', result },
          page,
          'not an object',
        ],
        agentActivity: { status: 'done', entries: [{ kind: 'tool', name, input: draft }, thought] },
      });
      const [checkpoint] = await db.query<{ messages: unknown }>(
        `select messages from public.cloud_agent_approval_checkpoints where run_id = $1`,
        [runId],
      );
      expect(checkpoint!.messages).toEqual([
        transcript[0],
        transcript[1],
        { role: 'tool', tool_call_id: 'a', content: result },
        transcript[3],
      ]);
    });
  });

  it('is looked for in the chats of that person only, all of them', async () => {
    await rolledBack(async (db) => {
      await seed(db, `${userId}-other`);
      await seed(db, userId);
      await db.execute(
        `insert into public.web_conversations (user_id, title)
         select $1, 'Empty' from generate_series(1, 450)`,
        [userId],
      );
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 0 });
      const own = await db.query<{ id: string }>(
        `select id::text as id from public.web_conversations where user_id = $1`,
        [userId],
      );
      watched.statements = [];
      expect(await removeDisconnectedGoogleResults(userId, 'gmail')).toBe('removed');
      expect(await everythingStored(db, userId)).not.toContain(SECRET);

      const counted = watched.statements.filter(
        ({ sql }) => sql.includes('count(*)') && sql.includes('from public.web_messages'),
      );
      const ofSummaries = ({ sql }: Statement) => sql.includes('compaction_summary');
      for (const statements of [
        counted.filter((statement) => !ofSummaries(statement)),
        counted.filter(ofSummaries),
      ]) {
        const looked = statements.map(({ params }) => params[2] as string[]);
        expect(looked).toHaveLength(3);
        expect(new Set(looked.flat())).toEqual(new Set(own.map(({ id }) => id)));
      }
    });
  });

  it('goes first where the connection ended first', async () => {
    await rolledBack(async (db) => {
      const longest = `${userId}-longest`;
      await seed(db, userId);
      await grant(db, userId, 'gmail', { revokedMinutesAgo: 120 });
      await seed(db, longest);
      await grant(db, longest, 'gmail', { revokedMinutesAgo: 60_000 });
      await sweepDisconnectedGoogleResults(db);
      const finished = watched.statements
        .filter(({ sql }) => sql.includes('set results_erased_at = now()'))
        .map(({ params }) => params[0]);
      expect(finished.indexOf(longest)).toBeLessThan(finished.indexOf(userId));
      expect(finished).toContain(longest);
    });
  });
});
