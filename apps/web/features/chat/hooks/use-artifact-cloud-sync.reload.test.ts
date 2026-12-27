import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ArtifactSyncPushItem,
  ArtifactWireDelta,
  ChatSyncPushResponse,
} from '@agiworkforce/cloud-contracts';

const authState = vi.hoisted(() => ({
  isLoaded: true,
  userId: 'user-1' as string | null,
  getToken: async () => 'test-token',
}));

vi.mock('@/lib/identity/client', () => ({ useSession: () => authState }));
vi.mock('@shared/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn(), auth: vi.fn() },
}));

const CONVERSATION = '00000000-0000-4000-8000-00000000c001';
const MESSAGE = '00000000-0000-4000-8000-00000000d001';
const DOCUMENT = '00000000-0000-4000-8000-00000000a001';
const RECORD_KEY = 'agi-artifacts-store';

/** The artifact half of /api/chat/sync: an update needs the current version, an insert an unused id. */
class FakeAccount {
  rows = new Map<string, ArtifactWireDelta>();
  version = 40;
  requestedCursors: string[] = [];
  offline = false;
  loseNextAnswer = false;

  write(item: ArtifactSyncPushItem): string {
    this.version += 1;
    const now = new Date().toISOString();
    this.rows.set(item.id, {
      id: item.id,
      conversation_id: item.conversationId,
      message_id: item.messageId ?? null,
      title: item.title ?? null,
      artifact_type: item.artifactType,
      language: item.language ?? null,
      content: item.content,
      current_version: item.currentVersion ?? 1,
      pinned: false,
      tags: [],
      created_at: this.rows.get(item.id)?.created_at ?? now,
      updated_at: now,
      deleted_at: null,
      server_version: String(this.version),
    });
    return String(this.version);
  }

  deleteElsewhere(id = DOCUMENT): void {
    const row = this.rows.get(id)!;
    this.version += 1;
    this.rows.set(id, {
      ...row,
      content: '',
      deleted_at: new Date().toISOString(),
      server_version: String(this.version),
    });
  }

  saveElsewhere(content: string, id = DOCUMENT, title = 'Plan'): void {
    this.write({
      id,
      conversationId: CONVERSATION,
      messageId: MESSAGE,
      title,
      artifactType: 'document',
      language: 'markdown',
      content,
      currentVersion: 2,
      baseVersion: '0',
    } as ArtifactSyncPushItem);
  }

  fetch = async (input: string, init?: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('Failed to fetch');
    if (init?.method !== 'POST') {
      const since = new URL(input, 'https://app.test').searchParams.get('since') ?? '0';
      this.requestedCursors.push(since);
      const artifacts = [...this.rows.values()]
        .filter((row) => BigInt(row.server_version) > BigInt(since))
        .sort((a, b) => Number(a.server_version) - Number(b.server_version));
      return Response.json({
        protocolVersion: 2,
        conversations: [],
        messages: [],
        artifacts,
        cursor: String(Math.max(Number(since), this.version)),
        hasMore: false,
      });
    }
    const { artifacts } = JSON.parse(String(init.body)) as { artifacts: ArtifactSyncPushItem[] };
    const answer: ChatSyncPushResponse = {
      protocolVersion: 2,
      applied: { conversations: [], messages: [], artifacts: [] },
      conflicts: { conversations: [], messages: [], artifacts: [] },
      cursor: '0',
    };
    for (const item of artifacts) {
      const current = this.rows.get(item.id);
      if ((current?.server_version ?? '0') === String(item.baseVersion)) {
        answer.applied.artifacts.push({ id: item.id, server_version: this.write(item) });
      } else {
        answer.conflicts.artifacts.push({ id: item.id, current: current ?? null });
      }
    }
    answer.cursor = String(this.version);
    if (this.loseNextAnswer) {
      this.loseNextAnswer = false;
      throw new TypeError('The page went away');
    }
    return Response.json(answer);
  };
}

