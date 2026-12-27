import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface AssetRow {
  id: string;
  user_id: string;
  organization_id: string | null;
  mime_type: string;
  byte_size: number;
  storage_pathname: string;
  metadata: Record<string, unknown>;
  conversation_id: string | null;
  content_sha256: string | null;
  temporary_chat: boolean;
  created_at: number;
  deleted_at: number | null;
}

interface MessageRow {
  user_id: string;
  conversation_id: string;
  conversation_updated_at: number;
  attachments: string[];
}

const state = vi.hoisted(() => ({
  assets: [] as AssetRow[],
  messages: [] as MessageRow[],
  derivedFrom: [] as string[],
  beforeRelease: null as (() => Promise<void>) | null,
  afterResponse: [] as (() => Promise<void>)[],
  objects: new Map<string, Uint8Array>(),
  clock: 0,
  scope: { userId: 'user-1', organizationId: null as string | null },
}));

type NextServerModule = typeof import('next/server');
type ObjectStorageModule = typeof import('@/lib/server/object-storage');
type PolicyGateModule = typeof import('@/lib/services/organization-policy-gate');
type FileStorageModule = typeof import('@/lib/server/file-storage');

vi.mock('server-only', () => ({}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: (task: () => Promise<void>) => void state.afterResponse.push(task),
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  isPrivateObjectStorageConfigured: () => true,
  putPrivateObject: vi.fn(async ({ key, data }: { key: string; data: Uint8Array }) => {
    state.objects.set(key, data);
  }),
  deletePrivateObject: vi.fn(async (key: string) => {
    state.objects.delete(key);
  }),
  headPrivateObject: vi.fn(async (key: string) => {
    const data = state.objects.get(key);
    return data ? { contentLength: data.byteLength } : null;
  }),
  getBoundedPrivateObject: vi.fn(async (key: string) => {
    const data = state.objects.get(key);
    return data ? { data, contentType: 'text/plain', etag: 'etag-1' } : null;
  }),
}));
vi.mock('@/lib/server/file-storage', async (importOriginal) => ({
  ...(await importOriginal<FileStorageModule>()),
  resolveFileStorageAllowance: vi.fn(async () => ({ planTier: 'premium', limitBytes: null })),
  assertFileStorageAvailable: vi.fn(async () => undefined),
  admitUnderFileStorageLock: vi.fn(async () => null),
}));
vi.mock('@/lib/services/active-workspace-service', () => ({
  resolveActiveOrganizationId: async () => state.scope.organizationId,
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<PolicyGateModule>()),
  workspacesPermitProductAnalytics: vi.fn(async () => true),
  resolveSecretHandlingPolicy: vi.fn(async () => ({ mode: 'warn', organizationId: null })),
}));
vi.mock('@/lib/moderation', () => ({
  matchDenylistedUpload: (data: Uint8Array) => ({
    matched: false,
    sha256: createHash('sha256').update(data).digest('hex'),
  }),
  recordModerationEvent: vi.fn(),
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes("metadata = metadata - 'stagedCopy'")) await state.beforeRelease?.();
      return answer(sql, params);
    },
  }),
}));
vi.mock('@/lib/services/infrastructure-cost', () => ({ recordGeneratedArtifactBytes: vi.fn() }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/server/product-analytics', () => ({
  resolveProductAnalyticsSurface: () => 'web',
  trackProductAnalyticsEvent: vi.fn(),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

/** The rows and conditions of the statements these routes run, over rows held in memory. */
function answer(sql: string, params: unknown[] = []): unknown[] {
  const statement = sql.replace(/\s+/g, ' ');
  const owned = (row: AssetRow, id: unknown, userId: unknown, organizationId: unknown) =>
    row.id === id && row.user_id === userId && row.organization_id === (organizationId ?? null);
  const live = state.assets.filter((row) => row.deleted_at === null);

  if (statement.includes('insert into public.media_assets')) {
    const row: AssetRow = {
      id: `00000000-0000-4000-8000-${String(state.assets.length + 1).padStart(12, '0')}`,
      user_id: String(params[0]),
      organization_id: (params[1] as string | null) ?? null,
      mime_type: String(params[3]),
      byte_size: Number(params[4]),
      storage_pathname: String(params[6]),
      metadata: JSON.parse(String(params[13])) as Record<string, unknown>,
      conversation_id: (params[14] as string | null) ?? null,
      content_sha256: (params[15] as string | null) ?? null,
      temporary_chat: params[16] === true,
      created_at: ++state.clock,
      deleted_at: null,
    };
    state.assets.push(row);
    return [{ id: row.id }];
  }
  if (statement.includes('and content_sha256 = $2')) {
    return live.filter(
      (row) =>
        row.user_id === params[0] &&
        row.content_sha256 === params[1] &&
        row.organization_id === (params[2] ?? null) &&
        row.temporary_chat === params[3],
    );
  }
  if (statement.includes('and storage_pathname = $2')) {
    return live.filter(
      (row) => row.storage_pathname === params[1] && row.temporary_chat === params[3],
    );
  }
  if (/from public\.media_assets where id = \$1(?: limit 1)?$/.test(statement.trim())) {
    return state.assets.filter((row) => row.id === params[0]);
  }
  const target = state.assets.find((row) =>
    params[0] === null && statement.includes('($1::uuid is null or id = $1::uuid)')
      ? row.deleted_at === null &&
        row.metadata['stagedCopy'] === params[3] &&
        owned(row, row.id, params[1], params[2])
      : owned(row, params[0], params[1], params[2]),
  );
  if (statement.includes("metadata = metadata - 'stagedCopy'")) {
    const wantsDeleted = statement.includes('deleted_at is not null');
    if (!target || (target.deleted_at !== null) !== wantsDeleted) return [];
    if (statement.includes("metadata ? 'stagedCopy'") && !('stagedCopy' in target.metadata)) {
      return [];
    }
    if (
      statement.includes("metadata->>'stagedCopy' is distinct from $4::text") &&
      String(target.metadata['stagedCopy']) === params[3]
    ) {
      return [];
    }
    delete target.metadata['stagedCopy'];
    if (wantsDeleted) target.deleted_at = null;
    return [{ id: target.id }];
  }
  if (statement.includes('for update')) {
    const held = target?.metadata['stagedCopy'];
    const discardable = statement.includes("metadata->>'stagedCopy' = $4::text")
      ? String(held) === params[3]
      : held !== undefined;
    return target && target.deleted_at === null && discardable ? [target] : [];
  }
  if (statement.includes('update public.media_assets asset set deleted_at = now()')) {
    const copy = live.find((row) => owned(row, params[0], params[1], params[2]));
    if (!copy) return [];
    const [named] = (JSON.parse(String(params[3])) as { attachments: { assetId: string }[] })
      .attachments;
    const inMessage = state.messages.some(
      (message) =>
        message.user_id === copy.user_id &&
        (message.conversation_id === copy.conversation_id ||
          message.conversation_updated_at >= copy.created_at) &&
        message.attachments.includes(named!.assetId),
    );
    if (inMessage || state.derivedFrom.includes(copy.id)) return [];
    copy.deleted_at = ++state.clock;
    return [{ id: copy.id }];
  }
  if (statement.includes('update public.media_assets set deleted_at = now()')) {
    if (!target || target.deleted_at !== null) return [];
    target.deleted_at = ++state.clock;
    return [{ id: target.id }];
  }
  if (statement.includes("metadata->>'source' = $4")) {
    return target &&
      target.deleted_at === null &&
      !target.temporary_chat &&
      target.content_sha256 !== null &&
      target.metadata['source'] === params[3]
      ? [target]
      : [];
  }
  if (statement.startsWith('select id from public.media_assets')) {
    return target && target.deleted_at === null ? [{ id: target.id }] : [];
  }
  throw new Error(`unexpected statement ${statement}`);
}

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => {
    const db = { query: async (sql: string, params?: unknown[]) => answer(sql, params) };
    return {
      db: { ...db, transaction: async (run: (tx: typeof db) => unknown) => run(db) },
      userId: state.scope.userId,
      organizationId: state.scope.organizationId,
    };
  }),
}));

