import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ArtifactsPanel } from './ArtifactsPanel';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { SidePanelCoversChatProvider } from '../side-panel/side-panel-place';
import { useStreamingArtifactStore } from '../../stores/streaming-artifact-store';
import { useChatStore } from '@shared/stores/web-chat-store';

type ArtifactPreviewModule = typeof import('./ArtifactPreview');

vi.mock('./ArtifactPreview', async (importOriginal) => ({
  ...(await importOriginal<ArtifactPreviewModule>()),
  ArtifactPreview: ({ onRequestEdits }: { onRequestEdits?: (prompt: string) => boolean }) => (
    <div data-testid="artifact-preview">
      {onRequestEdits ? (
        <button type="button" onClick={() => onRequestEdits('change it')}>
          send edit request
        </button>
      ) : null}
    </div>
  ),
}));

const CONVERSATION_ID = 'conv-request-edits';
beforeEach(() => {
  useArtifactsStore.getState().reset();
  useStreamingArtifactStore.getState().clearStreamingArtifact();
  useChatStore.setState({ activeConversationId: CONVERSATION_ID });
  useArtifactsStore
    .getState()
    .addArtifactForMessage(
      'msg-a',
      { id: 'artifact-a', type: 'html', language: 'html', title: 'Alpha', content: '<p>a</p>' },
      CONVERSATION_ID,
    );
  useArtifactsStore.getState().setPanelOpen(true);
});

afterEach(cleanup);

describe('ArtifactsPanel request edits', () => {
  it('offers the request only when the page can send a chat turn', () => {
    render(<ArtifactsPanel />);

    expect(screen.queryByRole('button', { name: 'send edit request' })).toBeNull();
  });

  it('hands the prompt to the chat and keeps the panel beside the chat open', () => {
    const onRequestEdits = vi.fn(() => true);
    render(<ArtifactsPanel onRequestEdits={onRequestEdits} />);

    fireEvent.click(screen.getByRole('button', { name: 'send edit request' }));

    expect(onRequestEdits).toHaveBeenCalledWith('change it');
    expect(useArtifactsStore.getState().panelOpen).toBe(true);
  });

  it('closes the panel where it lies over the chat so the reply is visible', () => {
    render(
      <SidePanelCoversChatProvider value>
        <ArtifactsPanel onRequestEdits={() => true} />
      </SidePanelCoversChatProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'send edit request' }));

    expect(useArtifactsStore.getState().panelOpen).toBe(false);
  });

  it('keeps the panel open when the chat refused the turn', () => {
    render(
      <SidePanelCoversChatProvider value>
        <ArtifactsPanel onRequestEdits={() => false} />
      </SidePanelCoversChatProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'send edit request' }));

    expect(useArtifactsStore.getState().panelOpen).toBe(true);
  });
});