// Every tab loads the store and the hook anew, which a busy machine does not do in five seconds.
vi.setConfig({ testTimeout: 60_000 });

type StoreModule = typeof import('../stores/artifacts-store');

interface Tab {
  store: StoreModule;
  rerender: () => void;
  close: () => void;
}

const goneTabs: Array<() => void> = [];

async function openTab(): Promise<Tab> {
  vi.resetModules();
  const listeners: EventListenerOrEventListenerObject[] = [];
  const add = window.addEventListener.bind(window);
  const spy = vi
    .spyOn(window, 'addEventListener')
    .mockImplementation(
      (
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ) => {
        if (type === 'storage') listeners.push(listener);
        add(type, listener, options);
      },
    );
  const store = await import('../stores/artifacts-store');
  spy.mockRestore();
  const { useArtifactCloudSync } = await import('./use-artifact-cloud-sync');
  const hook = renderHook(() => useArtifactCloudSync());
  const stopListening = () => {
    for (const listener of listeners) window.removeEventListener('storage', listener);
  };
  goneTabs.push(stopListening);
  return {
    store,
    rerender: () => act(() => hook.rerender()),
    close: () => {
      act(() => hook.unmount());
      stopListening();
    },
  };
}

const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const afterEditDelay = () => settle(2_100);

function readChat({ store }: Tab): void {
  act(() =>
    store.useArtifactsStore.getState().addArtifactForMessage(
      MESSAGE,
      {
        id: DOCUMENT,
        type: 'document',
        title: 'Plan',
        language: 'markdown',
        content: 'first text',
      },
      CONVERSATION,
    ),
  );
}

function save({ store }: Tab, content: string, id = DOCUMENT): void {
  act(() => void store.useArtifactsStore.getState().saveArtifactEdit(id, content));
}

/** What the panel renders: the newest entry of the version history, or the artifact without one. */
function shown({ store }: Tab, id = DOCUMENT): string | undefined {
  const state = store.useArtifactsStore.getState();
  return (
    state.getArtifactVersions(id).at(-1)?.content ??
    state.artifacts.find((artifact) => artifact.id === id)?.content
  );
}

function titleOf({ store }: Tab, id = DOCUMENT): string | undefined {
  return store.useArtifactsStore.getState().artifacts.find((artifact) => artifact.id === id)?.title;
}

function conflictOf({ store }: Tab, id = DOCUMENT) {
  return store.useArtifactsStore.getState().artifactConflicts[id];
}

function tellOtherTabs(): void {
  act(() => {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: RECORD_KEY,
        newValue: localStorage.getItem(RECORD_KEY),
        storageArea: localStorage,
      }),
    );
  });
}

let account: FakeAccount;
const device = { storage: new Map<string, string>() };

function moveToAnotherDevice(): void {
  const elsewhere = new Map(Object.entries({ ...localStorage }));
  localStorage.clear();
  for (const [key, value] of device.storage) localStorage.setItem(key, value);
  device.storage = elsewhere;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  device.storage = new Map();
  authState.userId = 'user-1';
  account = new FakeAccount();
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => account.fetch(input, init));
});

