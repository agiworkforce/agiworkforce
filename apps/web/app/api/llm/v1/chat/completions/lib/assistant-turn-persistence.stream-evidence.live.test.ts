// @vitest-environment node
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { STREAM_EVIDENCE_METADATA_SQL } from './assistant-turn-persistence';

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

const TURN_ID = 'agi.chat.web.send.turn-1';

function activity(lastSequence: number, extra: Record<string, unknown> = {}) {
  return { schemaVersion: 1, turnId: TURN_ID, lastSequence, status: 'completed', ...extra };
}

const REBUILT_ACTIVITY = activity(129, { from: 'journal' });
const REBUILT_SOURCES = [{ url: 'https://news.example/a', title: 'A', position: 1 }];

/** The row's metadata after the settle step's evidence write lands on `stored`. */
async function settledOnto(
  stored: unknown,
  rebuiltSources: unknown[] | null = REBUILT_SOURCES,
): Promise<Record<string, unknown>> {
  const [row] = await database!.query<{ value: Record<string, unknown> }>(
    `select ${STREAM_EVIDENCE_METADATA_SQL} as value
       from (select $1::jsonb as metadata, $2::text as unused_id, $3::text as unused_user) m`,
    [
      stored === undefined ? null : JSON.stringify(stored),
      null,
      null,
      JSON.stringify(REBUILT_ACTIVITY),
      rebuiltSources === null ? null : JSON.stringify(rebuiltSources),
    ],
  );
  return row!.value;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its test step; every case only selects over literals.
describe.skipIf(!live)('the settle step’s steps-and-sources write against PostgreSQL', () => {
  it('fills a row nobody else saved: the detached turn', async () => {
    expect(await settledOnto({ serverPersisted: true, finishReason: 'stop' })).toEqual({
      serverPersisted: true,
      finishReason: 'stop',
      agentActivity: REBUILT_ACTIVITY,
      searchResults: REBUILT_SOURCES,
    });
  });

  it('leaves a client copy folded from the whole run alone, whichever save landed first', async () => {
    const client = {
      agentActivity: activity(129, { from: 'client' }),
      searchResults: [{ url: 'https://news.example/a', title: 'A', position: 1, favicon: 'x' }],
      tools: [{ id: 't-1', name: 'web_search', status: 'completed' }],
    };
    expect(await settledOnto(client)).toEqual(client);
  });

  it('replaces a client copy folded from fewer of the run’s events', async () => {
    const stored = {
      agentActivity: activity(40, { status: 'running' }),
      searchResults: [{ url: 'https://news.example/z', title: 'Z' }],
    };
    expect(await settledOnto(stored)).toEqual({
      agentActivity: REBUILT_ACTIVITY,
      searchResults: REBUILT_SOURCES,
    });
  });

  it('replaces a copy from an earlier attempt at the same message', async () => {
    const stored = { agentActivity: { ...activity(500), turnId: 'agi.chat.web.send.earlier' } };
    expect(await settledOnto(stored)).toEqual({
      agentActivity: REBUILT_ACTIVITY,
      searchResults: REBUILT_SOURCES,
    });
  });

  it('adds only the sources a current client copy is missing', async () => {
    const stored = { agentActivity: activity(129, { from: 'client' }), searchResults: [] };
    expect(await settledOnto(stored)).toEqual({
      agentActivity: activity(129, { from: 'client' }),
      searchResults: REBUILT_SOURCES,
    });
  });

  it('writes no sources key for a turn that read no pages', async () => {
    expect(await settledOnto({}, null)).toEqual({ agentActivity: REBUILT_ACTIVITY });
  });

  it('reads a stored scalar, array or SQL NULL as an empty row', async () => {
    for (const stored of [undefined, null, 'stop', [null, { finishReason: 'stop' }]]) {
      expect(await settledOnto(stored)).toMatchObject({
        agentActivity: REBUILT_ACTIVITY,
        searchResults: REBUILT_SOURCES,
      });
    }
  });
});
