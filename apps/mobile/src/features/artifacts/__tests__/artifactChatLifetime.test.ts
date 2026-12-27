var mockMmkv: Map<string, string>;

jest.mock('@/lib/mmkv', () => {
  mockMmkv = new Map<string, string>();
  return {
    storage: {
      getString: (key: string) => mockMmkv.get(key),
      set: (key: string, value: string) => void mockMmkv.set(key, value),
      delete: (key: string) => void mockMmkv.delete(key),
      getAllKeys: () => [...mockMmkv.keys()],
    },
    mmkvStorage: {
      getItem: (key: string) => mockMmkv.get(key) ?? null,
      setItem: (key: string, value: string) => void mockMmkv.set(key, value),
      removeItem: (key: string) => void mockMmkv.delete(key),
    },
    whenMmkvReady: (callback: () => void) => callback(),
    rehydrateWhenMmkvReady: jest.fn(),
  };
});
jest.mock('@/services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
}));
jest.mock('@/services/api', () => ({
  api: { get: jest.fn(), post: jest.fn(async () => ({})), put: jest.fn(), delete: jest.fn() },
  ApiPaywallError: class MockApiPaywallError extends Error {},
}));
jest.mock('@/services/streaming', () => ({ streamChat: jest.fn() }));

import type { ConversationSummary } from '@/types/chat';
import { captureArtifactsFromMessage } from '@/stores/chat/chatExecutionStore';
import { useChatMessageStore } from '@/stores/chat/chatMessageStore';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { deleteAllLocalChats } from '@/src/features/settings/data-controls/deleteLocalChats';
import { activateCloudAccount } from '@/src/features/auth/services/cloudAccountSession';
import { keepArtifactDraft, readArtifactDraft } from '../artifactDrafts';
import { mergeMobileArtifactsForGallery, useArtifactStore } from '../store';
import type { MobileArtifactProvenance } from '../types';

const OWNER = 'user-1';
const NOW = '2026-12-26T10:00:00.000Z';
const CHAT = '11111111-1111-7111-8111-111111111111';
const OTHER_CHAT = '22222222-2222-7222-8222-222222222222';
const THEME = { teal: '#000', terraCotta: '#000', agentThinking: '#000', agentActive: '#000' };
const PAGE =
  '<!-- agi:artifact -->\n```html\n<!doctype html><html><body>private page</body></html>\n```';

type Mode = 'local' | 'cloud';

function chat(id: string, mode: Mode, temporary: boolean): ConversationSummary {
  return {
    id,
    title: 'Private',
    createdAt: NOW,
    updatedAt: NOW,
    messageCount: 2,
    pinned: false,
    executionMode: mode,
    temporary,
  } as ConversationSummary;
}

function openChat(mode: Mode, temporary: boolean, id = CHAT) {
  if (mode === 'cloud') {
    useChatCloudMessageStore.getState().addCloudConversation(chat(id, mode, temporary));
  } else {
    useChatMessageStore.setState((state) => ({
      conversations: [...state.conversations, chat(id, mode, temporary)],
    }));
  }
}

function finishAnswer(mode: Mode, id = CHAT) {
  const provenance: MobileArtifactProvenance =
    mode === 'cloud' ? { scope: 'cloud', ownerId: OWNER } : { scope: 'local' };
  captureArtifactsFromMessage(PAGE, `${id}-answer`, id, 'Private', NOW, provenance);
}

const heldFor = (id: string) =>
  useArtifactStore.getState().artifacts.filter((artifact) => artifact.messageId === `${id}-answer`);
const stored = () => mockMmkv.get('artifact-store') ?? '';
const gallery = () => {
  const state = useArtifactStore.getState();
  return mergeMobileArtifactsForGallery(
    state.artifacts,
    state.cloudArtifacts,
    THEME,
    state.cloudArtifactsOwnerId,
  );
};

beforeEach(() => {
  activateCloudAccount(OWNER);
  useArtifactStore.setState({
    artifacts: [],
    versionsById: {},
    cloudArtifacts: [],
    cloudArtifactsOwnerId: null,
    cloudArtifactsCursor: '0',
    pendingCloudPushes: {},
    temporaryConversationIds: {},
  });
  useChatMessageStore.setState({ conversations: [], messages: {} });
  useChatCloudMessageStore.setState({ conversations: [], messages: {} });
  mockMmkv.clear();
});