afterEach(() => {
  for (const stopListening of goneTabs.splice(0)) stopListening();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('saved artifact changes outlive the page', () => {
  it('shows the newest saved text and name after a reload, and asks nobody about it', async () => {
    let tab = await openTab();
    await settle();
    readChat(tab);
    save(tab, 'second text');
    act(() => void tab.store.useArtifactsStore.getState().renameArtifact(DOCUMENT, 'Trip plan'));
    await afterEditDelay();
    expect(account.rows.get(DOCUMENT)).toMatchObject({
      content: 'second text',
      title: 'Trip plan',
    });
    tab.close();

    tab = await openTab();
    await settle();
    readChat(tab);
    expect(shown(tab)).toBe('second text');
    expect(titleOf(tab)).toBe('Trip plan');
    await settle(35_000);

    expect(shown(tab)).toBe('second text');
    expect(conflictOf(tab)).toBeUndefined();
    expect(account.rows.get(DOCUMENT)).toMatchObject({
      content: 'second text',
      title: 'Trip plan',
    });

    save(tab, 'third text');
    await afterEditDelay();
    expect(conflictOf(tab)).toBeUndefined();
    expect(account.rows.get(DOCUMENT)?.content).toBe('third text');
  });

  it('shows a saved text the browser no longer holds, instead of the first text of the reply', async () => {
    account.saveElsewhere('saved text');
    let tab = await openTab();
    await settle();
    tab.close();

    tab = await openTab();
    await settle();
    readChat(tab);

    expect(shown(tab)).toBe('saved text');
    await settle(35_000);
    expect(shown(tab)).toBe('saved text');
    expect(conflictOf(tab)).toBeUndefined();
    expect(account.rows.get(DOCUMENT)?.content).toBe('saved text');
  });

  it('never puts the first text of the reply over a saved one, whichever arrives first', async () => {
    account.saveElsewhere('saved text');
    vi.setSystemTime(Date.now() + 60_000);

    const tab = await openTab();
    readChat(tab);
    await settle(65_000);

    expect(account.rows.get(DOCUMENT)?.content).toBe('saved text');
    expect(shown(tab)).toBe('saved text');
    expect(conflictOf(tab)).toBeUndefined();
  });

  it('keeps a duplicate and a document from a template on every device', async () => {
    let tab = await openTab();
    await settle();
    readChat(tab);
    let copy = '';
    let template = '';
    act(() => {
      const store = tab.store.useArtifactsStore.getState();
      copy = store.forkArtifact(DOCUMENT) ?? '';
      template = store.addArtifact({
        id: '00000000-0000-4000-8000-00000000a009',
        type: 'document',
        title: 'Meeting notes',
        language: 'markdown',
        content: 'template text',
        messageId: '',
        conversationId: CONVERSATION,
      });
    });
    save(tab, 'copy, edited', copy);
    await afterEditDelay();
    tab.close();

    moveToAnotherDevice();
    for (const visit of ['first', 'after a reload']) {
      tab = await openTab();
      await settle();
      expect(shown(tab, copy), visit).toBe('copy, edited');
      expect(titleOf(tab, copy), visit).toBe('Plan (copy)');
      expect(shown(tab, template), visit).toBe('template text');
      tab.close();
    }
  });

  it('settles a save whose answer was lost to the reload', async () => {
    let tab = await openTab();
    await settle();
    readChat(tab);
    await afterEditDelay();
    save(tab, 'second text');
    account.loseNextAnswer = true;
    await afterEditDelay();
    expect(account.rows.get(DOCUMENT)?.content).toBe('second text');
    save(tab, 'third text');
    tab.close();

    tab = await openTab();
    expect(shown(tab)).toBe('third text');
    await settle(35_000);

    expect(conflictOf(tab)).toBeUndefined();
    expect(shown(tab)).toBe('third text');
    expect(account.rows.get(DOCUMENT)?.content).toBe('third text');
  });

  it('keeps an edit made offline through a reload and sends it when the network is back', async () => {
    let tab = await openTab();
    await settle();
    readChat(tab);
    await afterEditDelay();
    account.offline = true;
    save(tab, 'written on the train');
    tab.close();

    tab = await openTab();
    await settle();
    expect(shown(tab)).toBe('written on the train');
    account.offline = false;
    await settle(35_000);

    expect(account.rows.get(DOCUMENT)?.content).toBe('written on the train');
    expect(conflictOf(tab)).toBeUndefined();
  });
});

describe('two places changing the same artifact', () => {
  it('asks before an edit goes over a newer one from another device, also after a reload', async () => {
    let tab = await openTab();
    await settle();
    readChat(tab);
    await afterEditDelay();
    account.offline = true;
    save(tab, 'mine');
    account.saveElsewhere('theirs');
    account.offline = false;
    await settle(65_000);

    expect(account.rows.get(DOCUMENT)?.content).toBe('theirs');
    expect(shown(tab)).toBe('theirs');
    expect(conflictOf(tab)).toMatchObject({ localContent: 'mine', serverContent: 'theirs' });
    tab.close();

    tab = await openTab();
    await settle();
    expect(shown(tab)).toBe('theirs');
    expect(conflictOf(tab)).toMatchObject({ localContent: 'mine' });

    act(
      () => void tab.store.useArtifactsStore.getState().resolveArtifactConflict(DOCUMENT, 'mine'),
    );
    expect(shown(tab)).toBe('mine');
    await afterEditDelay();
    expect(account.rows.get(DOCUMENT)?.content).toBe('mine');
    await settle(35_000);
    expect(conflictOf(tab)).toBeUndefined();
  });

  it('shows an edit from one tab in the other, and neither tab writes the other one away', async () => {
    const left = await openTab();
    await settle();
    readChat(left);
    await afterEditDelay();
    const right = await openTab();
    await settle();
    readChat(right);
    account.offline = true;

    save(left, 'from the left tab');
    act(
      () =>
        void right.store.useArtifactsStore.getState().addArtifact({
          id: '00000000-0000-4000-8000-00000000a009',
          type: 'document',
          title: 'Made on the right',
          language: 'markdown',
          content: 'right text',
          messageId: '',
          conversationId: CONVERSATION,
        }),
    );
    tellOtherTabs();

    expect(shown(right)).toBe('from the left tab');
    expect(shown(left, '00000000-0000-4000-8000-00000000a009')).toBe('right text');
    left.close();
    right.close();

    const later = await openTab();
    expect(shown(later)).toBe('from the left tab');
    expect(shown(later, '00000000-0000-4000-8000-00000000a009')).toBe('right text');
    account.offline = false;
    await settle(35_000);
    expect(account.rows.get(DOCUMENT)?.content).toBe('from the left tab');
    expect(conflictOf(later)).toBeUndefined();
  });

  it('keeps both texts when two tabs edit the same artifact before hearing of each other', async () => {
    const left = await openTab();
    await settle();
    readChat(left);
    await afterEditDelay();
    const right = await openTab();
    await settle();
    account.offline = true;

    save(left, 'left text');
    vi.setSystemTime(Date.now() + 1_000);
    save(right, 'right text');
    tellOtherTabs();

    for (const tab of [left, right]) {
      expect(shown(tab)).toBe('right text');
      expect(
        tab.store.useArtifactsStore
          .getState()
          .getArtifactVersions(DOCUMENT)
          .map((version) => version.content),
      ).toEqual(['first text', 'left text', 'right text']);
    }
    account.offline = false;
    await settle(65_000);
    expect(account.rows.get(DOCUMENT)?.content).toBe('right text');
    expect(conflictOf(left)).toBeUndefined();
    expect(conflictOf(right)).toBeUndefined();
  });
});

describe('what the browser kept', () => {
  it('reads a record of the previous release without its separate cursor', async () => {
    account.saveElsewhere('saved text');
    localStorage.setItem('agi-chat-artifact-sync-cursor:http://localhost:3000:user-1', '41');
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        state: {
          artifacts: [
            {
              id: DOCUMENT,
              type: 'document',
              title: 'Plan',
              language: 'markdown',
              content: 'first text',
              version: 1,
              createdAt: new Date().toISOString(),
              conversationId: CONVERSATION,
              messageId: MESSAGE,
            },
          ],
          versionsById: {},
          selectedArtifactId: null,
        },
        version: 3,
      }),
    );

    const tab = await openTab();
    await settle(35_000);

    expect(shown(tab)).toBe('saved text');
    expect(conflictOf(tab)).toBeUndefined();
    expect(account.rows.get(DOCUMENT)?.content).toBe('saved text');
    expect(Object.keys(localStorage).filter((key) => key.includes('sync-cursor'))).toEqual([]);
  });

  it('asks about an edit of the previous release that never reached the account', async () => {
    account.saveElsewhere('saved text');
    vi.setSystemTime(Date.now() + 60_000);
    const copy = (content: string, version: number, updatedAt?: string) => ({
      id: DOCUMENT,
      type: 'document',
      title: 'Plan',
      language: 'markdown',
      content,
      version,
      createdAt: '2026-12-01T00:00:00.000Z',
      ...(updatedAt ? { updatedAt } : {}),
      conversationId: CONVERSATION,
      messageId: MESSAGE,
    });
    const edited = copy('edited after a reload', 2, new Date().toISOString());
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        state: {
          artifacts: [edited],
          versionsById: { [DOCUMENT]: [copy('first text', 1), edited] },
          selectedArtifactId: DOCUMENT,
        },
        version: 3,
      }),
    );

    const tab = await openTab();
    await settle();

    expect(account.rows.get(DOCUMENT)?.content).toBe('saved text');
    expect(conflictOf(tab)).toMatchObject({ localContent: 'edited after a reload' });
  });

  it('shows nothing of one account to the next, and starts that one from the beginning', async () => {
    let tab = await openTab();
    await settle();
    readChat(tab);
    save(tab, 'private text');
    await afterEditDelay();
    tab.close();

    authState.userId = 'user-2';
    account = new FakeAccount();
    tab = await openTab();
    await settle();

    expect(tab.store.useArtifactsStore.getState().artifacts).toEqual([]);
    expect(account.requestedCursors[0]).toBe('0');
    expect(localStorage.getItem(RECORD_KEY)).not.toContain('private text');
    tab.close();

    authState.userId = 'user-1';
    account.saveElsewhere('private text');
    tab = await openTab();
    await settle();
    readChat(tab);
    expect(shown(tab)).toBe('private text');
  });

  it('works for the visit and starts over on the next one when the browser refuses storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError');
    });
    let tab = await openTab();
    await settle();
    readChat(tab);
    save(tab, 'second text');
    await afterEditDelay();
    expect(account.rows.get(DOCUMENT)?.content).toBe('second text');
    expect(tab.store.isArtifactPersistenceDegraded()).toBe(true);
    tab.close();

    account.requestedCursors = [];
    tab = await openTab();
    await settle();
    readChat(tab);
    expect(account.requestedCursors[0]).toBe('0');
    expect(shown(tab)).toBe('second text');
  });

  it('gives up copies the account holds before an unsent edit when storage is short, and asks for them again', async () => {
    for (let index = 0; index < 4; index += 1) {
      account.saveElsewhere(
        String(index).repeat(300_000),
        `00000000-0000-4000-8000-00000000b00${index}`,
      );
    }
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      name,
      value,
    ) {
      if (value.length > 700_000) throw new DOMException('Full', 'QuotaExceededError');
      setItem.call(this, name, value);
    });
    let tab = await openTab();
    await settle();
    account.offline = true;
    readChat(tab);
    save(tab, 'unsent text');
    expect(tab.store.isArtifactPersistenceDegraded()).toBe(false);
    tab.close();

    tab = await openTab();
    expect(shown(tab)).toBe('unsent text');
    account.offline = false;
    account.requestedCursors = [];
    await settle(35_000);
    expect(account.requestedCursors[0]).toBe('41');
    expect(shown(tab, '00000000-0000-4000-8000-00000000b003')).toBe('3'.repeat(300_000));
  });
});

