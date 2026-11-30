import { describe, expect, it, vi } from 'vitest';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  DEFAULT_AGENT_THREAD_SETTINGS,
  PERSONAL_ASSISTANT_ENTRY,
  PERSONAL_ASSISTANT_TEMPLATE_ID,
} from '@agiworkforce/cloud-contracts';

import {
  agentConfigOf,
  createAssistant,
  deleteAgent,
  getOrCreateAgentThread,
  listAgentThreadConversationIds,
  publishAgent,
  readAgentThread,
  readAgentThreadSettings,
  restoreAgentVersion,
  sameAgentConfig,
  setAgentStatus,
  shareAgent,
  transferAgent,
  updateAgentDraft,
  updateAgentThreadSettings,
} from '@/lib/services/custom-agent-service';
import { AGENT_ID, OWNER, TEAMMATE, agentConfig, agentRow } from './agent-fixtures';

const stops = vi.hoisted(() => ({ stopActiveAgentRuns: vi.fn() }));
vi.mock('@/lib/agents/agent-stop', () => ({
  stopActiveAgentRuns: stops.stopActiveAgentRuns,
}));

const CONVERSATION_ID = '0190a000-0000-7000-8000-0000000000c1';
const OTHER_CONVERSATION_ID = '0190a000-0000-7000-8000-0000000000c2';

interface Call {
  sql: string;
  params: unknown[];
}

type Handler = (sql: string, params: unknown[]) => unknown[] | undefined;

/**
 * A scripted database: each handler answers the statements it recognises, and
 * every statement is recorded in order. `transaction` runs on the same handle
 * and records the boundary, so a test can see what ran inside it.
 */
function scripted(...handlers: Handler[]) {
  const calls: Call[] = [];
  const respond = (sql: string, params: unknown[]): unknown[] => {
    calls.push({ sql, params });
    for (const handler of handlers) {
      const rows = handler(sql, params);
      if (rows !== undefined) return rows;
    }
    return [];
  };
  const db = {
    query: async (sql: string, params: unknown[] = []) => respond(sql, params),
    execute: async (sql: string, params: unknown[] = []) => {
      respond(sql, params);
      return 1;
    },
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      calls.push({ sql: 'begin', params: [] });
      const result = await fn(db);
      calls.push({ sql: 'commit', params: [] });
      return result;
    },
  };
  return { calls, db: db as unknown as DatabaseAdapter };
}

const reads =
  (row: ReturnType<typeof agentRow> | null): Handler =>
  (sql) =>
    sql.includes('from public.user_agents a') && sql.includes('where a.id = $1')
      ? row
        ? [row]
        : []
      : undefined;

const threadRow = (patch: Record<string, unknown> = {}) => ({
  agent_id: AGENT_ID,
  user_id: OWNER,
  conversation_id: CONVERSATION_ID,
  conversation_deleted: false,
  notify_level: 'needs_me',
  memory_enabled: true,
  uses_account_memory: true,
  ...patch,
});

