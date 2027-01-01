import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { ArtifactPreview, type ArtifactData } from './ArtifactPreview';
import { readArtifactDraft, removeArtifactDraft } from '../../lib/artifact-drafts';
import { useArtifactsStore } from '../../stores/artifacts-store';

const ORIGINAL_SOURCE_MARKER = 'ORIGINAL_SOURCE_MARKER_1';
const ARTIFACT_ID = '33333333-3333-4333-8333-333333333333';

function seedArtifact(overrides: Partial<ArtifactData> = {}) {
  useArtifactsStore.getState().addArtifact({
    id: ARTIFACT_ID,
    type: 'html',
    title: 'Landing page',
    language: 'html',
    content: `<p>${ORIGINAL_SOURCE_MARKER}</p>`,
    messageId: 'msg-1',
    conversationId: 'conv-1',
    ...overrides,
  });
}

function LivePanel() {
  const artifact = useArtifactsStore((s) => s.artifacts.find((a) => a.id === ARTIFACT_ID));
  const getArtifactVersions = useArtifactsStore((s) => s.getArtifactVersions);
  if (!artifact) return null;
  return (
    <ArtifactPreview
      artifact={artifact}
      variant="panel"
      versionHistory={getArtifactVersions(ARTIFACT_ID)}
    />
  );
}

async function sourceEditor(): Promise<EditorView> {
  const host = await screen.findByTestId('artifact-source-editor');
  return waitFor(() => {
    const view = EditorView.findFromDOM(host.querySelector<HTMLElement>('.cm-editor')!);
    if (!view) throw new Error('The source editor has not mounted yet');
    return view;
  });
}

function previewFrame(): HTMLIFrameElement {
  return screen.getByTitle('Landing page') as HTMLIFrameElement;
}

describe('ArtifactPreview · opened from a code block Edit button', () => {
  beforeEach(() => {
    useArtifactsStore.getState().reset();
  });

  it('opens a renderable artifact straight into the focused source editor', async () => {
    seedArtifact();
    useArtifactsStore.getState().openArtifactForEditing(ARTIFACT_ID);
    const view = render(<LivePanel />);

    const editor = await sourceEditor();
    expect(editor.state.doc.toString()).toBe(`<p>${ORIGINAL_SOURCE_MARKER}</p>`);
    await waitFor(() => expect(editor.hasFocus).toBe(true));
    expect(screen.getByLabelText('Source')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('artifact-save-source')).toBeTruthy();
    expect(useArtifactsStore.getState().editRequestedArtifactId).toBeNull();

    view.unmount();
  });

  it.each([
    { type: 'code' as const, language: 'python', content: 'print("hi")' },
    { type: 'document' as const, language: 'markdown', content: '# Notes\n\n- one' },
    { type: 'svg' as const, language: 'svg', content: '<svg viewBox="0 0 1 1"></svg>' },
    { type: 'react' as const, language: 'tsx', content: 'export default () => <p>hi</p>;' },
  ])('opens a $language artifact in the source editor too', async (fields) => {
    seedArtifact(fields);
    useArtifactsStore.getState().openArtifactForEditing(ARTIFACT_ID);
    const view = render(<LivePanel />);

    const editor = await sourceEditor();
    expect(editor.state.doc.toString()).toBe(fields.content);
    await waitFor(() => expect(editor.hasFocus).toBe(true));

    view.unmount();
  });

  it('opens a sheet from an answer as a table and edits it only after Edit', async () => {
    const SHEET = 'Item,Count\nPencil,12';
    useArtifactsStore
      .getState()
      .openCodeForEditing(
        'msg-1',
        { id: ARTIFACT_ID, type: 'code', title: 'Spreadsheet', language: 'csv', content: SHEET },
        'conv-1',
      );
    const view = render(<LivePanel />);

    expect(screen.queryByTestId('artifact-source-editor')).toBeNull();
    expect(screen.getByText('Pencil')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Edit spreadsheet' }));
    expect((await sourceEditor()).state.doc.toString()).toBe(SHEET);

    fireEvent.click(screen.getByTestId('artifact-cancel-source-edit'));
    expect(screen.queryByTestId('artifact-source-editor')).toBeNull();
    expect(screen.getByText('Pencil')).toBeTruthy();

    view.unmount();
  });

  it('keeps the preview default for an artifact selected any other way', () => {
    seedArtifact();
    useArtifactsStore.getState().openArtifactForEditing(ARTIFACT_ID);
    useArtifactsStore.getState().selectArtifact(ARTIFACT_ID);
    const view = render(<LivePanel />);

    expect(screen.queryByTestId('artifact-source-editor')).toBeNull();
    expect(screen.getByLabelText('Preview')).toHaveAttribute('aria-pressed', 'true');
    expect(previewFrame()).toBeTruthy();

    view.unmount();
  });

  it('leaves the request for the panel when the artifact is shown as a transcript card', () => {
    seedArtifact();
    useArtifactsStore.getState().openArtifactForEditing(ARTIFACT_ID);
    const artifact = useArtifactsStore.getState().artifacts[0]!;
    const view = render(<ArtifactPreview artifact={artifact} />);

    expect(screen.queryByTestId('artifact-source-editor')).toBeNull();
    expect(useArtifactsStore.getState().editRequestedArtifactId).toBe(ARTIFACT_ID);

    view.unmount();
  });

  it('makes a file of opened code with the first word, and keeps that word', async () => {
    const ANSWER = '22222222-2222-4222-8222-222222222222';
    const store = () => useArtifactsStore.getState();
    store().openCodeForEditing(
      ANSWER,
      { id: ARTIFACT_ID, type: 'code', title: 'Greeting', language: 'python', content: 'print(1)' },
      '11111111-1111-4111-8111-111111111111',
    );
    const view = render(<LivePanel />);
    const editor = await sourceEditor();
    expect(store().collectArtifactPushBatch()).toEqual([]);

    act(() => editor.dispatch({ changes: { from: 0, insert: '# hello\n' } }));

    expect(
      store()
        .getMessageArtifacts(ANSWER)
        .map(({ id }) => id),
    ).toEqual([ARTIFACT_ID]);
    expect(store().collectArtifactPushBatch()).toHaveLength(1);
    expect(readArtifactDraft(ARTIFACT_ID)).toBe('# hello\nprint(1)');
    expect(editor.state.doc.toString()).toBe('# hello\nprint(1)');

    view.unmount();
    removeArtifactDraft(ARTIFACT_ID);
  });

  it('shows the saved source when switching to Preview after an edit', async () => {
    seedArtifact();
    useArtifactsStore.getState().openArtifactForEditing(ARTIFACT_ID);
    const view = render(<LivePanel />);

    const editor = await sourceEditor();
    act(() => {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: '<p>saved by hand</p>' },
      });
    });
    fireEvent.click(screen.getByTestId('artifact-save-source'));
    fireEvent.click(screen.getByLabelText('Preview'));

    await waitFor(() => expect(previewFrame().getAttribute('srcdoc')).toContain('saved by hand'));
    expect(previewFrame().getAttribute('srcdoc')).not.toContain(ORIGINAL_SOURCE_MARKER);

    view.unmount();
  });
});
