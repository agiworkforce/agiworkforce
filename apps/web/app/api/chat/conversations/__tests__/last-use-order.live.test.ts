// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ChatSyncPullResponseSchema,
  ManagedCloudConversationListResponseSchema,
  SYNC_PROTOCOL_VERSION,
} from '@agiworkforce/cloud-contracts';
import { afterAll, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type GateModule = typeof import('@/lib/managed-compute-gate');
type QuotaModule = typeof import('@/lib/services/tier-unit-quota-service');
type IndexArtifactsModule =
  typeof import('@/app/api/chat/conversations/[id]/messages/lib/index-artifacts');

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
const scope = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  userId: '',
  organizationId: null as string | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: scope.organizationId,
  })),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  buildChatSyncGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<QuotaModule>()),
  assertFreeDailyAllowance: vi.fn(async () => undefined),
}));
vi.mock(
  '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts',
  async (importOriginal) => ({
    ...(await importOriginal<IndexArtifactsModule>()),
    scheduleArtifactIndexing: vi.fn(),
  }),
);

const { GET: LIST, POST: CREATE } = await import('../route');
const { PUT } = await import('../[id]/route');
const { POST: BULK } = await import('../bulk/route');
const { GET: PULL, POST: PUSH } = await import('../../sync/route');
const { forkConversation } = await import('@/lib/services/conversation-branch-service');
const { replaceProjectConversationMembership } =
  await import('@/lib/services/project-membership-service');
const { releaseDeletedProjectContents } = await import('@/lib/server/project-deletion');
const { readRetentionBacklog, sweepOrganizationRetention } =
  await import('@/lib/services/retention-service');
const { sweepOrganizationDomain } = await import('@/lib/services/domain-retention-service');

const LAST_USED = ['2026-03-04T09:00:00.000Z', '2026-03-03T09:00:00.000Z'];
const RETENTION_DAYS = 90;
const ORIGIN = 'https://agiworkforce.com';

class RollBack extends Error {}

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

function joined(tx: DatabaseAdapter): DatabaseAdapter {
  return {
    query: (sql, params) => tx.query(sql, params),
    execute: (sql, params) => tx.execute(sql, params),
    transaction: (run) => run(tx),
    withUser: (token) => tx.withUser(token),
    withOrg: (organizationId) => tx.withOrg(organizationId),
    dispose: () => tx.dispose(),
  };
}

interface Chat {
  id: string;
  messageId: string;
}

interface Account {
  tx: DatabaseAdapter;
  newer: Chat;
  older: Chat;
  projectId: string;
}

async function addMessage(tx: DatabaseAdapter, chatId: string): Promise<string> {
  const id = randomUUID();
  await tx.execute(
    `insert into public.web_messages (id, conversation_id, role, content)
     values ($1, $2, 'user', 'hello')`,
    [id, chatId],
  );
  return id;
}

async function addEnforcedWorkspace(tx: DatabaseAdapter, organizationId: string): Promise<void> {
  await tx.execute('insert into public.profiles (id, email) values ($1, $2)', [
    scope.userId,
    `${scope.userId}@example.test`,
  ]);
  await tx.execute(`insert into public.organizations (id, name, slug) values ($1, 'QA', $2)`, [
    organizationId,
    `qa-${organizationId}`,
  ]);
  await tx.execute(
    `insert into public.organization_admin_policies
       (organization_id, retention_days, retention_enforced) values ($1, $2, true)`,
    [organizationId, RETENTION_DAYS],
  );
}

async function inAccount(
  run: (account: Account) => Promise<void>,
  organizationId: string | null = null,
): Promise<void> {
  scope.userId = `qa-last-use-${randomUUID()}`;
  scope.organizationId = organizationId;
  await database!
    .transaction(async (tx) => {
      scope.db = joined(tx);
      if (organizationId) await addEnforcedWorkspace(tx, organizationId);
      const [project] = await tx.query<{ id: string }>(
        `insert into public.user_projects (user_id, organization_id, name, created_at, updated_at)
         values ($1, $2, 'Shop', $3, $3) returning id::text as id`,
        [scope.userId, organizationId, LAST_USED[1]],
      );
      const chats: Chat[] = [];
      for (const [index, usedAt] of LAST_USED.entries()) {
        const id = randomUUID();
        await tx.execute(
          `insert into public.web_conversations (id, user_id, organization_id, title)
           values ($1, $2, $3, $4)`,
          [id, scope.userId, organizationId, `Chat ${index}`],
        );
        const messageId = await addMessage(tx, id);
        await tx.execute(
          'update public.web_conversations set updated_at = $2::timestamptz where id = $1',
          [id, usedAt],
        );
        chats.push({ id, messageId });
      }
      await run({ tx: scope.db, newer: chats[0]!, older: chats[1]!, projectId: project!.id });
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    })
    .finally(() => {
      scope.db = null;
    });
}