describe('agentConfigOf and the approval level', () => {
  it('reads the approval level from its column', () => {
    expect(agentConfigOf(agentRow({ approval_policy: 'ask_every_time' })).approvalPolicy).toBe(
      'ask_every_time',
    );
    expect(agentConfigOf(agentRow()).approvalPolicy).toBeNull();
  });

  it('treats a config published before the field as the same as one that sets no level', () => {
    const { approvalPolicy: _omitted, ...before } = agentConfig({ approvalPolicy: null });
    expect(sameAgentConfig(agentConfig({ approvalPolicy: null }), before as never)).toBe(true);
    expect(
      sameAgentConfig(agentConfig({ approvalPolicy: 'ask_every_time' }), before as never),
    ).toBe(false);
  });

  it('refuses to publish when only the missing key differs, and publishes a real change', async () => {
    const { approvalPolicy: _omitted, ...before } = agentConfig();
    const same = scripted(reads(agentRow({ published_version: 1, published_config: before })));
    await expect(publishAgent(same.db, OWNER, AGENT_ID, null)).rejects.toThrow(
      'There are no changes to publish.',
    );
    const changed = scripted(
      reads(
        agentRow(
          { published_version: 1, published_config: before, approval_policy: 'ask_every_time' },
          {},
        ),
      ),
      (sql) => (sql.includes('max(v.version)') ? [{ version: 1 }] : undefined),
    );
    await publishAgent(changed.db, OWNER, AGENT_ID, null);
    const insert = changed.calls.find((call) =>
      call.sql.includes('insert into public.user_agent_versions'),
    );
    expect(JSON.parse(insert?.params[2] as string)).toMatchObject({
      approvalPolicy: 'ask_every_time',
    });
  });

  it('clears the level when an older version, written before the field, is restored', async () => {
    const { approvalPolicy: _omitted, ...before } = agentConfig();
    const { calls, db } = scripted(reads(agentRow({ approval_policy: 'autonomous' })), (sql) =>
      sql.includes('from public.user_agent_versions v') ? [{ config: before }] : undefined,
    );
    await restoreAgentVersion(db, OWNER, AGENT_ID, 1);
    const update = calls.find((call) => call.sql.startsWith('update public.user_agents set'));
    expect(update?.sql).toContain('approval_policy = ');
    expect(update?.params).toContain(null);
  });

  it('writes the level the owner picks', async () => {
    const { calls, db } = scripted(reads(agentRow()));
    await updateAgentDraft(db, OWNER, AGENT_ID, { approvalPolicy: 'auto_approve_read_only' });
    const update = calls.find((call) => call.sql.startsWith('update public.user_agents set'));
    expect(update?.sql).toContain('approval_policy = $2');
    expect(update?.params).toEqual([AGENT_ID, 'auto_approve_read_only', OWNER]);
  });
});

describe('createAssistant', () => {
  const assistant = agentRow({
    kind: 'assistant',
    template_id: PERSONAL_ASSISTANT_TEMPLATE_ID,
    name: PERSONAL_ASSISTANT_ENTRY.name,
  });
  const inserted: Handler = (sql) =>
    sql.includes('insert into public.user_agents') ? [{ id: AGENT_ID }] : undefined;

  it('creates the assistant once from the catalog entry, private and as the assistant kind', async () => {
    const { calls, db } = scripted(inserted, reads(assistant));
    const result = await createAssistant(db, OWNER, null);
    expect(result).toMatchObject({ created: true, agent: { id: AGENT_ID } });
    const insert = calls.find((call) => call.sql.includes('insert into public.user_agents'));
    expect(insert?.sql).toContain('kind');
    expect(insert?.sql).toContain('template_id');
    expect(insert?.params).toContain('assistant');
    expect(insert?.params).toContain(PERSONAL_ASSISTANT_TEMPLATE_ID);
    expect(insert?.params).toContain(PERSONAL_ASSISTANT_ENTRY.name);
    expect(insert?.params).toContain(PERSONAL_ASSISTANT_ENTRY.instructions);
    expect(insert?.sql).not.toContain('visibility');
  });

  it('returns the assistant it already made, whatever the person renamed it, without a second insert', async () => {
    const renamed = agentRow({ kind: 'assistant', name: 'Ada' });
    const { calls, db } = scripted((sql) =>
      sql.includes("a.kind = 'assistant'") ? [renamed] : undefined,
    );
    const result = await createAssistant(db, OWNER, null);
    expect(result).toMatchObject({ created: false, agent: { name: 'Ada' } });
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
    const lookup = calls[0];
    expect(lookup?.sql).toContain("a.status <> 'retired'");
    expect(lookup?.params).toEqual([OWNER, null]);
  });

  it('returns the winner when a concurrent create took the one-assistant slot first', async () => {
    let lookups = 0;
    const { db } = scripted(
      (sql) => {
        if (!sql.includes("a.kind = 'assistant'")) return undefined;
        lookups += 1;
        return lookups === 1 ? [] : [assistant];
      },
      (sql) => {
        if (!sql.includes('insert into public.user_agents')) return undefined;
        throw Object.assign(new Error('duplicate key'), { code: '23505' });
      },
    );
    const result = await createAssistant(db, OWNER, null);
    expect(result).toMatchObject({ created: false, agent: { id: AGENT_ID } });
  });

  it('does not swallow a failure that is not the one-assistant index', async () => {
    const { db } = scripted((sql) => {
      if (!sql.includes('insert into public.user_agents')) return undefined;
      throw new Error('connection reset');
    });
    await expect(createAssistant(db, OWNER, null)).rejects.toThrow('connection reset');
  });

  it('makes a new assistant when the only one is retired, because the index counts only active ones', async () => {
    const { calls, db } = scripted(inserted, reads(assistant));
    await createAssistant(db, OWNER, null);
    expect(calls[0]?.sql).toContain("a.status <> 'retired'");
    expect(calls.some((call) => call.sql.includes('insert into public.user_agents'))).toBe(true);
  });

  it('keeps the assistant private and in one place: no sharing, no transfer', async () => {
    const { db } = scripted(reads(assistant));
    await expect(
      shareAgent(db, OWNER, AGENT_ID, { visibility: 'workspace', userIds: [] }),
    ).rejects.toThrow('Your assistant stays private.');
    await expect(transferAgent(db, OWNER, AGENT_ID, TEAMMATE)).rejects.toThrow(
      'Your assistant stays with you.',
    );
  });

  it('says so when bringing back a retired assistant would make a second active one', async () => {
    const { db } = scripted(
      reads(agentRow({ kind: 'assistant', status: 'retired', retired_at: '2026-11-01T00:00:00Z' })),
      (sql) => {
        if (!sql.startsWith('update public.user_agents')) return undefined;
        throw Object.assign(new Error('duplicate key'), { code: '23505' });
      },
    );
    await expect(setAgentStatus(db, OWNER, AGENT_ID, 'active')).rejects.toThrow(
      'You already have an assistant.',
    );
  });
});