function rename({ store }: Tab, title: string): void {
  act(() => void store.useArtifactsStore.getState().renameArtifact(DOCUMENT, title));
}

function answer({ store }: Tab, keep: 'mine' | 'theirs'): void {
  act(() => void store.useArtifactsStore.getState().resolveArtifactConflict(DOCUMENT, keep));
}

function versionsOf({ store }: Tab): string[] {
  return store.useArtifactsStore
    .getState()
    .getArtifactVersions(DOCUMENT)
    .map((version) => version.content);
}

function storedCopy(content: string, version = 1, updatedAt?: string) {
  return {
    id: DOCUMENT,
    type: 'document',
    title: 'Plan',
    language: 'markdown',
    content,
    version,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...(updatedAt ? { updatedAt } : {}),
    conversationId: CONVERSATION,
    messageId: MESSAGE,
  };
}

/** What a tab still running the release before this one writes on any change of its own. */
function olderReleaseWrites(...texts: string[]): void {
  const versions = texts.map((text, index) =>
    storedCopy(text, index + 1, index > 0 ? new Date().toISOString() : undefined),
  );
  localStorage.setItem(
    RECORD_KEY,
    JSON.stringify({
      state: {
        artifacts: [versions.at(-1)],
        versionsById: { [DOCUMENT]: versions },
        selectedArtifactId: DOCUMENT,
      },
      version: 3,
    }),
  );
}

