import { describe, expect, it, vi } from 'vitest';
import type { ChatCompletionRequest } from './request-processor';
import {
  applyMemoryToolCapability,
  chatTurnMemoryFor,
  isUnreportedToolAssistedTurn,
  prepareManagedAutoMemoryFacts,
} from './request-processor';
import type { ManagedMemoryPolicy } from '@/lib/services/managed-memory-context-service';
import { loadProjectContext, type ProjectContextDb } from '@/lib/services/project-context-service';
import { resolveInteractiveTurnContext } from '@/lib/services/turn-context-service';

const PAST_CHAT_QUERY = 'What did I say my favourite mooring knot was?';

const RECALL_POLICY: ManagedMemoryPolicy = {
  enabled: true,
  generateFromHistory: true,
  allowToolAssistedGeneration: false,
  searchPastChats: true,
};

function pastChatRow(index: number) {
  return {
    id: `message-${index}`,
    conversation_id: `conversation-${index}`,
    role: 'user',
    content: `My favourite mooring knot is the bowline, note ${index}.`,
    created_at: '2026-09-08T10:00:00.000Z',
    title: `Sailing notes ${index}`,
  };
}

function makeRequest(): ChatCompletionRequest {
  return {
    model: 'auto',
    messages: [{ role: 'user', content: 'Plan my day.' }],
    stream: false,
  };
}

const MEMORY_ONLY_POLICY: ManagedMemoryPolicy = { ...RECALL_POLICY, searchPastChats: false };
const RECALL_ONLY_POLICY: ManagedMemoryPolicy = { ...RECALL_POLICY, enabled: false };

function turnContextInput(
  overrides: Partial<Parameters<typeof resolveInteractiveTurnContext>[1]> = {},
): Parameters<typeof resolveInteractiveTurnContext>[1] {
  return {
    turnId: 'turn-1',
    userId: 'user-1',
    organizationId: null,
    projectId: null,
    conversationId: null,
    temporaryChat: false,
    surface: 'web',
    memoryEnabled: undefined,
    policy: MEMORY_ONLY_POLICY,
    query: 'Plan my day.',
    projectContext: null,
    pastChatLinksShown: false,
    ...overrides,
  };
}

describe('resolveInteractiveTurnContext: account memory', () => {
  it('loads account memories into the managed prompt', async () => {
    const query = vi
      .fn()
      .mockResolvedValue([
        { content: 'I prefer morning meetings.', category: 'preference', pinned: true },
      ]);

    const context = await resolveInteractiveTurnContext({ query }, turnContextInput());

    expect(context.memoryPrompt).toContain('I prefer morning meetings.');
    expect(context.memories).toHaveLength(1);
  });

  it('keeps memories from a suppressed source out of the managed prompt', async () => {
    const query = vi.fn(async (sql: string, _params?: unknown[]) =>
      sql.includes("settings -> 'memory'") ? [{ memory: { suppressedSources: ['auto'] } }] : [],
    );

    await resolveInteractiveTurnContext({ query: query as never }, turnContextInput());

    const recall = query.mock.calls.find(([sql]) => sql.includes('from user_memories'));
    expect(recall?.[0]).toContain("coalesce(source, 'web') <> all");
    expect(recall?.[1]).toEqual(['user-1', ['auto'], null]);
  });

  it('does not load or inject account memory for Temporary Chats', async () => {
    const query = vi.fn();

    const context = await resolveInteractiveTurnContext(
      { query },
      turnContextInput({ temporaryChat: true }),
    );

    expect(query).not.toHaveBeenCalled();
    expect(context.memoryPrompt).toBeNull();
  });

  it('does not load or inject account memory when the per-chat Memory toggle is off', async () => {
    const query = vi.fn();

    const context = await resolveInteractiveTurnContext(
      { query },
      turnContextInput({ memoryEnabled: false }),
    );

    expect(query).not.toHaveBeenCalled();
    expect(context.memoryPrompt).toBeNull();
  });
});

