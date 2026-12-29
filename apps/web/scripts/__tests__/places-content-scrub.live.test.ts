// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { scrubPlacesContent } = await import('../lib/places-content-scrub');

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const database = live
  ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl, poolSize: 2 })
  : null;

const owner = `qa-places-${randomUUID()}`;
const operator = `qa-${randomUUID()}`;
const run = randomUUID();
const NAME = 'Ichiran Shibuya';
const PLACE_ID = 'ChIJ_ichiran';

const card = (overrides: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  cardId: 'old-card',
  kind: 'places.v1',
  createdAt: '2026-11-01T10:00:00.000Z',
  fallback: { headline: 'Places for ramen', text: `1. ${NAME} (rated 4.4)` },
  producedBy: { toolCallId: 'call-1', toolName: 'search_places' },
  body: {
    query: 'ramen',
    openNowRequested: false,
    attribution: 'Powered by Google',
    places: [{ placeId: PLACE_ID, name: NAME, rating: 4.4, address: '1-22-7 Jinnan' }],
  },
  ...overrides,
});

const operation = (key: string, result: unknown) =>
  database!.execute(
    `insert into public.cloud_agent_execution_operations
       (run_id, user_id, operation_key, operation_kind, input_hash, retry_safety, status, result,
        completed_at)
     values ($1, $2, $3, 'tool', repeat('a', 64), 'safe', 'completed', $4::jsonb, now())`,
    [run, owner, key, JSON.stringify(result)],
  );

const toolEvent = (sequence: number, toolCallId: string, name: string) =>
  database!.execute(
    `insert into public.cloud_agent_events
       (run_id, user_id, sequence, emitted_at, event_type, envelope)
     values ($1, $2, $3, now(), 'tool-execution-end', $4::jsonb)`,
    [
      run,
      owner,
      sequence,
      JSON.stringify({
        event: { type: 'tool-execution-end', toolCallId, name, output: NAME, isError: false },
      }),
    ],
  );