import { DELETE as deleteMedia, POST as restoreMedia } from '@/app/api/media/route';
import { hydrateChatAttachments } from '@/app/api/llm/v1/chat/completions/lib/chat-attachment-hydration';
import { POST as completeUpload } from '../chat-attachment/complete/route';
import { POST as attachFromLibrary } from '../chat-attachment/from-library/route';
import { DELETE as discardStaged } from '../chat-attachment/staged/route';

const ORIGIN = 'https://app.test';
const DRAFT_A = '5a3c0c0e-3f7b-4f0b-9a39-0d6a5b1f2c01';
const DRAFT_B = '5a3c0c0e-3f7b-4f0b-9a39-0d6a5b1f2c02';
let uploads = 0;

async function attach(
  content: string,
  over: { temporary?: boolean; draftId?: string } = {},
): Promise<string> {
  uploads += 1;
  const storageKey = `chat-attachments/${state.scope.userId}/${uploads}_upload.txt`;
  const data = Buffer.from(content);
  state.objects.set(storageKey, data);
  const response = await completeUpload(
    new NextRequest(`${ORIGIN}/api/uploads/chat-attachment/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        storageKey,
        fileName: 'notes.txt',
        mimeType: 'text/plain',
        byteCount: data.byteLength,
        ...over,
      }),
    }),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { attachment: { id: string } }).attachment.id;
}

async function removeCard(assetId: string | null, draftId?: string): Promise<boolean> {
  const query = new URLSearchParams({
    ...(assetId ? { assetId } : {}),
    ...(draftId ? { draftId } : {}),
  });
  const response = await discardStaged(
    new NextRequest(`${ORIGIN}/api/uploads/chat-attachment/staged?${query}`, {
      method: 'DELETE',
    }),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { removed: boolean }).removed;
}

function removeCardFromOlderPage(assetId: string): Promise<Response> {
  return deleteMedia(
    new NextRequest(`${ORIGIN}/api/media?id=${assetId}`, {
      method: 'DELETE',
      headers: { authorization: 'Bearer session-token', 'sec-fetch-site': 'same-origin' },
    }),
  );
}

function deleteInLibrary(assetId: string): Promise<Response> {
  return deleteMedia(
    new NextRequest(`${ORIGIN}/api/media?id=${assetId}`, {
      method: 'DELETE',
      headers: { 'sec-fetch-site': 'same-origin' },
    }),
  );
}

function pickFromLibrary(assetId: string): Promise<Response> {
  return attachFromLibrary(
    new NextRequest(`${ORIGIN}/api/uploads/chat-attachment/from-library`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ assetId }),
    }),
  );
}

/** What the model is handed for a turn that names a file by its id, as a phone sends it. */
async function answerTurnWith(assetId: string): Promise<string> {
  const messages = [{ role: 'user', content: [{ type: 'file', file: { asset_id: assetId } }] }];
  await hydrateChatAttachments(
    messages,
    state.scope.userId,
    undefined,
    5,
    state.scope.organizationId,
  );
  return JSON.stringify(messages);
}

function send(assetId: string): void {
  state.messages.push({
    user_id: state.scope.userId,
    conversation_id: 'conversation-1',
    conversation_updated_at: ++state.clock,
    attachments: [assetId],
  });
}

function isLive(assetId: string): boolean {
  return state.assets.some((row) => row.id === assetId && row.deleted_at === null);
}

beforeEach(() => {
  state.assets.length = 0;
  state.messages.length = 0;
  state.derivedFrom.length = 0;
  state.beforeRelease = null;
  state.afterResponse.length = 0;
  state.objects.clear();
  state.scope = { userId: 'user-1', organizationId: null };
});

describe('taking a file card off the message box', () => {
  it('moves a copy nobody else uses to Recently deleted', async () => {
    const copy = await attach('new notes');

    await expect(removeCard(copy)).resolves.toBe(true);

    expect(isLive(copy)).toBe(false);
  });

  it('answers a repeated discard without failing', async () => {
    const copy = await attach('new notes');
    await removeCard(copy);

    await expect(removeCard(copy)).resolves.toBe(false);
  });

  it('keeps a file that was sent before and attached again', async () => {
    const sent = await attach('sent notes');
    send(sent);
    const again = await attach('sent notes');
    expect(again).toBe(sent);

    await expect(removeCard(again)).resolves.toBe(false);

    expect(isLive(sent)).toBe(true);
  });

  it('keeps a Library file no message uses when it is picked and its card removed', async () => {
    const libraryFile = await attach('kept in the library');

    const picked = await pickFromLibrary(libraryFile);
    expect(picked.status).toBe(200);
    await expect(picked.json()).resolves.toMatchObject({
      attachment: { id: libraryFile, name: 'notes.txt', byteCount: 19 },
    });
    await expect(removeCard(libraryFile)).resolves.toBe(false);

    expect(isLive(libraryFile)).toBe(true);
    expect(state.assets).toHaveLength(1);
  });

  it('keeps the file another draft took while the first draft still held it', async () => {
    const firstTab = await attach('shared by two tabs');
    const secondTab = await attach('shared by two tabs');
    expect(secondTab).toBe(firstTab);

    await removeCard(firstTab);
    expect(isLive(secondTab)).toBe(true);

    send(secondTab);
    await removeCard(firstTab);
    expect(isLive(secondTab)).toBe(true);
  });

  it('stores the bytes again when the first draft let go of them before the second attached', async () => {
    const firstTab = await attach('one after the other');
    await removeCard(firstTab);

    const secondTab = await attach('one after the other');

    expect(secondTab).not.toBe(firstTab);
    expect(isLive(secondTab)).toBe(true);
  });

  it('keeps a copy its own draft already sent, whichever request arrives late', async () => {
    const copy = await attach('sent once');
    send(copy);

    await expect(removeCard(copy)).resolves.toBe(false);

    expect(isLive(copy)).toBe(true);
  });

  it('keeps a file another file was made from', async () => {
    const copy = await attach('source of an edit');
    state.derivedFrom.push(copy);

    await expect(removeCard(copy)).resolves.toBe(false);
  });

  it('keeps a file repaired for a second draft', async () => {
    const copy = await attach('lost bytes');
    state.objects.clear();
    const repaired = await attach('lost bytes');
    expect(repaired).toBe(copy);

    await expect(removeCard(repaired)).resolves.toBe(false);
  });

  it('keeps a file stored before drafts marked their copies', async () => {
    const copy = await attach('older upload');
    delete state.assets[0]!.metadata['stagedCopy'];

    await expect(removeCard(copy)).resolves.toBe(false);
    expect(isLive(copy)).toBe(true);
  });

  it('keeps a file the person restored from Recently deleted', async () => {
    const copy = await attach('restored on purpose');
    await removeCard(copy);
    await restoreMedia(new NextRequest(`${ORIGIN}/api/media?id=${copy}`, { method: 'POST' }));
    expect(isLive(copy)).toBe(true);

    await expect(removeCard(copy)).resolves.toBe(false);
  });

  it('discards a copy of a temporary chat, which never matches a saved file', async () => {
    const saved = await attach('in both kinds of chat');
    const temporary = await attach('in both kinds of chat', { temporary: true });
    expect(temporary).not.toBe(saved);

    await expect(removeCard(temporary)).resolves.toBe(true);

    expect(isLive(saved)).toBe(true);
  });

  it.each([
    ['another account', { userId: 'user-2', organizationId: null }],
    ['another workspace', { userId: 'user-1', organizationId: 'org-1' }],
  ])('never reaches a file of %s', async (_name, scope) => {
    const copy = await attach('private');
    state.scope = scope;

    await expect(removeCard(copy)).resolves.toBe(false);
    expect((await pickFromLibrary(copy)).status).toBe(404);

    expect(isLive(copy)).toBe(true);
  });

  it('refuses a request that names no file', async () => {
    const response = await discardStaged(
      new NextRequest(`${ORIGIN}/api/uploads/chat-attachment/staged`, { method: 'DELETE' }),
    );
    expect(response.status).toBe(400);
  });
});

describe('a file another device names by its id', () => {
  it('is held by the turn that sends it, before any message is saved', async () => {
    const webDraft = await attach('picked on the phone', { draftId: DRAFT_A });

    await expect(answerTurnWith(webDraft)).resolves.toContain('notes.txt (text/plain)');

    await expect(removeCard(webDraft, DRAFT_A)).resolves.toBe(false);
    expect(isLive(webDraft)).toBe(true);
  });

  it('is reported removed when the draft discards it while the turn reads it', async () => {
    const webDraft = await attach('discarded in between', { draftId: DRAFT_A });
    state.beforeRelease = async () => {
      await expect(removeCard(webDraft, DRAFT_A)).resolves.toBe(true);
    };

    await expect(answerTurnWith(webDraft)).resolves.not.toContain('file_data');
  });
});

describe('a draft whose upload got no answer', () => {
  it('lets go of its copy by its own name', async () => {
    const copy = await attach('answer lost', { draftId: DRAFT_A });
    const other = await attach('another file', { draftId: DRAFT_B });

    await expect(removeCard(null, DRAFT_A)).resolves.toBe(true);

    expect(isLive(copy)).toBe(false);
    expect(isLive(other)).toBe(true);
    expect(state.afterResponse).toHaveLength(0);
  });

  it('keeps a copy that was sent or that another account holds', async () => {
    const copy = await attach('already sent', { draftId: DRAFT_A });
    send(copy);
    await expect(removeCard(null, DRAFT_A)).resolves.toBe(false);

    state.scope = { userId: 'user-2', organizationId: null };
    await attach('theirs', { draftId: DRAFT_B });
    state.scope = { userId: 'user-1', organizationId: null };
    await expect(removeCard(null, DRAFT_B)).resolves.toBe(false);
    expect(state.assets.every((row) => row.deleted_at === null)).toBe(true);
  });

  it('is looked for again when the page closed before the file was stored', async () => {
    vi.useFakeTimers();
    try {
      await expect(removeCard(null, DRAFT_A)).resolves.toBe(false);
      const looking = Promise.all(state.afterResponse.map((task) => task()));
      await vi.advanceTimersByTimeAsync(2_000);
      const copy = await attach('stored late', { draftId: DRAFT_A });
      await vi.advanceTimersByTimeAsync(5_000);
      await looking;
      expect(isLive(copy)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a draft that uploads its own file again', () => {
  it('can still discard the copy after a lost answer and a retry', async () => {
    const lost = await attach('answer lost', { draftId: DRAFT_A });
    const retried = await attach('answer lost', { draftId: DRAFT_A });
    expect(retried).toBe(lost);

    await expect(removeCard(retried, DRAFT_A)).resolves.toBe(true);
    expect(isLive(retried)).toBe(false);
  });

  it('can still discard a copy the retry had to repair', async () => {
    await attach('bytes lost too', { draftId: DRAFT_A });
    state.objects.clear();
    const repaired = await attach('bytes lost too', { draftId: DRAFT_A });

    await expect(removeCard(repaired, DRAFT_A)).resolves.toBe(true);
  });

  it('keeps a file two drafts attached, whichever lets go', async () => {
    const copy = await attach('two drafts', { draftId: DRAFT_A });
    await attach('two drafts', { draftId: DRAFT_B });

    await expect(removeCard(copy, DRAFT_A)).resolves.toBe(false);
    await expect(removeCard(copy, DRAFT_B)).resolves.toBe(false);
    expect(isLive(copy)).toBe(true);
  });

  it('keeps a copy from a discard that names no draft or another one', async () => {
    const copy = await attach('mine', { draftId: DRAFT_A });

    await expect(removeCard(copy)).resolves.toBe(false);
    await expect(removeCard(copy, DRAFT_B)).resolves.toBe(false);
    await expect(removeCard(copy, DRAFT_A)).resolves.toBe(true);
  });
});

describe('a page opened before the discard request existed', () => {
  it('keeps a file a sent message uses and lets the page think it is done', async () => {
    const sent = await attach('sent notes');
    send(sent);
    await attach('sent notes');

    const response = await removeCardFromOlderPage(sent);

    await expect(response.json()).resolves.toEqual({ success: true });
    expect(isLive(sent)).toBe(true);
  });

  it('keeps a Library file no message uses', async () => {
    const libraryFile = await attach('kept in the library');
    await attach('kept in the library');

    await removeCardFromOlderPage(libraryFile);

    expect(isLive(libraryFile)).toBe(true);
  });

  it('still cleans up a copy nobody else uses', async () => {
    const copy = await attach('new notes');

    await removeCardFromOlderPage(copy);

    expect(isLive(copy)).toBe(false);
  });
});

describe('deleting a file in the Library', () => {
  it('still moves a file messages use to Recently deleted', async () => {
    const sent = await attach('sent notes');
    send(sent);

    const response = await deleteInLibrary(sent);

    await expect(response.json()).resolves.toEqual({ success: true });
    expect(isLive(sent)).toBe(false);
  });
});

describe('attaching a file from the Library', () => {
  it('sends the client to an upload when the stored bytes are gone', async () => {
    const file = await attach('lost bytes');
    state.objects.clear();

    expect((await pickFromLibrary(file)).status).toBe(404);
  });

  it('takes only a file that passed the checks of a chat attachment', async () => {
    const file = await attach('made elsewhere');
    state.assets[0]!.metadata['source'] = 'generated';

    expect((await pickFromLibrary(file)).status).toBe(404);
  });

  it('refuses a file that leaves with a temporary chat', async () => {
    const file = await attach('short lived', { temporary: true });

    expect((await pickFromLibrary(file)).status).toBe(404);
  });
});