describe("resolveInteractiveTurnContext: the project's other chats", () => {
  const PROJECT_ID = 'project-1';
  const PROJECT_INSTRUCTION = 'Plan every trip in euros.';
  const SIBLING_EXCERPT = 'My hotel budget is 300 dollars a night.';
  const QUESTION = 'What is my hotel budget?';

  function projectDb(): ProjectContextDb {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('sibling_candidates')) {
        return [
          {
            id: 'conversation-2',
            title: 'Hotel budget',
            updated_at: '2026-10-01T00:00:00.000Z',
            role: 'user',
            content: SIBLING_EXCERPT,
            created_at: '2026-10-01T00:00:00.000Z',
          },
        ];
      }
      if (sql.includes('from user_projects')) {
        return [
          {
            id: PROJECT_ID,
            name: 'Trip',
            description: null,
            instructions: PROJECT_INSTRUCTION,
            organization_id: null,
          },
        ];
      }
      return [];
    });
    return { query } as unknown as ProjectContextDb;
  }

  async function projectTurn(
    overrides: Partial<Parameters<typeof resolveInteractiveTurnContext>[1]>,
  ) {
    const db = projectDb();
    const projectContext = await loadProjectContext(db, {
      projectId: PROJECT_ID,
      userId: 'user-1',
      organizationId: null,
      currentConversationId: 'conversation-1',
      currentUserQuery: QUESTION,
    });
    return resolveInteractiveTurnContext(
      db,
      turnContextInput({
        projectId: PROJECT_ID,
        conversationId: 'conversation-1',
        query: QUESTION,
        policy: RECALL_POLICY,
        projectContext,
        ...overrides,
      }),
    );
  }

  async function projectText(
    overrides: Partial<Parameters<typeof resolveInteractiveTurnContext>[1]>,
  ): Promise<string> {
    const context = await projectTurn(overrides);
    const text = context.projectBlocks.map((block) => block.text).join('\n\n');
    expect(text).toContain(PROJECT_INSTRUCTION);
    return text;
  }

  it('carries them when search past chats is on and memory is on for the chat', async () => {
    await expect(projectText({})).resolves.toContain(SIBLING_EXCERPT);
  });

  it.each([
    ['search past chats is off', { policy: MEMORY_ONLY_POLICY }],
    ['memory is off for the chat', { memoryEnabled: false }],
    ['the chat is temporary', { temporaryChat: true }],
    ['the turn comes from the API', { surface: 'api' as const }],
  ])('leaves them out when %s', async (_reason, overrides) => {
    await expect(projectText(overrides)).resolves.not.toContain(SIBLING_EXCERPT);
  });

  it.each([
    ['search past chats is off', { policy: MEMORY_ONLY_POLICY }, 'source_disabled'],
    ['memory is off for the chat', { memoryEnabled: false }, 'source_disabled'],
    ['the chat is temporary', { temporaryChat: true }, 'temporary_chat'],
    ['the turn comes from the API', { surface: 'api' as const }, 'source_disabled'],
  ])(
    'records in the turn manifest why they were left out when %s',
    async (_reason, overrides, reason) => {
      const { manifest } = await projectTurn(overrides);

      expect(
        manifest?.entries.find((entry) => entry.sourceClass === 'project_sibling_chat'),
      ).toMatchObject({ candidateCount: 1, includedCount: 0, excluded: [{ reason, count: 1 }] });
    },
  );
});

