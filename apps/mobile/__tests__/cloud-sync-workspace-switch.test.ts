jest.mock('@/lib/mmkv', () => {
  const kv = new Map<string, string>();
  return {
    whenMmkvReady: jest.fn((cb: () => void) => cb()),
    rehydrateWhenMmkvReady: jest.fn(),
    mmkvStorage: {
      getItem: jest.fn().mockReturnValue(null),
      setItem: jest.fn(),
      removeItem: jest.fn(),
    },
    storage: {
      getString: (key: string) => kv.get(key),
      set: (key: string, value: string) => void kv.set(key, value),
      delete: (key: string) => void kv.delete(key),
    },
  };
});
jest.mock('@/services/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));
jest.mock('@/storage/memory', () => ({ listMemoryFacts: jest.fn().mockResolvedValue([]) }));

import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
} from '@agiworkforce/cloud-contracts';
import { storage } from '@/lib/mmkv';
import { api } from '@/services/api';
import { ApiHttpError } from '@/services/apiErrors';
import { markConversationForSync, markProjectForSync, syncNow } from '@/services/cloudSyncEngine';
import { offlineQueue } from '@/services/offlineQueue';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  invalidateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import { clearLocalCloudAccountState } from '@/src/features/auth/services/cloudAccountTeardown';
import { restoreKeptUnsentWork } from '@/src/features/auth/services/keptUnsentWork';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useMemoryStore } from '@/src/features/memory/store';
import { useProjectStore } from '@/src/features/projects/store';
import { switchWorkspace } from '@/src/features/team/switchWorkspace';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '@/stores/chat/cloudSyncStateStore';
import { useCloudMemoryStore } from '@/stores/memory/cloudMemoryStore';
import { useMemorySyncStateStore } from '@/stores/memory/memorySyncStateStore';
import { useCloudProjectStore } from '@/stores/projects/cloudProjectStore';
import { useProjectSyncStateStore } from '@/stores/projects/projectSyncStateStore';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';

const T = '2026-12-20T00:00:00.000Z';
const TEAM = '99999999-9999-4999-8999-999999999999';
const PERSONAL_MEMORY = '22222222-2222-4222-8222-222222222222';
const TEAM_MEMORY = '55555555-5555-4555-8555-555555555555';
const TEAM_PROJECT = '33333333-3333-4333-8333-333333333333';
const PERSONAL_PROJECT = '44444444-4444-4444-8444-444444444444';
const PERSONAL_CHAT = '11111111-1111-4111-8111-111111111111';

type Row = Record<string, unknown> & { id: string; org: string | null; server_version: string };
type PushItem = Record<string, unknown> & { id: string; baseVersion: string };
type RequestOptions = { headers?: Record<string, string> } | undefined;

let activeOrg: string | null;
let memberOf: Set<string>;
let version: number;
let memories: Row[];
let projects: Row[];
let conversations: Row[];

const wire = ({ org: _org, ...row }: Row) => row;

function workspaceOf(options: RequestOptions): string | null {
  const requested = options?.headers?.[MANAGED_CLOUD_ORGANIZATION_HEADER];
  if (requested === undefined) return activeOrg;
  if (requested === MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE) return null;
  if (!memberOf.has(requested)) {
    throw new ApiHttpError('You are not a member of that workspace', 403);
  }
  return requested;
}

function pulled(rows: Row[], since: string) {
  const visible = rows
    .filter((row) => row.org === activeOrg && Number(row.server_version) > Number(since))
    .sort((a, b) => Number(a.server_version) - Number(b.server_version));
  return { rows: visible.map(wire), cursor: visible.at(-1)?.server_version ?? since };
}

