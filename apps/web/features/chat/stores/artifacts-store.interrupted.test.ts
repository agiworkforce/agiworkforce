import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArtifactWireDelta } from '@agiworkforce/cloud-contracts';
import { _sharedArtifactStore, useArtifactsStore } from './artifacts-store';

const ID = '11111111-1111-4111-8111-111111111111';
const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';
const CONTENT = '<main>Partial';
const partial = {
  id: ID,
  conversationId: CONVERSATION_ID,
  messageId: MESSAGE_ID,
  type: 'html' as const,
  language: 'html',
  title: 'Partial',
  content: CONTENT,
};

function cloud(overrides: Partial<ArtifactWireDelta> = {}): ArtifactWireDelta {
  return {
    id: ID,
    conversation_id: CONVERSATION_ID,
    message_id: MESSAGE_ID,
    title: 'Partial',
    artifact_type: 'html',
    language: 'html',
    content: CONTENT,
    current_version: 1,
    pinned: false,
    tags: [],
    created_at: '2026-07-17T00:00:00.000Z',
    updated_at: '2026-07-17T00:01:00.000Z',
    deleted_at: null,
    server_version: '12',
    ...overrides,
  };
}

function interruptedOf(id: string): boolean | undefined {
  return useArtifactsStore
    .getState()
    .getMessageArtifacts(MESSAGE_ID)
    .find((artifact) => artifact.id === id)?.interrupted;
}

describe('marking a settled artifact as interrupted', () => {
  beforeEach(() => useArtifactsStore.getState().reset());

  it('flags a partial that came back from storage with an empty side map', () => {
    useArtifactsStore.getState().upsertArtifact(partial);
    const shared = _sharedArtifactStore.getState().artifacts[0]!;
    useArtifactsStore.getState().reset();
    _sharedArtifactStore.setState({ artifacts: [shared], versionsById: { [ID]: [shared] } });
    expect(interruptedOf(ID)).toBeUndefined();

    expect(useArtifactsStore.getState().markArtifactInterrupted(ID)).toBe(true);

    expect(interruptedOf(ID)).toBe(true);
    expect(useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID)[0]?.content).toBe(CONTENT);
  });

  it('flags a partial that exists only as a cloud copy', () => {
    useArtifactsStore.getState().applyCloudArtifactDeltas([cloud()]);
    expect(interruptedOf(ID)).toBeUndefined();

    expect(useArtifactsStore.getState().markArtifactInterrupted(ID)).toBe(true);

    expect(interruptedOf(ID)).toBe(true);
  });

  it('writes nothing to the cloud for a flagged cloud copy', () => {
    useArtifactsStore.getState().applyCloudArtifactDeltas([cloud()]);
    const before = useArtifactsStore.getState().collectArtifactPushBatch();

    useArtifactsStore.getState().markArtifactInterrupted(ID);

    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual(before);
    expect(
      useArtifactsStore
        .getState()
        .collectArtifactPushBatch()
        .map((item) => item.id),
    ).not.toContain(ID);
  });

  it('refuses an id that has no visible artifact', () => {
    expect(useArtifactsStore.getState().markArtifactInterrupted(ID)).toBe(false);
    useArtifactsStore
      .getState()
      .applyCloudArtifactDeltas([cloud({ deleted_at: '2026-07-18T00:00:00.000Z' })]);
    expect(useArtifactsStore.getState().markArtifactInterrupted(ID)).toBe(false);
    expect(useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID)).toHaveLength(0);
  });

  it('does not notify subscribers on a repeated mark', () => {
    useArtifactsStore.getState().upsertArtifact(partial);
    expect(useArtifactsStore.getState().markArtifactInterrupted(ID)).toBe(true);
    const listener = vi.fn();
    const unsubscribe = _sharedArtifactStore.subscribe(listener);
    expect(useArtifactsStore.getState().markArtifactInterrupted(ID)).toBe(true);
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
  });

  it('leaves content, title and versions alone', () => {
    useArtifactsStore.getState().upsertArtifact(partial);
    const versions = useArtifactsStore.getState().getArtifactVersions(ID);
    useArtifactsStore.getState().markArtifactInterrupted(ID);
    const artifact = useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID)[0];
    expect(artifact).toMatchObject({ content: CONTENT, title: 'Partial' });
    expect(useArtifactsStore.getState().getArtifactVersions(ID)).toHaveLength(versions.length);
  });

  it('clears the flag when a later edit changes the content', () => {
    useArtifactsStore.getState().upsertArtifact({ ...partial, interrupted: true });
    useArtifactsStore.getState().upsertArtifact({ ...partial, content: '<main>Edited</main>' });
    expect(interruptedOf(ID)).toBeFalsy();
  });
});
