import { describe, it, expect } from 'vitest';
import { createArtifactStore } from '../artifact-store';
import type { SharedArtifact } from '@agiworkforce/types';

function artifact(over: Partial<SharedArtifact> = {}): SharedArtifact {
  return {
    id: 'a1',
    type: 'code',
    title: 'Snippet',
    content: 'print(1)',
    language: 'python',
    version: 1,
    createdAt: '2026-06-21T00:00:00.000Z',
    updatedAt: '2026-06-21T00:00:00.000Z',
    conversationId: 'c1',
    messageId: 'm1',
    ...over,
  };
}

describe('createArtifactStore', () => {
  it('adds a new artifact with a single version', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact());
    expect(s.getState().artifacts).toHaveLength(1);
    expect(s.getState().getArtifactVersions('a1')).toHaveLength(1);
    expect(s.getState().getArtifact('a1')?.content).toBe('print(1)');
  });

  it('is idempotent for identical content (no version bump despite new timestamps)', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact({ updatedAt: '2026-06-21T00:00:00.000Z' }));
    s.getState().upsertArtifact(artifact({ updatedAt: '2026-06-21T09:99:99.000Z' }));
    expect(s.getState().artifacts).toHaveLength(1);
    expect(s.getState().getArtifactVersions('a1')).toHaveLength(1);
    expect(s.getState().getArtifact('a1')?.version).toBe(1);
  });

  it('version-bumps the same id when content changes (an edit)', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact());
    s.getState().upsertArtifact(artifact({ content: 'print(2)' }));
    const versions = s.getState().getArtifactVersions('a1');
    expect(versions).toHaveLength(2);
    expect(s.getState().getArtifact('a1')?.version).toBe(2);
    expect(s.getState().getArtifact('a1')?.content).toBe('print(2)');
    expect(s.getState().getArtifact('a1')?.createdAt).toBe('2026-06-21T00:00:00.000Z');
  });

  it('filters by conversationId', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifacts([
      artifact({ id: 'a1', conversationId: 'c1' }),
      artifact({ id: 'a2', conversationId: 'c2' }),
      artifact({ id: 'a3', conversationId: 'c1' }),
    ]);
    expect(
      s
        .getState()
        .getConversationArtifacts('c1')
        .map((a) => a.id),
    ).toEqual(['a1', 'a3']);
    expect(
      s
        .getState()
        .getConversationArtifacts('c2')
        .map((a) => a.id),
    ).toEqual(['a2']);
  });

  it('openArtifact selects + opens the panel', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact());
    s.getState().openArtifact('a1');
    expect(s.getState().selectedArtifactId).toBe('a1');
    expect(s.getState().panelOpen).toBe(true);
    s.getState().togglePanel();
    expect(s.getState().panelOpen).toBe(false);
  });

  it('openArtifactForEditing records the edit request until it is cleared', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact());
    s.getState().openArtifactForEditing('a1');
    expect(s.getState().selectedArtifactId).toBe('a1');
    expect(s.getState().panelOpen).toBe(true);
    expect(s.getState().editRequestedArtifactId).toBe('a1');
    s.getState().clearEditRequest();
    expect(s.getState().editRequestedArtifactId).toBeNull();
  });

  it('any other way of opening an artifact drops a pending edit request', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact());
    s.getState().upsertArtifact(artifact({ id: 'a2' }));

    s.getState().openArtifactForEditing('a1');
    s.getState().selectArtifact('a2');
    expect(s.getState().editRequestedArtifactId).toBeNull();

    s.getState().openArtifactForEditing('a1');
    s.getState().openArtifact('a2');
    expect(s.getState().editRequestedArtifactId).toBeNull();

    s.getState().openArtifactForEditing('a1');
    s.getState().removeArtifact('a1');
    expect(s.getState().editRequestedArtifactId).toBeNull();
  });

  it('enforces maxArtifacts by dropping the oldest new artifact', () => {
    const s = createArtifactStore({ maxArtifacts: 2 });
    s.getState().upsertArtifact(artifact({ id: 'a1' }));
    s.getState().upsertArtifact(artifact({ id: 'a2' }));
    s.getState().upsertArtifact(artifact({ id: 'a3' }));
    expect(s.getState().artifacts.map((a) => a.id)).toEqual(['a2', 'a3']);
    expect(s.getState().getArtifactVersions('a1')).toHaveLength(0);
  });

  it('removeArtifact clears selection if the removed artifact was selected', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact());
    s.getState().selectArtifact('a1');
    s.getState().removeArtifact('a1');
    expect(s.getState().artifacts).toHaveLength(0);
    expect(s.getState().selectedArtifactId).toBeNull();
  });

  it('clearConversation removes only that conversation, clearAll empties everything', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifacts([
      artifact({ id: 'a1', conversationId: 'c1' }),
      artifact({ id: 'a2', conversationId: 'c2' }),
    ]);
    s.getState().clearConversation('c1');
    expect(s.getState().artifacts.map((a) => a.id)).toEqual(['a2']);
    s.getState().clearAll();
    expect(s.getState().artifacts).toHaveLength(0);
    expect(s.getState().versionsById).toEqual({});
  });

  it('restoreArtifactVersion appends the older content as the newest version', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact({ content: 'v1' }));
    s.getState().upsertArtifact(artifact({ content: 'v2' }));
    s.getState().upsertArtifact(artifact({ content: 'v3' }));

    expect(s.getState().restoreArtifactVersion('a1', 1)).toBe(true);

    const current = s.getState().getArtifact('a1');
    expect(current?.content).toBe('v1');
    expect(current?.version).toBe(4);
    expect(
      s
        .getState()
        .getArtifactVersions('a1')
        .map((v) => v.content),
    ).toEqual(['v1', 'v2', 'v3', 'v1']);
  });

  it('restoreArtifactVersion refuses a version that is already current or unknown', () => {
    const s = createArtifactStore();
    s.getState().upsertArtifact(artifact({ content: 'v1' }));
    s.getState().upsertArtifact(artifact({ content: 'v2' }));

    expect(s.getState().restoreArtifactVersion('a1', 2)).toBe(false);
    expect(s.getState().restoreArtifactVersion('a1', 9)).toBe(false);
    expect(s.getState().restoreArtifactVersion('missing', 1)).toBe(false);
    expect(s.getState().getArtifactVersions('a1')).toHaveLength(2);
  });
});