/** The version and workspace rule of the three sync routes: another workspace's row reads as null. */
function pushed(
  rows: Row[],
  items: PushItem[],
  org: string | null,
  write: (row: Row, item: PushItem) => void,
) {
  const applied: Array<{ id: string; server_version: string }> = [];
  const conflicts: Array<{ id: string; current: unknown }> = [];
  for (const item of items) {
    const row = rows.find((candidate) => candidate.id === item.id && candidate.org === org);
    if (!row || row.server_version !== item.baseVersion) {
      conflicts.push({ id: item.id, current: row ? wire(row) : null });
      continue;
    }
    write(row, item);
    version += 1;
    row.server_version = String(version);
    applied.push({ id: row.id, server_version: row.server_version });
  }
  return { applied, conflicts };
}

function memoryRow(id: string, org: string | null, serverVersion: string, content: string): Row {
  return {
    id,
    org,
    content,
    category: null,
    source: 'web',
    pinned: false,
    is_deleted: false,
    created_at: T,
    updated_at: T,
    server_version: serverVersion,
  };
}

function projectRow(id: string, org: string | null, serverVersion: string, name: string): Row {
  return {
    id,
    org,
    name,
    description: null,
    instructions: null,
    color: null,
    is_archived: false,
    metadata: {},
    created_at: T,
    updated_at: T,
    deleted_at: null,
    server_version: serverVersion,
  };
}

beforeEach(() => {
  __resetCloudAccountSessionForTests();
  activateCloudAccount('user-1');
  offlineQueue.clear();
  useCloudSyncStateStore.getState().reset();
  useChatCloudMessageStore.getState().clearCloudData();
  useCloudMemoryStore.getState().clearCloudMemoryData();
  useMemorySyncStateStore.getState().resetMemorySync();
  useCloudProjectStore.getState().clearCloudProjectData();
  useProjectSyncStateStore.getState().resetProjectSync();
  useChatAppModeStore.getState().setAppMode('cloud');

  activeOrg = null;
  memberOf = new Set([TEAM]);
  version = 100;
  memories = [
    memoryRow(PERSONAL_MEMORY, null, '90', 'Personal fact'),
    memoryRow(TEAM_MEMORY, TEAM, '30', 'Team fact'),
  ];
  projects = [
    projectRow(TEAM_PROJECT, TEAM, '40', 'Team launch'),
    projectRow(PERSONAL_PROJECT, null, '80', 'House move'),
  ];
  conversations = [
    {
      id: PERSONAL_CHAT,
      org: null,
      title: 'Trip',
      model: null,
      project_id: null,
      pinned: false,
      starred: false,
      archived: false,
      active_leaf_message_id: null,
      created_at: T,
      updated_at: T,
      deleted_at: null,
      server_version: '70',
    },
  ];

  (api.get as jest.Mock).mockImplementation(async (path: string) => {
    if (path === '/api/settings/organization') {
      return { workspaces: [...memberOf].map((id) => ({ id, name: 'Team', role: 'member' })) };
    }
    const since = new URL(`https://api.test${path}`).searchParams.get('since') ?? '0';
    const workspaceScope = activeOrg ?? MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE;
    if (path.startsWith('/api/memory/sync')) {
      const page = pulled(memories, since);
      return { memories: page.rows, cursor: page.cursor, hasMore: false, workspaceScope };
    }
    if (path.startsWith('/api/projects/sync')) {
      const page = pulled(projects, since);
      return { projects: page.rows, cursor: page.cursor, hasMore: false, workspaceScope };
    }
    if (path.startsWith('/api/settings/sync')) return { settings: {}, cursor: '0', hasMore: false };
    const page = pulled(conversations, since);
    return {
      conversations: page.rows,
      messages: [],
      artifacts: [],
      cursor: page.cursor,
      hasMore: false,
      workspaceScope,
    };
  });
  (api.post as jest.Mock).mockImplementation(
    async (path: string, body: Record<string, PushItem[]>, options?: RequestOptions) => {
      const org = workspaceOf(options);
      if (path === '/api/memory/sync') {
        return {
          protocolVersion: 2,
          cursor: '0',
          rejected: [],
          ...pushed(memories, body['memories'] ?? [], org, (row, item) => {
            row['is_deleted'] = item['isDeleted'] === true;
          }),
        };
      }
      if (path === '/api/projects/sync') {
        return {
          cursor: '0',
          ...pushed(projects, body['projects'] ?? [], org, (row, item) => {
            row['name'] = item['name'];
          }),
        };
      }
      if (path === '/api/chat/sync') {
        const chats = pushed(conversations, body['conversations'] ?? [], org, (row, item) => {
          row['title'] = item['title'];
        });
        return {
          protocolVersion: 2,
          cursor: '0',
          applied: { conversations: chats.applied, messages: [], artifacts: [] },
          conflicts: { conversations: chats.conflicts, messages: [], artifacts: [] },
        };
      }
      return { applied: true, cursor: '0' };
    },
  );
  (api.put as jest.Mock).mockImplementation(
    async (_path: string, body: { organizationId: string | null }) => {
      activeOrg = body.organizationId;
    },
  );
  (api.delete as jest.Mock).mockImplementation(async (_path: string, options?: RequestOptions) => {
    const org = workspaceOf(options);
    for (const row of memories) if (row.org === org) row['is_deleted'] = true;
    return { deleted: 1 };
  });
});

