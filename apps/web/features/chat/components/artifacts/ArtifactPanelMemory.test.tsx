import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { ArtifactPanelMemory } from './ArtifactPanelMemory';
import { ARTIFACT_PANEL_OVERLAY_QUERY, useArtifactsStore } from '../../stores/artifacts-store';
import { useStreamingArtifactStore } from '../../stores/streaming-artifact-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { rememberArtifactPanel, wasArtifactPanelOpen } from '../../lib/artifact-panel-memory';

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

describe('WebChatPage mounts the memory outside the panel conditional', () => {
  it('keeps ArtifactPanelMemory out of the side panel, which is not there while closed', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const source = readFileSync(resolve(__dirname, '../../pages/WebChatPage.tsx'), 'utf8');
    expect(source).toMatch(/\{!compact && <ArtifactPanelMemory \/>\}/);
  });
});
