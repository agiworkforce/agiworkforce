import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const editor = vi.hoisted(() => ({ requests: 0, reachable: true }));
vi.mock('./ArtifactCodeEditor', () => ({
  get ArtifactCodeEditor() {
    editor.requests += 1;
    if (!editor.reachable) throw new Error('Failed to load chunk');
    return ({ value }: { value: string }) => (
      <textarea aria-label="stub editor" defaultValue={value} />
    );
  },
}));

import { ArtifactPreview } from './ArtifactPreview';
import { useArtifactsStore } from '../../stores/artifacts-store';

const ARTIFACT_ID = 'artifact-offline-edit';

function Panel() {
  const artifact = useArtifactsStore((s) => s.artifacts.find((a) => a.id === ARTIFACT_ID));
  return artifact ? <ArtifactPreview artifact={artifact} variant="panel" /> : null;
}

describe('ArtifactPreview · the source editor without a connection', () => {
  beforeEach(() => {
    useArtifactsStore.getState().reset();
    useArtifactsStore.getState().addArtifact({
      id: ARTIFACT_ID,
      type: 'html',
      title: 'Landing page',
      language: 'html',
      content: '<p>Hello</p>',
      messageId: 'msg-1',
      conversationId: 'conv-1',
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('keeps the panel, says the editor did not load and opens it on Try again', async () => {
    editor.reachable = false;
    useArtifactsStore.getState().openArtifactForEditing(ARTIFACT_ID);
    render(<Panel />);

    expect((await screen.findByRole('alert')).textContent).toContain("didn't load");
    expect(screen.getByTestId('artifact-title')).toBeTruthy();

    editor.reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(((await screen.findByLabelText('stub editor')) as HTMLTextAreaElement).value).toBe(
      '<p>Hello</p>',
    );
  });

  it('asks for the editor when the panel opens, before Edit is pressed', async () => {
    editor.reachable = true;
    vi.resetModules();
    const fresh = await import('./ArtifactPreview');
    const store = await import('../../stores/artifacts-store');
    store.useArtifactsStore.getState().addArtifact({
      id: ARTIFACT_ID,
      type: 'html',
      title: 'Landing page',
      language: 'html',
      content: '<p>Hello</p>',
      messageId: 'msg-1',
      conversationId: 'conv-1',
    });
    editor.requests = 0;
    const artifact = store.useArtifactsStore.getState().artifacts[0]!;
    render(<fresh.ArtifactPreview artifact={artifact} variant="panel" />);
    await vi.waitFor(() => expect(editor.requests).toBeGreaterThan(0));
    expect(screen.queryByLabelText('stub editor')).toBeNull();
  });
});