function send(path: string, method: string, body: unknown): NextRequest {
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function put(chat: Chat, body: unknown): Promise<void> {
  const response = await PUT(send(`/api/chat/conversations/${chat.id}`, 'PUT', body), {
    params: Promise.resolve({ id: chat.id }),
  });
  expect(response.status).toBe(200);
}

async function push(tx: DatabaseAdapter, chat: Chat, change: Record<string, unknown>) {
  const { version } = await stateOf(tx, chat);
  const response = await PUSH(
    send('/api/chat/sync', 'POST', {
      protocolVersion: SYNC_PROTOCOL_VERSION,
      conversations: [{ id: chat.id, baseVersion: version, ...change }],
      messages: [],
    }),
  );
  expect((await response.json()).conflicts.conversations).toEqual([]);
}

async function stateOf(tx: DatabaseAdapter, chat: Chat) {
  const [row] = await tx.query<{ used: string | Date; version: string }>(
    `select updated_at as used, server_version::text as version
       from public.web_conversations where id = $1`,
    [chat.id],
  );
  return { usedAt: new Date(row!.used).toISOString(), version: row!.version };
}

async function list() {
  const response = await LIST(new NextRequest(`${ORIGIN}/api/chat/conversations`));
  return ManagedCloudConversationListResponseSchema.parse(
    JSON.parse(JSON.stringify(await response.json())),
  ).conversations;
}

const CHANGES: ReadonlyArray<[string, (account: Account) => Promise<unknown>]> = [
  ['a new name', ({ older }) => put(older, { title: 'Renamed' })],
  ['a pin', ({ older }) => put(older, { pinned: true })],
  ['a star', ({ older }) => put(older, { starred: true })],
  ['the archive', ({ older }) => put(older, { archived: true })],
  ['another model', ({ older }) => put(older, { model: 'auto' })],
  ['a project', ({ older, projectId }) => put(older, { projectId })],
  [
    'a name and a pin from the phone',
    ({ tx, older }) => push(tx, older, { title: 'x', pinned: true }),
  ],
  [
    'archiving all',
    () => BULK(send('/api/chat/conversations/bulk', 'POST', { action: 'archive_all' })),
  ],
  [
    'the chats chosen for a project',
    ({ tx, older, projectId }) =>
      replaceProjectConversationMembership(tx, {
        userId: scope.userId,
        organizationId: scope.organizationId,
        projectId,
        conversationIds: [older.id],
      }),
  ],
  [
    'the end of its project',
    async ({ tx, older, projectId }) => {
      await tx.execute('update public.web_conversations set project_id = $2 where id = $1', [
        older.id,
        projectId,
      ]);
      await releaseDeletedProjectContents(tx, {
        projectId,
        userId: scope.userId,
        organizationId: scope.organizationId,
      });
    },
  ],
];

const NO_ACTIVITY = new Set(['a new name', 'a pin', 'a name and a pin from the phone']);

async function moveToProject({ tx, older, projectId }: Account): Promise<void> {
  await tx.execute(
    `update public.web_conversations set project_id = $2, updated_at = $3::timestamptz
      where id = $1`,
    [older.id, projectId, LAST_USED[1]],
  );
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('the last use of a chat, which orders every list', () => {
  it.each(CHANGES)('stays through %s, whose version tells other devices', async (_name, change) => {
    await inAccount(async (account) => {
      const before = await stateOf(account.tx, account.older);

      await change(account);

      const after = await stateOf(account.tx, account.older);
      expect(after.usedAt).toBe(before.usedAt);
      expect(BigInt(after.version)).toBeGreaterThan(BigInt(before.version));
    });
  });

  it('keeps a renamed chat at its place in the list, with a higher version', async () => {
    await inAccount(async ({ newer, older }) => {
      const before = await list();
      await put(older, { title: 'Renamed' });
      const after = await list();

      expect(after.map(({ id }) => id)).toEqual([newer.id, older.id]);
      expect(after[1]!.title).toBe('Renamed');
      expect(BigInt(after[1]!.server_version!)).toBeGreaterThan(BigInt(before[1]!.server_version!));
    });
  });

  it('hands a renamed chat to a device that asks for what changed since', async () => {
    await inAccount(async ({ tx, newer, older }) => {
      const { version } = await stateOf(tx, older);
      const { version: other } = await stateOf(tx, newer);
      const since = BigInt(version) > BigInt(other) ? version : other;
      await put(older, { title: 'Renamed' });

      const response = await PULL(new NextRequest(`${ORIGIN}/api/chat/sync?since=${since}`));
      const { conversations } = ChatSyncPullResponseSchema.parse(await response.json());

      expect(conversations.map(({ id, title }) => [id, title])).toEqual([[older.id, 'Renamed']]);
    });
  });

  it('moves a chat to the top when a message is added', async () => {
    await inAccount(async ({ tx, newer, older }) => {
      await addMessage(tx, older.id);
      expect((await list()).map(({ id }) => id)).toEqual([older.id, newer.id]);
    });
  });
});

// llm-guardrail-allow: the same gate as above.
describe.skipIf(!live)('a workspace that enforces retention', () => {
  const chatIsKept = async ({ tx, older }: Account) => {
    const rows = await tx.query('select 1 from public.web_conversations where id = $1', [older.id]);
    return rows.length === 1;
  };
  const projectIsKept = async ({ tx, projectId }: Account) => {
    const rows = await tx.query('select 1 from public.user_projects where id = $1::uuid', [
      projectId,
    ]);
    return rows.length === 1;
  };

  it.each([
    ...CHANGES,
    ['another model from the phone', ({ tx, older }) => push(tx, older, { model: 'auto' })],
    [
      'a project and a name from the phone',
      ({ tx, older, projectId }) => push(tx, older, { title: 'x', projectId }),
    ],
    [
      'the same chat created again',
      async ({ older }) => {
        const body = { id: older.id, title: 'x', model: 'auto' };
        expect((await CREATE(send('/api/chat/conversations', 'POST', body))).ok).toBe(true);
      },
    ],
    ['taking it out of the archive', ({ older }) => put(older, { archived: false })],
  ] satisfies typeof CHANGES)(
    'counts %s as it did, except a name or a pin',
    async (name, change) => {
      const organizationId = randomUUID();
      await inAccount(async (account) => {
        await change(account);
        const waiting = await readRetentionBacklog(account.tx, organizationId);
        await sweepOrganizationRetention(account.tx, organizationId);

        const kept = !NO_ACTIVITY.has(name);
        expect(await chatIsKept(account)).toBe(kept);
        expect(waiting.pendingDeletions).toBe(name === 'archiving all' ? 0 : kept ? 1 : 2);
      }, organizationId);
    },
  );

  const inProject: ReadonlyArray<[string, boolean, (account: Account) => Promise<unknown>]> = [
    ['moving an old chat into it', true, ({ older, projectId }) => put(older, { projectId })],
    [
      'moving one into it on the phone',
      true,
      ({ tx, older, projectId }) => push(tx, older, { projectId }),
    ],
    [
      'choosing its chats',
      true,
      ({ tx, older, projectId }) =>
        replaceProjectConversationMembership(tx, {
          userId: scope.userId,
          organizationId: scope.organizationId,
          projectId,
          conversationIds: [older.id],
        }),
    ],
    [
      'archiving one of its chats',
      true,
      async (account) => {
        await moveToProject(account);
        await put(account.older, { archived: true });
      },
    ],
    [
      'renaming one of its chats',
      false,
      async (account) => {
        await moveToProject(account);
        await put(account.older, { title: 'Renamed' });
      },
    ],
  ];

  it.each(inProject)('after %s keeps a long unused project: %s', async (_name, kept, change) => {
    const organizationId = randomUUID();
    await inAccount(async (account) => {
      const before = await stateOf(account.tx, account.older);
      await change(account);
      await sweepOrganizationDomain(account.tx, {
        organizationId,
        domain: 'projects',
        retentionDays: RETENTION_DAYS,
      });

      expect(await projectIsKept(account)).toBe(kept);
      expect((await stateOf(account.tx, account.older)).usedAt).toBe(before.usedAt);
    }, organizationId);
  });
});

// llm-guardrail-allow: the same gate as above.
describe.skipIf(!live)('the name of a copied chat', () => {
  it('says copy or branch and counts on, also from a copy', async () => {
    await inAccount(async ({ tx, newer }) => {
      const copy = async (source: Chat, kind: 'copy' | 'branch') => {
        const made = await forkConversation(tx, scope.userId, {
          sourceConversationId: source.id,
          messageId: source.messageId,
          requestId: randomUUID(),
          kind,
        });
        const [message] = await tx.query<{ id: string }>(
          'select id from public.web_messages where conversation_id = $1 and deleted_at is null',
          [made.id],
        );
        return { id: made.id, messageId: message!.id, title: made.title };
      };

      const first = await copy(newer, 'copy');
      const ofCopy = await copy(first, 'copy');
      const again = await copy(newer, 'copy');
      const branch = await copy(newer, 'branch');
      const ofBranch = await copy(branch, 'branch');

      expect([first, ofCopy, again, branch, ofBranch].map(({ title }) => title)).toEqual([
        'Chat 0 (copy)',
        'Chat 0 (copy 2)',
        'Chat 0 (copy 3)',
        'Chat 0 (branch)',
        'Chat 0 (branch 2)',
      ]);
    });
  });
});
