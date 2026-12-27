// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type EmbeddingModule = typeof import('@/lib/services/retrieval-embedding-service');

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live =
  process.env['AGI_TEST_LIVE_FILE_STORAGE_LOCK'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
// No embedding route: the index ranks by full text alone, so nothing is spent.
vi.mock('@/lib/services/retrieval-embedding-service', async (importOriginal) => {
  const actual = await importOriginal<EmbeddingModule>();
  return {
    ...actual,
    embedTextsMetered: vi.fn(async () => {
      throw new actual.RetrievalEmbeddingError('embeddings are off', 'no_route');
    }),
  };
});

const { executeFileTool } = await import('@/lib/server/tools/file-search-tool');
const { indexRetrievalDocument } = await import('@/lib/services/retrieval-index-service');
const { searchResearchFileSources } = await import('@/lib/services/research-file-source-service');
const { createPostgresSearchProvider, readIndexedSourceText } =
  await import('@/lib/services/retrieval-search-service');
const { retireOwnedProject } = await import('@/lib/server/project-deletion');
const { loadPastChatExcerpts } = await import('@/lib/services/past-chat-context-service');

const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
const rlsPool = live
  ? new PostgresDatabaseAdapter({
      connectionString: liveDatabaseUrl,
      unsafeAllowUnverifiedJwtSubject: true,
    })
  : null;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
function userDb(userId: string, organizationId: string | null = null): DatabaseAdapter {
  return rlsPool!
    .withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`)
    .withOrg(organizationId);
}

const userId = `qa-file-scope-${randomUUID()}`;
const memberId = `qa-file-scope-member-${randomUUID()}`;
const organizationId = randomUUID();

async function insert(sql: string, params: unknown[]): Promise<string> {
  const [row] = await owner!.query<{ id: string }>(sql, params);
  return row!.id;
}

const project = (name: string, usesGlobalMemory: boolean) =>
  insert(
    `insert into public.user_projects (user_id, name, uses_global_memory) values ($1, $2, $3) returning id`,
    [userId, name, usesGlobalMemory],
  );
const chat = (projectId: string | null, user = userId, org: string | null = null) =>
  insert(
    `insert into public.web_conversations (user_id, title, project_id, organization_id)
     values ($1, 'Rates', $2, $3::uuid) returning id`,
    [user, projectId, org],
  );
const source = (projectId: string, fileName: string, text: string) =>
  insert(
    `insert into public.project_knowledge_files (project_id, file_name, extracted_text)
     values ($1, $2, $3) returning id`,
    [projectId, fileName, text],
  );

async function sendIn(chatId: string, assetId: string, fileName: string): Promise<void> {
  await insert(
    `insert into public.web_messages (conversation_id, role, content, metadata)
     values ($1, 'user', 'see attached', $2::jsonb) returning id`,
    [
      chatId,
      JSON.stringify({
        attachments: [{ id: assetId, assetId, type: 'file', name: fileName }],
      }),
    ],
  );
}

/** A library file, linked to a chat by its row, by a sent message, or not at all. */
async function libraryFile(
  fileName: string,
  text: string,
  link: { rowChat?: string; messageChat?: string } = {},
): Promise<string> {
  const id = await insert(
    `insert into public.media_assets
       (user_id, kind, mime_type, byte_size, storage_url, conversation_id, prompt, metadata)
     values ($1, 'file', 'text/plain', 10, 'k', $2, $3, jsonb_build_object('filename', $4::text))
     returning id`,
    [userId, link.rowChat ?? null, text, fileName],
  );
  if (link.messageChat) await sendIn(link.messageChat, id, fileName);
  return id;
}

async function indexAll(): Promise<void> {
  const documents = await owner!.query<{ id: string }>(
    `select id from public.retrieval_documents
      where user_id = $1 and status in ('pending', 'stale')`,
    [userId],
  );
  for (const document of documents) {
    await indexRetrievalDocument(owner!, document.id, randomUUID());
  }
}

afterAll(async () => {
  if (owner) {
    for (const table of [
      'public.web_conversations',
      'public.media_assets',
      'public.user_projects',
      'public.retrieval_documents',
    ]) {
      await owner.execute(`delete from ${table} where user_id = any($1::text[])`, [
        [userId, memberId],
      ]);
    }
    await owner.execute(`delete from public.organizations where id = $1::uuid`, [organizationId]);
    await owner.execute(`delete from public.profiles where id = any($1::text[])`, [
      [userId, memberId],
    ]);
  }
  await rlsPool?.dispose();
  await owner?.dispose();
});

const LARGE_TURN_BUDGET = {
  remainingTokens: () => 1_000_000,
  tokensFor: (text: string) => text.length,
  charge: () => undefined,
};

// llm-guardrail-allow: needs AGI_TEST_LIVE_FILE_STORAGE_LOCK=1 and a loopback AGI_LIVE_DATABASE_URL with the migrated schema.
describe.skipIf(!live)('which files a chat may search, as app_rls', () => {
  const ids: Record<string, string> = {};
  const chats: Record<string, string> = {};

  beforeAll(async () => {
    await owner!.execute(`insert into public.profiles (id) values ($1), ($2)`, [userId, memberId]);
    const clientA = await project('Client A', false);
    const clientB = await project('Client B', false);
    const open = await project('Open', true);
    chats['a'] = await chat(clientA);
    chats['b'] = await chat(clientB);
    chats['open'] = await chat(open);
    chats['loose'] = await chat(null);
    ids['aSource'] = await source(clientA, 'a-contract.txt', 'zephyr rate for client A');
    ids['bSource'] = await source(clientB, 'b-brief.txt', 'zephyr rate for client B');
    ids['openSource'] = await source(open, 'open.txt', 'zephyr rate in the open project');
    ids['aFile'] = await libraryFile('a-chat.txt', 'zephyr attached for A', {
      rowChat: chats['a'],
    });
    ids['aSent'] = await libraryFile('a-sent.txt', 'zephyr sent for A', {
      messageChat: chats['a'],
    });
    ids['bSent'] = await libraryFile('b-sent.txt', 'zephyr sent for B', {
      messageChat: chats['b'],
    });
    ids['library'] = await libraryFile('library.txt', 'zephyr in the library');
    await indexAll();
  }, 60_000);

  const context = (conversationId: string, extra: Record<string, unknown> = {}) => ({
    db: userDb(userId),
    userId,
    organizationId: null,
    temporaryChat: false,
    conversationId,
    ...extra,
  });

  async function found(conversationId: string, all = false): Promise<string[]> {
    const { content } = await executeFileTool(
      'search_files',
      { query: 'zephyr', ...(all ? { scope: 'all' } : {}) },
      context(
        conversationId,
        all ? { largeFileTurn: { attachmentAssetIds: [], budget: LARGE_TURN_BUDGET } } : {},
      ),
    );
    return Object.entries(ids)
      .filter(([, id]) => content.includes(id))
      .map(([name]) => name)
      .sort();
  }

  async function opens(conversationId: string, name: string): Promise<boolean> {
    const result = await executeFileTool(
      'open_file',
      { file_id: ids[name]! },
      context(conversationId),
    );
    return !result.isError && result.content.includes('zephyr');
  }

  it('keeps a confined project to its own sources and the files of its own chats', async () => {
    expect(await found(chats['b']!)).toEqual(['bSent', 'bSource']);
    expect(await opens(chats['b']!, 'bSource')).toBe(true);
    for (const name of ['aSource', 'aFile', 'aSent', 'openSource', 'library']) {
      expect(await opens(chats['b']!, name), name).toBe(false);
    }
  });

  it('adds the files of no project where the project draws on the rest of the account', async () => {
    expect(await found(chats['open']!)).toEqual(['library', 'openSource']);
  });

  it('leaves every project out of a chat that is in none', async () => {
    expect(await found(chats['loose']!, true)).toEqual(['library']);
    expect(await opens(chats['loose']!, 'aSource')).toBe(false);
  });

  const researched = async (conversationId: string, query: string): Promise<string[]> =>
    (
      await searchResearchFileSources(userDb(userId), {
        userId,
        organizationId: null,
        query,
        conversationId,
        googleUserDataRouted: false,
        temporaryChat: false,
      })
    ).sources
      .map((entry) => entry.title)
      .sort();

  it('keeps a file of a chat in no project found there after a project chat used it too', async () => {
    const made = await libraryFile('made.txt', 'quasar made here', { rowChat: chats['loose'] });
    const sent = await libraryFile('sent.txt', 'quasar sent here', { messageChat: chats['loose'] });
    const removed = await chat(null);
    const unsent = await libraryFile('unsent.txt', 'quasar of a deleted chat', {
      rowChat: removed,
    });
    await owner!.execute(`update public.web_conversations set deleted_at = now() where id = $1`, [
      removed,
    ]);
    for (const [id, name] of [
      [made, 'made.txt'],
      [sent, 'sent.txt'],
      [unsent, 'unsent.txt'],
    ] as const) {
      await sendIn(chats['a']!, id, name);
    }
    await indexAll();

    expect(await researched(chats['loose']!, 'quasar')).toEqual(['made.txt', 'sent.txt']);
    expect(await researched(chats['open']!, 'quasar')).toEqual(['made.txt', 'sent.txt']);
    expect(await researched(chats['a']!, 'quasar')).toEqual(['made.txt', 'sent.txt', 'unsent.txt']);
    expect(await researched(chats['b']!, 'quasar')).toEqual([]);
    const opened = await executeFileTool('open_file', { file_id: made }, context(chats['loose']!));
    expect(opened.content).toContain('quasar made here');
  });

  it('keeps a file to its project once the chat that held it is gone for good', async () => {
    const client = await project('Client C', false);
    const kept = await chat(client);
    const purged = await chat(client);
    await libraryFile('made.txt', 'pulsar made here', { rowChat: purged });
    await libraryFile('sent.txt', 'pulsar sent here', { messageChat: purged });
    await indexAll();
    await owner!.execute(`delete from public.web_conversations where id = $1`, [purged]);

    expect(await researched(chats['loose']!, 'pulsar')).toEqual([]);
    expect(await researched(chats['open']!, 'pulsar')).toEqual([]);
    expect(await researched(kept, 'pulsar')).toEqual(['made.txt', 'sent.txt']);

    await retireOwnedProject(owner!, { projectId: client, userId, organizationId: null });
    expect(await researched(chats['loose']!, 'pulsar')).toEqual(['made.txt', 'sent.txt']);
  });

  it('opens a file attached to this turn whatever chat first held it', async () => {
    const result = await executeFileTool(
      'open_file',
      { file_id: ids['aFile']! },
      context(chats['loose']!, {
        largeFileTurn: { attachmentAssetIds: [ids['aFile']!], budget: LARGE_TURN_BUDGET },
      }),
    );
    expect(result.content).toContain('zephyr attached for A');
  });

  it('gives a member of a shared project that project and none of its owner’s other files', async () => {
    await owner!.transaction(async (tx) => {
      await tx.execute(
        `insert into public.organizations (id, name, slug, licensed_seats) values ($1::uuid, 'Scope', $2, 2)`,
        [organizationId, `qa-file-scope-${organizationId}`],
      );
      await tx.execute(
        `insert into public.organization_members (organization_id, user_id, role, status)
         values ($1::uuid, $2, 'owner', 'active'), ($1::uuid, $3, 'member', 'active')`,
        [organizationId, userId, memberId],
      );
    });
    const [row] = await owner!.query<{ project_id: string }>(
      `select project_id from public.project_knowledge_files where id = $1`,
      [ids['openSource']],
    );
    await owner!.execute(
      `insert into public.organization_shared_projects
         (organization_id, project_id, shared_by_user_id, default_access)
       values ($1::uuid, $2::uuid, $3, 'read')`,
      [organizationId, row!.project_id, userId],
    );
    const memberChat = await chat(row!.project_id, memberId, organizationId);
    const { content } = await executeFileTool(
      'search_files',
      { query: 'zephyr' },
      {
        db: userDb(memberId, organizationId),
        userId: memberId,
        organizationId,
        temporaryChat: false,
        conversationId: memberChat,
      },
    );
    expect(
      Object.entries(ids)
        .filter(([, id]) => content.includes(id))
        .map(([name]) => name),
    ).toEqual(['openSource']);
  });

  it('keeps the sources of a workspace project out of every other workspace', async () => {
    const [row] = await owner!.query<{ id: string }>(
      `insert into public.user_projects (user_id, name, organization_id)
       values ($1, 'Workspace project', $2::uuid) returning id`,
      [userId, organizationId],
    );
    const projectId = row!.id;
    const fileId = await source(projectId, 'workspace.txt', 'magnetar rate of the workspace');
    await indexAll();

    // The owner connection skips row security, so only the statement decides.
    for (const [workspace, expected] of [
      [organizationId, ['workspace.txt']],
      [null, []],
    ] as const) {
      const scope = {
        db: owner!,
        userId,
        organizationId: workspace,
        healthSpaceProjectId: projectId,
        fileScope: { projectId, usesGlobalMemory: false },
      };
      const { hits } = await createPostgresSearchProvider({ ...scope, semantic: false }).search({
        text: 'magnetar',
        kinds: ['project_knowledge'],
        limit: 5,
      });
      expect(hits.map((hit) => hit.title)).toEqual(expected);
      const opened = await readIndexedSourceText(scope, {
        sourceId: fileId,
        kinds: ['project_knowledge'],
        maxChars: 1_000,
      });
      expect(opened?.title ?? null).toBe(expected[0] ?? null);
    }
  });

  it('gives research the saved files of its chat and never a conversation', async () => {
    const secret = await insert(
      `insert into public.web_messages (conversation_id, role, content)
       values ($1, 'user', 'zephyr merger price told only to project A') returning id`,
      [chats['a']],
    );
    await insert(
      `insert into public.web_messages (conversation_id, role, content)
       values ($1, 'user', 'zephyr said in a loose chat') returning id`,
      [chats['loose']],
    );
    await indexAll();
    const input = {
      userId,
      organizationId: null,
      query: 'zephyr',
      googleUserDataRouted: false,
      temporaryChat: false,
    };
    const titles = async (conversationId: string, temporaryChat = false) =>
      (
        await searchResearchFileSources(userDb(userId), { ...input, temporaryChat, conversationId })
      ).sources
        .map((entry) => entry.title)
        .sort();

    expect(secret).toBeTruthy();
    expect(await titles(chats['loose']!)).toEqual(['library.txt']);
    expect(await titles(chats['b']!)).toEqual(['b-brief.txt', 'b-sent.txt']);
    expect(await titles(chats['loose']!, true)).toEqual([]);
  });

  it('recalls a past chat of the same project', async () => {
    const [row] = await owner!.query<{ project_id: string }>(
      `select project_id from public.web_conversations where id = $1`,
      [chats['a']],
    );
    for (const usesGlobalMemory of [true, false]) {
      const excerpts = await loadPastChatExcerpts(userDb(userId), {
        userId,
        organizationId: null,
        query: 'zephyr merger price',
        scope: { projectId: row!.project_id, usesGlobalMemory },
      });
      expect(excerpts.map((excerpt) => excerpt.content)).toContain(
        'zephyr merger price told only to project A',
      );
    }
  });
});
