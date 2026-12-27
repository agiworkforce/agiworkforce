// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';
import type { AgentEvent, AgentEventEnvelope } from '@agiworkforce/types/protocol';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  appendCloudAgentEvents,
  createCloudAgentRun,
  getCloudAgentRun,
  readCloudAgentRunAssistantText,
} from './cloud-agent-run-service';
import {
  FINISHED_RUN_EVENT_DAYS,
  compactFinishedRunEvents,
  deleteUnsavedChatRuns,
} from './cloud-agent-run-reaper';
import { UNSAVED_CHAT_RUN_DAYS } from './cloud-agent-run-retention';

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
      // Nested transactions join the one that rolls back.
      const db: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
        transaction: <T>(run: (inner: DatabaseAdapter) => Promise<T>) => run(db),
      });
      await work(db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

const PIECES = ['The ', 'light', 'house ', 'keeper ', 'climbed.'];

function envelopes(events: AgentEvent[]): AgentEventEnvelope[] {
  return events.map((event, sequence) => ({
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: 'session-1',
    turnId: 'turn-1',
    sequence,
    emittedAtMs: 1_000 + sequence,
    event,
  })) as AgentEventEnvelope[];
}

const STREAMED: AgentEvent[] = [
  { type: 'task-state-changed', taskId: 'task-1', state: 'running', summary: 'Working.' },
  { type: 'reasoning-delta', delta: 'Think ' },
  { type: 'reasoning-delta', delta: 'about ' },
  { type: 'reasoning-delta', delta: 'the ' },
  { type: 'reasoning-delta', delta: 'sea.', signature: 'signed' },
  ...PIECES.map((delta) => ({ type: 'text-delta' as const, delta })),
  { type: 'tool-use-start', toolUseId: 'call-1', name: 'search' },
  { type: 'tool-use-delta', toolUseId: 'call-1', deltaJson: '{"q":' },
  { type: 'tool-use-delta', toolUseId: 'call-1', deltaJson: '"lam' },
  { type: 'tool-use-delta', toolUseId: 'call-1', deltaJson: 'p"}' },
  { type: 'tool-use-delta', toolUseId: 'call-2', deltaJson: '{}' },
  { type: 'text-delta', delta: ' Then ' },
  { type: 'text-delta', delta: 'night ' },
  { type: 'text-delta', delta: 'fell.' },
] as AgentEvent[];

const FULL_TEXT = `${PIECES.join('')} Then night fell.`;

async function run(
  db: DatabaseAdapter,
  userId: string,
  options: { finished: boolean; ageDays: number },
): Promise<string> {
  const created = await createCloudAgentRun(db, {
    userId,
    requestId: `agi.chat.web.send.${randomUUID()}`,
    originSurface: 'web',
    workMode: 'chat',
    provider: 'fixture-provider',
    model: 'fixture-model',
  } as Parameters<typeof createCloudAgentRun>[1]);
  await appendCloudAgentEvents(db, {
    userId,
    runId: created.id,
    envelopes: envelopes([
      ...STREAMED,
      ...(options.finished
        ? [
            { type: 'stop', reason: 'end-turn' } as AgentEvent,
            {
              type: 'task-state-changed',
              taskId: 'task-1',
              state: 'ready_for_review',
              summary: 'Done.',
            } as AgentEvent,
          ]
        : []),
    ]),
  });
  await db.execute(
    `update public.cloud_agent_runs
        set updated_at = now() - make_interval(days => $2)
      where id = $1`,
    [created.id, options.ageDays],
  );
  return created.id;
}

const rowCount = async (db: DatabaseAdapter, runId: string): Promise<number> => {
  const [row] = await db.query<{ count: number }>(
    `select count(*)::int as count from public.cloud_agent_events where run_id = $1`,
    [runId],
  );
  return row!.count;
};

const readBack = async (db: DatabaseAdapter, userId: string, runId: string) => {
  const snapshot = await getCloudAgentRun(db, { userId, runId, limit: 500 });
  return snapshot!.events;
};

const joined = (events: readonly AgentEventEnvelope[], type: AgentEvent['type'], key: string) =>
  events
    .filter((envelope) => envelope.event.type === type)
    .map((envelope) => (envelope.event as unknown as Record<string, string>)[key])
    .join('');

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('joining the streamed pieces of a finished run', () => {
  it('keeps every word, step and state of an old finished run in far fewer rows', async () => {
    await rolledBack(async (db) => {
      const userId = `qa-compact-${randomUUID()}`;
      const old = await run(db, userId, { finished: true, ageDays: FINISHED_RUN_EVENT_DAYS + 1 });
      const before = await readBack(db, userId, old);

      await compactFinishedRunEvents(db);

      const after = await readBack(db, userId, old);
      expect((await readCloudAgentRunAssistantText(db, { userId, runId: old })).text).toBe(
        FULL_TEXT,
      );
      expect(joined(after, 'reasoning-delta', 'delta')).toBe('Think about the sea.');
      expect(joined(after, 'tool-use-delta', 'deltaJson')).toBe('{"q":"lamp"}{}');
      const kept = (events: readonly AgentEventEnvelope[]) =>
        events.filter((envelope) => !envelope.event.type.endsWith('-delta'));
      expect(kept(after)).toEqual(kept(before));
      // Each passage keeps its first and last piece's place and time.
      expect(
        after
          .filter((envelope) => envelope.event.type === 'text-delta')
          .map((envelope) => envelope.sequence),
      ).toEqual([5, 9, 15, 17]);
      expect(after.length).toBeLessThan(before.length);
      expect(after.at(-1)?.sequence).toBe(before.at(-1)?.sequence);

      const settled = await rowCount(db, old);
      await compactFinishedRunEvents(db);
      expect(await rowCount(db, old)).toBe(settled);
    });
  });

  it('leaves an unfinished run and a recent one alone', async () => {
    await rolledBack(async (db) => {
      const userId = `qa-compact-${randomUUID()}`;
      const unfinished = await run(db, userId, {
        finished: false,
        ageDays: FINISHED_RUN_EVENT_DAYS + 30,
      });
      const recent = await run(db, userId, { finished: true, ageDays: 0 });
      const before = [await rowCount(db, unfinished), await rowCount(db, recent)];

      await compactFinishedRunEvents(db);

      expect([await rowCount(db, unfinished), await rowCount(db, recent)]).toEqual(before);
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('forgetting the run of a chat that is not in the account', () => {
  const old = { finished: true, ageDays: UNSAVED_CHAT_RUN_DAYS + 1 };
  const change = (db: DatabaseAdapter, runId: string, set: string, value: unknown) =>
    db.execute(`update public.cloud_agent_runs set ${set} = $2 where id = $1`, [runId, value]);
  const remaining = async (db: DatabaseAdapter, userId: string) =>
    (
      await db.query<{ id: string }>(
        `select id::text as id from public.cloud_agent_runs where user_id = $1`,
        [userId],
      )
    )
      .map((row) => row.id)
      .sort();

  it('deletes an old one with everything it recorded and keeps every other run', async () => {
    await rolledBack(async (db) => {
      const userId = `qa-unsaved-${randomUUID()}`;
      const forgotten = await run(db, userId, old);
      const waiting = await run(db, userId, { ...old, finished: false });
      await change(db, waiting, 'state', 'awaiting_approval');
      const research = await run(db, userId, old);
      await change(db, research, 'work_mode', 'research');

      const recent = await run(db, userId, { finished: true, ageDays: 0 });
      const running = await run(db, userId, { ...old, finished: false });
      const task = await run(db, userId, old);
      await change(db, task, 'work_mode', 'agiwork');
      const [chat] = await db.query<{ id: string }>(
        `insert into public.web_conversations (user_id, title) values ($1, 'Saved') returning id`,
        [userId],
      );
      const saved = await run(db, userId, old);
      await change(db, saved, 'conversation_id', chat!.id);

      await deleteUnsavedChatRuns(db);

      expect(await remaining(db, userId)).toEqual([recent, running, saved, task].sort());
      for (const gone of [forgotten, waiting, research]) expect(await rowCount(db, gone)).toBe(0);
      expect(await rowCount(db, saved)).toBeGreaterThan(0);
    });
  });

  it('keeps one a legal hold covers until the hold is released', async () => {
    await rolledBack(async (db) => {
      const userId = `qa-unsaved-${randomUUID()}`;
      const [organization] = await db.query<{ id: string }>(
        `insert into public.organizations (name, slug) values ('Held', $1) returning id`,
        [`held-${randomUUID()}`],
      );
      const held = await run(db, userId, old);
      await change(db, held, 'organization_id', organization!.id);
      await db.execute(
        `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
         values ($1, 'Matter', 'organization', 'owner')`,
        [organization!.id],
      );

      await deleteUnsavedChatRuns(db);
      expect(await remaining(db, userId)).toEqual([held]);

      await db.execute(
        `update public.legal_holds set released_at = now(), released_by_user_id = 'owner'
          where organization_id = $1`,
        [organization!.id],
      );
      await deleteUnsavedChatRuns(db);
      expect(await remaining(db, userId)).toEqual([]);
    });
  });
});
