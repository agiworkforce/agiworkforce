import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { LOCAL_MODEL_ID_PREFIX } from '@agiworkforce/local-runtime-contract';

vi.mock('server-only', () => ({}));

import { writeScheduleRunIntoChat } from './schedule-run-chat';

const TARGET = {
  userId: 'user-1',
  organizationId: '11111111-1111-4111-8111-111111111111',
  taskId: 'task-1',
  runId: 'run-1',
};

interface FakeState {
  run: {
    status: string;
    answer_conversation_id: string | null;
    result: Record<string, unknown> | null;
  };
  task: {
    name: string;
    prompt: string | null;
    answer_conversation_id: string | null;
    paused_reason: string | null;
    model: string | null;
    agent_id: string | null;
  } | null;
  reusable: { id: string; active_leaf_message_id: string | null } | null;
  readsInLine?: boolean;
  lastTurn?: string | null;
  failOn?: string;
}

interface Recorded {
  sql: string;
  params: unknown[];
}

function fakeDb(state: FakeState) {
  const calls: Recorded[] = [];
  let messageSeq = 0;
  let inTransaction = false;
  const tx: DatabaseAdapter = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (state.failOn && sql.includes(state.failOn)) throw new Error('insert refused');
      if (sql.includes('from scheduled_task_runs')) return [state.run];
      if (sql.includes('from scheduled_tasks')) return state.task ? [state.task] : [];
      if (sql.includes('from web_conversations conversation')) {
        return state.reusable ? [state.reusable] : [];
      }
      if (sql.includes('insert into web_conversations')) return [{ id: 'conv-new' }];
      if (sql.includes('insert into web_messages')) return [{ id: `msg-${++messageSeq}` }];
      if (sql.includes('with recursive newest_child')) {
        const [conversations, ends] = params as [string[], string[]];
        return conversations.map((id, index) => ({ conversation_id: id, id: ends[index] }));
      }
      if (sql.includes('as in_line')) return [{ in_line: state.readsInLine ?? false }];
      if (sql.includes('set parent_id = line_end.id')) {
        return state.lastTurn ? [{ id: state.lastTurn }] : [];
      }
      throw new Error(`unexpected query: ${sql}`);
    }),
    execute: vi.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return 1;
    }),
    transaction: vi.fn(async () => {
      throw new Error('a transaction handle refuses a nested transaction');
    }),
    withUser: vi.fn(),
    dispose: vi.fn(),
  } as unknown as DatabaseAdapter;
  const db = {
    query: vi.fn(async () => {
      throw new Error('writes must run inside the transaction');
    }),
    execute: vi.fn(async () => {
      throw new Error('writes must run inside the transaction');
    }),
    transaction: vi.fn(async <T>(callback: (handle: DatabaseAdapter) => Promise<T>) => {
      if (inTransaction) throw new Error('nested transaction');
      inTransaction = true;
      try {
        return await callback(tx);
      } finally {
        inTransaction = false;
      }
    }),
    withUser: vi.fn(),
    dispose: vi.fn(),
  } as unknown as DatabaseAdapter;
  const messages = () =>
    calls
      .filter((call) => call.sql.includes('insert into web_messages'))
      .map((call) => ({
        conversationId: call.params[0],
        role: call.params[1],
        content: call.params[2],
        model: call.params[3],
        metadata: JSON.parse(String(call.params[4])),
        parentId: call.params[5],
      }));
  const writes = (fragment: string) => calls.filter((call) => call.sql.includes(fragment));
  return { db, calls, messages, writes };
}

const freshTask = {
  name: 'Morning brief',
  prompt: 'Summarize my day',
  answer_conversation_id: null,
  paused_reason: null,
  model: 'model-from-task',
  agent_id: null,
};

