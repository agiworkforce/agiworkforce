/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConversationHeader } from '../ConversationHeader';
import { useChatStore } from '../../stores/chatStore';

beforeEach(() => {
  useChatStore.setState({
    activeConversationId: 'thread-1',
    conversations: [{ id: 'thread-1', title: 'Thread', messages: [], createdAt: 0, updatedAt: 0 }],
  } as never);
});
afterEach(cleanup);

describe('ConversationHeader agent variant', () => {
  it('names the agent, shows its status and offers Take over and Delete', () => {
    render(
      <ConversationHeader
        onRename={vi.fn()}
        agent={{
          name: 'Research assistant',
          presence: 'needs_input',
          takeOverHref: '/chat/agents/a1/computer',
          onDelete: vi.fn(),
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Research assistant' })).toBeTruthy();
    expect(screen.getByText('Needs input')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Take over' }).getAttribute('href')).toBe(
      '/chat/agents/a1/computer',
    );
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });

  it('does not offer to rename the thread or start a temporary chat', () => {
    render(
      <ConversationHeader
        onRename={vi.fn()}
        temporaryChat={{ active: false, canToggle: true, onToggle: vi.fn() }}
        agent={{ name: 'Research assistant', presence: 'idle' }}
      />,
    );

    expect(screen.queryByLabelText('Rename conversation')).toBeNull();
    expect(screen.queryByLabelText('Start a temporary chat')).toBeNull();
  });

  it('toggles the agent panel and reports whether it is open', () => {
    const onTogglePanel = vi.fn();
    render(
      <ConversationHeader
        agent={{ name: 'Research assistant', presence: 'working', onTogglePanel, panelOpen: true }}
      />,
    );

    const toggle = screen.getByRole('button', { name: 'Agent panel' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(onTogglePanel).toHaveBeenCalledTimes(1);
  });

  it('gives the agent panel toggle a 44px target on a coarse pointer', () => {
    render(
      <ConversationHeader
        agent={{ name: 'Research assistant', presence: 'idle', onTogglePanel: vi.fn() }}
      />,
    );

    expect(screen.getByRole('button', { name: 'Agent panel' }).className).toContain(
      'pointer-coarse:min-h-11',
    );
  });

  it('leaves an ordinary conversation header exactly as it was', () => {
    const { container } = render(<ConversationHeader onRename={vi.fn()} onShare={vi.fn()} />);

    const heading = screen.getByRole('heading', { name: 'Thread' });
    expect(heading.parentElement).toBe(container.firstElementChild);
    expect(heading.className).toContain('flex-1');
    expect(screen.getByLabelText('Rename conversation')).toBeTruthy();
    expect(screen.queryByText('Idle')).toBeNull();
    for (const label of ['Rename conversation', 'Share chat']) {
      expect(screen.getByLabelText(label).className).not.toContain('pointer-coarse');
    }
  });
});
