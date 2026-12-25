import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArtifactWireDelta, ChatSyncPushResponse } from '@agiworkforce/cloud-contracts';
import { localModelId } from '@agiworkforce/local-runtime-contract';
import { useChatStore } from '@shared/stores/web-chat-store';
import { ARTIFACT_PANEL_OVERLAY_QUERY, useArtifactsStore } from './artifacts-store';

function cloudDelta(overrides: Partial<ArtifactWireDelta> = {}): ArtifactWireDelta {
  return {
    id: 'artifact-cloud',
    conversation_id: 'conv-cloud',
    message_id: 'msg-cloud',
    title: 'Cloud artifact',
    artifact_type: 'html',
    language: 'html',
    content: '<main>Cloud</main>',
    current_version: 2,
    pinned: false,
    tags: [],
    created_at: '2026-07-17T00:00:00.000Z',
    updated_at: '2026-07-17T00:01:00.000Z',
    deleted_at: null,
    server_version: '12',
    ...overrides,
  };
}

describe('chat artifacts sidecar store', () => {
  beforeEach(() => {
    useArtifactsStore.getState().clearArtifacts();
  });

  it('upserts artifacts with stable ids for sidecar selection', () => {
    const store = useArtifactsStore.getState();

    store.upsertArtifact({
      id: 'artifact-1',
      type: 'html',
      title: 'Preview',
      language: 'html',
      content: '<main>Hello</main>',
      messageId: 'msg-1',
    });
    store.upsertArtifact({
      id: 'artifact-1',
      type: 'html',
      title: 'Preview v2',
      language: 'html',
      content: '<main>Hello again</main>',
      messageId: 'msg-1',
    });

    const state = useArtifactsStore.getState();
    expect(state.artifacts).toHaveLength(1);
    expect(state.artifacts[0]?.id).toBe('artifact-1');
    expect(state.artifacts[0]?.title).toBe('Preview v2');
    expect(state.selectedArtifactId).toBe('artifact-1');
  });

  it('exposes content-keyed revision history to the artifact panel', () => {
    const store = useArtifactsStore.getState();
    const base = {
      id: 'artifact-versioned',
      type: 'html' as const,
      title: 'Preview',
      language: 'html',
      messageId: 'msg-versioned',
      conversationId: 'conv-versioned',
    };

    store.upsertArtifact({ ...base, content: '<main>Version one</main>' });
    store.upsertArtifact({ ...base, content: '<main>Version two</main>' });

    expect(useArtifactsStore.getState().getArtifactVersions(base.id)).toEqual([
      expect.objectContaining({ version: 1, content: '<main>Version one</main>' }),
      expect.objectContaining({ version: 2, content: '<main>Version two</main>' }),
    ]);
  });

  describe('restoreArtifactVersion', () => {
    const base = {
      id: 'artifact-restore',
      type: 'html' as const,
      title: 'Preview',
      language: 'html',
      messageId: 'msg-restore',
      conversationId: 'conv-restore',
    };

    function seedThreeVersions() {
      const store = useArtifactsStore.getState();
      store.upsertArtifact({ ...base, content: '<main>one</main>' });
      store.upsertArtifact({ ...base, content: '<main>two</main>' });
      store.upsertArtifact({ ...base, content: '<main>three</main>' });
    }

    it('appends the restored content as the new latest version', () => {
      seedThreeVersions();

      expect(useArtifactsStore.getState().restoreArtifactVersion(base.id, 0)).toBe(true);

      const state = useArtifactsStore.getState();
      expect(state.artifacts.find((a) => a.id === base.id)?.content).toBe('<main>one</main>');
      expect(state.getArtifactVersions(base.id).map((v) => v.content)).toEqual([
        '<main>one</main>',
        '<main>two</main>',
        '<main>three</main>',
        '<main>one</main>',
      ]);
    });

    it('is a no-op for an unknown index or content that is already current', () => {
      seedThreeVersions();
      const before = useArtifactsStore.getState().getArtifactVersions(base.id).length;

      expect(useArtifactsStore.getState().restoreArtifactVersion(base.id, 99)).toBe(false);
      expect(useArtifactsStore.getState().restoreArtifactVersion(base.id, 2)).toBe(false);
      expect(useArtifactsStore.getState().restoreArtifactVersion('missing-id', 0)).toBe(false);

      expect(useArtifactsStore.getState().getArtifactVersions(base.id).length).toBe(before);
    });
  });

  it('scopes artifacts to their conversationId via addArtifactForMessage', () => {
    const store = useArtifactsStore.getState();

    store.addArtifactForMessage(
      'msg-conv-a',
      {
        id: 'art-conv-a',
        type: 'code',
        title: 'Snippet A',
        language: 'ts',
        content: 'const x = 1;',
      },
      'conv-a',
    );

    store.addArtifactForMessage(
      'msg-conv-b',
      {
        id: 'art-conv-b',
        type: 'html',
        title: 'Snippet B',
        language: 'html',
        content: '<p>hello</p>',
      },
      'conv-b',
    );

    const state = useArtifactsStore.getState();
    expect(state.artifacts).toHaveLength(2);
    expect(state.getConversationArtifacts('conv-a')).toHaveLength(1);
    expect(state.getConversationArtifacts('conv-a')[0]?.id).toBe('art-conv-a');
    expect(state.getConversationArtifacts('conv-b')).toHaveLength(1);
    expect(state.getConversationArtifacts('conv-b')[0]?.id).toBe('art-conv-b');
    expect(state.getConversationArtifacts('conv-c')).toHaveLength(0);
  });

  it('getConversationArtifacts excludes orphaned artifacts without a conversationId', () => {
    const store = useArtifactsStore.getState();
    store.upsertArtifact({
      id: 'orphan-1',
      type: 'code',
      title: 'Orphan',
      language: 'js',
      content: 'console.log("hi");',
      messageId: 'msg-orphan',
      // no conversationId
    });

    const state = useArtifactsStore.getState();
    expect(state.artifacts).toHaveLength(1);
    expect(state.getConversationArtifacts('any-conv')).toHaveLength(0);
  });

  it('backfills a missing conversationId on a later content-equal upsert', () => {
    const store = useArtifactsStore.getState();
    const base = {
      id: 'art-backfill',
      type: 'html' as const,
      title: 'Live Color Picker',
      language: 'html',
      content: '<input type="range">',
      messageId: 'msg-bf',
    };

    store.upsertArtifact({ ...base });
    expect(useArtifactsStore.getState().getConversationArtifacts('conv-loaded')).toHaveLength(0);

    store.upsertArtifact({ ...base, conversationId: 'conv-loaded' });

    const state = useArtifactsStore.getState();
    expect(state.artifacts).toHaveLength(1);
    expect(state.artifacts[0]?.conversationId).toBe('conv-loaded');
    expect(state.getConversationArtifacts('conv-loaded')).toHaveLength(1);
  });

  it('never clobbers a known conversationId with undefined on a later upsert', () => {
    const store = useArtifactsStore.getState();
    const base = {
      id: 'art-keep',
      type: 'html' as const,
      title: 'Keeper',
      language: 'html',
      content: '<p>x</p>',
      messageId: 'msg-keep',
    };

    store.upsertArtifact({ ...base, conversationId: 'conv-keep' });
    store.upsertArtifact({ ...base });

    const state = useArtifactsStore.getState();
    expect(state.artifacts[0]?.conversationId).toBe('conv-keep');
    expect(state.getConversationArtifacts('conv-keep')).toHaveLength(1);
  });

  it('overlays a pulled cloud edit on the matching locally derived artifact', () => {
    const store = useArtifactsStore.getState();
    store.addArtifactForMessage(
      'msg-cloud',
      {
        id: 'artifact-cloud',
        type: 'html',
        title: 'Derived artifact',
        language: 'html',
        content: '<main>Derived</main>',
      },
      'conv-cloud',
    );

    store.applyCloudArtifactDeltas([cloudDelta()]);

    expect(useArtifactsStore.getState().getConversationArtifacts('conv-cloud')).toEqual([
      expect.objectContaining({
        id: 'artifact-cloud',
        title: 'Cloud artifact',
        content: '<main>Cloud</main>',
      }),
    ]);
  });

  it('keeps a saved local edit over the cloud copy and records it as a new version', () => {
    const store = useArtifactsStore.getState();
    const base = {
      id: 'artifact-cloud',
      type: 'html' as const,
      title: 'Cloud artifact',
      language: 'html',
      messageId: 'msg-cloud',
      conversationId: 'conv-cloud',
    };
    store.upsertArtifact({ ...base, content: '<main>Derived</main>' });
    store.applyCloudArtifactDeltas([cloudDelta()]);
    store.upsertArtifact({ ...base, content: '<main>Edited here</main>', createdAt: new Date() });

    const state = useArtifactsStore.getState();
    expect(state.getConversationArtifacts('conv-cloud')).toEqual([
      expect.objectContaining({ id: 'artifact-cloud', content: '<main>Edited here</main>' }),
    ]);
    expect(state.artifacts.find((a) => a.id === 'artifact-cloud')?.content).toBe(
      '<main>Edited here</main>',
    );
    expect(state.getArtifactVersions('artifact-cloud').map((v) => v.content)).toEqual([
      '<main>Derived</main>',
      '<main>Cloud</main>',
      '<main>Edited here</main>',
    ]);
  });

  it('keeps a pulled tombstone so a derived artifact cannot reappear', () => {
    const store = useArtifactsStore.getState();
    store.addArtifactForMessage(
      'msg-cloud',
      {
        id: 'artifact-cloud',
        type: 'html',
        title: 'Derived artifact',
        language: 'html',
        content: '<main>Derived</main>',
      },
      'conv-cloud',
    );

    store.applyCloudArtifactDeltas([
      cloudDelta({ deleted_at: '2026-07-17T00:02:00.000Z', server_version: '13' }),
    ]);

    expect(useArtifactsStore.getState().getConversationArtifacts('conv-cloud')).toEqual([]);
  });
});

