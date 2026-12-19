// @vitest-environment node
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it } from 'vitest';

import {
  STORED_OUTSIDE_CONTENT_SQL,
  conversationHoldsOutsideContent,
} from './stored-outside-content';

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

const CONVERSATION = '0190a000-0000-4000-8000-0000000000c1';
const OTHER_CONVERSATION = '0190a000-0000-4000-8000-0000000000c2';

type Row = { conversation: string; role: string; deleted: boolean; metadata: unknown };

/**
 * The read over literal rows: a `web_messages` CTE shadows the table, so the
 * statement the server runs is the one under test and no table is touched.
 */
function overRows(rows: readonly Row[]) {
  const values = rows
    .map(
      (_, index) =>
        `($${index * 4 + 2}::uuid, $${index * 4 + 3}::text, ` +
        `case when $${index * 4 + 4}::boolean then now() end, $${index * 4 + 5}::jsonb)`,
    )
    .join(', ');
  const params = rows.flatMap((row) => [
    row.conversation,
    row.role,
    row.deleted,
    JSON.stringify(row.metadata),
  ]);
  return {
    query: <T>(sql: string, [conversationId]: unknown[]) =>
      database!.query<T>(
        `with web_messages (conversation_id, role, deleted_at, metadata) as (values ${values}) ${sql}`,
        [conversationId, ...params],
      ),
  };
}

function reply(metadata: unknown, overrides: Partial<Row> = {}): Row {
  return { conversation: CONVERSATION, role: 'assistant', deleted: false, metadata, ...overrides };
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its test step; every case only selects over literals.
describe.skipIf(!live)('the stored outside-content read against PostgreSQL', () => {
  it('finds a reply that kept its web sources', async () => {
    const db = overRows([reply({ searchResults: [{ url: 'https://a.example', title: 'A' }] })]);
    expect(await conversationHoldsOutsideContent(db, CONVERSATION)).toBe(true);
  });

  it('finds the evidence the server stamps on a turn it saved', async () => {
    const db = overRows([
      reply({ toolInvocations: { offered: [], observed: true, evidenced: ['citations'] } }),
    ]);
    expect(await conversationHoldsOutsideContent(db, CONVERSATION)).toBe(true);
  });

  it('finds a web step a run reported, and a web call a reply saved', async () => {
    const step = overRows([
      reply({ agentActivity: { entries: [{ kind: 'tool', name: 'web_search' }] } }),
    ]);
    const call = overRows([reply({ tools: [{ name: 'url_fetch', status: 'completed' }] })]);
    expect(await conversationHoldsOutsideContent(step, CONVERSATION)).toBe(true);
    expect(await conversationHoldsOutsideContent(call, CONVERSATION)).toBe(true);
  });

  it('passes a chat whose replies hold no outside content', async () => {
    const db = overRows([
      reply({ searchResults: [], tools: [{ name: 'search_maps', status: 'completed' }] }),
      reply({ toolInvocations: { offered: ['web_search'], observed: false, evidenced: [] } }),
      reply(null),
    ]);
    expect(await conversationHoldsOutsideContent(db, CONVERSATION)).toBe(false);
  });

  it('reads only this chat’s live assistant replies', async () => {
    const sourced = { searchResults: [{ url: 'https://a.example' }] };
    const db = overRows([
      reply(sourced, { conversation: OTHER_CONVERSATION }),
      reply(sourced, { deleted: true }),
      reply(sourced, { role: 'user' }),
    ]);
    expect(await conversationHoldsOutsideContent(db, CONVERSATION)).toBe(false);
  });

  it('answers for an empty chat', async () => {
    const [row] = await overRows([reply(null, { conversation: OTHER_CONVERSATION })]).query<{
      sourced: boolean;
      tool_names: string[];
    }>(STORED_OUTSIDE_CONTENT_SQL, [CONVERSATION]);
    expect(row).toEqual({ sourced: false, tool_names: [] });
  });
});
