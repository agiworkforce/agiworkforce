import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ResearchPanel, ResearchToggleButton } from './ResearchPanel';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { useChatStore } from '@shared/stores/web-chat-store';

const CONVERSATION_ID = 'conv-research-numbering';

beforeEach(() => {
  useChatStore.setState({ activeConversationId: CONVERSATION_ID });
  useResearchPanelStore.setState({ panelOpen: false });
});

describe('ResearchPanel · citation numbering', () => {
  it('numbers Citations rows by the inline marker they back and leaves More rows unnumbered', async () => {
    useResearchPanelStore.getState().openPanel(
      CONVERSATION_ID,
      'msg-1',
      [
        { url: 'https://a.com/1', title: 'First', citationIndex: 1 },
        { url: 'https://a.com/2', title: 'Second', citationIndex: 2 },
      ],
      [
        { url: 'https://a.com/3', title: 'Third' },
        { url: 'https://a.com/4', title: 'Fourth' },
      ],
    );
    render(<ResearchPanel />);

    const citationsGroup = (await screen.findByText('Citations')).closest('div');
    expect(citationsGroup).not.toBeNull();
    expect(within(citationsGroup as HTMLElement).getByText('1')).toBeInTheDocument();
    expect(within(citationsGroup as HTMLElement).getByText('2')).toBeInTheDocument();

    const moreGroup = screen.getByText('More').closest('div');
    expect(moreGroup).not.toBeNull();
    expect(within(moreGroup as HTMLElement).queryByText('3')).toBeNull();
    expect(within(moreGroup as HTMLElement).queryByText('4')).toBeNull();
    expect(within(moreGroup as HTMLElement).getByText('Third')).toBeInTheDocument();
    expect(within(moreGroup as HTMLElement).getByText('Fourth')).toBeInTheDocument();
  });

  it('lists Citations in citation order even when the answer cited them out of order', async () => {
    useResearchPanelStore.getState().openPanel(
      CONVERSATION_ID,
      'msg-order',
      [
        { url: 'https://a.com/3', title: 'Third', citationIndex: 3 },
        { url: 'https://a.com/1', title: 'First', citationIndex: 1 },
        { url: 'https://a.com/2', title: 'Second', citationIndex: 2 },
      ],
      [],
    );
    render(<ResearchPanel />);

    const group = (await screen.findByText('Citations')).closest('div') as HTMLElement;
    const titles = within(group)
      .getAllByRole('heading', { level: 4 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual(['First', 'Second', 'Third']);
  });

  it('counts only the sources the answer cites in the header badge, not the ones it merely searched', async () => {
    useResearchPanelStore.getState().openPanel(
      CONVERSATION_ID,
      'msg-2',
      [
        { url: 'https://a.com/1', title: 'First', citationIndex: 1 },
        { url: 'https://a.com/2', title: 'Second', citationIndex: 2 },
        { url: 'https://a.com/3', title: 'Third', citationIndex: 3 },
      ],
      [
        { url: 'https://a.com/4', title: 'Fourth' },
        { url: 'https://a.com/5', title: 'Fifth' },
      ],
    );
    render(<ResearchPanel />);

    const tabs = (await screen.findByRole('tab', { name: 'Sources' })).parentElement
      ?.parentElement as HTMLElement;
    expect(within(tabs).getByText('3')).toBeInTheDocument();
    expect(within(tabs).queryByText('5')).toBeNull();
  });

  it('puts the same cited count on the Open sources panel button', () => {
    useResearchPanelStore.getState().setSources(
      CONVERSATION_ID,
      'msg-3',
      [
        { url: 'https://a.com/1', title: 'First', citationIndex: 1 },
        { url: 'https://a.com/2', title: 'Second', citationIndex: 2 },
        { url: 'https://a.com/3', title: 'Third', citationIndex: 3 },
      ],
      [
        { url: 'https://a.com/4', title: 'Fourth' },
        { url: 'https://a.com/5', title: 'Fifth' },
      ],
    );
    render(<ResearchToggleButton />);

    const button = screen.getByRole('button', { name: 'Open sources panel' });
    expect(button).toHaveTextContent('3');
    expect(button).not.toHaveTextContent('5');
  });
});
