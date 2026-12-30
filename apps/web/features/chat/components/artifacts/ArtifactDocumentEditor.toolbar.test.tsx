import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArtifactPreview } from './ArtifactPreview';
import { useArtifactsStore } from '../../stores/artifacts-store';

const ARTIFACT_ID = 'b3d1c0a8-9e2f-4b6a-8c1d-7e5f4a3b2c19';

function seed(content = 'First line\n\nSecond line') {
  useArtifactsStore.getState().addArtifact({
    id: ARTIFACT_ID,
    type: 'document',
    title: 'Notes',
    language: 'markdown',
    content,
    messageId: 'msg-1',
    conversationId: 'conv-1',
  });
}

function stored() {
  return useArtifactsStore.getState().artifacts.find((a) => a.id === ARTIFACT_ID)!;
}

describe('ArtifactDocumentEditor · formatting toolbar', () => {
  beforeEach(() => {
    useArtifactsStore.getState().reset();
  });

  it('opens the document in the rich editor and sets a heading level from the toolbar', async () => {
    seed();
    render(
      <ArtifactPreview
        artifact={stored()}
        variant="panel"
        versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      />,
    );

    fireEvent.click(screen.getByTestId('artifact-edit-document'));
    const textStyle = (await screen.findByTestId('document-text-style')) as HTMLSelectElement;
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeInTheDocument();
    expect(textStyle.value).toBe('p');

    fireEvent.change(textStyle, { target: { value: 'h2' } });
    await waitFor(() => expect(textStyle.value).toBe('h2'));

    fireEvent.click(screen.getByTestId('artifact-save-source'));
    expect(stored().content.startsWith('## First line')).toBe(true);
    expect(useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)).toHaveLength(2);
  });

  // A phone and Safari take the focus in the middle of the editor's own command.
  it('opens a document that ends in a list on a phone', async () => {
    const phone = vi
      .spyOn(window.navigator, 'userAgent', 'get')
      .mockReturnValue('Mozilla/5.0 (Linux; Android 16)');
    seed('First line\n\n- A point\n- Another point');
    render(
      <ArtifactPreview
        artifact={stored()}
        variant="panel"
        versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      />,
    );

    fireEvent.click(screen.getByTestId('artifact-edit-document'));
    const text = await screen.findByRole('textbox', { name: 'Document' });
    await waitFor(() => expect(text).toHaveFocus());
    expect(text).toHaveTextContent('Another point');

    fireEvent.click(screen.getByRole('button', { name: 'Bold' }));
    fireEvent.click(screen.getByTestId('artifact-save-source'));
    expect(stored().content.trimEnd()).toBe('First line\n\n- A point\n- Another point');
    phone.mockRestore();
  });

  it('toggles bold and reports it as pressed', async () => {
    seed();
    render(
      <ArtifactPreview
        artifact={stored()}
        variant="panel"
        versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      />,
    );

    fireEvent.click(screen.getByTestId('artifact-edit-document'));
    const bold = await screen.findByRole('button', { name: 'Bold' });
    expect(bold).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(bold);
    await waitFor(() => expect(bold).toHaveAttribute('aria-pressed', 'true'));
  });

  it('puts the cursor in the text on Edit, and goes back to Edit when the writing ends', async () => {
    const user = userEvent.setup();
    seed();
    render(
      <ArtifactPreview
        artifact={stored()}
        variant="panel"
        versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      />,
    );
    for (const end of ['Discard artifact source edit', 'Save artifact source']) {
      screen.getByRole('button', { name: 'Edit document' }).focus();
      await user.keyboard('{Enter}');
      const text = await screen.findByRole('textbox', { name: 'Document' });
      await waitFor(() => expect(text).toHaveFocus());
      await user.click(screen.getByRole('button', { name: end }));
      expect(screen.getByRole('button', { name: 'Edit document' })).toHaveFocus();
    }
  });

  it('draws no frame round the text, and the tools under it so that the text stays in place', async () => {
    seed();
    render(
      <ArtifactPreview
        artifact={stored()}
        variant="panel"
        versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      />,
    );
    const page = screen.getByTestId('artifact-markdown-preview');
    const inset = page.className.split(' ').filter((name) => /p[xy]-/.test(name));
    fireEvent.click(screen.getByTestId('artifact-edit-document'));
    const text = await screen.findByRole('textbox', { name: 'Document' });

    expect(text).toHaveClass('chat-quiet-field');
    expect(text.closest('.artifact-document-editor')).toHaveClass(...inset);
    const tools = await screen.findByRole('toolbar', { name: 'Formatting' });
    expect(text.compareDocumentPosition(tools)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