async function openSavedChat(): Promise<Tab> {
  const tab = await openTab();
  await settle();
  readChat(tab);
  await afterEditDelay();
  return tab;
}

describe('a tab of another release', () => {
  it('cannot write an unsent edit away, and an edit made in it is taken over', async () => {
    const tab = await openSavedChat();
    account.offline = true;
    save(tab, 'unsent here');
    olderReleaseWrites('first text');
    tellOtherTabs();
    tab.close();

    let later = await openTab();
    expect(shown(later)).toBe('unsent here');

    vi.setSystemTime(Date.now() + 1_000);
    olderReleaseWrites('first text', 'edited in the old tab');
    tellOtherTabs();
    later.close();
    later = await openTab();
    expect(versionsOf(later)).toEqual(['first text', 'unsent here', 'edited in the old tab']);
  });

  it('cannot write an unanswered question away', async () => {
    let tab = await openSavedChat();
    account.offline = true;
    save(tab, 'mine');
    account.saveElsewhere('theirs');
    account.offline = false;
    await settle(65_000);
    expect(conflictOf(tab)).toMatchObject({ localContent: 'mine' });
    olderReleaseWrites('first text');
    tellOtherTabs();
    tab.close();

    tab = await openTab();
    expect(conflictOf(tab)).toMatchObject({ localContent: 'mine' });
  });

  it('keeps its own record beside the one of a newer release, and takes it back later', async () => {
    const tab = await openSavedChat();
    account.offline = true;
    const newer = JSON.stringify({ state: { anything: 'else' }, version: 5 });
    localStorage.setItem(RECORD_KEY, newer);
    tellOtherTabs();
    save(tab, 'unsent beside a newer release');
    expect(localStorage.getItem(RECORD_KEY)).toBe(newer);
    tab.close();

    const reloaded = await openTab();
    expect(shown(reloaded)).toBe('unsent beside a newer release');
    expect(localStorage.getItem(RECORD_KEY)).toBe(newer);
    reloaded.close();

    localStorage.removeItem(RECORD_KEY);
    const after = await openTab();
    expect(shown(after)).toBe('unsent beside a newer release');
    expect(Object.keys(localStorage)).toEqual([RECORD_KEY]);
  });
});

