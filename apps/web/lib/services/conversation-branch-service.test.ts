import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { jsonbObjectSql } from '@/lib/server/jsonb-object-merge';
type ScanModule0 = typeof import('@/lib/services/tier-unit-quota-service');

vi.mock('server-only', () => ({}));

const assertFreeDailyAllowance = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  assertFreeDailyAllowance,
}));

const { forkConversation, listConversationBranchGroups } =
  await import('./conversation-branch-service');
const { FreeDailyLimitError, freeDailyLimitError } =
  await import('@/lib/services/tier-unit-quota-service');

const sourceConversation = {
  id: '0190a000-0000-7000-8000-0000000000aa',
  title: 'Source chat',
  model: 'auto',
  selected_route_id: 'auto',
  organization_id: null,
  project_id: null,
  pinned: false,
  starred: false,
  archived: false,
  is_temporary: false,
  created_at: '2026-07-30T00:00:00.000Z',
  updated_at: '2026-07-30T00:00:00.000Z',
};

function adapter() {
  const query = vi.fn();
  const execute = vi.fn();
  const db = {
    query,
    execute,
    transaction: vi.fn(async (run: (tx: DatabaseAdapter) => Promise<unknown>) => run(db)),
  } as unknown as DatabaseAdapter;
  return { db, query, execute };
}