describe('local artifact push batching', () => {
  const CONVERSATION_ID = '00000000-0000-4000-8000-00000000c001';
  const MESSAGE_ID = '00000000-0000-4000-8000-00000000d001';
  const ARTIFACT_ID = '00000000-0000-4000-8000-00000000a001';
  const SAVED_CONVERSATION_ID = '00000000-0000-4000-8000-00000000c002';
  const SAVED_MESSAGE_ID = '00000000-0000-4000-8000-00000000d002';
  const SAVED_ARTIFACT_ID = '00000000-0000-4000-8000-00000000a002';
  const BOTH_ARTIFACT_IDS = [ARTIFACT_ID, SAVED_ARTIFACT_ID];

  function pushableDelta(overrides: Partial<ArtifactWireDelta> = {}): ArtifactWireDelta {
    return cloudDelta({
      id: ARTIFACT_ID,
      conversation_id: CONVERSATION_ID,
      message_id: MESSAGE_ID,
      ...overrides,
    });
  }

  function seedLocalArtifact(content = '<main>Local</main>'): void {
    useArtifactsStore.getState().addArtifact({
      id: ARTIFACT_ID,
      type: 'html',
      title: 'Local artifact',
      language: 'html',
      content,
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
    });
  }

  function seedSavedChatArtifact(): void {
    useArtifactsStore.getState().addArtifact({
      id: SAVED_ARTIFACT_ID,
      type: 'html',
      title: 'Saved chat artifact',
      language: 'html',
      content: '<main>Saved</main>',
      messageId: SAVED_MESSAGE_ID,
      conversationId: SAVED_CONVERSATION_ID,
    });
  }

  function heldArtifactIds(): string[] {
    return useArtifactsStore
      .getState()
      .artifacts.map((artifact) => artifact.id)
      .sort();
  }

  function pushBatchIds(): string[] {
    return useArtifactsStore
      .getState()
      .collectArtifactPushBatch()
      .map((item) => item.id)
      .sort();
  }

  function browserCopyIds(): string[] {
    const stored = JSON.parse(localStorage.getItem('agi-artifacts-store') ?? '{}') as {
      state?: { artifacts?: Array<{ id: string }> };
    };
    return (stored.state?.artifacts ?? []).map((artifact) => artifact.id).sort();
  }

  beforeEach(() => {
    useArtifactsStore.getState().clearArtifacts();
  });

  afterEach(() => {
    useChatStore.setState({ conversations: [], messagesByConversation: {} });
    useArtifactsStore.getState().clearArtifactsForConversation(CONVERSATION_ID);
  });

  it('queues a locally created artifact for the cloud as an insert', () => {
    seedLocalArtifact();

    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([
      expect.objectContaining({
        id: ARTIFACT_ID,
        conversationId: CONVERSATION_ID,
        messageId: MESSAGE_ID,
        artifactType: 'html',
        content: '<main>Local</main>',
        baseVersion: '0',
      }),
    ]);
  });

  it('skips artifacts the cloud already stores byte for byte', () => {
    seedLocalArtifact('<main>Cloud</main>');
    useArtifactsStore
      .getState()
      .applyCloudArtifactDeltas([
        pushableDelta({ title: 'Local artifact', content: '<main>Cloud</main>' }),
      ]);

    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([]);
  });

  it('pushes a local edit over an older cloud copy using its server version', () => {
    useArtifactsStore.getState().applyCloudArtifactDeltas([pushableDelta()]);
    useArtifactsStore.getState().upsertArtifact({
      id: ARTIFACT_ID,
      type: 'html',
      title: 'Cloud artifact',
      language: 'html',
      content: '<main>Edited here</main>',
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      createdAt: new Date('2026-07-18T00:00:00.000Z'),
    });

    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([
      expect.objectContaining({ content: '<main>Edited here</main>', baseVersion: '12' }),
    ]);
  });

  it('leaves a newer cloud edit alone instead of pushing the stale local copy back', () => {
    useArtifactsStore.getState().upsertArtifact({
      id: ARTIFACT_ID,
      type: 'html',
      title: 'Local artifact',
      language: 'html',
      content: '<main>Local</main>',
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      createdAt: new Date('2026-07-16T00:00:00.000Z'),
    });
    useArtifactsStore.getState().applyCloudArtifactDeltas([pushableDelta()]);

    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([]);
  });

  it('stops re-pushing once the server reports the batch applied', () => {
    seedLocalArtifact();
    const batch = useArtifactsStore.getState().collectArtifactPushBatch();
    expect(batch).toHaveLength(1);

    useArtifactsStore.getState().applyArtifactPushResult({
      protocolVersion: 2,
      applied: {
        conversations: [],
        messages: [],
        artifacts: [{ id: ARTIFACT_ID, server_version: '44' }],
      },
      conflicts: { conversations: [], messages: [], artifacts: [] },
      cursor: '44',
    });

    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([]);
  });

  it('retries a rejected batch only after the artifact changes again', () => {
    seedLocalArtifact();
    useArtifactsStore.getState().collectArtifactPushBatch();

    useArtifactsStore.getState().applyArtifactPushResult({
      protocolVersion: 2,
      applied: { conversations: [], messages: [], artifacts: [] },
      conflicts: {
        conversations: [],
        messages: [],
        artifacts: [{ id: ARTIFACT_ID, current: null }],
      },
      cursor: '0',
    });

    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([]);

    seedLocalArtifact('<main>Local again</main>');
    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([
      expect.objectContaining({ content: '<main>Local again</main>' }),
    ]);
  });

  // WEB-ARTIFACTS-STORE-CLOUD-SYNC-CONFLICTS-01: the server version took the
  // live slot and the edit it beat was masked by the cloud merge, never pushed
  // again because its timestamp no longer superseded the server's, and never
  // mentioned to anyone.
  function conflictWithServerCopy(serverContent: string): ChatSyncPushResponse {
    return {
      protocolVersion: 2,
      applied: { conversations: [], messages: [], artifacts: [] },
      conflicts: {
        conversations: [],
        messages: [],
        artifacts: [
          {
            id: ARTIFACT_ID,
            current: {
              id: ARTIFACT_ID,
              conversation_id: CONVERSATION_ID,
              message_id: MESSAGE_ID,
              title: 'Local artifact',
              artifact_type: 'html',
              language: 'html',
              content: serverContent,
              current_version: 2,
              pinned: false,
              tags: [],
              created_at: new Date().toISOString(),
              updated_at: new Date(Date.now() + 60_000).toISOString(),
              deleted_at: null,
              server_version: '9',
            },
          },
        ],
      },
      cursor: '9',
    };
  }

  it('keeps the refused edit as a version and says the push was refused', () => {
    seedLocalArtifact('<main>Mine</main>');
    useArtifactsStore.getState().collectArtifactPushBatch();

    useArtifactsStore
      .getState()
      .applyArtifactPushResult(conflictWithServerCopy('<main>Theirs</main>'));

    const conflict = useArtifactsStore.getState().artifactConflicts[ARTIFACT_ID];
    expect(conflict?.localContent).toBe('<main>Mine</main>');
    expect(conflict?.serverContent).toBe('<main>Theirs</main>');
    expect(
      useArtifactsStore
        .getState()
        .getArtifactVersions(ARTIFACT_ID)
        .some((version) => version.content === '<main>Mine</main>'),
    ).toBe(true);
  });

  it('retries the refused push against the new base once the user keeps their edit', () => {
    seedLocalArtifact('<main>Mine</main>');
    useArtifactsStore.getState().collectArtifactPushBatch();
    useArtifactsStore
      .getState()
      .applyArtifactPushResult(conflictWithServerCopy('<main>Theirs</main>'));

    expect(useArtifactsStore.getState().resolveArtifactConflict(ARTIFACT_ID, 'mine')).toBe(true);

    expect(useArtifactsStore.getState().artifactConflicts[ARTIFACT_ID]).toBeUndefined();
    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([
      expect.objectContaining({ content: '<main>Mine</main>', baseVersion: '9' }),
    ]);
  });

  it('settles on the server copy and pushes nothing when the user keeps theirs', () => {
    seedLocalArtifact('<main>Mine</main>');
    useArtifactsStore.getState().collectArtifactPushBatch();
    useArtifactsStore
      .getState()
      .applyArtifactPushResult(conflictWithServerCopy('<main>Theirs</main>'));

    expect(useArtifactsStore.getState().resolveArtifactConflict(ARTIFACT_ID, 'theirs')).toBe(true);

    expect(useArtifactsStore.getState().artifactConflicts[ARTIFACT_ID]).toBeUndefined();
    expect(useArtifactsStore.getState().artifacts.find((a) => a.id === ARTIFACT_ID)?.content).toBe(
      '<main>Theirs</main>',
    );
    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([]);
  });

  it('answers nothing for an artifact with no conflict to resolve', () => {
    seedLocalArtifact();

    expect(useArtifactsStore.getState().resolveArtifactConflict(ARTIFACT_ID, 'mine')).toBe(false);
  });

  it('never sends an artifact the sync contract would reject', () => {
    useArtifactsStore.getState().addArtifact({
      id: 'research-report-local',
      type: 'document',
      title: 'Report',
      language: 'markdown',
      content: '# Report',
      messageId: '',
      conversationId: CONVERSATION_ID,
    });

    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([]);
  });

  it('never sends an artifact of a temporary chat', () => {
    useChatStore.setState({
      conversations: [
        { id: CONVERSATION_ID, isTemporary: true },
        { id: SAVED_CONVERSATION_ID },
      ] as never,
    });
    seedLocalArtifact();
    seedSavedChatArtifact();

    expect(heldArtifactIds()).toEqual(BOTH_ARTIFACT_IDS);
    expect(pushBatchIds()).toEqual([SAVED_ARTIFACT_ID]);

    useChatStore.getState().updateConversation(CONVERSATION_ID, { isTemporary: false });

    expect(pushBatchIds()).toEqual(BOTH_ARTIFACT_IDS);
  });

  it('keeps withholding a temporary chat the conversation list has dropped', () => {
    useChatStore.setState({
      activeConversationId: null,
      conversations: [{ id: CONVERSATION_ID, isTemporary: true }] as never,
      messagesByConversation: {
        [CONVERSATION_ID]: [{ id: MESSAGE_ID, role: 'assistant', content: 'x' }],
      } as never,
    });
    seedLocalArtifact();

    useChatStore.getState().setConversations([{ id: SAVED_CONVERSATION_ID }] as never);
    seedSavedChatArtifact();

    expect(useChatStore.getState().conversations.map((conversation) => conversation.id)).toEqual([
      SAVED_CONVERSATION_ID,
    ]);
    expect(heldArtifactIds()).toEqual(BOTH_ARTIFACT_IDS);
    expect(pushBatchIds()).toEqual([SAVED_ARTIFACT_ID]);
    expect(browserCopyIds()).toEqual([SAVED_ARTIFACT_ID]);
  });

  it('withholds an artifact that arrives after the list dropped its temporary chat', () => {
    useChatStore.setState({
      activeConversationId: null,
      conversations: [{ id: CONVERSATION_ID, isTemporary: true }] as never,
    });
    useChatStore.getState().setConversations([{ id: SAVED_CONVERSATION_ID }] as never);

    seedLocalArtifact();
    seedSavedChatArtifact();

    expect(heldArtifactIds()).toEqual(BOTH_ARTIFACT_IDS);
    expect(pushBatchIds()).toEqual([SAVED_ARTIFACT_ID]);
    expect(browserCopyIds()).toEqual([SAVED_ARTIFACT_ID]);
  });

  it.each([
    ['a turn marked local', { metadata: { privacyMode: 'local' } }],
    ['a turn on a local model', { model: localModelId('ollama', 'tiny-chat:1b') }],
  ])('never sends an artifact from a chat answered on this device: %s', (_label, localMarker) => {
    const turn = { id: MESSAGE_ID, role: 'assistant', content: 'x' };
    useChatStore.setState({
      conversations: [{ id: CONVERSATION_ID }, { id: SAVED_CONVERSATION_ID }] as never,
      messagesByConversation: { [CONVERSATION_ID]: [{ ...turn, ...localMarker }] } as never,
    });
    seedLocalArtifact();
    seedSavedChatArtifact();

    expect(heldArtifactIds()).toEqual(BOTH_ARTIFACT_IDS);
    expect(pushBatchIds()).toEqual([SAVED_ARTIFACT_ID]);

    useChatStore.setState({ messagesByConversation: { [CONVERSATION_ID]: [turn] } as never });

    expect(pushBatchIds()).toEqual(BOTH_ARTIFACT_IDS);
  });

  it('keeps a temporary chat out of browser storage', () => {
    useChatStore.setState({
      conversations: [
        { id: CONVERSATION_ID, isTemporary: true },
        { id: SAVED_CONVERSATION_ID },
      ] as never,
    });
    seedLocalArtifact();
    seedSavedChatArtifact();

    expect(heldArtifactIds()).toEqual(BOTH_ARTIFACT_IDS);
    expect(browserCopyIds()).toEqual([SAVED_ARTIFACT_ID]);
  });
});