describe('getOrCreateAgentThread', () => {
  it('returns the existing thread without creating a conversation', async () => {
    const { calls, db } = scripted(reads(agentRow()), (sql) =>
      sql.includes('from public.user_agent_threads t') ? [threadRow()] : undefined,
    );
    const thread = await getOrCreateAgentThread(db, AGENT_ID, OWNER);
    expect(thread).toEqual({
      agentId: AGENT_ID,
      conversationId: CONVERSATION_ID,
      settings: DEFAULT_AGENT_THREAD_SETTINGS,
    });
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
  });

  it('creates the conversation in the agent’s workspace and the thread row in one transaction', async () => {
    const { calls, db } = scripted(
      reads(agentRow()),
      (sql) =>
        sql.includes('insert into public.web_conversations')
          ? [{ id: CONVERSATION_ID }]
          : undefined,
      (sql) =>
        sql.includes('insert into public.user_agent_threads')
          ? [threadRow({ conversation_deleted: undefined })]
          : undefined,
    );
    const thread = await getOrCreateAgentThread(db, AGENT_ID, OWNER);
    expect(thread.conversationId).toBe(CONVERSATION_ID);
    const sqls = calls.map((call) => call.sql);
    const begin = sqls.indexOf('begin');
    const lock = sqls.findIndex((sql) => sql.includes('pg_advisory_xact_lock'));
    const conversation = sqls.findIndex((sql) =>
      sql.includes('insert into public.web_conversations'),
    );
    const row = sqls.findIndex((sql) => sql.includes('insert into public.user_agent_threads'));
    const commit = sqls.indexOf('commit');
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(begin).toBeLessThan(lock);
    expect(lock).toBeLessThan(conversation);
    expect(conversation).toBeLessThan(row);
    expect(row).toBeLessThan(commit);
    expect(calls[conversation]?.params).toEqual([
      OWNER,
      agentRow().organization_id,
      agentRow().name,
      AGENT_ID,
    ]);
  });

  it('reads the thread again under the lock, so two first opens make one conversation', async () => {
    let reads = 0;
    const { calls, db } = scripted((sql) => {
      if (sql.includes('from public.user_agents a') && sql.includes('where a.id = $1')) {
        return [agentRow()];
      }
      if (sql.includes('from public.user_agent_threads t')) {
        reads += 1;
        return reads === 1 ? [] : [threadRow()];
      }
      return undefined;
    });
    const thread = await getOrCreateAgentThread(db, AGENT_ID, OWNER);
    expect(thread.conversationId).toBe(CONVERSATION_ID);
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
  });

  it('gives a thread whose conversation was deleted a new conversation and keeps the person’s choices', async () => {
    const { calls, db } = scripted(
      reads(agentRow()),
      (sql) =>
        sql.includes('from public.user_agent_threads t')
          ? [threadRow({ conversation_deleted: true, notify_level: 'off' })]
          : undefined,
      (sql) =>
        sql.includes('insert into public.web_conversations')
          ? [{ id: OTHER_CONVERSATION_ID }]
          : undefined,
    );
    const thread = await getOrCreateAgentThread(db, AGENT_ID, OWNER);
    expect(thread).toMatchObject({
      conversationId: OTHER_CONVERSATION_ID,
      settings: { notifyLevel: 'off' },
    });
    const repoint = calls.find((call) => call.sql.startsWith('update public.user_agent_threads'));
    expect(repoint?.params).toEqual([AGENT_ID, OWNER, OTHER_CONVERSATION_ID]);
  });

  it('refuses an agent the person cannot read and one they can only see unpublished', async () => {
    await expect(getOrCreateAgentThread(scripted(reads(null)).db, AGENT_ID, OWNER)).rejects.toThrow(
      'Agent not found',
    );
    await expect(
      getOrCreateAgentThread(scripted(reads(agentRow())).db, AGENT_ID, TEAMMATE),
    ).rejects.toThrow('Agent not found');
  });

  it('opens no new thread with a retired agent, but still returns the one it has', async () => {
    const retired = agentRow({ status: 'retired', retired_at: '2026-11-01T00:00:00Z' });
    await expect(
      getOrCreateAgentThread(scripted(reads(retired)).db, AGENT_ID, OWNER),
    ).rejects.toThrow('This agent is retired.');
    const { db } = scripted(reads(retired), (sql) =>
      sql.includes('from public.user_agent_threads t') ? [threadRow()] : undefined,
    );
    await expect(getOrCreateAgentThread(db, AGENT_ID, OWNER)).resolves.toMatchObject({
      conversationId: CONVERSATION_ID,
    });
  });

  it('gives a member of a shared agent a thread of their own', async () => {
    const shared = agentRow(
      { visibility: 'workspace', published_version: 1, published_config: agentConfig() },
      {},
    );
    const { calls, db } = scripted(
      reads(shared),
      (sql) =>
        sql.includes('insert into public.web_conversations')
          ? [{ id: OTHER_CONVERSATION_ID }]
          : undefined,
      (sql, params) =>
        sql.includes('insert into public.user_agent_threads')
          ? [threadRow({ user_id: params[1], conversation_id: OTHER_CONVERSATION_ID })]
          : undefined,
    );
    const thread = await getOrCreateAgentThread(db, AGENT_ID, TEAMMATE);
    expect(thread.conversationId).toBe(OTHER_CONVERSATION_ID);
    const conversation = calls.find((call) =>
      call.sql.includes('insert into public.web_conversations'),
    );
    expect(conversation?.params[0]).toBe(TEAMMATE);
  });
});