describe('conversation branch service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps an owned source fork into one message-level sibling group', async () => {
    const { db, query } = adapter();
    query.mockResolvedValueOnce([{ id: sourceConversation.id }]).mockResolvedValueOnce([
      {
        local_message_id: '0190a000-0000-7000-8000-0000000000bb',
        source_conversation_id: sourceConversation.id,
        branch_point_message_id: '0190a000-0000-7000-8000-0000000000bb',
        source_title: 'Source chat',
        target_conversation_id: '0190a000-0000-7000-8000-0000000000cc',
        target_title: 'Source chat (branch)',
        branch_created_at: '2026-07-30T00:01:00.000Z',
      },
    ]);

    await expect(
      listConversationBranchGroups(db, 'user-1', sourceConversation.id),
    ).resolves.toEqual([
      {
        messageId: '0190a000-0000-7000-8000-0000000000bb',
        activeConversationId: sourceConversation.id,
        branches: [
          { conversationId: sourceConversation.id, title: 'Source chat' },
          {
            conversationId: '0190a000-0000-7000-8000-0000000000cc',
            title: 'Source chat (branch)',
          },
        ],
      },
    ]);

    const [groupSql, groupParams] = query.mock.calls[1]!;
    expect(groupSql).toContain('active_map.target_message_id');
    expect(groupSql).toContain('branch.user_id = $2');
    expect(groupSql).toContain('source.user_id = $2');
    expect(groupSql).toContain('target.user_id = $2');
    expect(groupParams).toEqual([sourceConversation.id, 'user-1']);
  });

  it('rejects a conversation outside the authenticated owner scope', async () => {
    const { db, query } = adapter();
    query.mockResolvedValueOnce([]);

    await expect(listConversationBranchGroups(db, 'user-1', sourceConversation.id)).rejects.toThrow(
      'Conversation not found',
    );
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('creates the target, relation, copied messages, and id map in one transaction', async () => {
    const { db, query, execute } = adapter();
    const targetConversation = {
      ...sourceConversation,
      id: '0190a000-0000-7000-8000-0000000000dd',
      title: 'Source chat (branch)',
    };
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([sourceConversation])
      .mockResolvedValueOnce([{ id: '0190a000-0000-7000-8000-0000000000bb' }])
      .mockResolvedValueOnce([{ sibling_count: 0, group_count: 0 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([targetConversation])
      .mockResolvedValueOnce([
        {
          source_message_id: '0190a000-0000-7000-8000-0000000000aa',
          id: '0190a000-0000-7000-8000-0000000000e1',
          role: 'user',
          content: 'hello',
        },
        {
          source_message_id: '0190a000-0000-7000-8000-0000000000bb',
          id: '0190a000-0000-7000-8000-0000000000e2',
          role: 'assistant',
          content: 'hi',
        },
      ]);
    execute.mockResolvedValue(1);

    await expect(
      forkConversation(db, 'user-1', {
        sourceConversationId: sourceConversation.id,
        messageId: '0190a000-0000-7000-8000-0000000000bb',
        requestId: targetConversation.id,
      }),
    ).resolves.toEqual(targetConversation);

    expect(db.transaction).toHaveBeenCalledOnce();
    expect(query.mock.calls[1]![0]).toContain('for update');
    expect(query.mock.calls[0]![0]).toContain('target.organization_id');
    expect(query.mock.calls[0]![0]).toContain('target.selected_route_id');
    expect(query.mock.calls[1]![0]).toContain('selected_route_id');
    const [targetSql, targetParams] = query.mock.calls[5]!;
    expect(targetSql).toContain('returning id,');
    expect(targetSql).toContain('organization_id');
    expect(targetSql).toContain('selected_route_id');
    expect(targetParams[7]).toBe(sourceConversation.selected_route_id ?? null);
    const [relationSql, relationParams] = execute.mock.calls[0]!;
    expect(relationSql).toContain('insert into public.conversation_branches');
    expect(relationParams).toEqual([
      targetConversation.id,
      sourceConversation.id,
      '0190a000-0000-7000-8000-0000000000bb',
      'user-1',
    ]);

    const [copySql, copyParams] = query.mock.calls[6]!;
    expect(copySql).toContain('row_number() over');
    expect(copySql).toContain('with recursive lineage');
    expect(copySql).toContain('ancestor.id = lineage.parent_id');
    expect(copySql).toContain('source.user_id = $4');
    expect(copySql).toMatch(
      /not thread_state\.has_variants\s+or source_message\.id in \(select id from lineage\)/,
    );
    expect(copySql).toMatch(
      /insert into public\.web_messages\s+\(id,\s+conversation_id,\s+role,\s+content,\s+model,\s+provider,\s+input_tokens,\s+output_tokens,\s+cost_cents,\s+metadata,\s+created_at\)/,
    );
    expect(copySql).toContain('insert into public.web_messages');
    expect(copySql).toContain('cost_cents');
    expect(copySql).toContain(jsonbObjectSql('metadata'));
    expect(copySql).not.toContain("coalesce(metadata, '{}'::jsonb)");
    expect(copySql).not.toContain('insert into public.conversation_branch_messages');
    expect(copyParams).toEqual([
      sourceConversation.id,
      '0190a000-0000-7000-8000-0000000000bb',
      targetConversation.id,
      'user-1',
    ]);

    const [mapSql, mapParams] = execute.mock.calls.find(([sql]) =>
      String(sql).includes('conversation_branch_messages'),
    )!;
    expect(mapSql).toContain('insert into public.conversation_branch_messages');
    expect(mapSql).toContain('unnest($2::uuid[], $3::uuid[])');
    expect(mapSql).toContain('branch.user_id = $4');
    expect(mapParams).toEqual([
      targetConversation.id,
      ['0190a000-0000-7000-8000-0000000000aa', '0190a000-0000-7000-8000-0000000000bb'],
      ['0190a000-0000-7000-8000-0000000000e1', '0190a000-0000-7000-8000-0000000000e2'],
      'user-1',
    ]);
  });

  it.each([
    ['carries the Google user data marker of a marked source', '2026-09-29T08:00:00.000Z'],
    ['leaves the marker empty for an unmarked source', null],
  ])('%s onto the branch', async (_label, marker) => {
    const { db, query, execute } = adapter();
    const targetConversation = {
      ...sourceConversation,
      id: '0190a000-0000-7000-8000-0000000000dd',
      title: 'Source chat (branch)',
    };
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ ...sourceConversation, google_user_data_at: marker }])
      .mockResolvedValueOnce([{ id: '0190a000-0000-7000-8000-0000000000bb' }])
      .mockResolvedValueOnce([{ sibling_count: 0, group_count: 0 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([targetConversation])
      .mockResolvedValueOnce([]);
    execute.mockResolvedValue(1);

    await forkConversation(db, 'user-1', {
      sourceConversationId: sourceConversation.id,
      messageId: '0190a000-0000-7000-8000-0000000000bb',
      requestId: targetConversation.id,
    });

    expect(query.mock.calls[1]![0]).toContain('google_user_data_at');
    const [insertSql, insertParams] = query.mock.calls[5]!;
    expect(insertSql).toContain('insert into public.web_conversations');
    expect(insertSql).toContain('google_user_data_at');
    expect(insertSql).toMatch(/activated_at\)\s+values \(.*, now\(\)\)/);
    expect(insertParams).toEqual([
      targetConversation.id,
      'user-1',
      'Source chat (branch)',
      sourceConversation.model,
      sourceConversation.project_id,
      sourceConversation.is_temporary,
      marker,
      sourceConversation.selected_route_id ?? null,
    ]);
  });

  it('files no branch of a temporary chat under a project', async () => {
    const { db, query, execute } = adapter();
    const targetConversation = {
      ...sourceConversation,
      id: '0190a000-0000-7000-8000-0000000000dd',
      title: 'Source chat (branch)',
      is_temporary: true,
    };
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { ...sourceConversation, is_temporary: true, project_id: 'project-1' },
      ])
      .mockResolvedValueOnce([{ id: '0190a000-0000-7000-8000-0000000000bb' }])
      .mockResolvedValueOnce([{ sibling_count: 0, group_count: 0 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([targetConversation])
      .mockResolvedValueOnce([]);
    execute.mockResolvedValue(1);

    await forkConversation(db, 'user-1', {
      sourceConversationId: sourceConversation.id,
      messageId: '0190a000-0000-7000-8000-0000000000bb',
      requestId: targetConversation.id,
    });

    const [insertSql, insertParams] = query.mock.calls[5]!;
    expect(insertSql).toContain('insert into public.web_conversations');
    expect(insertParams[4]).toBeNull();
    expect(insertParams[5]).toBe(true);
  });

  it('keeps a saved chat branch in the project of its source', async () => {
    const { db, query, execute } = adapter();
    const targetConversation = {
      ...sourceConversation,
      id: '0190a000-0000-7000-8000-0000000000dd',
      title: 'Source chat (branch)',
      project_id: 'project-1',
    };
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ ...sourceConversation, project_id: 'project-1' }])
      .mockResolvedValueOnce([{ id: '0190a000-0000-7000-8000-0000000000bb' }])
      .mockResolvedValueOnce([{ sibling_count: 0, group_count: 0 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([targetConversation])
      .mockResolvedValueOnce([]);
    execute.mockResolvedValue(1);

    await forkConversation(db, 'user-1', {
      sourceConversationId: sourceConversation.id,
      messageId: '0190a000-0000-7000-8000-0000000000bb',
      requestId: targetConversation.id,
    });

    expect(query.mock.calls[5]![1]![4]).toBe('project-1');
  });

  it('returns the first target for an idempotent retry without writing again', async () => {
    const { db, query, execute } = adapter();
    const targetConversation = {
      ...sourceConversation,
      id: '0190a000-0000-7000-8000-0000000000dd',
      title: 'Source chat (branch)',
    };
    query.mockResolvedValueOnce([targetConversation]);

    await expect(
      forkConversation(db, 'user-1', {
        sourceConversationId: sourceConversation.id,
        messageId: '0190a000-0000-7000-8000-0000000000bb',
        requestId: targetConversation.id,
      }),
    ).resolves.toEqual(targetConversation);
    expect(execute).not.toHaveBeenCalled();
  });

  it('fails before mutation when the fork point is not owned by the source conversation', async () => {
    const { db, query, execute } = adapter();
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([sourceConversation])
      .mockResolvedValueOnce([]);

    await expect(
      forkConversation(db, 'user-1', {
        sourceConversationId: sourceConversation.id,
        messageId: '0190a000-0000-7000-8000-0000000000ee',
        requestId: '0190a000-0000-7000-8000-0000000000dd',
      }),
    ).rejects.toThrow('Fork-point message not found');
    expect(execute).not.toHaveBeenCalled();
  });

  it('checks the Free daily allowance for one new conversation before it opens the transaction', async () => {
    const { db, query } = adapter();
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await expect(
      forkConversation(db, 'user-1', {
        sourceConversationId: sourceConversation.id,
        messageId: '0190a000-0000-7000-8000-0000000000bb',
        requestId: '0190a000-0000-7000-8000-0000000000dd',
      }),
    ).rejects.toThrow('Conversation not found');

    expect(assertFreeDailyAllowance).toHaveBeenCalledWith({
      db,
      userId: 'user-1',
      requested: { conversation_creates: 1, message_writes: 1 },
    });
    expect(assertFreeDailyAllowance.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(db.transaction).mock.invocationCallOrder[0]!,
    );
  });

  it('refuses a new branch at the Free daily cap without writing anything', async () => {
    const { db, query, execute } = adapter();
    assertFreeDailyAllowance.mockRejectedValue(freeDailyLimitError('conversation_creates'));
    query.mockResolvedValueOnce([]);

    await expect(
      forkConversation(db, 'user-1', {
        sourceConversationId: sourceConversation.id,
        messageId: '0190a000-0000-7000-8000-0000000000bb',
        requestId: '0190a000-0000-7000-8000-0000000000dd',
      }),
    ).rejects.toBeInstanceOf(FreeDailyLimitError);

    expect(db.transaction).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    const [lookupSql, lookupParams] = query.mock.calls[0]!;
    expect(lookupSql).toContain('branch.request_id = $2');
    expect(lookupParams).toEqual(['user-1', '0190a000-0000-7000-8000-0000000000dd']);
  });

  it('still returns the branch a first request made when its retry lands at the Free daily cap', async () => {
    const { db, query, execute } = adapter();
    const targetConversation = {
      ...sourceConversation,
      id: '0190a000-0000-7000-8000-0000000000dd',
      title: 'Source chat (branch)',
    };
    assertFreeDailyAllowance.mockRejectedValue(freeDailyLimitError('conversation_creates'));
    query.mockResolvedValueOnce([targetConversation]);

    await expect(
      forkConversation(db, 'user-1', {
        sourceConversationId: sourceConversation.id,
        messageId: '0190a000-0000-7000-8000-0000000000bb',
        requestId: targetConversation.id,
      }),
    ).resolves.toEqual(targetConversation);

    expect(db.transaction).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not treat a failed allowance read as a replay', async () => {
    const { db, query } = adapter();
    assertFreeDailyAllowance.mockRejectedValue(new Error('entitlement lookup failed'));

    await expect(
      forkConversation(db, 'user-1', {
        sourceConversationId: sourceConversation.id,
        messageId: '0190a000-0000-7000-8000-0000000000bb',
        requestId: '0190a000-0000-7000-8000-0000000000dd',
      }),
    ).rejects.toThrow('entitlement lookup failed');
    expect(query).not.toHaveBeenCalled();
  });
});
