import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPOSER_TOGGLES,
  useChatStore,
  selectConversationMessages,
  selectIsActiveConversationStreaming,
  selectIsConversationLoading,
  selectIsConversationStreaming,
  readMessageArrayPatch,
} from './web-chat-store';

const conversationFixture = (id: string) => ({
  id,
  title: `Conversation ${id}`,
  model: null,
  projectId: null,
  isPinned: false,
  isStarred: false,
  isArchived: false,
  isTemporary: false,
  createdAt: '2026-08-11T00:00:00.000Z',
  updatedAt: '2026-08-11T00:00:00.000Z',
});

describe('chatStore, paginated conversation identity', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('upserts a fully loaded deep-linked conversation that is absent from the sidebar page', () => {
    const deepLinked = conversationFixture('deep-linked');

    useChatStore.getState().upsertConversation(deepLinked);
    useChatStore.getState().upsertConversation({ ...deepLinked, title: 'Loaded detail' });

    expect(useChatStore.getState().conversations).toEqual([
      expect.objectContaining({ id: deepLinked.id, title: 'Loaded detail' }),
    ]);
  });

  it('preserves the active detailed row when a concurrent first sidebar page omits it', () => {
    const deepLinked = conversationFixture('deep-linked');
    const recent = conversationFixture('recent');

    useChatStore.getState().upsertConversation(deepLinked);
    useChatStore.getState().setActiveConversation(deepLinked.id);
    useChatStore.getState().setConversations([recent]);

    expect(useChatStore.getState().conversations.map(({ id }) => id)).toEqual([
      deepLinked.id,
      recent.id,
    ]);
  });
});

describe('chatStore, last use of a chat', () => {
  const usedAt = (id: string) =>
    useChatStore.getState().conversations.find((conversation) => conversation.id === id)?.updatedAt;
  const send = (createdAt: string, conversationId: string) =>
    useChatStore
      .getState()
      .addMessage(
        { id: `sent-${createdAt}`, role: 'user', content: 'Hi', createdAt },
        conversationId,
      );

  beforeEach(() => {
    useChatStore.getState().reset();
    useChatStore
      .getState()
      .setConversations([conversationFixture('open'), conversationFixture('other')]);
    useChatStore.getState().setActiveConversation('open');
  });

  it('is the time of the message that was just sent, in that chat only', () => {
    send('2026-08-12T09:00:00.000Z', 'other');

    expect(usedAt('other')).toBe('2026-08-12T09:00:00.000Z');
    expect(usedAt('open')).toBe('2026-08-11T00:00:00.000Z');
  });

  it('is never set back by an older row, and gives way to the time the server says', () => {
    send('2026-08-10T09:00:00.000Z', 'open');
    expect(usedAt('open')).toBe('2026-08-11T00:00:00.000Z');

    send('2026-08-12T09:00:00.000Z', 'open');
    useChatStore
      .getState()
      .setConversations([
        { ...conversationFixture('open'), updatedAt: '2026-08-12T09:00:02.000Z' },
      ]);
    expect(usedAt('open')).toBe('2026-08-12T09:00:02.000Z');
  });

  it('is left alone when a chat is only read', () => {
    useChatStore
      .getState()
      .setMessages(
        [{ id: 'old', role: 'user', content: 'Hi', createdAt: '2026-08-12T09:00:00.000Z' }],
        'open',
      );

    expect(usedAt('open')).toBe('2026-08-11T00:00:00.000Z');
  });
});

describe('chatStore, ambient managed search', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('enables Web search for every new managed conversation by default', () => {
    expect(useChatStore.getState().getComposerToggles('conv-new').webSearchEnabled).toBe(true);
  });

  it('drops the legacy persisted opt-out during the v3 migration', async () => {
    const migrate = useChatStore.persist.getOptions().migrate;
    expect(migrate).toBeDefined();

    const migrated = await migrate!(
      { webSearchByDefault: false, sidebarCollapsed: true } as never,
      2,
    );

    expect(migrated).toMatchObject({ sidebarCollapsed: true });
    expect(migrated).not.toHaveProperty('webSearchByDefault');
  });
});