async function everythingStored(): Promise<Record<string, string>> {
  const [row] = await database!.query<Record<string, string>>(
    `select
       (select string_agg(m.metadata::text, ' ' order by m.created_at) from public.web_messages m
          join public.web_conversations c on c.id = m.conversation_id where c.user_id = $1) as messages,
       (select messages::text from public.shared_sessions where owner_id = $1) as shares,
       (select string_agg(result::text, ' ' order by operation_key)
          from public.cloud_agent_execution_operations where user_id = $1
           and operation_key <> 'tool:call-3') as operations,
       (select string_agg(envelope::text, ' ' order by sequence)
          from public.cloud_agent_events where user_id = $1 and sequence < 3) as events,
       (select messages::text from public.cloud_agent_approval_checkpoints where user_id = $1)
         as checkpoints`,
    [owner],
  );
  return row!;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it removes what it made.
describe.skipIf(!live)('Places content in rows saved before the place ID rule', () => {
  let message: string;

  beforeAll(async () => {
    await database!.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
      owner,
      `${owner}@example.test`,
    ]);
    const [chat] = await database!.query<{ id: string }>(
      `insert into public.web_conversations (user_id) values ($1) returning id`,
      [owner],
    );
    const [saved] = await database!.query<{ id: string }>(
      `insert into public.web_messages (conversation_id, role, content, metadata)
       values ($1, 'assistant', 'Here you go', $2::jsonb) returning id`,
      [
        chat!.id,
        JSON.stringify({
          finish: 'stop',
          interactiveCards: [
            card(),
            card({ cardId: 'newer-card', schemaVersion: 99 }),
            card({ cardId: 'other-card', kind: 'clarify.v1', body: { untouched: true } }),
          ],
        }),
      ],
    );
    message = saved!.id;
    await database!.execute(
      `insert into public.shared_sessions (token, owner_id, expires_at, messages)
       values ($1, $2, now() + interval '1 day', $3::jsonb)`,
      [
        randomUUID(),
        owner,
        JSON.stringify([
          {
            role: 'assistant',
            content: 'Here you go',
            interactive_cards: [card()],
            card_summaries: [{ cardId: 'a', kind: 'places.v1', headline: 'Ramen', text: NAME }],
          },
        ]),
      ],
    );
    await database!.execute(
      `insert into public.cloud_agent_runs
         (id, user_id, request_id, origin_surface, work_mode, provider, model)
       values ($1, $2, $3, 'web', 'chat', 'managed', 'qa-model')`,
      [run, owner, randomUUID()],
    );
    await operation('tool:call-1', { content: NAME, isError: false, interactiveCard: card() });
    await operation('tool:call-2', { content: NAME, isError: false });
    await operation('tool:call-3', { content: `A file about ${NAME}`, isError: false });
    await toolEvent(1, 'call-1', 'search_places');
    await toolEvent(2, 'call-2', 'plan_itinerary');
    await toolEvent(3, 'call-3', 'search_files');
    await database!.execute(
      `insert into public.cloud_agent_approval_checkpoints
         (run_id, user_id, version, session_id, turn_id, next_event_sequence, request, messages,
          pending_tool_calls, checkpoint_kind)
       values ($1, $2, 1, 's', 't', 4, '{}', $3::jsonb, '[]', 'pause')`,
      [
        run,
        owner,
        JSON.stringify([
          {
            role: 'assistant',
            content: '',
            tool_calls: [{ id: 'call-1', function: { name: 'search_places', arguments: '{}' } }],
          },
          { role: 'tool', tool_call_id: 'call-1', content: NAME },
        ]),
      ],
    );
  });

  afterAll(async () => {
    await database!.execute(`delete from public.shared_sessions where owner_id = $1`, [owner]);
    await database!.execute(`delete from public.cloud_agent_runs where user_id = $1`, [owner]);
    await database!.execute(`delete from public.web_conversations where user_id = $1`, [owner]);
    await database!.execute(`delete from public.profiles where id = $1`, [owner]);
    await database!.execute(
      `delete from public.security_audit_logs where details ->> 'operator' = $1`,
      [operator],
    );
    await database!.dispose();
  });

  it('counts and changes nothing until it is told to apply', async () => {
    const before = await everythingStored();

    const outcomes = await scrubPlacesContent(database!, { apply: false, batchSize: 1 });

    expect(outcomes.every((outcome) => outcome.reduced >= 1)).toBe(true);
    expect(await everythingStored()).toEqual(before);
  });

  it('refuses to rewrite saved chats without a name for the record', async () => {
    await expect(scrubPlacesContent(database!, { apply: true })).rejects.toThrow(/who runs this/);
  });

  it('keeps the place ID, drops the rest and leaves other rows as they were', async () => {
    const [before] = await database!.query<{ server_version: string }>(
      `select server_version::text from public.web_messages where id = $1`,
      [message],
    );

    await scrubPlacesContent(database!, { apply: true, operator, batchSize: 1 });

    const after = await everythingStored();
    for (const [store, text] of Object.entries(after)) {
      expect(text, store).not.toMatch(/rating|Jinnan/);
    }
    expect(after['messages']).toContain(PLACE_ID);
    expect(after['messages']).toContain('"finish": "stop"');
    expect(after['messages']).toContain('"untouched": true');
    for (const store of ['shares', 'operations', 'events', 'checkpoints']) {
      expect(after[store], store).not.toContain(NAME);
    }
    const [other] = await database!.query<{ content: string; output: string }>(
      `select (select result ->> 'content' from public.cloud_agent_execution_operations
                where user_id = $1 and operation_key = 'tool:call-3') as content,
              (select envelope -> 'event' ->> 'output' from public.cloud_agent_events
                where user_id = $1 and sequence = 3) as output`,
      [owner],
    );
    expect(other).toEqual({ content: `A file about ${NAME}`, output: NAME });

    // Devices hold a copy of the chat. The row's new version is what makes them fetch it again.
    const [moved] = await database!.query<{ later: boolean }>(
      `select server_version > $2::bigint as later from public.web_messages where id = $1`,
      [message, before!.server_version],
    );
    expect(moved!.later).toBe(true);
  });

  it('has nothing left to do on a second run, and has recorded who ran the first', async () => {
    const again = await scrubPlacesContent(database!, { apply: false });
    expect(again.map((outcome) => outcome.reduced)).toEqual([0, 0, 0, 0, 0]);

    const [recorded] = await database!.query<{ runs: number }>(
      `select count(*)::int as runs from public.security_audit_logs
        where event_type = 'retention_purge' and details ->> 'operator' = $1`,
      [operator],
    );
    expect(recorded!.runs).toBe(1);
  });
});