describe('thread settings', () => {
  it('reads a person’s settings, or the defaults when they have no thread yet', async () => {
    const none = scripted();
    expect(await readAgentThreadSettings(none.db, AGENT_ID, OWNER)).toEqual(
      DEFAULT_AGENT_THREAD_SETTINGS,
    );
    expect(await readAgentThread(none.db, AGENT_ID, OWNER)).toBeNull();
    const some = scripted((sql) =>
      sql.includes('from public.user_agent_threads t')
        ? [threadRow({ memory_enabled: false, uses_account_memory: false })]
        : undefined,
    );
    expect(await readAgentThreadSettings(some.db, AGENT_ID, OWNER)).toEqual({
      notifyLevel: 'needs_me',
      memoryEnabled: false,
      usesAccountMemory: false,
    });
    expect(some.calls[0]?.params).toEqual([AGENT_ID, OWNER]);
  });

  it('changes only the caller’s row and only the fields given', async () => {
    const { calls, db } = scripted(
      reads(agentRow()),
      (sql) => (sql.includes('from public.user_agent_threads t') ? [threadRow()] : undefined),
      (sql) =>
        sql.startsWith('update public.user_agent_threads')
          ? [threadRow({ notify_level: 'all', memory_enabled: false })]
          : undefined,
    );
    const thread = await updateAgentThreadSettings(db, AGENT_ID, OWNER, {
      notifyLevel: 'all',
      memoryEnabled: false,
    });
    expect(thread.settings).toEqual({
      notifyLevel: 'all',
      memoryEnabled: false,
      usesAccountMemory: true,
    });
    const update = calls.find((call) => call.sql.startsWith('update public.user_agent_threads'));
    expect(update?.sql).toContain('notify_level = $3');
    expect(update?.sql).toContain('memory_enabled = $4');
    expect(update?.sql.split('returning')[0]).not.toContain('uses_account_memory');
    expect(update?.sql).toContain('where t.agent_id = $1 and t.user_id = $2');
    expect(update?.params).toEqual([AGENT_ID, OWNER, 'all', false]);
  });

  it('changes nothing for an empty patch', async () => {
    const { calls, db } = scripted(reads(agentRow()), (sql) =>
      sql.includes('from public.user_agent_threads t') ? [threadRow()] : undefined,
    );
    await updateAgentThreadSettings(db, AGENT_ID, OWNER, {});
    expect(calls.some((call) => call.sql.startsWith('update public.user_agent_threads'))).toBe(
      false,
    );
  });

  it('lists the person’s thread conversations for a set of agents in one query', async () => {
    const { calls, db } = scripted((sql) =>
      sql.includes('from public.user_agent_threads')
        ? [{ agent_id: AGENT_ID, conversation_id: CONVERSATION_ID }]
        : undefined,
    );
    const map = await listAgentThreadConversationIds(db, OWNER, [AGENT_ID]);
    expect(map.get(AGENT_ID)).toBe(CONVERSATION_ID);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.params).toEqual([OWNER, [AGENT_ID]]);
    expect((await listAgentThreadConversationIds(scripted().db, OWNER, [])).size).toBe(0);
  });
});