describe('chatStore, new-conversation composer toggles', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('moves pending media mode onto the conversation created by the first send', () => {
    const { setComposerToggles, adoptPendingComposerToggles } = useChatStore.getState();

    setComposerToggles({ videoMode: true, imageMode: false }, null);
    adoptPendingComposerToggles('conv-created');

    expect(useChatStore.getState().getComposerToggles('conv-created')).toMatchObject({
      videoMode: true,
      imageMode: false,
    });
    expect(useChatStore.getState().getComposerToggles(null).videoMode).toBe(false);
  });

  it('does not overwrite a target conversation that already owns toggle state', () => {
    const { setComposerToggles, adoptPendingComposerToggles } = useChatStore.getState();

    setComposerToggles({ videoMode: true }, null);
    setComposerToggles({ imageMode: true, videoMode: false }, 'conv-existing');
    adoptPendingComposerToggles('conv-existing');

    expect(useChatStore.getState().getComposerToggles('conv-existing')).toMatchObject({
      imageMode: true,
      videoMode: false,
    });
  });
});

describe('chatStore, per-conversation work mode persistence', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('records a conversation as Work once a turn ran as Work, and a chat turn never clears it', () => {
    const { markConversationWork } = useChatStore.getState();

    markConversationWork('conv-a');
    markConversationWork('conv-a');

    expect(useChatStore.getState().workModeByConversation).toEqual({ 'conv-a': 'agiwork' });
    markConversationWork(null);
    expect(useChatStore.getState().workModeByConversation).toEqual({ 'conv-a': 'agiwork' });
  });

  it('spends a past task loaded to run again on the first send, and marks nothing itself', () => {
    const { setComposerToggles, adoptPendingComposerToggles } = useChatStore.getState();

    setComposerToggles(
      { taskRerun: { constraints: 'Two pages', deliverable: '', excludedTools: [] } },
      null,
    );
    adoptPendingComposerToggles('conv-created');

    const state = useChatStore.getState();
    expect(state.workModeByConversation).not.toHaveProperty('conv-created');
    expect(state.getComposerToggles('conv-created').taskRerun).toBeNull();
  });

  it('leaves a conversation a first chat send created unmarked', () => {
    const { setComposerToggles, adoptPendingComposerToggles } = useChatStore.getState();

    setComposerToggles({ webSearchEnabled: true }, null);
    adoptPendingComposerToggles('conv-chat');

    expect(useChatStore.getState().workModeByConversation).not.toHaveProperty('conv-chat');
  });

  it('carries the Work mark when a placeholder conversation gets its server id', () => {
    const { markConversationWork, renameConversationId } = useChatStore.getState();

    markConversationWork('client-placeholder');
    renameConversationId('client-placeholder', 'conv-server');

    expect(useChatStore.getState().workModeByConversation).toEqual({ 'conv-server': 'agiwork' });
  });

  it('never refills the composer from the persisted mode after a reload', () => {
    useChatStore.getState().markConversationWork('conv-a');
    useChatStore.setState({ composerTogglesByConversation: {} });

    expect(useChatStore.getState().getComposerToggles('conv-a')).toEqual(DEFAULT_COMPOSER_TOGGLES);
  });

  it('drops a deleted conversation persisted mode', () => {
    const { markConversationWork, deleteConversation } = useChatStore.getState();

    markConversationWork('conv-a');
    deleteConversation('conv-a');

    expect(useChatStore.getState().workModeByConversation).not.toHaveProperty('conv-a');
  });

  it('persists the per-conversation work mode, unlike the rest of composerTogglesByConversation', () => {
    const partialize = useChatStore.persist.getOptions().partialize;
    expect(partialize).toBeDefined();

    useChatStore.getState().markConversationWork('conv-a');

    const persisted = partialize!(useChatStore.getState()) as {
      workModeByConversation?: Record<string, string>;
    };
    expect(persisted.workModeByConversation).toEqual({ 'conv-a': 'agiwork' });
  });

  it('rehydrates the Work mark without seeding the composer toggles', () => {
    const merge = useChatStore.persist.getOptions().merge;
    expect(merge).toBeDefined();

    useChatStore.getState().setComposerToggles({ imageMode: true }, 'conv-b');
    const rehydrated = merge!(
      { workModeByConversation: { 'conv-a': 'agiwork' } },
      useChatStore.getState(),
    );

    expect(rehydrated.workModeByConversation).toEqual({ 'conv-a': 'agiwork' });
    expect(rehydrated.composerTogglesByConversation).not.toHaveProperty('conv-a');
    expect(rehydrated.composerTogglesByConversation['conv-b']).toMatchObject({ imageMode: true });
  });
});