const serverRow = (rows: Row[], id: string) => rows.find((row) => row.id === id);
const projectNames = () =>
  useCloudProjectStore
    .getState()
    .projects.map((project) => project.name)
    .sort();
const memoryFacts = () =>
  useCloudMemoryStore
    .getState()
    .entries.filter((entry) => !entry.isDeleted)
    .map((entry) => entry.content);

async function deleteMemoryOnPhone(id: string): Promise<void> {
  await useMemoryStore.getState().fetchMemories();
  await useMemoryStore.getState().deleteMemory(id);
}

function renameChatOnPhone(title: string): void {
  useChatCloudMessageStore
    .getState()
    .patchCloudConversation(PERSONAL_CHAT, { title, userTitlePending: true });
  markConversationForSync(PERSONAL_CHAT);
  offlineQueue.enqueue({
    conversationId: PERSONAL_CHAT,
    content: 'typed offline',
    model: 'auto',
    provenance: { scope: 'cloud', ownerId: 'user-1' },
  });
}

const KEPT_WORK_KEY = 'unsent-work-kept:v1';
const SYNC_OFF_REASON = 'Your workspace administrator has turned off cloud sync for mobile.';

function endSession(): void {
  invalidateCloudAccount();
  clearLocalCloudAccountState({ keepUnsentWork: true, sessionEndedFor: 'user-1' });
}

function signInAgain(): void {
  activateCloudAccount('user-1');
  clearLocalCloudAccountState({ keepUnsentWork: true });
  restoreKeptUnsentWork('user-1');
  useChatAppModeStore.getState().setAppMode('cloud');
}

/** Team refuses every chat push by policy; Personal answers `personalFailure`, when there is one. */
function refuseTeamChatPushes(personalFailure?: ApiHttpError): void {
  const answer = (api.post as jest.Mock).getMockImplementation()!;
  (api.post as jest.Mock).mockImplementation(
    async (path: string, body: unknown, options?: RequestOptions) => {
      if (path === '/api/chat/sync') {
        if (workspaceOf(options) === TEAM) {
          throw new ApiHttpError(SYNC_OFF_REASON, 403, 'surface_sync_disabled', {
            body: { error: { type: 'organization_policy', message: SYNC_OFF_REASON } },
          });
        }
        if (personalFailure) throw personalFailure;
      }
      return answer(path, body, options);
    },
  );
}