describe('deleteAgent', () => {
  it('stops every active run first, then deletes the row inside one transaction', async () => {
    const order: string[] = [];
    stops.stopActiveAgentRuns.mockImplementation(async () => {
      order.push('stop');
      return { cloudRuns: 0, scheduleRuns: 0 };
    });
    const { calls, db } = scripted(reads(agentRow()), (sql) => {
      if (sql.includes('delete from public.user_agents')) order.push('delete');
      return undefined;
    });
    const service = scripted();
    await deleteAgent(db, OWNER, AGENT_ID, service.db);
    expect(order).toEqual(['stop', 'delete']);
    expect(stops.stopActiveAgentRuns).toHaveBeenCalledWith(service.db, AGENT_ID);
    const sqls = calls.map((call) => call.sql);
    const remove = sqls.findIndex((sql) => sql.includes('delete from public.user_agents'));
    expect(sqls.indexOf('begin')).toBeLessThan(remove);
    expect(remove).toBeLessThan(sqls.indexOf('commit'));
    expect(calls[remove]?.params).toEqual([AGENT_ID, OWNER]);
    expect(sqls.some((sql) => sql.includes('user_memories'))).toBe(false);
  });

  it('deletes nothing and stops nothing when the caller does not own the agent', async () => {
    stops.stopActiveAgentRuns.mockClear();
    const { calls, db } = scripted(reads(agentRow()));
    await expect(deleteAgent(db, TEAMMATE, AGENT_ID, scripted().db)).rejects.toThrow(
      'Only the agent’s owner can change it.',
    );
    expect(calls.some((call) => call.sql.includes('delete from'))).toBe(false);
    expect(stops.stopActiveAgentRuns).not.toHaveBeenCalled();
  });

  it('does not delete the agent when its runs could not be stopped', async () => {
    stops.stopActiveAgentRuns.mockRejectedValueOnce(new Error('database unavailable'));
    const { calls, db } = scripted(reads(agentRow()));
    await expect(deleteAgent(db, OWNER, AGENT_ID, scripted().db)).rejects.toThrow(
      'database unavailable',
    );
    expect(calls.some((call) => call.sql.includes('delete from'))).toBe(false);
  });
});

describe('changing the model keeps the thread, memory and runs (R30)', () => {
  it('changes only the agent row when the model goes from Auto to a named model and back', async () => {
    const { calls, db } = scripted(reads(agentRow()));
    await updateAgentDraft(db, OWNER, AGENT_ID, { model: 'auto' });
    await updateAgentDraft(db, OWNER, AGENT_ID, { model: null });
    const writes = calls.filter((call) => !call.sql.includes('select'));
    expect(writes.length).toBeGreaterThan(0);
    for (const write of writes) {
      expect(write.sql.startsWith('update public.user_agents set')).toBe(true);
    }
  });
});
