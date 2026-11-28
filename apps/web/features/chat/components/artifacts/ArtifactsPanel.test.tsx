import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { computeDerivedArtifactId } from '@agiworkforce/artifacts';
import { ArtifactsPanel } from './ArtifactsPanel';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { useStreamingArtifactStore } from '../../stores/streaming-artifact-store';
import { useChatStore } from '@shared/stores/web-chat-store';

vi.mock('./ArtifactPreview', () => ({
  ArtifactPreview: ({
    artifact,
    panelMenuItems = [],
  }: {
    artifact: { title?: string };
    panelMenuItems?: { id: string; label: string }[];
  }) => (
    <div data-testid="artifact-preview">
      {artifact.title}
      <ul data-testid="artifact-preview-menu">
        {panelMenuItems.map((item) => (
          <li key={item.id}>{item.label}</li>
        ))}
      </ul>
    </div>
  ),
}));

const CONVERSATION_ID = 'conv-stream-test';
const MESSAGE_ID = 'msg-stream-test';
const ARTIFACT_ID = computeDerivedArtifactId(CONVERSATION_ID, MESSAGE_ID, 0);

function setStreaming(content: string) {
  useStreamingArtifactStore.getState().setStreamingArtifact({
    artifactId: ARTIFACT_ID,
    messageId: MESSAGE_ID,
    conversationId: CONVERSATION_ID,
    type: 'html',
    language: 'html',
    title: 'Emoji Popper',
    content,
  });
}