async function renameTeamChatOnPhone(): Promise<string> {
  const teamChat = '66666666-6666-4666-8666-666666666666';
  conversations.push({ ...conversations[0]!, id: teamChat, org: TEAM, server_version: '60' });
  activeOrg = TEAM;
  await syncNow();
  useChatCloudMessageStore
    .getState()
    .patchCloudConversation(teamChat, { title: 'Team trip', userTitlePending: true });
  markConversationForSync(teamChat);
  return teamChat;
}

describe('cloud sync after the account moves to another workspace', () => {
  it('deletes a memory in the workspace it belongs to', async () => {
    await syncNow();
    activeOrg = TEAM;
    await deleteMemoryOnPhone(PERSONAL_MEMORY);
    await syncNow();

    expect(serverRow(memories, PERSONAL_MEMORY)?.['is_deleted']).toBe(true);
    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual([]);
    expect(useCloudMemoryStore.getState().heldEntries).toEqual([]);
    expect(useCloudSyncStateStore.getState().status).toBe('idle');
  });

  it('clears every memory of the workspace on screen, not the one just switched to', async () => {
    await syncNow();
    activeOrg = TEAM;
    await useMemoryStore.getState().resetMemories();

    expect(serverRow(memories, PERSONAL_MEMORY)?.['is_deleted']).toBe(true);
    expect(serverRow(memories, TEAM_MEMORY)?.['is_deleted']).toBe(false);
  });

  it('clears the memories of the workspace the question named when the list moved meanwhile', async () => {
    await syncNow();
    activeOrg = TEAM;
    await syncNow();
    await useMemoryStore.getState().fetchMemories();
    await useMemoryStore.getState().resetMemories(MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE);

    expect(serverRow(memories, PERSONAL_MEMORY)?.['is_deleted']).toBe(true);
    expect(serverRow(memories, TEAM_MEMORY)?.['is_deleted']).toBe(false);
    expect(memoryFacts()).toEqual(['Team fact']);
    expect(useMemoryStore.getState().entries).toHaveLength(1);
  });

  it('lists the workspace switched to when a sync was already running', async () => {
    await syncNow();
    const answer = (api.get as jest.Mock).getMockImplementation()!;
    let release!: () => void;
    const settingsRead = new Promise<void>((resolve) => (release = resolve));
    let reached!: () => void;
    const atSettings = new Promise<void>((resolve) => (reached = resolve));
    (api.get as jest.Mock).mockImplementation(async (path: string) => {
      if (path.startsWith('/api/settings/sync')) {
        reached();
        await settingsRead;
      }
      return answer(path);
    });
    const running = syncNow();
    await atSettings;
    await switchWorkspace(TEAM);
    release();
    await running;
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(useCloudMemoryStore.getState().workspaceScope).toBe(TEAM);
    expect(memoryFacts()).toEqual(['Team fact']);
  });

  it('saves a project edit in the workspace it belongs to', async () => {
    await syncNow();
    activeOrg = TEAM;
    useProjectStore.getState().updateProject(PERSONAL_PROJECT, { name: 'House move 2027' });
    await syncNow();
    expect(serverRow(projects, PERSONAL_PROJECT)?.['name']).toBe('House move 2027');

    activeOrg = null;
    await syncNow();
    expect(projectNames()).toEqual(['House move 2027']);
  });

  it('saves a chat rename in its workspace and keeps the prompt queued for it', async () => {
    await syncNow();
    activeOrg = TEAM;
    renameChatOnPhone('Trip to Rome');
    await syncNow();

    expect(serverRow(conversations, PERSONAL_CHAT)?.['title']).toBe('Trip to Rome');
    expect(offlineQueue.getQueueSize()).toBe(1);
    expect(useCloudSyncStateStore.getState().dirtyConversationIds).toEqual([]);
  });

  it('keeps rows and pending changes on a missing row while their workspace is unknown', async () => {
    await syncNow();
    useCloudMemoryStore.setState({ workspaceScope: null });
    useCloudProjectStore.setState({ workspaceScope: null });
    useChatCloudMessageStore.getState().patchCloudConversation(PERSONAL_CHAT, {
      organizationId: undefined,
    });
    await deleteMemoryOnPhone(PERSONAL_MEMORY);
    useProjectStore.getState().updateProject(PERSONAL_PROJECT, { name: 'House move 2027' });
    renameChatOnPhone('Trip to Rome');
    memories = [];
    projects = [];
    conversations = [];
    await syncNow();

    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual([PERSONAL_MEMORY]);
    expect(useProjectSyncStateStore.getState().dirtyProjectIds).toEqual([PERSONAL_PROJECT]);
    expect(useCloudSyncStateStore.getState().dirtyConversationIds).toEqual([PERSONAL_CHAT]);
    expect(offlineQueue.getQueueSize()).toBe(1);
  });

  it('sends a change of an unknown workspace once its workspace is the selected one', async () => {
    await syncNow();
    useCloudMemoryStore.setState({ workspaceScope: null });
    useCloudProjectStore.setState({ workspaceScope: null });
    await deleteMemoryOnPhone(PERSONAL_MEMORY);
    useProjectStore.getState().updateProject(PERSONAL_PROJECT, { name: 'House move 2027' });
    activeOrg = TEAM;
    await syncNow();
    await syncNow();
    expect(projectNames()).toEqual(['Team launch']);
    expect(memoryFacts()).toEqual(['Team fact']);

    activeOrg = null;
    await syncNow();
    expect(serverRow(memories, PERSONAL_MEMORY)?.['is_deleted']).toBe(true);
    expect(serverRow(projects, PERSONAL_PROJECT)?.['name']).toBe('House move 2027');
    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual([]);
    expect(projectNames()).toEqual(['House move 2027']);
  });

  it('lists a change of an unknown workspace again when its workspace is pulled first', async () => {
    await syncNow();
    useCloudProjectStore.setState({ workspaceScope: null });
    useProjectStore.getState().updateProject(PERSONAL_PROJECT, { name: 'House move 2027' });
    activeOrg = TEAM;
    await syncNow();
    activeOrg = null;
    (api.post as jest.Mock).mockRejectedValueOnce(new ApiHttpError('Refused', 403));
    await syncNow();

    expect(projectNames()).toEqual(['House move 2027']);
    expect(useCloudProjectStore.getState().heldProjects).toEqual([]);
    expect(useProjectSyncStateStore.getState().dirtyProjectIds).toEqual([PERSONAL_PROJECT]);
  });

  it('files a memory written before the first sync in the workspace the first sync names', async () => {
    useCloudSettingsStore.setState({ memoryEnabled: true });
    await useMemoryStore.getState().addMemory('Written before any sync');
    (api.post as jest.Mock).mockRejectedValueOnce(new ApiHttpError('Refused', 403));
    await syncNow();

    expect(memoryFacts().sort()).toEqual(['Personal fact', 'Written before any sync']);
    expect(useCloudMemoryStore.getState().heldEntries).toEqual([]);
  });

  it('sends edits kept from an ended session to the workspace they were made in', async () => {
    await syncNow();
    await deleteMemoryOnPhone(PERSONAL_MEMORY);
    useProjectStore.getState().updateProject(PERSONAL_PROJECT, { name: 'House move 2027' });
    endSession();
    activeOrg = TEAM;
    signInAgain();
    await syncNow();
    await syncNow();

    expect(serverRow(memories, PERSONAL_MEMORY)?.['is_deleted']).toBe(true);
    expect(serverRow(projects, PERSONAL_PROJECT)?.['name']).toBe('House move 2027');
    expect(projectNames()).toEqual(['Team launch']);
    expect(memoryFacts()).toEqual(['Team fact']);
    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual([]);
    expect(useProjectSyncStateStore.getState().dirtyProjectIds).toEqual([]);
  });

  it('keeps a pending project-only memory choice through an ended session', async () => {
    await syncNow();
    useProjectSyncStateStore.getState().markProjectOnlyMemoryPending(PERSONAL_PROJECT);
    endSession();
    activeOrg = TEAM;
    signInAgain();
    await syncNow();
    await syncNow();

    expect(useProjectSyncStateStore.getState().projectOnlyMemoryPendingIds).toEqual([
      PERSONAL_PROJECT,
    ]);
    expect(projectNames()).toEqual(['Team launch']);
  });

  it('keeps the edits held for another workspace when the session ends', async () => {
    await syncNow();
    await deleteMemoryOnPhone(PERSONAL_MEMORY);
    useProjectStore.getState().updateProject(PERSONAL_PROJECT, { name: 'House move 2027' });
    (api.post as jest.Mock).mockRejectedValueOnce(new ApiHttpError('Refused', 403));
    (api.post as jest.Mock).mockRejectedValueOnce(new ApiHttpError('Refused', 403));
    activeOrg = TEAM;
    await syncNow();
    endSession();
    signInAgain();
    await syncNow();

    expect(serverRow(memories, PERSONAL_MEMORY)?.['is_deleted']).toBe(true);
    expect(serverRow(projects, PERSONAL_PROJECT)?.['name']).toBe('House move 2027');
    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual([]);
  });

  it('keeps edits from a kept record that names no workspace until they reach theirs', async () => {
    await syncNow();
    await deleteMemoryOnPhone(PERSONAL_MEMORY);
    endSession();
    const { workspaceScopes: _scopes, ...older } = JSON.parse(
      storage.getString(KEPT_WORK_KEY) as string,
    ) as Record<string, unknown>;
    storage.set(KEPT_WORK_KEY, JSON.stringify(older));
    activeOrg = TEAM;
    signInAgain();
    await syncNow();
    await syncNow();
    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual([PERSONAL_MEMORY]);

    activeOrg = null;
    await syncNow();
    expect(serverRow(memories, PERSONAL_MEMORY)?.['is_deleted']).toBe(true);
  });

  it('does not report the sync policy of another workspace as the one in use', async () => {
    const teamChat = await renameTeamChatOnPhone();
    refuseTeamChatPushes();
    await syncNow();
    expect(useCloudSyncStateStore.getState().chatSyncOffReason).toBe(SYNC_OFF_REASON);

    activeOrg = null;
    await syncNow();
    expect(useCloudSyncStateStore.getState()).toMatchObject({
      status: 'idle',
      chatSyncOffReason: null,
      dirtyConversationIds: [teamChat],
    });
  });

  it('reports a failure of the workspace in use beside the sync policy of another', async () => {
    const teamChat = await renameTeamChatOnPhone();
    activeOrg = null;
    await syncNow();
    refuseTeamChatPushes(new ApiHttpError('Server error', 500));
    markConversationForSync(teamChat);
    renameChatOnPhone('Trip to Rome');
    await syncNow();

    expect(useCloudSyncStateStore.getState()).toMatchObject({
      status: 'error',
      lastError: 'Server error',
      failedSyncSteps: ['chats'],
      chatSyncOffReason: null,
    });
  });

  it('removes a row its own workspace no longer has', async () => {
    await syncNow();
    await deleteMemoryOnPhone(PERSONAL_MEMORY);
    useProjectStore.getState().updateProject(PERSONAL_PROJECT, { name: 'House move 2027' });
    renameChatOnPhone('Trip to Rome');
    memories = [];
    projects = [];
    conversations = [];
    await syncNow();

    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual([]);
    expect(projectNames()).toEqual([]);
    expect(useChatCloudMessageStore.getState().conversations).toEqual([]);
    expect(offlineQueue.getQueueSize()).toBe(0);
  });

  it('lists the older projects and memories of the workspace switched to, and only those', async () => {
    await syncNow();
    expect(projectNames()).toEqual(['House move']);
    expect(memoryFacts()).toEqual(['Personal fact']);

    activeOrg = TEAM;
    await syncNow();
    expect(projectNames()).toEqual(['Team launch']);
    expect(memoryFacts()).toEqual(['Team fact']);

    activeOrg = null;
    await syncNow();
    expect(projectNames()).toEqual(['House move']);
    expect(memoryFacts()).toEqual(['Personal fact']);
  });

  it('holds a change it could not send until it reaches its workspace', async () => {
    await syncNow();
    useProjectStore.getState().updateProject(PERSONAL_PROJECT, { name: 'House move 2027' });
    await deleteMemoryOnPhone(PERSONAL_MEMORY);
    (api.post as jest.Mock).mockRejectedValueOnce(new ApiHttpError('Refused', 403));
    (api.post as jest.Mock).mockRejectedValueOnce(new ApiHttpError('Refused', 403));
    activeOrg = TEAM;
    await syncNow();

    expect(projectNames()).toEqual(['Team launch']);
    expect(memoryFacts()).toEqual(['Team fact']);
    expect(useCloudSyncStateStore.getState().failedSyncSteps).toEqual(['memory', 'projects']);

    await syncNow();
    expect(serverRow(projects, PERSONAL_PROJECT)?.['name']).toBe('House move 2027');
    expect(serverRow(memories, PERSONAL_MEMORY)?.['is_deleted']).toBe(true);
    expect(projectNames()).toEqual(['Team launch']);
    expect(useCloudProjectStore.getState().heldProjects).toEqual([]);
    expect(useCloudSyncStateStore.getState().status).toBe('idle');
  });

  it('drops the changes of a workspace the person left and still sends the others', async () => {
    activeOrg = TEAM;
    await syncNow();
    useProjectStore.getState().updateProject(TEAM_PROJECT, { name: 'Team launch 2027' });
    await deleteMemoryOnPhone(TEAM_MEMORY);
    memberOf.clear();
    activeOrg = null;
    await syncNow();

    expect(projectNames()).toEqual(['House move']);
    expect(memoryFacts()).toEqual(['Personal fact']);
    expect(useProjectSyncStateStore.getState().dirtyProjectIds).toEqual([]);
    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual([]);
    expect(useCloudSyncStateStore.getState().status).toBe('idle');
  });

  it('sends the chats of one workspace when another refuses its own', async () => {
    const teamChat = '66666666-6666-4666-8666-666666666666';
    conversations.push({ ...conversations[0]!, id: teamChat, org: TEAM, server_version: '60' });
    activeOrg = TEAM;
    await syncNow();
    activeOrg = null;
    await syncNow();
    const store = useChatCloudMessageStore.getState();
    store.patchCloudConversation(teamChat, { title: 'Team trip', userTitlePending: true });
    markConversationForSync(teamChat);
    renameChatOnPhone('Trip to Rome');
    memberOf.clear();
    await syncNow();

    expect(serverRow(conversations, PERSONAL_CHAT)?.['title']).toBe('Trip to Rome');
    expect(useChatCloudMessageStore.getState().conversations.map((chat) => chat.id)).toEqual([
      PERSONAL_CHAT,
    ]);
    expect(useCloudSyncStateStore.getState().dirtyConversationIds).toEqual([]);
    expect(useCloudSyncStateStore.getState().status).toBe('idle');
  });

  it('keeps a pending project-only memory choice for the workspace it was made in', async () => {
    await syncNow();
    useProjectSyncStateStore.getState().markProjectOnlyMemoryPending(PERSONAL_PROJECT);
    markProjectForSync(PERSONAL_PROJECT);
    (api.post as jest.Mock).mockRejectedValueOnce(new ApiHttpError('Refused', 403));
    activeOrg = TEAM;
    await syncNow();

    expect(useProjectSyncStateStore.getState().projectOnlyMemoryPendingIds).toEqual([
      PERSONAL_PROJECT,
    ]);
  });
});
