import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MessageBubble } from './MessageBubble';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { useChatStore } from '@shared/stores/web-chat-store';

type UnifiedChatModule = typeof import('@agiworkforce/unified-chat');

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<UnifiedChatModule>();
  return {
    ...actual,
    MarkdownContent: ({ content }: { content: string }) => (
      <span data-testid="markdown-content">{content}</span>
    ),
  };
});

const CONVERSATION_ID = 'conv-cited-sources';
const RETRIEVED = Array.from({ length: 5 }, (_, i) => ({
  url: `https://site${i + 1}.example.org/page`,
  title: `Result ${i + 1}`,
  snippet: '',
}));

function answer(content: string) {
  return {
    id: 'msg-cited',
    role: 'assistant' as const,
    content,
    timestamp: new Date('2026-11-26T12:00:00Z'),
    isStreaming: false,
    sessionId: CONVERSATION_ID,
    metadata: {
      tools: [{ name: 'web_search', status: 'completed' }],
      searchResults: RETRIEVED,
    } as never,
  };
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
});

afterEach(cleanup);

function openMoreActions() {
  fireEvent.keyDown(screen.getByRole('button', { name: 'More message actions' }), { key: 'Enter' });
}

function showSources() {
  openMoreActions();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Show sources' }));
}

describe('MessageBubble cited sources', () => {
  it('shows no Sources pill when the answer cites one of five results, which its chip already shows', () => {
    render(
      <MessageBubble
        message={answer(
          'Python 3.15.2 is out, per the [downloads page](https://site2.example.org/page).',
        )}
      />,
    );

    expect(screen.queryByRole('button', { name: /^View \d+ sources?$/ })).toBeNull();
    expect(screen.queryByText(/Sources, /)).toBeNull();
  });

  it('keeps the four uncited results one level down, under More in the sources panel', () => {
    render(
      <MessageBubble
        message={answer(
          'Python 3.15.2 is out, per the [downloads page](https://site2.example.org/page).',
        )}
      />,
    );

    showSources();

    const shown = useResearchPanelStore.getState().sourcesFor(CONVERSATION_ID);
    expect(shown.cited.map((source) => source.url)).toEqual(['https://site2.example.org/page']);
    expect(shown.more.map((source) => source.url)).toEqual([
      'https://site1.example.org/page',
      'https://site3.example.org/page',
      'https://site4.example.org/page',
      'https://site5.example.org/page',
    ]);
  });

  it('counts the three distinct sources the answer cites, not the five it retrieved', () => {
    render(
      <MessageBubble
        message={answer(
          'Milvus [docs](https://site1.example.org/page), Qdrant [docs](https://site3.example.org/page), Chroma [docs](https://site5.example.org/page), Milvus again [docs](https://site1.example.org/page).',
        )}
      />,
    );

    const pill = screen.getByRole('button', { name: 'View 3 sources' });
    expect(pill).toHaveTextContent('Sources (3)');

    fireEvent.click(pill);
    const shown = useResearchPanelStore.getState().sourcesFor(CONVERSATION_ID);
    expect(shown.cited).toHaveLength(3);
    expect(shown.more).toHaveLength(2);
  });
});