describe('artifact panel auto-open', () => {
  const originalMatchMedia = window.matchMedia;

  function stubViewport(overlay: boolean): void {
    window.matchMedia = ((query: string) =>
      ({
        matches: query === ARTIFACT_PANEL_OVERLAY_QUERY ? overlay : !overlay,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
  }

  beforeEach(() => {
    useArtifactsStore.getState().setPanelOpen(false);
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it('opens the panel on a viewport wide enough to show it beside the transcript', () => {
    stubViewport(false);
    useArtifactsStore.getState().autoOpenPanel();
    expect(useArtifactsStore.getState().panelOpen).toBe(true);
  });

  it('leaves the panel closed where it would cover the whole screen', () => {
    stubViewport(true);
    useArtifactsStore.getState().autoOpenPanel();
    expect(useArtifactsStore.getState().panelOpen).toBe(false);
  });

  it('still opens the panel when the reader asks for it on a phone', () => {
    stubViewport(true);
    useArtifactsStore.getState().setPanelOpen(true);
    expect(useArtifactsStore.getState().panelOpen).toBe(true);
  });
});

describe('forkArtifact', () => {
  const base = {
    id: 'artifact-fork-source',
    type: 'html' as const,
    title: 'Landing page',
    language: 'html',
    messageId: 'msg-fork',
    conversationId: 'conv-fork',
  };

  beforeEach(() => {
    useArtifactsStore.getState().clearArtifacts();
  });

  it('makes a separate artifact whose edits leave the original alone', () => {
    const store = useArtifactsStore.getState();
    store.upsertArtifact({ ...base, content: '<main>original</main>' });

    const forkId = useArtifactsStore.getState().forkArtifact(base.id);
    expect(forkId).not.toBeNull();
    expect(forkId).not.toBe(base.id);

    useArtifactsStore.getState().upsertArtifact({
      ...base,
      id: forkId!,
      title: 'Landing page (copy)',
      content: '<main>changed in the copy</main>',
    });

    const state = useArtifactsStore.getState();
    expect(state.artifacts.find((a) => a.id === base.id)?.content).toBe('<main>original</main>');
    expect(state.artifacts.find((a) => a.id === forkId)?.content).toBe(
      '<main>changed in the copy</main>',
    );
    expect(state.getArtifactVersions(base.id).map((v) => v.content)).toEqual([
      '<main>original</main>',
    ]);
  });

  it('names the copy so a list can tell them apart, and numbers a copy of a copy', () => {
    const store = useArtifactsStore.getState();
    store.upsertArtifact({ ...base, content: '<main>original</main>' });

    const first = useArtifactsStore.getState().forkArtifact(base.id)!;
    expect(useArtifactsStore.getState().artifacts.find((a) => a.id === first)?.title).toBe(
      'Landing page (copy)',
    );

    const second = useArtifactsStore.getState().forkArtifact(first)!;
    expect(useArtifactsStore.getState().artifacts.find((a) => a.id === second)?.title).toBe(
      'Landing page (copy 2)',
    );
  });

  it('forks the version on screen, not only the latest', () => {
    const store = useArtifactsStore.getState();
    store.upsertArtifact({ ...base, content: '<main>one</main>' });
    store.upsertArtifact({ ...base, content: '<main>two</main>' });

    const forkId = useArtifactsStore.getState().forkArtifact(base.id, '<main>one</main>')!;

    expect(useArtifactsStore.getState().artifacts.find((a) => a.id === forkId)?.content).toBe(
      '<main>one</main>',
    );
  });

  it('selects the copy, so the panel shows what was just made', () => {
    useArtifactsStore.getState().upsertArtifact({ ...base, content: '<main>original</main>' });

    const forkId = useArtifactsStore.getState().forkArtifact(base.id);

    expect(useArtifactsStore.getState().selectedArtifactId).toBe(forkId);
  });

  it('answers null for an artifact the store does not hold', () => {
    expect(useArtifactsStore.getState().forkArtifact('nothing-here')).toBeNull();
  });
});
