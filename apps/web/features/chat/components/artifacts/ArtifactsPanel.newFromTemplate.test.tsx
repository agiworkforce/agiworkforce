import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ArtifactsPanel } from './ArtifactsPanel';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { useStreamingArtifactStore } from '../../stores/streaming-artifact-store';
import { useChatStore } from '@shared/stores/web-chat-store';

const CONVERSATION_ID = '3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a99';

beforeEach(() => {
  useArtifactsStore.getState().reset();
  useStreamingArtifactStore.getState().clearStreamingArtifact();
  useChatStore.setState({ activeConversationId: CONVERSATION_ID });
  useArtifactsStore
    .getState()
    .addArtifactForMessage(
      'msg-1',
      { id: 'artifact-1', type: 'html', language: 'html', title: 'Game', content: '<p>a</p>' },
      CONVERSATION_ID,
    );
  useArtifactsStore.getState().selectArtifact('artifact-1');
  useArtifactsStore.getState().setPanelOpen(true);
});

afterEach(cleanup);

describe('starting a new artifact while one is open', () => {
  it('is an entry in More, not a template menu in the artifact header', () => {
    render(<ArtifactsPanel />);

    expect(screen.queryByRole('button', { name: 'New from template' })).toBeNull();
    expect(screen.queryByRole('menu', { name: 'New from template' })).toBeNull();

    const moreButton = screen.getByRole('button', { name: 'More artifact actions' });
    fireEvent.click(moreButton);
    const more = screen.getByRole('menu', { name: 'More artifact actions' });
    fireEvent.click(within(more).getByRole('menuitem', { name: 'New from template' }));

    const templates = screen.getByRole('menu', { name: 'New from template' });
    fireEvent.click(within(templates).getByRole('menuitem', { name: 'Meeting notes' }));

    expect(useArtifactsStore.getState().artifacts.map((artifact) => artifact.title)).toContain(
      'Meeting notes',
    );
    expect(screen.queryByRole('menu', { name: 'New from template' })).toBeNull();
    expect(moreButton).toHaveFocus();
  });

  it('returns focus to the More button when Escape closes the template menu', () => {
    render(<ArtifactsPanel />);
    const trigger = screen.getByRole('button', { name: 'More artifact actions' });
    fireEvent.click(trigger);
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'More artifact actions' })).getByRole('menuitem', {
        name: 'New from template',
      }),
    );
    expect(screen.getByRole('menu', { name: 'New from template' })).toBeInTheDocument();

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

    expect(screen.queryByRole('menu', { name: 'New from template' })).toBeNull();
    expect(trigger).toHaveFocus();
  });
});