it('keeps artifact identity and metadata coherent after reload, edit and version restore', () => {
  const store = createArtifactStore();
  store
    .getState()
    .upsertArtifact(artifact({ title: 'Counter', content: '<h1>Counter</h1><output>0</output>' }));
  store
    .getState()
    .upsertArtifact(artifact({ title: 'Counter', content: '<h1>Counter</h1><output>1</output>' }));
  const saved = JSON.parse(
    JSON.stringify({
      artifacts: store.getState().artifacts,
      versionsById: store.getState().versionsById,
    }),
  );
  store.setState(saved);
  store
    .getState()
    .upsertArtifact(
      artifact({ title: 'Renamed counter', content: '<h1>Counter</h1><output>1</output>' }),
    );
  const versions = store.getState().getArtifactVersions('a1');
  expect(store.getState().getArtifact('a1')).toMatchObject({
    id: 'a1',
    version: 2,
    title: 'Renamed counter',
  });
  expect(versions).toHaveLength(2);
  expect(versions[0]!.title).toBe('Counter');
  expect(versions[1]!.title).toBe('Renamed counter');
  expect(store.getState().restoreArtifactVersion('a1', 1)).toBe(true);
  expect(store.getState().getArtifact('a1')).toMatchObject({
    id: 'a1',
    version: 3,
    content: '<h1>Counter</h1><output>0</output>',
  });
});

it('drops an artifact held elsewhere before one that is only here', () => {
  const store = createArtifactStore({ maxArtifacts: 2, keepsLongest: (id) => id === 'unsent' });
  for (const id of ['unsent', 'saved', 'new']) store.getState().upsertArtifact(artifact({ id }));
  expect(store.getState().artifacts.map(({ id }) => id)).toEqual(['unsent', 'new']);
  expect(store.getState().getArtifactVersions('saved')).toEqual([]);
});