describe('a change of the name and a change of the text', () => {
  it.each(['name first', 'text first'])('made in two tabs both stay, the %s', async (order) => {
    const left = await openSavedChat();
    const right = await openTab();
    await settle();
    account.offline = true;
    if (order === 'name first') rename(right, 'New name');
    else save(left, 'new text');
    vi.setSystemTime(Date.now() + 1_000);
    if (order === 'name first') save(left, 'new text');
    else rename(right, 'New name');
    tellOtherTabs();

    for (const tab of [left, right]) {
      expect([titleOf(tab), shown(tab)]).toEqual(['New name', 'new text']);
    }
    account.offline = false;
    await settle(65_000);
    expect(account.rows.get(DOCUMENT)).toMatchObject({ title: 'New name', content: 'new text' });
    expect(conflictOf(left) ?? conflictOf(right)).toBeUndefined();
  });

  it('made on two devices both stay without a question', async () => {
    const tab = await openSavedChat();
    account.offline = true;
    rename(tab, 'New name');
    account.saveElsewhere('edited on the phone');
    account.offline = false;
    await settle(65_000);

    expect(conflictOf(tab)).toBeUndefined();
    expect([titleOf(tab), shown(tab)]).toEqual(['New name', 'edited on the phone']);
    expect(account.rows.get(DOCUMENT)).toMatchObject({
      title: 'New name',
      content: 'edited on the phone',
    });
  });

  it('puts only the name back when both devices renamed and one also changed the text', async () => {
    const tab = await openSavedChat();
    account.offline = true;
    rename(tab, 'My name');
    account.saveElsewhere('edited on the phone', DOCUMENT, 'Their name');
    account.offline = false;
    await settle(65_000);
    expect(conflictOf(tab)).toMatchObject({ localTitle: 'My name' });

    answer(tab, 'mine');
    await settle(35_000);
    expect(account.rows.get(DOCUMENT)).toMatchObject({
      title: 'My name',
      content: 'edited on the phone',
    });
  });
});