describe('chatStore, per-conversation transcript scope', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it("keeps a background conversation's message updates out of the active transcript", () => {
    const { setActiveConversationWithMessages, updateMessage, setActiveConversation } =
      useChatStore.getState();
    const createdAt = '2026-07-25T00:00:00.000Z';

    setActiveConversationWithMessages('conv-a', [
      { id: 'assistant-1', role: 'assistant', content: 'A partial', createdAt },
    ]);
    setActiveConversationWithMessages('conv-b', [
      { id: 'assistant-1', role: 'assistant', content: 'B answer', createdAt },
    ]);

    updateMessage('assistant-1', { content: 'A complete' }, 'conv-a');

    const stateWhileBIsActive = useChatStore.getState();
    expect(stateWhileBIsActive.messages).toEqual([
      { id: 'assistant-1', role: 'assistant', content: 'B answer', createdAt },
    ]);
    expect(selectConversationMessages('conv-a')(stateWhileBIsActive)[0]?.content).toBe(
      'A complete',
    );
    expect(selectConversationMessages('conv-b')(stateWhileBIsActive)[0]?.content).toBe('B answer');

    setActiveConversation('conv-a');
    expect(useChatStore.getState().messages[0]?.content).toBe('A complete');
  });

  it('patches one indexed row without rebuilding the other 499 message objects', () => {
    const messages = Array.from({ length: 500 }, (_, index) => ({
      id: `message-${index}`,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: `content-${index}`,
      createdAt: '2026-09-22T00:00:00.000Z',
    }));
    useChatStore.getState().setActiveConversationWithMessages('conv-500', messages);
    const before = useChatStore.getState().messages;

    useChatStore.getState().appendToMessage('message-499', '-next', 'conv-500');

    const after = useChatStore.getState().messages;
    expect(readMessageArrayPatch(after)).toEqual({ previous: before, index: 499 });
    expect(after[0]).toBe(before[0]);
    expect(after[498]).toBe(before[498]);
    expect(after[499]).not.toBe(before[499]);
    expect(after[499]?.content).toBe('content-499-next');
  });
});

describe('chatStore, per-conversation streaming scope', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('switching to a different conversation does not show it as falsely streaming', () => {
    const { startStreaming, setActiveConversationWithMessages } = useChatStore.getState();

    startStreaming('msg-a', 'conv-a');
    expect(selectIsActiveConversationStreaming(useChatStore.getState())).toBe(false);

    useChatStore.setState({ activeConversationId: 'conv-a' });
    expect(selectIsActiveConversationStreaming(useChatStore.getState())).toBe(true);

    setActiveConversationWithMessages('conv-b', []);
    expect(selectIsActiveConversationStreaming(useChatStore.getState())).toBe(false);
    expect(useChatStore.getState().isLoading).toBe(false);
    expect(useChatStore.getState().streamingConversationIds).toEqual(['conv-a']);
  });

  it("keys route UI to the URL conversation before the store's active id catches up", () => {
    const { startStreaming, setLoading } = useChatStore.getState();

    useChatStore.setState({ activeConversationId: 'conv-a' });
    startStreaming('msg-a', 'conv-a');
    setLoading(true, 'conv-a');

    const stateDuringRouteTransition = useChatStore.getState();
    expect(selectIsActiveConversationStreaming(stateDuringRouteTransition)).toBe(true);
    expect(selectIsConversationStreaming('conv-b')(stateDuringRouteTransition)).toBe(false);
    expect(selectIsConversationLoading('conv-b')(stateDuringRouteTransition)).toBe(false);
  });

  it("an orphaned background stream's completion does not wipe a genuinely-active new stream's flag", () => {
    const { startStreaming, stopStreaming, setLoading, setActiveConversationWithMessages } =
      useChatStore.getState();

    startStreaming('msg-a', 'conv-a');
    setLoading(true);
    setActiveConversationWithMessages('conv-b', []);
    startStreaming('msg-b', 'conv-b');
    setLoading(true);

    expect(selectIsActiveConversationStreaming(useChatStore.getState())).toBe(true);
    expect(useChatStore.getState().streamingConversationIds.sort()).toEqual(['conv-a', 'conv-b']);
    expect(useChatStore.getState().isLoading).toBe(true);

    stopStreaming('conv-a');
    setLoading(false, 'conv-a');

    expect(useChatStore.getState().streamingConversationIds).toEqual(['conv-b']);
    expect(selectIsActiveConversationStreaming(useChatStore.getState())).toBe(true);
    expect(useChatStore.getState().isLoading).toBe(true);
  });

  it('switching back to a conversation whose stream is still live re-shows it as streaming', () => {
    const { startStreaming, setActiveConversationWithMessages } = useChatStore.getState();

    startStreaming('msg-a', 'conv-a');
    setActiveConversationWithMessages('conv-b', []);
    expect(selectIsActiveConversationStreaming(useChatStore.getState())).toBe(false);

    setActiveConversationWithMessages('conv-a', []);
    expect(selectIsActiveConversationStreaming(useChatStore.getState())).toBe(true);
    expect(useChatStore.getState().isLoading).toBe(true);
  });

  it('user-initiated stop (no conversationId) targets only the active conversation', () => {
    const { startStreaming, stopStreaming, setActiveConversationWithMessages } =
      useChatStore.getState();

    startStreaming('msg-a', 'conv-a');
    setActiveConversationWithMessages('conv-b', []);
    startStreaming('msg-b', 'conv-b');

    stopStreaming();

    expect(useChatStore.getState().streamingConversationIds).toEqual(['conv-a']);
    expect(selectIsActiveConversationStreaming(useChatStore.getState())).toBe(false);
  });
});

