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
    pendingCloudPushes: {},
  });
});

describe('cloud artifacts kept across a restart', () => {
  it('keeps the newest 200 when the server sends more, oldest first', async () => {
    for (const page of ascendingPages(250)) {
      useArtifactStore.getState().applyCloudArtifactDeltas(page, OWNER);
    }

    await restart();

    const ids = new Set(useArtifactStore.getState().cloudArtifacts.map((row) => row.id));
    expect(ids.size).toBe(200);
    expect(ids.has('artifact-249')).toBe(true);
    expect(ids.has('artifact-50')).toBe(true);
    expect(ids.has('artifact-49')).toBe(false);

    const state = useArtifactStore.getState();
    const gallery = mergeMobileArtifactsForGallery(
      state.artifacts,
      state.cloudArtifacts,
      THEME,
      state.cloudArtifactsOwnerId,
    );
    expect(gallery[0]?.id).toBe('artifact-249');
  });

  it('ranks a row edited later by its new time, not its first sync position', async () => {
    for (const page of ascendingPages(250)) {
      useArtifactStore.getState().applyCloudArtifactDeltas(page, OWNER);
    }
    const editedAt = new Date(START + 1_000 * 60_000).toISOString();
    useArtifactStore
      .getState()
      .applyCloudArtifactDeltas(
        [delta(3, { content: 'Edited', updated_at: editedAt, server_version: '999' })],
        OWNER,
      );

    await restart();

    const rows = useArtifactStore.getState().cloudArtifacts;
    expect(rows.find((row) => row.id === 'artifact-3')?.content).toBe('Edited');
    expect(rows.some((row) => row.id === 'artifact-50')).toBe(false);
  });
});