describe('an artifact deleted elsewhere while an edit of it waits here', () => {
  async function editOfDeleted(): Promise<Tab> {
    const tab = await openSavedChat();
    account.offline = true;
    save(tab, 'my waiting edit');
    account.deleteElsewhere();
    account.offline = false;
    await settle(65_000);
    return tab;
  }

  it('asks, and keeps the edit as a new artifact of the account', async () => {
    let tab = await editOfDeleted();
    expect(conflictOf(tab)).toMatchObject({ deleted: true, localContent: 'my waiting edit' });
    expect(tab.store.useArtifactsStore.getState().artifacts).toHaveLength(1);
    expect(tab.store.unsentArtifactEdits()).toHaveLength(1);
    tab.close();
    tab = await openTab();
    await settle();
    expect(conflictOf(tab)).toMatchObject({ deleted: true });

    answer(tab, 'mine');
    await settle(35_000);
    const [kept, ...others] = tab.store.useArtifactsStore.getState().artifacts;
    expect(others).toEqual([]);
    expect(kept).toMatchObject({ title: 'Plan', content: 'my waiting edit' });
    expect(kept?.id).not.toBe(DOCUMENT);
    expect(account.rows.get(kept!.id)?.content).toBe('my waiting edit');
    expect(account.rows.get(DOCUMENT)?.deleted_at).not.toBeNull();
  });

  it('lets it go when told to', async () => {
    const tab = await editOfDeleted();
    answer(tab, 'theirs');
    await settle(35_000);
    expect(tab.store.useArtifactsStore.getState().artifacts).toEqual([]);
    expect(tab.store.unsentArtifactEdits()).toEqual([]);
  });

  it('asks between two texts once the artifact is back', async () => {
    const tab = await editOfDeleted();
    account.saveElsewhere('restored text');
    document.dispatchEvent(new Event('keydown'));
    await settle(35_000);
    expect(shown(tab)).toBe('restored text');
    expect(conflictOf(tab)).toMatchObject({
      localContent: 'my waiting edit',
      serverContent: 'restored text',
    });
    expect(conflictOf(tab)?.deleted).toBeUndefined();
  });
});