describe.each(['local', 'cloud'] as const)('an artifact of a temporary %s chat', (mode) => {
  it('works while the chat is open and is never written to the phone or listed', () => {
    openChat(mode, true);
    finishAnswer(mode);

    const [artifact] = heldFor(CHAT);
    expect(artifact).toBeDefined();
    useArtifactStore.getState().saveArtifactEdit({ ...artifact!, content: '<p>private edit</p>' });

    expect(heldFor(CHAT)[0]?.content).toBe('<p>private edit</p>');
    expect(stored()).not.toContain('private');
    expect(gallery()).toEqual([]);
  });

  it('is saved once the person keeps the chat', () => {
    openChat(mode, true);
    finishAnswer(mode);
    useChatMessageStore.getState().makeConversationPermanent(CHAT);

    expect(stored()).toContain('private page');
    expect(gallery()).toHaveLength(1);
  });

  it('stays unsaved after the chat itself is gone', () => {
    openChat(mode, true);
    openChat(mode, false, OTHER_CHAT);
    finishAnswer(mode);
    useChatMessageStore.setState({ conversations: [] });
    useChatCloudMessageStore.setState({ conversations: [] });
    finishAnswer(mode, OTHER_CHAT);

    expect(stored()).toContain(`${OTHER_CHAT}-answer`);
    expect(stored()).not.toContain(`${CHAT}-answer`);
  });

  it('is still saved for an ordinary chat', () => {
    openChat(mode, false);
    finishAnswer(mode);
    expect(stored()).toContain('private page');
  });
});

it('keeps an unsaved edit from a temporary chat off the phone and in reach', () => {
  const provenance: MobileArtifactProvenance = { scope: 'local' };
  const draft = { base: 'a', content: 'private words' };
  keepArtifactDraft('artifact-1', provenance, draft, { sessionOnly: true });

  expect([...mockMmkv.values()].join()).not.toContain('private words');
  expect(readArtifactDraft('artifact-1', provenance)).toEqual(draft);
});

describe('deleting a Local chat', () => {
  it('deletes what it made, and nothing another chat made', async () => {
    openChat('local', false);
    openChat('local', false, OTHER_CHAT);
    finishAnswer('local');
    finishAnswer('local', OTHER_CHAT);
    const [gone] = heldFor(CHAT);
    keepArtifactDraft(gone!.id, { scope: 'local' }, { base: 'a', content: 'private draft' });

    await useChatMessageStore.getState().deleteConversation(CHAT);

    expect(heldFor(CHAT)).toEqual([]);
    expect(useArtifactStore.getState().versionsById[gone!.id]).toBeUndefined();
    expect(readArtifactDraft(gone!.id, { scope: 'local' })).toBeNull();
    expect(stored()).not.toContain(`${CHAT}-answer`);
    expect(heldFor(OTHER_CHAT)).toHaveLength(1);
  });

  it('covers an artifact an earlier build stored without its chat id', async () => {
    openChat('local', false);
    useChatMessageStore.setState({
      messages: {
        [CHAT]: [
          {
            id: `${CHAT}-answer`,
            conversationId: CHAT,
            role: 'assistant',
            content: PAGE,
            createdAt: NOW,
          },
        ],
      },
    });
    finishAnswer('local');
    useArtifactStore.setState((state) => ({
      artifacts: state.artifacts.map((artifact) =>
        Object.assign({}, artifact, { conversationId: undefined }),
      ),
    }));

    await useChatMessageStore.getState().deleteConversation(CHAT);
    expect(heldFor(CHAT)).toEqual([]);
  });

  it('is covered by Delete all local chats, which leaves Cloud artifacts alone', async () => {
    openChat('local', false);
    openChat('cloud', false, OTHER_CHAT);
    finishAnswer('local');
    finishAnswer('cloud', OTHER_CHAT);

    await deleteAllLocalChats();

    expect(heldFor(CHAT)).toEqual([]);
    expect(heldFor(OTHER_CHAT)).toHaveLength(1);
  });
});
