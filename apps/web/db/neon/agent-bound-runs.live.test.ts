// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/agent-notification-service', () => ({
  notifyAgentRunEvent: vi.fn(async () => ({ pushed: false })),
  trackAgentRunOutcome: vi.fn(),
}));

/**
 * Agent-bound runs, presence and outputs against PostgreSQL. The fixture
 * database holds the full chain and every case rolls back. Cases that depend on
 * row-level security run as app_rls, the role the application connects as.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const ALICE = 'agent_runs_alice';
const BOB = 'agent_runs_bob';

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString as string,
      poolSize: 1,
    });
  }
});
afterAll(async () => {
  await db?.dispose();
});

async function rolledBack(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(
        `insert into public.profiles (id) values ($1), ($2) on conflict do nothing`,
        [ALICE, BOB],
      );
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function asPerson(tx: DatabaseAdapter, userId: string): Promise<void> {
  await tx.execute(`set local role app_rls`);
  await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await tx.execute(`select set_config('request.jwt.claim.org_id', '', true)`);
}

async function asOwner(tx: DatabaseAdapter): Promise<void> {
  await tx.execute(`reset role`);
}

async function insertAgent(tx: DatabaseAdapter, userId: string): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.user_agents (user_id, name) values ($1, 'Agent') returning id`,
    [userId],
  );
  return row?.id as string;
}

async function insertConversation(
  tx: DatabaseAdapter,
  userId: string,
  agentId: string | null,
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.web_conversations (user_id, title, agent_id) values ($1, 'Thread', $2)
     returning id`,
    [userId, agentId],
  );
  return row?.id as string;
}

let requests = 0;

function runInput(
  userId: string,
  extra: { conversationId?: string; agentId?: string | null } = {},
) {
  requests += 1;
  return {
    userId,
    requestId: `agi.chat.web.send.agent-run-${requests}`,
    originSurface: 'web' as const,
    workMode: 'chat' as const,
    provider: 'openai',
    model: 'fixture-model',
    ...extra,
  };
}

async function insertScheduledTask(
  tx: DatabaseAdapter,
  userId: string,
  agentId: string | null,
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.scheduled_tasks
       (user_id, name, schedule_type, interval_ms, action_type, prompt, agent_id)
     values ($1, 'Routine', 'interval', 900000, 'agent', 'Post the time', $2)
     returning id`,
    [userId, agentId],
  );
  return row?.id as string;
}

let occurrences = 0;

async function insertScheduleRun(
  tx: DatabaseAdapter,
  taskId: string,
  fields: {
    status: string;
    leaseExpiresInSeconds?: number | null;
    approvalExpiresInSeconds?: number;
  },
): Promise<void> {
  occurrences += 1;
  await tx.execute(
    `insert into public.scheduled_task_runs
       (task_id, status, idempotency_key, lease_expires_at, approval_requested_at,
        approval_expires_at, approval_checkpoint, approval_request)
     values ($1, $2, $3,
             case when $4::int is null then null else now() + make_interval(secs => $4::int) end,
             case when $2 = 'awaiting_approval' then now() end,
             case when $5::int is null then null else now() + make_interval(secs => $5::int) end,
             case when $2 = 'awaiting_approval' then '{}'::jsonb end,
             case when $2 = 'awaiting_approval' then '{}'::jsonb end)`,
    [
      taskId,
      fields.status,
      `occurrence-${occurrences}-aaaa`,
      fields.leaseExpiresInSeconds ?? null,
      fields.approvalExpiresInSeconds ?? null,
    ],
  );
}

async function insertAsset(
  tx: DatabaseAdapter,
  fields: {
    userId: string;
    conversationId: string | null;
    filename: string;
    origin?: string;
    temporaryChat?: boolean;
    deleted?: boolean;
    createdAt?: string;
  },
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.media_assets
       (user_id, conversation_id, kind, mime_type, storage_url, byte_size, metadata,
        temporary_chat, deleted_at, created_at)
     values ($1, $2, 'document', 'text/plain', $3, 12,
             jsonb_build_object('filename', $4::text, 'origin', $5::text),
             $6, case when $7 then now() end, coalesce($8::timestamptz, now()))
     returning id`,
    [
      fields.userId,
      fields.conversationId,
      `https://files.test/${fields.filename}`,
      fields.filename,
      fields.origin ?? 'generated',
      fields.temporaryChat ?? false,
      fields.deleted ?? false,
      fields.createdAt ?? null,
    ],
  );
  return row?.id as string;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('agent-bound runs, presence and outputs (0454)', () => {
  describe('a run started in an agent thread', () => {
    it('stores the agent, and a replay or later update cannot change it', async () => {
      const { createCloudAgentRun, transitionCloudAgentRun, listCloudAgentRunsForAgent } =
        await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const other = await insertAgent(tx, ALICE);
        const input = runInput(ALICE, { agentId: agent });

        const created = await createCloudAgentRun(tx, input);
        expect(created.agentId).toBe(agent);

        const replayed = await createCloudAgentRun(tx, { ...input, agentId: other });
        expect(replayed.id).toBe(created.id);
        expect(replayed.agentId).toBe(agent);

        await transitionCloudAgentRun(tx, {
          userId: ALICE,
          runId: created.id,
          state: 'completed',
        });
        const [stored] = await tx.query<{ agent_id: string | null }>(
          `select agent_id from public.cloud_agent_runs where id = $1`,
          [created.id],
        );
        expect(stored?.agent_id).toBe(agent);

        const listed = await listCloudAgentRunsForAgent(tx, { userId: ALICE, agentId: agent });
        expect(listed.runs.map((run) => run.id)).toEqual([created.id]);
        expect(listed.runs[0]?.agentId).toBe(agent);
      });
    });

    it('leaves a run with no agent unbound and out of every agent list', async () => {
      const { createCloudAgentRun, listCloudAgentRunsForAgent } =
        await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const created = await createCloudAgentRun(tx, runInput(ALICE));
        expect(created.agentId).toBeNull();
        expect(
          (await listCloudAgentRunsForAgent(tx, { userId: ALICE, agentId: agent })).runs,
        ).toEqual([]);
      });
    });

    it('stores no agent the person cannot see, and lists only the caller own runs', async () => {
      const { createCloudAgentRun, listCloudAgentRunsForAgent } =
        await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const bobsAgent = await insertAgent(tx, BOB);
        await asPerson(tx, ALICE);
        const created = await createCloudAgentRun(tx, runInput(ALICE, { agentId: bobsAgent }));
        expect(created.agentId).toBeNull();

        await asOwner(tx);
        const bobsRun = await createCloudAgentRun(tx, runInput(BOB, { agentId: bobsAgent }));
        await asPerson(tx, ALICE);
        expect(
          (await listCloudAgentRunsForAgent(tx, { userId: ALICE, agentId: bobsAgent })).runs,
        ).toEqual([]);
        await asPerson(tx, BOB);
        expect(
          (await listCloudAgentRunsForAgent(tx, { userId: BOB, agentId: bobsAgent })).runs.map(
            (run) => run.id,
          ),
        ).toEqual([bobsRun.id]);
      });
    });

    it('keeps the run, unbound, when its agent is deleted', async () => {
      const { createCloudAgentRun } = await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const created = await createCloudAgentRun(tx, runInput(ALICE, { agentId: agent }));
        await tx.execute(`delete from public.user_agents where id = $1`, [agent]);
        const [stored] = await tx.query<{ agent_id: string | null }>(
          `select agent_id from public.cloud_agent_runs where id = $1`,
          [created.id],
        );
        expect(stored).toEqual({ agent_id: null });
      });
    });
  });

  describe('the chat an agent schedule writes its runs into', () => {
    it('is hidden from the chat list, while a plain schedule chat and the agent thread stay', async () => {
      const { notAgentScheduleRunChatSql } =
        await import('@/lib/agents/schedule-run-chat-visibility');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const thread = await insertConversation(tx, ALICE, agent);
        const routineChat = await insertConversation(tx, ALICE, agent);
        const plainChat = await insertConversation(tx, ALICE, null);
        const routine = await insertScheduledTask(tx, ALICE, agent);
        const plain = await insertScheduledTask(tx, ALICE, null);
        await insertScheduleRun(tx, routine, { status: 'success' });
        await insertScheduleRun(tx, plain, { status: 'success' });
        await tx.execute(
          `update public.scheduled_task_runs set answer_conversation_id = $2 where task_id = $1`,
          [routine, routineChat],
        );
        await tx.execute(
          `update public.scheduled_task_runs set answer_conversation_id = $2 where task_id = $1`,
          [plain, plainChat],
        );

        const listed = await tx.query<{ id: string }>(
          `select id from public.web_conversations
            where user_id = $1 and ${notAgentScheduleRunChatSql('web_conversations')}`,
          [ALICE],
        );
        expect(listed.map((row) => row.id).sort()).toEqual([thread, plainChat].sort());
      });
    });
  });

  describe('what a run is named and whether it waits for review', () => {
    it('names each run of one thread by the prompt that started it', async () => {
      const { createCloudAgentRun, listCloudAgentRunsForAgent } =
        await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const conversation = await insertConversation(tx, ALICE, agent);
        const prompts = [
          ['Remember that I prefer metric units', '2026-11-30 10:00:00+00'],
          ['Which units do I prefer?', '2026-11-30 10:05:00+00'],
        ] as const;
        const runIds: string[] = [];
        for (const [content, at] of prompts) {
          await tx.execute(
            `insert into public.web_messages (conversation_id, role, content, created_at)
             values ($1, 'user', $2, $3::timestamptz)`,
            [conversation, content, at],
          );
          const run = await createCloudAgentRun(
            tx,
            runInput(ALICE, { agentId: agent, conversationId: conversation }),
          );
          await tx.execute(
            `update public.cloud_agent_runs set created_at = $2::timestamptz + interval '80 milliseconds'
              where id = $1`,
            [run.id, at],
          );
          runIds.push(run.id);
        }

        const listed = await listCloudAgentRunsForAgent(tx, { userId: ALICE, agentId: agent });
        const previews = new Map(listed.runs.map((run) => [run.id, run.conversationPreview]));
        expect(previews.get(runIds[0] as string)).toBe('Remember that I prefer metric units');
        expect(previews.get(runIds[1] as string)).toBe('Which units do I prefer?');
      });
    });

    it('is Idle after a reply the person watched, and Ready for review after background work', async () => {
      const { createCloudAgentRun, transitionCloudAgentRun, readAgentPresence } =
        await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const subject = { id: agent, status: 'active' as const };

        const reply = await createCloudAgentRun(tx, runInput(ALICE, { agentId: agent }));
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('working');
        await transitionCloudAgentRun(tx, {
          userId: ALICE,
          runId: reply.id,
          state: 'ready_for_review',
        });
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('idle');

        const work = await createCloudAgentRun(tx, {
          ...runInput(ALICE, { agentId: agent }),
          workMode: 'agiwork',
        });
        await transitionCloudAgentRun(tx, {
          userId: ALICE,
          runId: work.id,
          state: 'ready_for_review',
        });
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('ready_for_review');

        await createCloudAgentRun(tx, runInput(ALICE, { agentId: agent }));
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('working');
      });
    });
  });

  describe('presence', () => {
    it('is Working during a run and Idle after, in the same place a list reads it', async () => {
      const { createCloudAgentRun, transitionCloudAgentRun, readAgentPresence } =
        await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const subject = { id: agent, status: 'active' as const };
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('idle');

        const run = await createCloudAgentRun(tx, runInput(ALICE, { agentId: agent }));
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('working');

        await transitionCloudAgentRun(tx, {
          userId: ALICE,
          runId: run.id,
          state: 'awaiting_input',
        });
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('needs_input');

        await transitionCloudAgentRun(tx, { userId: ALICE, runId: run.id, state: 'completed' });
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('idle');
      });
    });

    it('is Needs input when a schedule run of the agent awaits approval, Idle after', async () => {
      const { readAgentPresence } = await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const task = await insertScheduledTask(tx, ALICE, agent);
        const subject = { id: agent, status: 'active' as const };

        await insertScheduleRun(tx, task, {
          status: 'awaiting_approval',
          approvalExpiresInSeconds: 600,
        });
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('needs_input');

        await tx.execute(
          `update public.scheduled_task_runs set status = 'success', approval_expires_at = null,
                  approval_requested_at = null, approval_checkpoint = null, approval_request = null
            where task_id = $1`,
          [task],
        );
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('idle');
      });
    });

    it('is Working while a schedule run holds its lease, and not once the lease or approval lapsed', async () => {
      const { readAgentPresence } = await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const task = await insertScheduledTask(tx, ALICE, agent);
        const subject = { id: agent, status: 'active' as const };

        await insertScheduleRun(tx, task, { status: 'running', leaseExpiresInSeconds: -60 });
        await insertScheduleRun(tx, task, {
          status: 'awaiting_approval',
          approvalExpiresInSeconds: -60,
        });
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('idle');

        await insertScheduleRun(tx, task, { status: 'running', leaseExpiresInSeconds: 300 });
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('working');
      });
    });

    it('reads one workspace at a time', async () => {
      const { readAgentPresence } = await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const [organization] = await tx.query<{ id: string }>(
          `insert into public.organizations (name, slug, created_by, owner_user_id, licensed_seats)
           values ('agent-runs-org', 'agent-runs-org', $1, $1, 5) returning id`,
          [ALICE],
        );
        const organizationId = organization?.id as string;
        const agent = await insertAgent(tx, ALICE);
        const task = await insertScheduledTask(tx, ALICE, agent);
        await tx.execute(`update public.scheduled_tasks set organization_id = $2 where id = $1`, [
          task,
          organizationId,
        ]);
        await insertScheduleRun(tx, task, { status: 'running', leaseExpiresInSeconds: 300 });
        const subject = { id: agent, status: 'active' as const };

        expect(await readAgentPresence(tx, ALICE, organizationId, subject)).toBe('working');
        expect(await readAgentPresence(tx, ALICE, null, subject)).toBe('idle');
      });
    });

    it('is Paused when the agent is paused, and counts only the agent own runs of this person', async () => {
      const { createCloudAgentRun, readAgentPresences } =
        await import('@/lib/services/cloud-agent-run-service');
      await rolledBack(async (tx) => {
        const busy = await insertAgent(tx, ALICE);
        const quiet = await insertAgent(tx, ALICE);
        const bobsAgent = await insertAgent(tx, BOB);
        await createCloudAgentRun(tx, runInput(ALICE, { agentId: busy }));
        await createCloudAgentRun(tx, runInput(BOB, { agentId: bobsAgent }));
        const bobsTask = await insertScheduledTask(tx, BOB, bobsAgent);
        await insertScheduleRun(tx, bobsTask, { status: 'running', leaseExpiresInSeconds: 300 });

        const presences = await readAgentPresences(tx, ALICE, null, [
          { id: busy, status: 'active' },
          { id: quiet, status: 'active' },
          { id: bobsAgent, status: 'active' },
        ]);
        expect(Object.fromEntries(presences)).toEqual({
          [busy]: 'working',
          [quiet]: 'idle',
          [bobsAgent]: 'idle',
        });

        const paused = await readAgentPresences(tx, ALICE, null, [{ id: busy, status: 'paused' }]);
        expect(paused.get(busy)).toBe('paused');
      });
    });
  });

  describe('outputs', () => {
    it('lists a file generated in the agent thread and none from a plain chat, newest first', async () => {
      const { listAgentOutputs } = await import('@/lib/services/agent-outputs-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const otherAgent = await insertAgent(tx, ALICE);
        const thread = await insertConversation(tx, ALICE, agent);
        const side = await insertConversation(tx, ALICE, agent);
        const plain = await insertConversation(tx, ALICE, null);
        const otherThread = await insertConversation(tx, ALICE, otherAgent);

        const older = await insertAsset(tx, {
          userId: ALICE,
          conversationId: thread,
          filename: 'older.txt',
          createdAt: '2026-11-01T10:00:00Z',
        });
        const newer = await insertAsset(tx, {
          userId: ALICE,
          conversationId: side,
          filename: 'newer.txt',
          createdAt: '2026-11-02T10:00:00Z',
        });
        await insertAsset(tx, { userId: ALICE, conversationId: plain, filename: 'plain.txt' });
        await insertAsset(tx, {
          userId: ALICE,
          conversationId: otherThread,
          filename: 'other.txt',
        });
        await insertAsset(tx, { userId: ALICE, conversationId: null, filename: 'orphan.txt' });

        const files = await listAgentOutputs(tx, {
          userId: ALICE,
          organizationId: null,
          agentId: agent,
        });
        expect(files.map((file) => [file.id, file.name])).toEqual([
          [newer, 'newer.txt'],
          [older, 'older.txt'],
        ]);
        expect(files[0]).toMatchObject({ mimeType: 'text/plain', byteSize: 12 });
      });
    });

    it('leaves out uploads, deleted files and temporary chats', async () => {
      const { listAgentOutputs } = await import('@/lib/services/agent-outputs-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const thread = await insertConversation(tx, ALICE, agent);
        const kept = await insertAsset(tx, {
          userId: ALICE,
          conversationId: thread,
          filename: 'kept.txt',
        });
        await insertAsset(tx, {
          userId: ALICE,
          conversationId: thread,
          filename: 'upload.txt',
          origin: 'upload',
        });
        await insertAsset(tx, {
          userId: ALICE,
          conversationId: thread,
          filename: 'uploaded.txt',
          origin: 'uploaded',
        });
        await insertAsset(tx, {
          userId: ALICE,
          conversationId: thread,
          filename: 'gone.txt',
          deleted: true,
        });
        await insertAsset(tx, {
          userId: ALICE,
          conversationId: thread,
          filename: 'private.txt',
          temporaryChat: true,
        });

        const files = await listAgentOutputs(tx, {
          userId: ALICE,
          organizationId: null,
          agentId: agent,
        });
        expect(files.map((file) => file.id)).toEqual([kept]);
      });
    });

    it('shows a person none of another person files in a shared agent', async () => {
      const { listAgentOutputs } = await import('@/lib/services/agent-outputs-service');
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, ALICE);
        const bobsThread = await insertConversation(tx, BOB, agent);
        await insertAsset(tx, { userId: BOB, conversationId: bobsThread, filename: 'bobs.txt' });

        const files = await listAgentOutputs(tx, {
          userId: ALICE,
          organizationId: null,
          agentId: agent,
        });
        expect(files).toEqual([]);
      });
    });
  });
});
