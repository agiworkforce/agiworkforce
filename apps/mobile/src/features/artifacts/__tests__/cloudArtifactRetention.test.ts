var mockMmkv: Map<string, string>;

jest.mock('@/lib/mmkv', () => {
  mockMmkv = new Map<string, string>();
  return {
    storage: {
      getString: (key: string) => mockMmkv.get(key),
      set: (key: string, value: string) => void mockMmkv.set(key, value),
      delete: (key: string) => void mockMmkv.delete(key),
      remove: (key: string) => void mockMmkv.delete(key),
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

jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  captureCloudAccountEpoch: () => ({ ownerId: 'user-1', epoch: 1 }),
  isCloudAccountEpochCurrent: () => true,
}));

import type { ArtifactWireDelta } from '@agiworkforce/cloud-contracts';
import { mergeMobileArtifactsForGallery, useArtifactStore } from '../store';

const OWNER = 'user-1';
const THEME = { teal: '#000', terraCotta: '#000', agentThinking: '#000', agentActive: '#000' };
const START = Date.parse('2026-01-01T00:00:00.000Z');

function delta(index: number, overrides: Partial<ArtifactWireDelta> = {}): ArtifactWireDelta {
  const at = new Date(START + index * 60_000).toISOString();
  return {
    id: `artifact-${index}`,
    conversation_id: `conversation-${index}`,
    message_id: null,
    title: `Artifact ${index}`,
    artifact_type: 'document',
    language: null,
    content: `Body ${index}`,
    current_version: 1,
    pinned: false,
    tags: [],
    created_at: at,
    updated_at: at,
    deleted_at: null,
    server_version: String(index + 1),
    ...overrides,
  };
}

function ascendingPages(count: number): ArtifactWireDelta[][] {
  const rows = Array.from({ length: count }, (_, index) => delta(index));
  const pages: ArtifactWireDelta[][] = [];
  for (let at = 0; at < rows.length; at += 100) pages.push(rows.slice(at, at + 100));
  return pages;
}

async function restart() {
  const persisted = mockMmkv.get('artifact-store');
  useArtifactStore.setState({
    artifacts: [],
    versionsById: {},
    cloudArtifacts: [],
    cloudArtifactsOwnerId: null,
    cloudArtifactsCursor: '0',
    pendingCloudPushes: {},
  });
  if (persisted) mockMmkv.set('artifact-store', persisted);
  await useArtifactStore.persist.rehydrate();
}

beforeEach(() => {
  mockMmkv.clear();
  useArtifactStore.setState({
    artifacts: [],
    versionsById: {},
    cloudArtifacts: [],
    cloudArtifactsOwnerId: null,
    cloudArtifactsCursor: '0',
    pendingCloudPushes: {},
  });
});

describe('cloud artifacts kept across a restart', () => {
  const cursorOf = () => useArtifactStore.getState().cloudArtifactSyncCursor(OWNER);
  const idsHeld = () => new Set(useArtifactStore.getState().cloudArtifacts.map((row) => row.id));

  it('keeps every copy that fits, with the cursor it reaches', async () => {
    for (const page of ascendingPages(250)) {
      useArtifactStore
        .getState()
        .applyCloudArtifactDeltas(page, OWNER, page[page.length - 1]!.server_version);
    }

    await restart();

    expect(idsHeld().size).toBe(250);
    expect(cursorOf()).toBe('250');
    const state = useArtifactStore.getState();
    const gallery = mergeMobileArtifactsForGallery(
      state.artifacts,
      state.cloudArtifacts,
      THEME,
      state.cloudArtifactsOwnerId,
    );
    expect(gallery[0]?.id).toBe('artifact-249');
  });

  it('asks again for the copies that did not fit instead of losing sight of them', async () => {
    const rows = [0, 1, 2, 3].map((index) => delta(index, { content: 'x'.repeat(700_000) }));
    useArtifactStore.getState().applyCloudArtifactDeltas(rows, OWNER, '9');
    expect(cursorOf()).toBe('9');

    await restart();

    expect(idsHeld()).toEqual(new Set(['artifact-0', 'artifact-1']));
    expect(cursorOf()).toBe('2');
    const pulledAgain = rows.filter((row) => Number(row.server_version) > Number(cursorOf()));
    useArtifactStore.getState().applyCloudArtifactDeltas(pulledAgain, OWNER, '9');
    expect(idsHeld().size).toBe(4);
    expect(cursorOf()).toBe('9');
  });

  it('reads the record of an earlier build, and starts over when that build may have dropped copies', async () => {
    const stored = (count: number) =>
      JSON.stringify({
        version: 4,
        state: {
          artifacts: [],
          versionsById: {},
          cloudArtifactsOwnerId: OWNER,
          cloudArtifacts: Array.from({ length: count }, (_, index) => ({
            id: `artifact-${index}`,
            type: 'document',
            title: 'Old',
            content: 'Old',
            version: 1,
            metadata: { serverVersion: String(index + 1) },
          })),
        },
      });
    mockMmkv.set('artifact-store', stored(12));
    await useArtifactStore.persist.rehydrate();
    expect(cursorOf()).toBeNull();

    mockMmkv.set('artifact-store', stored(200));
    await useArtifactStore.persist.rehydrate();
    expect(cursorOf()).toBe('0');
  });

  it('starts the next account from the beginning', () => {
    useArtifactStore.getState().applyCloudArtifactDeltas([delta(1)], OWNER, '9');

    expect(useArtifactStore.getState().cloudArtifactSyncCursor('user-2')).toBe('0');
    useArtifactStore.getState().clearAccountScopedArtifacts();
    expect(cursorOf()).toBe('0');
  });
});
