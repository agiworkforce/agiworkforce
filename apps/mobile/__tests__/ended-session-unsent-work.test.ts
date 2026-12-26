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

import { DEFAULT_CLOUD_MODEL_ID } from '../src/features/model-picker/service';
import { feedbackReportBody } from '@agiworkforce/cloud-contracts';
import { offlineQueue } from '../services/offlineQueue';
import * as pickerCache from '../src/features/media/pickerCache';
import { useArtifactStore } from '../src/features/artifacts/store';
import { keepArtifactDraft, readArtifactDraft } from '../src/features/artifacts/artifactDrafts';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  invalidateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';
import {
  clearLocalCloudAccountState,
  clearUnsentCloudWork,
} from '../src/features/auth/services/cloudAccountTeardown';
import {
  KEPT_UNSENT_WORK_DAYS,
  dropUnsentWorkKeptForOthers,
  expireKeptUnsentWork,
  hasKeptUnsentWork,
  restoreKeptUnsentWork,
} from '../src/features/auth/services/keptUnsentWork';
import { addToDraft, getDraft, setDraft } from '../src/features/chat/draftStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useCloudMemoryStore } from '../stores/memory/cloudMemoryStore';
import { useMemorySyncStateStore } from '../stores/memory/memorySyncStateStore';
import { useCloudProjectStore } from '../stores/projects/cloudProjectStore';
import { useProjectSyncStateStore } from '../stores/projects/projectSyncStateStore';

const A = { scope: 'cloud', ownerId: 'account-a' } as const;
const B = { scope: 'cloud', ownerId: 'account-b' } as const;
const CONVERSATION = '11111111-1111-4111-8111-111111111111';
const ARTIFACT = '33333333-3333-4333-8333-333333333333';

function chat(id: string, serverVersion?: string) {
  return {
    id,
    title: id,
    createdAt: '2026-12-25T00:00:00.000Z',
    updatedAt: '2026-12-25T00:00:00.000Z',
    messageCount: 1,
    pinned: false,
    executionMode: 'cloud' as const,
    ...(serverVersion ? { serverVersion } : {}),
  };
}

function queue(conversationId: string, content: string) {
  offlineQueue.enqueue({
    conversationId,
    content,
    model: DEFAULT_CLOUD_MODEL_ID,
    provenance: A,
  });
}

const pendingEdit = {
  ownerId: 'account-a',
  basis: '',
  sent: [],
  item: {
    id: ARTIFACT,
    conversationId: CONVERSATION,
    messageId: null,
    title: 'Plan',
    artifactType: 'document',
    language: null,
    content: 'Edited on the phone',
    currentVersion: 2,
    baseVersion: '7',
  },
};

const everythingStored = () => [...mockMmkv.values()].join('\n');

function endSessionOf(ownerId: string) {
  invalidateCloudAccount();
  clearLocalCloudAccountState({ keepUnsentWork: true, sessionEndedFor: ownerId });
}

function signInAs(ownerId: string) {
  expireKeptUnsentWork();
  dropUnsentWorkKeptForOthers(ownerId);
  const owner = activateCloudAccount(ownerId);
  if (owner.changed) {
    clearLocalCloudAccountState(
      owner.previousOwnerId === null
        ? { keepUnsentWork: true }
        : { unsentWorkOwnerId: owner.previousOwnerId },
    );
    restoreKeptUnsentWork(ownerId);
  }
}

