import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { ArtifactPanelMemory } from './ArtifactPanelMemory';
import { ArtifactsPanel } from './ArtifactsPanel';
import { ARTIFACT_PANEL_OVERLAY_QUERY, useArtifactsStore } from '../../stores/artifacts-store';
import { useStreamingArtifactStore } from '../../stores/streaming-artifact-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { rememberArtifactPanel, wasArtifactPanelOpen } from '../../lib/artifact-panel-memory';
import { MIN_SIDE_PANEL_WIDTH } from '@agiworkforce/unified-chat';
import { dockedPanelStyle, minChatAreaWidth } from '../useRoomToDock';

vi.mock('./ArtifactPreview', () => ({
  ArtifactPreview: ({ artifact }: { artifact: { title?: string } }) => (
    <div data-testid="artifact-preview">{artifact.title}</div>
  ),
}));

const CONVERSATION_ID = 'conv-panel-reload';
const OTHER_CONVERSATION_ID = 'conv-panel-reload-other';
const originalMatchMedia = window.matchMedia;

function stubViewport(overlay: boolean): void {
  window.matchMedia = ((query: string) =>
    ({
      matches: query === ARTIFACT_PANEL_OVERLAY_QUERY ? overlay : !overlay,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
}

function seedArtifact(conversationId: string): void {
  useArtifactsStore.getState().addArtifactForMessage(
    `msg-${conversationId}`,
    {
      id: `artifact-${conversationId}`,
      type: 'html',
      language: 'html',
      title: 'Game',
      content: '<p>a</p>',
    },
    conversationId,
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  useArtifactsStore.getState().reset();
  useArtifactsStore.getState().setPanelOpen(false);
  useStreamingArtifactStore.getState().clearStreamingArtifact();
  useChatStore.setState({ activeConversationId: CONVERSATION_ID });
  stubViewport(false);
});

afterEach(() => {
  cleanup();
  window.matchMedia = originalMatchMedia;
});

describe('ArtifactPanelMemory after a reload, with the panel itself unmounted while closed', () => {
  it('reopens when it was open for this chat', () => {
    seedArtifact(CONVERSATION_ID);
    rememberArtifactPanel(CONVERSATION_ID, true);
    render(<ArtifactPanelMemory />);
    expect(useArtifactsStore.getState().panelOpen).toBe(true);
  });

  it('stays closed when it was closed for this chat', () => {
    seedArtifact(CONVERSATION_ID);
    rememberArtifactPanel(OTHER_CONVERSATION_ID, true);
    render(<ArtifactPanelMemory />);
    expect(useArtifactsStore.getState().panelOpen).toBe(false);
  });

  it('does not open a phone-width sheet on its own', () => {
    stubViewport(true);
    seedArtifact(CONVERSATION_ID);
    rememberArtifactPanel(CONVERSATION_ID, true);
    render(<ArtifactPanelMemory />);
    expect(useArtifactsStore.getState().panelOpen).toBe(false);
  });

  it('reopens once the chat artifacts arrive after the panel mounted', () => {
    rememberArtifactPanel(CONVERSATION_ID, true);
    render(<ArtifactPanelMemory />);
    expect(useArtifactsStore.getState().panelOpen).toBe(false);
    act(() => seedArtifact(CONVERSATION_ID));
    expect(useArtifactsStore.getState().panelOpen).toBe(true);
  });

  it('remembers an open panel and forgets it once the person closes it', () => {
    seedArtifact(CONVERSATION_ID);
    render(<ArtifactPanelMemory />);
    act(() => useArtifactsStore.getState().setPanelOpen(true));
    expect(wasArtifactPanelOpen(CONVERSATION_ID)).toBe(true);
    act(() => useArtifactsStore.getState().setPanelOpen(false));
    expect(wasArtifactPanelOpen(CONVERSATION_ID)).toBe(false);
    expect(useArtifactsStore.getState().panelOpen).toBe(false);
  });
});

describe('ArtifactsPanel beside the chat column', () => {
  const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');

  function stubRowWidth(width: number): void {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => width,
    });
  }

  afterEach(() => {
    if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
  });

  it('docks and never takes the chat column below its minimum width', () => {
    stubRowWidth(1200);
    seedArtifact(CONVERSATION_ID);
    useArtifactsStore.getState().setPanelOpen(true);
    const { getByTestId } = render(<ArtifactsPanel />);

    const panel = getByTestId('artifacts-panel');
    expect(panel.style.maxWidth).toBe(dockedPanelStyle(400).maxWidth);
    expect(panel.getAttribute('role')).toBeNull();
  });

  it('becomes an overlay sheet when the row cannot hold the chat column and a docked panel', () => {
    // jsdom resolves no design tokens, so the gutter reads as zero here.
    stubRowWidth(minChatAreaWidth(0) + MIN_SIDE_PANEL_WIDTH - 1);
    seedArtifact(CONVERSATION_ID);
    useArtifactsStore.getState().setPanelOpen(true);
    const { getByRole, queryByRole } = render(<ArtifactsPanel />);

    expect(getByRole('dialog', { name: 'Artifacts' })).toBeInTheDocument();
    expect(queryByRole('separator', { name: /resize artifacts panel/i })).toBeNull();
  });

  it('shows the scrim behind the overlay above the phone breakpoint', () => {
    stubRowWidth(minChatAreaWidth(0) + MIN_SIDE_PANEL_WIDTH - 1);
    seedArtifact(CONVERSATION_ID);
    useArtifactsStore.getState().setPanelOpen(true);
    const { container, getByRole } = render(<ArtifactsPanel />);

    const scrim = container.querySelector('[aria-hidden="true"].fixed.inset-0');
    expect(scrim).not.toBeNull();
    expect(scrim?.className).not.toContain('sm:hidden');
    expect(getByRole('dialog', { name: 'Artifacts' }).className).not.toContain('sm:relative');
  });
});

describe('WebChatPage mounts the memory outside the panel conditional', () => {
  it('keeps ArtifactPanelMemory out of the activeSecondaryPanel branch', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const source = readFileSync(resolve(__dirname, '../../pages/WebChatPage.tsx'), 'utf8');
    expect(source).toMatch(/\{!compact && <ArtifactPanelMemory \/>\}/);
    expect(source).not.toMatch(
      /activeSecondaryPanel === 'artifacts' &&\s*\n?\s*<ArtifactPanelMemory/,
    );
  });
});