describe('chatStore, per-conversation error scope', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('ignores a late error from a conversation after the user switches chats', () => {
    const { setActiveConversationWithMessages, setError } = useChatStore.getState();

    setActiveConversationWithMessages('conv-a', []);
    setError('Request failed: 504', 'conv-a');
    expect(useChatStore.getState().error).toBe('Request failed: 504');

    setActiveConversationWithMessages('conv-b', []);
    expect(useChatStore.getState().error).toBeNull();

    setError('Request failed: 504', 'conv-a');
    expect(useChatStore.getState().error).toBeNull();

    setError('B failed', 'conv-b');
    expect(useChatStore.getState().error).toBe('B failed');
  });
});

describe('chatStore, per-conversation connector opt-out', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('defaults to every connector enabled (empty disabled list)', () => {
    expect(useChatStore.getState().getDisabledConnectorIds('conv-a')).toEqual([]);
  });

  it('disables and re-enables a connector for one conversation without affecting another', () => {
    const { setConnectorEnabled, getDisabledConnectorIds } = useChatStore.getState();

    setConnectorEnabled('notion', false, 'conv-a');

    expect(getDisabledConnectorIds('conv-a')).toEqual(['notion']);
    expect(getDisabledConnectorIds('conv-b')).toEqual([]);

    setConnectorEnabled('notion', true, 'conv-a');
    expect(getDisabledConnectorIds('conv-a')).toEqual([]);
  });

  it('does not duplicate an entry when disabled twice', () => {
    const { setConnectorEnabled, getDisabledConnectorIds } = useChatStore.getState();

    setConnectorEnabled('notion', false, 'conv-a');
    setConnectorEnabled('notion', false, 'conv-a');

    expect(getDisabledConnectorIds('conv-a')).toEqual(['notion']);
  });

  it('moves the pending new-chat opt-out onto the conversation the first send created', () => {
    const { setConnectorEnabled, adoptPendingComposerToggles, getDisabledConnectorIds } =
      useChatStore.getState();

    setConnectorEnabled('notion', false, null);
    adoptPendingComposerToggles('conv-created');

    expect(getDisabledConnectorIds('conv-created')).toEqual(['notion']);
    expect(getDisabledConnectorIds(null)).toEqual([]);
  });

  it('does not overwrite a target conversation that already has its own opt-out set', () => {
    const { setConnectorEnabled, adoptPendingComposerToggles, getDisabledConnectorIds } =
      useChatStore.getState();

    setConnectorEnabled('notion', false, null);
    setConnectorEnabled('slack', false, 'conv-existing');
    adoptPendingComposerToggles('conv-existing');

    expect(getDisabledConnectorIds('conv-existing')).toEqual(['slack']);
  });

  it('drops a deleted conversation opt-out set so a recreated id starts clean', () => {
    const { setConnectorEnabled, getDisabledConnectorIds, deleteConversation } =
      useChatStore.getState();

    setConnectorEnabled('notion', false, 'conv-a');
    deleteConversation('conv-a');

    expect(getDisabledConnectorIds('conv-a')).toEqual([]);
  });

  it('persists the per-conversation opt-out set (unlike the other composer toggles)', () => {
    const partialize = useChatStore.persist.getOptions().partialize;
    expect(partialize).toBeDefined();

    useChatStore.getState().setConnectorEnabled('notion', false, 'conv-a');

    const persisted = partialize!(useChatStore.getState()) as {
      disabledConnectorIdsByConversation?: Record<string, string[]>;
    };
    expect(persisted.disabledConnectorIdsByConversation).toEqual({ 'conv-a': ['notion'] });
  });
});