describe('words an account had not sent when its session ended', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockMmkv.clear();
    __resetCloudAccountSessionForTests();
    offlineQueue.clear();
    clearUnsentCloudWork();
    activateCloudAccount('account-a');
    useChatCloudMessageStore.setState({
      conversations: [chat('synced-chat', '4'), chat('phone-only-chat')],
      messages: {},
    });
    useCloudSyncStateStore.setState({ dirtyConversationIds: ['phone-only-chat'] });
    useArtifactStore.setState({ pendingCloudPushes: { [ARTIFACT]: pendingEdit } as never });
  });

  afterEach(() => jest.restoreAllMocks());

  it('stay in line for the account signed in now when the words of another are erased', () => {
    activateCloudAccount('account-b');
    offlineQueue.enqueue({
      conversationId: 'chat-of-b',
      content: 'waiting for b',
      model: DEFAULT_CLOUD_MODEL_ID,
      provenance: { scope: 'cloud', ownerId: 'account-b' },
    });

    clearUnsentCloudWork('account-a');
    expect(offlineQueue.getQueue()).toEqual([
      expect.objectContaining({ content: 'waiting for b' }),
    ]);

    clearUnsentCloudWork('account-b');
    expect(offlineQueue.getQueue()).toEqual([]);
  });

  it('come back as drafts for the same account, the waiting messages first', () => {
    setDraft('synced-chat', 'half typed', A);
    queue('synced-chat', 'first waiting');
    queue('synced-chat', 'second waiting');

    endSessionOf('account-a');
    expect(offlineQueue.getQueue()).toEqual([]);
    expect(getDraft('synced-chat', A)).toBe('');

    signInAs('account-a');
    expect(getDraft('synced-chat', A)).toBe('first waiting\n\nsecond waiting\n\nhalf typed');
  });

  it('keep the picture of a report that still waits, until its account logs out', () => {
    const uri = 'file:///cache/ImagePicker/broken-screen.png';
    const clearCopies = jest.spyOn(pickerCache, 'clearPickerCopies').mockResolvedValue(undefined);
    const body = feedbackReportBody({
      reportId: 'report-000000000001',
      source: 'mobile',
      type: 'bug',
      subject: 'Bug Report',
      message: 'The screen is broken',
      occurredAt: new Date().toISOString(),
      platform: 'ios',
      version: '1',
      userAgent: 'ios',
    });
    mockMmkv.set(
      'feedback-queue:v1',
      JSON.stringify([
        { ownerId: 'account-a', body, picture: { uri, mimeType: 'image/png' } },
        { ownerId: 'account-b', body: { ...body, report_id: 'report-000000000002' } },
      ]),
    );

    endSessionOf('account-a');
    expect([...(clearCopies.mock.calls.at(-1)?.[0] ?? [])]).toEqual([uri]);
    expect(everythingStored()).toContain('The screen is broken');

    signInAs('account-a');
    invalidateCloudAccount();
    clearLocalCloudAccountState({ unsentWorkOwnerId: 'account-a' });
    expect([...(clearCopies.mock.calls.at(-1)?.[0] ?? [])]).toEqual([]);
    expect(everythingStored()).not.toContain('report-000000000001');
  });

  it('move to the new-chat composer when their chat never reached the server', () => {
    setDraft('phone-only-chat', 'half typed', A);
    queue('phone-only-chat', 'waiting');

    endSessionOf('account-a');
    signInAs('account-a');

    expect(getDraft('new-chat', A)).toBe('waiting\n\nhalf typed');
    expect(getDraft('phone-only-chat', A)).toBe('');
  });

  it('survive a restart', () => {
    setDraft('new-chat', 'for account A', A);
    endSessionOf('account-a');
    __resetCloudAccountSessionForTests();
    expireKeptUnsentWork();

    signInAs('account-a');
    expect(getDraft('new-chat', A)).toBe('for account A');
  });

  it('are removed, and never shown, as soon as another account signs in', () => {
    setDraft('new-chat', 'for account A', A);
    endSessionOf('account-a');

    signInAs('account-b');
    expect(getDraft('new-chat', B)).toBe('');
    expect(everythingStored()).not.toContain('for account A');
    expect(everythingStored()).not.toContain('Edited on the phone');
    expect(hasKeptUnsentWork()).toBe(false);

    invalidateCloudAccount();
    signInAs('account-a');
    expect(getDraft('new-chat', A)).toBe('');
    expect(useArtifactStore.getState().pendingCloudPushes).toEqual({});
  });

  describe('do not stay for ever', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const ENDED = Date.parse('2026-12-25T12:00:00.000Z');
    const LIMIT = KEPT_UNSENT_WORK_DAYS * DAY;

    beforeEach(() => {
      jest.spyOn(Date, 'now').mockReturnValue(ENDED);
      setDraft('new-chat', 'for account A', A);
      endSessionOf('account-a');
    });

    it('stay for seven days and are removed after them', () => {
      expect(LIMIT).toBe(7 * DAY);
      expireKeptUnsentWork(ENDED + LIMIT - 1);
      expect(everythingStored()).toContain('for account A');

      expireKeptUnsentWork(ENDED + LIMIT);
      expect(everythingStored()).not.toContain('for account A');
      expect(useArtifactStore.getState().pendingCloudPushes).toEqual({});
      expect(hasKeptUnsentWork()).toBe(false);
    });

    it('do not come back to the same account when it returns too late', () => {
      jest.mocked(Date.now).mockReturnValue(ENDED + LIMIT);
      signInAs('account-a');
      expect(getDraft('new-chat', A)).toBe('');
    });

    it('count as expired when the clock was set back before the session ended', () => {
      expireKeptUnsentWork(ENDED - 1);
      expect(everythingStored()).not.toContain('for account A');
    });

    it('do not start their time again when the end is noticed a second time', () => {
      jest.mocked(Date.now).mockReturnValue(ENDED + 5 * DAY);
      clearLocalCloudAccountState({ keepUnsentWork: true, sessionEndedFor: 'account-a' });

      expireKeptUnsentWork(ENDED + LIMIT);
      expect(everythingStored()).not.toContain('for account A');
    });

    it('are removed when the record of their end cannot be read', () => {
      mockMmkv.set('unsent-work-kept:v1', '{broken');
      expireKeptUnsentWork(ENDED);
      expect(everythingStored()).not.toContain('for account A');
    });
  });

  it('include project and memory edits that had not synced, and only those', () => {
    const project = (id: string, name: string) => ({
      id,
      name,
      description: null,
      instructions: null,
      color: null,
      isArchived: false,
      metadata: null,
      source: 'mobile' as const,
      createdAt: '2026-12-25T00:00:00.000Z',
      updatedAt: '2026-12-25T00:00:00.000Z',
      deletedAt: null,
      serverVersion: '3',
    });
    const memory = (id: string, content: string) => ({
      id,
      content,
      category: null,
      source: 'mobile' as const,
      pinned: false,
      createdAt: '2026-12-25T00:00:00.000Z',
      updatedAt: '2026-12-25T00:00:00.000Z',
      isDeleted: false,
    });
    useCloudProjectStore.setState({
      projects: [project('p-synced', 'Synced'), project('p-edited', 'Edited')],
    });
    useProjectSyncStateStore.setState({ dirtyProjectIds: ['p-edited'] });
    useCloudMemoryStore.setState({
      entries: [memory('m-synced', 'Synced'), memory('m-edited', 'Edited')],
    });
    useMemorySyncStateStore.setState({ dirtyMemoryIds: ['m-edited'] });

    endSessionOf('account-a');
    expect(useCloudProjectStore.getState().projects).toEqual([]);
    expect(useCloudMemoryStore.getState().entries).toEqual([]);

    signInAs('account-a');
    expect(useCloudProjectStore.getState().projects).toEqual([project('p-edited', 'Edited')]);
    expect(useProjectSyncStateStore.getState().dirtyProjectIds).toEqual(['p-edited']);
    expect(useCloudMemoryStore.getState().entries).toEqual([memory('m-edited', 'Edited')]);
    expect(useMemorySyncStateStore.getState().dirtyMemoryIds).toEqual(['m-edited']);
    expect(hasKeptUnsentWork()).toBe(false);
  });

  it('include a send refused after the session was already over', () => {
    endSessionOf('account-a');

    expect(addToDraft('synced-chat', 'refused late', A)).toBe(true);
    expect(addToDraft('synced-chat', 'not theirs', B)).toBe(false);

    signInAs('account-a');
    expect(getDraft('synced-chat', A)).toBe('refused late');
  });

  it('include artifact edits that had not synced and an unsaved artifact draft', () => {
    keepArtifactDraft(ARTIFACT, A, { base: 'before', content: 'unsaved words' });

    endSessionOf('account-a');
    expect(readArtifactDraft(ARTIFACT, A)).toBeNull();

    signInAs('account-a');
    expect(useArtifactStore.getState().pendingCloudArtifactPushes('account-a')).toEqual([
      pendingEdit.item,
    ]);
    expect(readArtifactDraft(ARTIFACT, A)?.content).toBe('unsaved words');
  });

  it('keep a kept artifact edit as a draft when a newer version won meanwhile', () => {
    endSessionOf('account-a');
    signInAs('account-a');

    useArtifactStore.getState().settleArtifactPushConflict(ARTIFACT, {
      id: ARTIFACT,
      conversation_id: CONVERSATION,
      message_id: null,
      title: 'Plan',
      artifact_type: 'document',
      language: null,
      content: 'Edited on the web',
      current_version: 3,
      created_at: '2026-12-25T00:00:00.000Z',
      updated_at: '2026-12-25T01:00:00.000Z',
      deleted_at: null,
      server_version: '9',
    } as never);

    expect(readArtifactDraft(ARTIFACT, A)).toEqual({
      base: 'Edited on the web',
      content: 'Edited on the phone',
    });
  });

  it('are erased by a log out the person chose', () => {
    setDraft('synced-chat', 'half typed', A);
    queue('synced-chat', 'waiting');
    keepArtifactDraft(ARTIFACT, A, { base: 'before', content: 'unsaved words' });

    invalidateCloudAccount();
    clearLocalCloudAccountState({ unsentWorkOwnerId: 'account-a' });
    expect(addToDraft('synced-chat', 'refused late', A)).toBe(false);

    signInAs('account-a');
    expect(getDraft('synced-chat', A)).toBe('');
    expect(offlineQueue.getQueue()).toEqual([]);
    expect(useArtifactStore.getState().pendingCloudPushes).toEqual({});
    expect(readArtifactDraft(ARTIFACT, A)).toBeNull();
  });
});