describe('writeScheduleRunIntoChat', () => {
  it('starts one chat for the task on its first answer and writes the run into it', async () => {
    const fake = fakeDb({
      run: {
        status: 'success',
        answer_conversation_id: null,
        result: { text: 'Three things today.', model: 'model-a' },
      },
      task: freshTask,
      reusable: null,
    });

    await expect(writeScheduleRunIntoChat(fake.db, TARGET)).resolves.toBe('conv-new');

    const [created] = fake.writes('insert into web_conversations');
    expect(created?.sql).toContain('activated_at');
    expect(created?.params).toEqual([
      'user-1',
      TARGET.organizationId,
      'Morning brief',
      'model-from-task',
      null,
    ]);
    const [bound] = fake.writes('update scheduled_tasks');
    expect(bound?.sql).toContain('set answer_conversation_id = $1');
    expect(bound?.params).toEqual(['conv-new', 'task-1', 'user-1', TARGET.organizationId]);

    expect(fake.messages()).toEqual([
      {
        conversationId: 'conv-new',
        role: 'user',
        content: 'Summarize my day',
        model: null,
        metadata: { scheduledRun: { taskId: 'task-1', runId: 'run-1' } },
        parentId: null,
      },
      {
        conversationId: 'conv-new',
        role: 'assistant',
        content: 'Three things today.',
        model: 'model-a',
        metadata: { scheduledRun: { taskId: 'task-1', runId: 'run-1' } },
        parentId: 'msg-1',
      },
    ]);
    const [leaf] = fake.writes('set active_leaf_message_id');
    expect(leaf?.params[0]).toBe('msg-2');
    const [linked] = fake.writes('update scheduled_task_runs');
    expect(linked?.params).toEqual(['conv-new', 'run-1', 'task-1']);
  });

  it("carries the agent on the chat of an agent-bound run, so the run's files list under its Outputs", async () => {
    const AGENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Answer.' } },
      task: { ...freshTask, agent_id: AGENT },
      reusable: null,
    });

    await writeScheduleRunIntoChat(fake.db, TARGET);

    const [created] = fake.writes('insert into web_conversations');
    expect(created?.sql).toContain('agent_id');
    expect(created?.params[4]).toBe(AGENT);
  });

  it('puts an existing task chat under the agent the task is now bound to', async () => {
    const AGENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Answer.' } },
      task: { ...freshTask, answer_conversation_id: 'conv-task', agent_id: AGENT },
      reusable: { id: 'conv-task', active_leaf_message_id: 'msg-earlier' },
    });

    await writeScheduleRunIntoChat(fake.db, TARGET);

    const [touched] = fake.writes('set updated_at = now(),');
    expect(touched?.sql).toContain('agent_id = $5');
    expect(touched?.params[4]).toBe(AGENT);
  });

  it('keeps the task chat out of the project, so a run never reads its own answers back as project context', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Answer.' } },
      task: freshTask,
      reusable: null,
    });

    await writeScheduleRunIntoChat(fake.db, TARGET);

    const touched = fake.calls.map((call) => call.sql).join('\n');
    expect(touched).not.toContain('project_id');
  });

  it('gives the task chat the model the runs use, filling it on a chat that has none', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Answer.' } },
      task: { ...freshTask, answer_conversation_id: 'conv-task' },
      reusable: { id: 'conv-task', active_leaf_message_id: 'msg-earlier' },
    });

    await writeScheduleRunIntoChat(fake.db, TARGET);

    const [touched] = fake.writes('set updated_at = now(),');
    expect(touched?.sql).toContain('model = coalesce(model, $4)');
    expect(touched?.params[3]).toBe('model-from-task');
  });

  it('appends a later run to the same chat after its current answer', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Second day.' } },
      task: { ...freshTask, answer_conversation_id: 'conv-task' },
      reusable: { id: 'conv-task', active_leaf_message_id: 'msg-earlier' },
    });

    await expect(writeScheduleRunIntoChat(fake.db, TARGET)).resolves.toBe('conv-task');

    expect(fake.writes('insert into web_conversations')).toHaveLength(0);
    expect(fake.writes('update scheduled_tasks')).toHaveLength(0);
    const [question, answer] = fake.messages();
    expect(question).toMatchObject({ conversationId: 'conv-task', parentId: 'msg-earlier' });
    expect(answer).toMatchObject({ role: 'assistant', content: 'Second day.', parentId: 'msg-1' });
  });

  it('continues a chat the person kept talking in without a recorded leaf from its last row', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Update.' } },
      task: { ...freshTask, answer_conversation_id: 'conv-task' },
      reusable: { id: 'conv-task', active_leaf_message_id: null },
      readsInLine: true,
      lastTurn: 'msg-last',
    });

    await writeScheduleRunIntoChat(fake.db, TARGET);

    expect(fake.writes('set parent_id = line_end.id')).toHaveLength(1);
    expect(fake.messages()[0]).toMatchObject({ parentId: 'msg-last' });
  });

  it('never writes into a chat that is deleted, temporary or holds answers from a device model', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Fresh answer.' } },
      task: { ...freshTask, answer_conversation_id: 'conv-local' },
      reusable: null,
    });

    await expect(writeScheduleRunIntoChat(fake.db, TARGET)).resolves.toBe('conv-new');

    const [probe] = fake.calls.filter((call) =>
      call.sql.includes('from web_conversations conversation'),
    );
    expect(probe?.sql).toContain('conversation.deleted_at is null');
    expect(probe?.sql).toContain('conversation.archived = false');
    expect(probe?.sql).toContain('coalesce(conversation.is_temporary, false) = false');
    expect(probe?.sql).toContain('message.deleted_at is null');
    expect(probe?.sql).toContain("message.metadata->>'privacyMode' = 'local'");
    expect(probe?.sql).toContain('starts_with(coalesce(message.model');
    expect(probe?.params).toEqual([
      'conv-local',
      'user-1',
      TARGET.organizationId,
      LOCAL_MODEL_ID_PREFIX,
    ]);
    expect(fake.messages().every((message) => message.conversationId === 'conv-new')).toBe(true);
    expect(fake.writes('update scheduled_tasks')[0]?.params).toEqual([
      'conv-new',
      'task-1',
      'user-1',
      TARGET.organizationId,
    ]);
  });

  it('starts no new chat for a run that finishes after its task was paused for a removed chat', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Late answer.' } },
      task: { ...freshTask, answer_conversation_id: 'conv-deleted', paused_reason: 'chat_removed' },
      reusable: null,
    });

    await expect(writeScheduleRunIntoChat(fake.db, TARGET)).resolves.toBeNull();
    expect(fake.writes('insert into web_conversations')).toHaveLength(0);
    expect(fake.messages()).toHaveLength(0);
    expect(fake.writes('update scheduled_tasks')).toHaveLength(0);
  });

  it('returns the chat a replayed run already wrote into without writing it twice', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: 'conv-task', result: { text: 'Done.' } },
      task: freshTask,
      reusable: null,
    });

    await expect(writeScheduleRunIntoChat(fake.db, TARGET)).resolves.toBe('conv-task');
    expect(fake.messages()).toHaveLength(0);
    expect(fake.writes('insert into web_conversations')).toHaveLength(0);
  });

  it.each([
    ['a failed run', { status: 'failed', answer_conversation_id: null, result: null }],
    [
      'a run with no answer text',
      { status: 'success', answer_conversation_id: null, result: { text: '   ' } },
    ],
  ])('writes nothing for %s', async (_label, run) => {
    const fake = fakeDb({ run, task: freshTask, reusable: null });

    await expect(writeScheduleRunIntoChat(fake.db, TARGET)).resolves.toBeNull();
    expect(fake.messages()).toHaveLength(0);
    expect(fake.writes('insert into web_conversations')).toHaveLength(0);
  });

  it('keeps the run as finalized when the chat cannot be written', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Answer.' } },
      task: freshTask,
      reusable: null,
      failOn: 'insert into web_messages',
    });

    await expect(writeScheduleRunIntoChat(fake.db, TARGET)).resolves.toBeNull();
    expect(fake.writes('update scheduled_task_runs')).toHaveLength(0);
  });

  it('reserves, charges and counts nothing: the run was billed when it ran', async () => {
    const fake = fakeDb({
      run: { status: 'success', answer_conversation_id: null, result: { text: 'Answer.' } },
      task: freshTask,
      reusable: null,
    });

    await writeScheduleRunIntoChat(fake.db, TARGET);

    const touched = fake.calls.map((call) => call.sql).join('\n');
    expect(touched).not.toMatch(/managed_usage|free_daily|credit|reservation/i);
    // The agent a task is bound to goes on its chat, and on nothing that bills or counts.
    const writing = fake.calls.filter(
      (call) => call.sql.includes('agent_id') && !/^\s*select/i.test(call.sql),
    );
    expect(writing.length).toBeGreaterThan(0);
    for (const call of writing) expect(call.sql).toMatch(/web_conversations/);
  });
});