describe('chatStore, per-conversation Memory opt-out', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('defaults to Memory enabled', () => {
    expect(useChatStore.getState().getMemoryEnabled('conv-a')).toBe(true);
  });

  it('disables and re-enables Memory for one conversation without affecting another', () => {
    const { setMemoryEnabled, getMemoryEnabled } = useChatStore.getState();

    setMemoryEnabled(false, 'conv-a');

    expect(getMemoryEnabled('conv-a')).toBe(false);
    expect(getMemoryEnabled('conv-b')).toBe(true);

    setMemoryEnabled(true, 'conv-a');
    expect(getMemoryEnabled('conv-a')).toBe(true);
  });

  it('moves the pending new-chat opt-out onto the conversation the first send created', () => {
    const { setMemoryEnabled, adoptPendingComposerToggles, getMemoryEnabled } =
      useChatStore.getState();

    setMemoryEnabled(false, null);
    adoptPendingComposerToggles('conv-created');

    expect(getMemoryEnabled('conv-created')).toBe(false);
    expect(getMemoryEnabled(null)).toBe(true);
  });

  it('does not overwrite a target conversation that already has its own Memory setting', () => {
    const { setMemoryEnabled, adoptPendingComposerToggles, getMemoryEnabled } =
      useChatStore.getState();

    setMemoryEnabled(false, null);
    setMemoryEnabled(true, 'conv-existing');
    adoptPendingComposerToggles('conv-existing');

    expect(getMemoryEnabled('conv-existing')).toBe(true);
  });

  it('drops a deleted conversation Memory opt-out so a recreated id starts clean', () => {
    const { setMemoryEnabled, getMemoryEnabled, deleteConversation } = useChatStore.getState();

    setMemoryEnabled(false, 'conv-a');
    deleteConversation('conv-a');

    expect(getMemoryEnabled('conv-a')).toBe(true);
  });

  it('persists the per-conversation Memory opt-out (unlike the other composer toggles)', () => {
    const partialize = useChatStore.persist.getOptions().partialize;
    expect(partialize).toBeDefined();

    useChatStore.getState().setMemoryEnabled(false, 'conv-a');

    const persisted = partialize!(useChatStore.getState()) as {
      memoryDisabledByConversation?: Record<string, boolean>;
    };
    expect(persisted.memoryDisabledByConversation).toEqual({ 'conv-a': true });
  });
});

describe('chatStore, draft mutation ownership', () => {
  beforeEach(() => useChatStore.getState().reset());

  it('preserves same-text ownership but retires text that changes away and back', () => {
    const store = useChatStore.getState();
    store.setDraftContent('first', 'conversation');
    const original = useChatStore.getState().draftOwnersByConversation['conversation'];
    store.setDraftContent('first', 'conversation');
    expect(useChatStore.getState().draftOwnersByConversation['conversation']).toBe(original);
    store.setDraftContent('second', 'conversation');
    store.setDraftContent('first', 'conversation');
    expect(useChatStore.getState().draftOwnersByConversation['conversation']).not.toBe(original);
  });

  it('gives repeated clear intents different owners without disturbing another chat', () => {
    const store = useChatStore.getState();
    store.setDraftContent('other text', 'other');
    const other = useChatStore.getState().draftOwnersByConversation['other'];
    store.clearDraftContent('conversation');
    const first = useChatStore.getState().draftOwnersByConversation['conversation'];
    store.clearDraftContent('conversation');
    expect(useChatStore.getState().draftOwnersByConversation['conversation']).not.toBe(first);
    expect(useChatStore.getState().draftOwnersByConversation['other']).toBe(other);
  });

  it('retires source and replaced destination owners on rename, then drops deleted ownership', () => {
    const store = useChatStore.getState();
    store.setDraftContent('source', 'source');
    store.setDraftContent('destination', 'destination');
    const before = useChatStore.getState().draftOwnersByConversation;
    store.renameConversationId('source', 'destination');
    const after = useChatStore.getState().draftOwnersByConversation;
    expect(after['source']).toBeUndefined();
    expect(after['destination']).not.toBe(before['source']);
    expect(after['destination']).not.toBe(before['destination']);
    store.deleteConversation('destination');
    expect(useChatStore.getState().draftOwnersByConversation['destination']).toBeUndefined();
  });

  it('does not reuse ownership after account or workspace resets', () => {
    const store = useChatStore.getState();
    store.setDraftContent('same text', 'conversation');
    const original = useChatStore.getState().draftOwnersByConversation['conversation'];
    store.resetOnWorkspaceSwitch();
    store.setDraftContent('same text', 'conversation');
    expect(useChatStore.getState().draftOwnersByConversation['conversation']).not.toBe(original);
    store.reset();
    expect(useChatStore.getState().draftOwnersByConversation).toEqual({});
  });
});