describe('ArtifactsPanel · live artifact streaming', () => {
  beforeEach(() => {
    useArtifactsStore.getState().reset();
    useStreamingArtifactStore.getState().clearStreamingArtifact();
    useChatStore.setState({ activeConversationId: CONVERSATION_ID });
    useArtifactsStore.getState().setPanelOpen(true);
    useArtifactsStore.getState().selectArtifact(ARTIFACT_ID);
  });

  it('renders the streaming view with partial content that grows across chunks', () => {
    setStreaming('<!DOCTYPE html>');
    render(<ArtifactsPanel />);

    expect(screen.getByTestId('streaming-artifact')).toBeInTheDocument();
    expect(screen.getByText('Writing…')).toBeInTheDocument();
    expect(screen.getByTestId('streaming-artifact-code').textContent).toContain('<!DOCTYPE html>');
    expect(screen.queryByTestId('artifact-preview')).not.toBeInTheDocument();

    act(() => {
      setStreaming('<!DOCTYPE html>\n<html>\n<body><h1>Hi</h1>');
    });
    expect(screen.getByTestId('streaming-artifact-code').textContent).toContain('<h1>Hi</h1>');
  });

  it('hands off to the persisted ArtifactPreview when the fence closes (same id)', () => {
    setStreaming('<!DOCTYPE html>\n<html>');
    render(<ArtifactsPanel />);
    expect(screen.getByTestId('streaming-artifact')).toBeInTheDocument();

    act(() => {
      useArtifactsStore.getState().addArtifactForMessage(
        MESSAGE_ID,
        {
          id: ARTIFACT_ID,
          type: 'html',
          language: 'html',
          title: 'Emoji Popper',
          content: '<!DOCTYPE html>\n<html>\n<body></body>\n</html>',
        },
        CONVERSATION_ID,
      );
      useStreamingArtifactStore.getState().clearStreamingArtifact(MESSAGE_ID);
    });

    expect(screen.queryByTestId('streaming-artifact')).not.toBeInTheDocument();
    expect(screen.getByTestId('artifact-preview')).toBeInTheDocument();
    expect(screen.getByTestId('artifact-preview').textContent).toContain('Emoji Popper');
  });

  it('suppresses the streaming placeholder once a persisted artifact with the same id exists', () => {
    useArtifactsStore.getState().addArtifactForMessage(
      MESSAGE_ID,
      {
        id: ARTIFACT_ID,
        type: 'html',
        language: 'html',
        title: 'Emoji Popper',
        content: '<!DOCTYPE html><html></html>',
      },
      CONVERSATION_ID,
    );
    setStreaming('<!DOCTYPE html>');

    render(<ArtifactsPanel />);
    expect(screen.queryByTestId('streaming-artifact')).not.toBeInTheDocument();
    expect(screen.getByTestId('artifact-preview')).toBeInTheDocument();
  });

  it('does not show another conversation’s streaming artifact', () => {
    useStreamingArtifactStore.getState().setStreamingArtifact({
      artifactId: 'other-id',
      messageId: 'other-msg',
      conversationId: 'other-conversation',
      type: 'html',
      language: 'html',
      title: 'Other',
      content: '<div>',
    });
    render(<ArtifactsPanel />);
    expect(screen.queryByTestId('streaming-artifact')).not.toBeInTheDocument();
    expect(screen.getByText('No artifacts yet')).toBeInTheDocument();
    expect(
      screen.getByText('Renderable code and generated files will appear here'),
    ).toBeInTheDocument();
  });

  it('shows when cloud artifact sync failed and is retrying', () => {
    useArtifactsStore.getState().setCloudSyncStatus('error', 'network unavailable');
    render(<ArtifactsPanel />);

    expect(screen.getByText('Couldn’t save · retrying')).toHaveAttribute(
      'title',
      'network unavailable',
    );
  });

  it('folds the panel header into the file header and keeps its actions in More', () => {
    ['First', 'Second'].forEach((title, index) => {
      useArtifactsStore.getState().addArtifactForMessage(
        `msg-${index}`,
        {
          id: `artifact-${index}`,
          type: 'html',
          language: 'html',
          title,
          content: '<h1>x</h1>',
        },
        CONVERSATION_ID,
      );
    });
    useArtifactsStore.getState().selectArtifact('artifact-0');

    render(<ArtifactsPanel />);

    expect(screen.queryByRole('heading', { name: 'Artifacts' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Second' })).toBeInTheDocument();
    const menu = screen.getByTestId('artifact-preview-menu');
    expect(menu).toHaveTextContent('Download all');
    expect(menu).toHaveTextContent('Privacy settings');
  });

  it('keeps the Artifacts heading while no file is open', () => {
    render(<ArtifactsPanel />);

    expect(screen.getByRole('heading', { name: 'Artifacts' })).toBeInTheDocument();
  });

  it('keeps the Artifacts heading while a file is still being written', () => {
    setStreaming('<!DOCTYPE html>');
    render(<ArtifactsPanel />);

    expect(screen.getByTestId('streaming-artifact')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Artifacts' })).toBeInTheDocument();
  });

  it('shows no tab strip for a single file', () => {
    useArtifactsStore
      .getState()
      .addArtifactForMessage(
        MESSAGE_ID,
        { id: 'only', type: 'html', language: 'html', title: 'Only', content: '<h1>x</h1>' },
        CONVERSATION_ID,
      );
    useArtifactsStore.getState().selectArtifact('only');

    render(<ArtifactsPanel />);

    expect(screen.queryByRole('button', { name: 'Only' })).toBeNull();
    expect(screen.getByTestId('artifact-preview')).toHaveTextContent('Only');
    expect(screen.getByTestId('artifact-preview-menu')).not.toHaveTextContent('Download all');
  });

  const NOTICE_CONVERSATION = {
    id: CONVERSATION_ID,
    title: 'Chat',
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-11-28T00:00:00.000Z',
  };

  function openOnlyArtifact(conversation: Record<string, unknown>, messages: unknown[] = []) {
    window.localStorage.clear();
    useChatStore.setState({
      conversations: [{ ...NOTICE_CONVERSATION, ...conversation }],
      messagesByConversation: { [CONVERSATION_ID]: messages },
    } as never);
    useArtifactsStore
      .getState()
      .addArtifactForMessage(
        MESSAGE_ID,
        { id: 'only', type: 'html', language: 'html', title: 'Only', content: '<h1>x</h1>' },
        CONVERSATION_ID,
      );
    useArtifactsStore.getState().selectArtifact('only');
  }

  it('gives the saved-to-account notice its own row in the panel, never over the content', () => {
    openOnlyArtifact({});

    render(<ArtifactsPanel />);

    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent('Saved to your account');
    expect(notice).toHaveClass('shrink-0');
    expect(notice).not.toHaveClass('absolute');
    expect(notice).not.toHaveClass('fixed');
    expect(notice.parentElement).toBe(screen.getByTestId('artifacts-panel'));
    expect(screen.getByTestId('artifact-preview').contains(notice)).toBe(false);
  });

  it('does not show the saved-to-account notice in a temporary chat', () => {
    openOnlyArtifact({ isTemporary: true });

    render(<ArtifactsPanel />);

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not show the saved-to-account notice in a chat that used a local model', () => {
    openOnlyArtifact({}, [
      {
        id: 'm1',
        role: 'assistant',
        content: 'hi',
        createdAt: '2026-11-28T00:00:00.000Z',
        metadata: { privacyMode: 'local' },
      },
    ]);

    render(<ArtifactsPanel />);

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sizes the panel header to the panel, not the viewport', () => {
    setStreaming('<p>');
    ['First', 'Second'].forEach((title, index) => {
      useArtifactsStore.getState().addArtifactForMessage(
        `msg-${index}`,
        {
          id: `artifact-${index}`,
          type: 'html',
          language: 'html',
          title,
          content: '<h1>x</h1>',
        },
        CONVERSATION_ID,
      );
    });

    render(<ArtifactsPanel />);

    const label = screen.getByText('Download all');
    expect(label.className).not.toMatch(/(?:^|\s)(?:sm|md|lg|xl|2xl):/);
    expect(label.className).toContain('@[26rem]:inline');

    let ancestor: HTMLElement | null = label.parentElement;
    let containerRoot: HTMLElement | null = null;
    while (ancestor) {
      if (ancestor.classList.contains('@container')) {
        containerRoot = ancestor;
        break;
      }
      ancestor = ancestor.parentElement;
    }
    expect(containerRoot).not.toBeNull();
    expect(containerRoot?.className).toContain('justify-between');
  });

  it('falls back to the first artifact in the active conversation when selection is stale', () => {
    useArtifactsStore.getState().addArtifactForMessage(
      'old-message',
      {
        id: 'old-artifact',
        type: 'html',
        language: 'html',
        title: 'Old conversation artifact',
        content: '<h1>Old</h1>',
      },
      'old-conversation',
    );
    useArtifactsStore.getState().selectArtifact('old-artifact');
    useArtifactsStore.getState().addArtifactForMessage(
      MESSAGE_ID,
      {
        id: 'current-artifact',
        type: 'html',
        language: 'html',
        title: 'Current conversation artifact',
        content: '<h1>Current</h1>',
      },
      CONVERSATION_ID,
    );

    render(<ArtifactsPanel />);

    expect(screen.getByTestId('artifact-preview')).toHaveTextContent(
      'Current conversation artifact',
    );
    expect(screen.queryByText('No artifacts yet')).not.toBeInTheDocument();
  });
});