describe('what the clock and the network do', () => {
  it.each([
    ['older', -3_600_000, 'saved elsewhere'],
    ['newer', 7_200_000, 'first text'],
  ])(
    'asks about an edit of the previous release stamped %s than the copy of the account',
    async (_age, offset, saved) => {
      account.saveElsewhere(saved);
      localStorage.setItem(
        RECORD_KEY,
        JSON.stringify({
          state: {
            artifacts: [storedCopy('edited', 2, new Date(Date.now() + offset).toISOString())],
            versionsById: {
              [DOCUMENT]: [
                storedCopy('first text'),
                storedCopy('edited', 2, new Date(Date.now() + offset).toISOString()),
              ],
            },
          },
          version: 3,
        }),
      );
      const tab = await openTab();
      await settle(35_000);

      expect(conflictOf(tab)).toMatchObject({ localContent: 'edited', serverContent: saved });
      expect(account.rows.get(DOCUMENT)?.content).toBe(saved);
    },
  );

  it.each(['GET', 'POST'])('goes on after a %s that is never answered', async (method) => {
    const tab = await openSavedChat();
    let silent = true;
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) =>
      silent && (init?.method ?? 'GET') === method
        ? new Promise<Response>(() => undefined)
        : account.fetch(input, init),
    );
    save(tab, 'edit one');
    await settle(35_000);
    silent = false;
    save(tab, 'edit two');
    await settle(180_000);

    expect(account.rows.get(DOCUMENT)?.content).toBe('edit two');
    expect(conflictOf(tab)).toBeUndefined();
  });

  it('sends an edit when the tab is put away right after it', async () => {
    const tab = await openSavedChat();
    save(tab, 'just before switching tabs');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await settle();
    expect(account.rows.get(DOCUMENT)?.content).toBe('just before switching tabs');
  });
});

describe('a record that went away or was damaged', () => {
  it('is not written again by a tab that still held the account', async () => {
    const left = await openSavedChat();
    save(left, 'private text');
    await afterEditDelay();
    const right = await openTab();
    await settle();

    act(() => left.store.useArtifactsStore.getState().reset());
    left.close();
    tellOtherTabs();
    authState.userId = null;
    right.rerender();
    await settle(100);

    expect(localStorage.getItem(RECORD_KEY) ?? '').not.toContain('private text');
    expect(right.store.useArtifactsStore.getState().artifacts).toEqual([]);
  });

  it.each<[string, Record<string, unknown>]>([
    ['an artifact that is null', { artifacts: [null, storedCopy('kept text')], cursor: '5' }],
    ['an artifact without its text', { artifacts: [{ id: DOCUMENT }], cursor: '41' }],
    [
      'an edit without its notes',
      {
        artifacts: [storedCopy('kept text')],
        pendingById: { [DOCUMENT]: { baseVersion: '41' } },
        cursor: '41',
      },
    ],
    [
      'a copy of the account without its text',
      { cloudArtifacts: [{ id: DOCUMENT, metadata: { serverVersion: '41' } }], cursor: '41' },
    ],
    ['only its first half', { artifacts: [storedCopy('kept text')] }],
  ])('opens a record with %s', async (_damage, state) => {
    localStorage.setItem(RECORD_KEY, JSON.stringify({ state, version: 4 }));
    const tab = await openTab();
    await settle();
    readChat(tab);
    if (JSON.stringify(state).includes('kept text')) expect(shown(tab)).toBe('kept text');
    save(tab, 'works');
    await settle(35_000);
    expect(account.rows.get(DOCUMENT)?.content).toBe('works');
  });

  it('holds a text the account has once less', async () => {
    const tab = await openSavedChat();
    save(tab, 'z'.repeat(100_000));
    await afterEditDelay();
    expect(account.rows.get(DOCUMENT)?.content).toHaveLength(100_000);
    expect(localStorage.getItem(RECORD_KEY)!.length).toBeLessThan(210_000);
    tab.close();
    const again = await openTab();
    expect(shown(again)).toHaveLength(100_000);
  });
});
