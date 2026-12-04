import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MIN_SIDE_PANEL_WIDTH } from '@agiworkforce/unified-chat';
import { ResearchPanel } from './ResearchPanel';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { dockedPanelStyle, minChatAreaWidth } from '../useRoomToDock';

type SettingsModalModule = typeof import('@features/settings/components/SettingsModalProvider');

vi.mock('@features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<SettingsModalModule>()),
  useSettingsModal: () => ({ openSettings: vi.fn() }),
}));

const CONVERSATION_ID = 'conv-research-dock';
const originalMatchMedia = window.matchMedia;
const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');

function stubDesktopViewport(): void {
  window.matchMedia = ((query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
}

function stubRowWidth(width: number): void {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => width,
  });
}

function renderInRow() {
  useResearchPanelStore
    .getState()
    .openPanel(
      CONVERSATION_ID,
      'msg-1',
      [{ url: 'https://a.com/1', title: 'First', citationIndex: 1 }],
      [],
    );
  const row = document.createElement('div');
  document.body.append(row);
  return render(<ResearchPanel />, { container: row });
}

beforeEach(() => {
  useChatStore.setState({ activeConversationId: CONVERSATION_ID });
  useResearchPanelStore.setState({
    panelOpen: false,
    messageId: null,
    cited: [],
    more: [],
    query: undefined,
    memories: null,
    conversationId: null,
  });
  stubDesktopViewport();
});

afterEach(() => {
  cleanup();
  window.matchMedia = originalMatchMedia;
  if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
});

describe('ResearchPanel beside the chat column', () => {
  it('docks with the chat column kept when the row holds both', () => {
    stubRowWidth(1200);
    renderInRow();

    const panel = screen.getByLabelText('Research panel');
    expect(panel.getAttribute('role')).toBeNull();
    expect(panel.style.maxWidth).toBe(dockedPanelStyle(400).maxWidth);
    expect(screen.getByRole('separator', { name: /resize research panel/i })).toBeInTheDocument();
  });

  it('covers the chat with a scrim when the row cannot hold both', () => {
    // jsdom resolves no design tokens, so the gutter reads as zero here.
    stubRowWidth(minChatAreaWidth(0) + MIN_SIDE_PANEL_WIDTH - 1);
    const { container } = renderInRow();

    const dialog = screen.getByRole('dialog', { name: 'Research panel' });
    expect(dialog.className).not.toContain('sm:relative');
    expect(screen.queryByRole('separator', { name: /resize research panel/i })).toBeNull();
    const scrim = container.querySelector('[aria-hidden="true"].fixed.inset-0');
    expect(scrim?.className).not.toContain('sm:hidden');
  });
});