describe('resolveInteractiveTurnContext: past chats', () => {
  const recallInput = (
    overrides: Partial<Parameters<typeof resolveInteractiveTurnContext>[1]> = {},
  ) =>
    turnContextInput({
      policy: RECALL_ONLY_POLICY,
      query: PAST_CHAT_QUERY,
      conversationId: 'conversation-current',
      ...overrides,
    });

  it('injects at most three fenced excerpts from the user own other conversations', async () => {
    const query = vi.fn().mockResolvedValue([0, 1, 2, 3, 4].map(pastChatRow));

    const context = await resolveInteractiveTurnContext({ query }, recallInput());

    expect(context.pastChatSources).toHaveLength(3);
    expect(context.pastChatPrompt).toContain('<past_chats>');
    expect(context.pastChatPrompt).toContain('Sailing notes 0');
    expect(context.pastChatPrompt).not.toContain('Sailing notes 3');
  });

  it('reads only the signed-in user conversations, never the current one', async () => {
    const query = vi.fn().mockResolvedValue([]);

    await resolveInteractiveTurnContext({ query }, recallInput());

    // The turn first asks which agent owns the conversation, so the recall
    // statement is found by what it reads rather than by its position.
    const recall = query.mock.calls.find(([text]) => String(text).includes('from web_messages'));
    const [sql, params] = recall as [string, unknown[]];
    expect(sql).toContain('c.user_id = $1');
    expect(sql).toContain('c.agent_id is null');
    expect(sql).toContain('($3::uuid is null or c.id <> $3::uuid)');
    expect(params[0]).toBe('user-1');
    expect(params[2]).toBe('conversation-current');
  });

  it('recalls nothing when the chat has memory switched off', async () => {
    const query = vi.fn();

    const context = await resolveInteractiveTurnContext(
      { query },
      recallInput({ memoryEnabled: false }),
    );

    expect(context.pastChatSources).toEqual([]);
    expect(context.pastChatPrompt).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('recalls nothing for a Temporary Chat', async () => {
    const query = vi.fn();

    const context = await resolveInteractiveTurnContext(
      { query },
      recallInput({ temporaryChat: true }),
    );

    expect(context.pastChatSources).toEqual([]);
    expect(context.pastChatPrompt).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('recalls nothing when Search past chats is off', async () => {
    const query = vi.fn();

    const context = await resolveInteractiveTurnContext(
      { query },
      recallInput({ policy: { ...RECALL_ONLY_POLICY, searchPastChats: false } }),
    );

    expect(context.pastChatSources).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('recalls nothing on the API surface', async () => {
    const query = vi.fn();

    const context = await resolveInteractiveTurnContext({ query }, recallInput({ surface: 'api' }));

    expect(context.pastChatSources).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  describe('the CLI session memory switch (memory_enabled on the managed request)', () => {
    const FULL_POLICY: ManagedMemoryPolicy = { ...RECALL_POLICY, enabled: true };
    const cliInput = (memoryEnabled: boolean | undefined) =>
      turnContextInput({
        surface: 'cli',
        memoryEnabled,
        policy: FULL_POLICY,
        query: PAST_CHAT_QUERY,
        conversationId: 'conversation-current',
      });

    it('reads no account memory and searches no past chat when the session switched memory off', async () => {
      const query = vi.fn();

      const context = await resolveInteractiveTurnContext({ query }, cliInput(false));

      expect(query).not.toHaveBeenCalled();
      expect(context.memoryPrompt).toBeNull();
      expect(context.memories).toEqual([]);
      expect(context.pastChatPrompt).toBeNull();
      expect(context.pastChatSources).toEqual([]);
    });

    it('still reads both for a CLI session that left memory on, so the switch is what withheld them', async () => {
      const query = vi.fn(async (sql: string) => {
        if (sql.includes('from web_messages')) return [pastChatRow(0)];
        if (sql.includes('from user_memories')) {
          return [{ content: 'I prefer morning meetings.', category: 'preference', pinned: true }];
        }
        return [];
      });

      const context = await resolveInteractiveTurnContext(
        { query: query as never },
        cliInput(undefined),
      );

      expect(context.memories).toHaveLength(1);
      expect(context.pastChatSources).toHaveLength(1);
    });
  });

  it('tells the turn the app links the source chats only when its client draws those links (MEM-4)', async () => {
    const linkLine = 'The app shows a link to each of these chats with your answer';

    for (const surface of ['web', 'desktop'] as const) {
      const linked = await resolveInteractiveTurnContext(
        { query: vi.fn().mockResolvedValue([pastChatRow(0)]) },
        recallInput({ surface, pastChatLinksShown: true }),
      );
      expect(linked.pastChatSources).toHaveLength(1);
      expect(linked.pastChatPrompt).toContain(linkLine);
    }

    for (const surface of ['web', 'mobile', 'desktop', 'chrome'] as const) {
      const unlinked = await resolveInteractiveTurnContext(
        { query: vi.fn().mockResolvedValue([pastChatRow(0)]) },
        recallInput({ surface, pastChatLinksShown: false }),
      );
      expect(unlinked.pastChatPrompt).toContain('so you have them');
      expect(unlinked.pastChatPrompt).not.toContain(linkLine);
    }
  });
});

describe('chatTurnMemoryFor', () => {
  const read = (enabled: boolean) => ({
    readable: true,
    closedByWorkspace: false,
    policy: { ...RECALL_POLICY, enabled },
  });
  const unreadable = {
    readable: false,
    closedByWorkspace: false,
    policy: { ...RECALL_POLICY, enabled: false },
  };

  it('is unavailable, not off, when the memory setting could not be read', () => {
    expect(
      chatTurnMemoryFor({ read: unreadable, memoryOnForChat: true, contextAssembled: true }),
    ).toBe('unavailable');
  });

  it('is unavailable, not on, when memory is on but the turn context could not be assembled', () => {
    expect(
      chatTurnMemoryFor({ read: read(true), memoryOnForChat: true, contextAssembled: false }),
    ).toBe('unavailable');
  });

  it('keeps on and off for a setting that was read', () => {
    expect(
      chatTurnMemoryFor({ read: read(true), memoryOnForChat: true, contextAssembled: true }),
    ).toBe('on');
    expect(
      chatTurnMemoryFor({ read: read(false), memoryOnForChat: true, contextAssembled: true }),
    ).toBe('off');
  });

  it('is off when the chat switched memory off, whether or not the setting was read', () => {
    for (const policyRead of [read(true), unreadable]) {
      expect(
        chatTurnMemoryFor({ read: policyRead, memoryOnForChat: false, contextAssembled: true }),
      ).toBe('off');
    }
  });
});

describe('prepareManagedAutoMemoryFacts', () => {
  it('extracts conservative facts only for enabled non-API, non-temporary turns', () => {
    expect(
      prepareManagedAutoMemoryFacts({
        message: 'My name is Ada. I prefer morning meetings.',
        isTemporary: false,
        surface: 'web',
        policy: {
          enabled: true,
          generateFromHistory: true,
          allowToolAssistedGeneration: false,
          searchPastChats: false,
        },
      }),
    ).toEqual(["User's name is Ada", 'User prefers morning meetings']);

    expect(
      prepareManagedAutoMemoryFacts({
        message: 'My name is Ada.',
        isTemporary: true,
        surface: 'web',
        policy: {
          enabled: true,
          generateFromHistory: true,
          allowToolAssistedGeneration: false,
          searchPastChats: false,
        },
      }),
    ).toEqual([]);
    expect(
      prepareManagedAutoMemoryFacts({
        message: 'My name is Ada.',
        isTemporary: false,
        surface: 'mobile',
        policy: {
          enabled: false,
          generateFromHistory: true,
          allowToolAssistedGeneration: false,
          searchPastChats: false,
        },
      }),
    ).toEqual([]);
    expect(
      prepareManagedAutoMemoryFacts({
        message: 'My name is Ada.',
        isTemporary: false,
        surface: 'mobile',
        policy: {
          enabled: true,
          generateFromHistory: true,
          allowToolAssistedGeneration: false,
          searchPastChats: false,
        },
      }),
    ).toEqual(["User's name is Ada"]);
    expect(
      prepareManagedAutoMemoryFacts({
        message: 'My name is Ada.',
        isTemporary: false,
        surface: 'api',
        policy: {
          enabled: true,
          generateFromHistory: true,
          allowToolAssistedGeneration: true,
          searchPastChats: false,
        },
      }),
    ).toEqual([]);
  });

  it('does not learn when generation from chat history is disabled', () => {
    expect(
      prepareManagedAutoMemoryFacts({
        message: 'My name is Ada.',
        isTemporary: false,
        surface: 'mobile',
        policy: {
          enabled: true,
          generateFromHistory: false,
          allowToolAssistedGeneration: false,
          searchPastChats: false,
        },
      }),
    ).toEqual([]);
  });

  it('does not learn when the per-chat Memory toggle is off', () => {
    expect(
      prepareManagedAutoMemoryFacts({
        message: 'My name is Ada.',
        isTemporary: false,
        surface: 'mobile',
        policy: {
          enabled: true,
          generateFromHistory: true,
          allowToolAssistedGeneration: false,
          searchPastChats: false,
        },
        memoryEnabled: false,
      }),
    ).toEqual([]);
  });

  it('flags only the turns whose tool use the tool loop cannot report', () => {
    expect(isUnreportedToolAssistedTurn({ ...makeRequest(), research: true })).toBe(true);
    expect(isUnreportedToolAssistedTurn({ ...makeRequest(), work_mode: 'agiwork' })).toBe(true);
    expect(isUnreportedToolAssistedTurn(makeRequest())).toBe(false);
  });

  it('does not call a turn tool-assisted for the composer default search flags', () => {
    expect(
      isUnreportedToolAssistedTurn({ ...makeRequest(), web_search: true, web_fetch: true }),
    ).toBe(false);
  });

  it('does not call a turn tool-assisted because tools were merely offered', () => {
    expect(
      isUnreportedToolAssistedTurn({
        ...makeRequest(),
        tools: [{ type: 'function', function: { name: 'web_search' } }],
      } as ChatCompletionRequest),
    ).toBe(false);
  });
});

describe('applyMemoryToolCapability', () => {
  const MEMORY_TOOLS = ['save_memory', 'search_memory', 'forget_memory'];

  function offeredMemoryTools(
    overrides: Partial<Parameters<typeof applyMemoryToolCapability>[1]> = {},
  ): string[] {
    const request: ChatCompletionRequest = { ...makeRequest(), stream: true };
    applyMemoryToolCapability(request, {
      surface: 'web',
      toolsCapable: true,
      memoryEnabled: true,
      isTemporary: false,
      ambientToolsAllowed: true,
      userMessage: 'Remember that I prefer metric units.',
      ...overrides,
    });
    return (request.tools ?? [])
      .map((tool) => (tool as { function?: { name?: string } }).function?.name ?? '')
      .filter((name) => MEMORY_TOOLS.includes(name));
  }

  it('offers the memory tools only on the apps and the Chrome extension, only with Memory on and never in a temporary chat', () => {
    expect(offeredMemoryTools()).toEqual(MEMORY_TOOLS);
    expect(offeredMemoryTools({ surface: 'desktop' })).toEqual(MEMORY_TOOLS);
    expect(offeredMemoryTools({ surface: 'mobile' })).toEqual(MEMORY_TOOLS);
    expect(offeredMemoryTools({ surface: 'chrome' })).toEqual(MEMORY_TOOLS);
    expect(offeredMemoryTools({ surface: 'api' })).toEqual([]);
    expect(offeredMemoryTools({ memoryEnabled: false })).toEqual([]);
    expect(offeredMemoryTools({ isTemporary: true })).toEqual([]);
  });

  it('offers the memory tools only to a message that asks to remember, forget, update or recall something', () => {
    for (const userMessage of [
      'Remember that I prefer metric units.',
      'Forget my old home address.',
      'Update my memory: I moved to Austin last month.',
      'What do you remember about my coffee order?',
      'Can you recall what I said about my job?',
    ]) {
      expect(offeredMemoryTools({ userMessage })).toEqual(MEMORY_TOOLS);
    }
    for (const userMessage of [
      'Explain compound interest.',
      'I moved to Austin last month.',
      "I can't remember the capital of Australia.",
      'Explain how an in-memory cache works.',
    ]) {
      expect(offeredMemoryTools({ userMessage })).toEqual([]);
    }
  });
});
