import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AgentHeaderControls } from '../AgentHeaderControls';

afterEach(cleanup);

describe('AgentHeaderControls', () => {
  it('renders nothing when the host offers neither control', () => {
    const { container } = render(<AgentHeaderControls agentName="Research assistant" />);

    expect(container.innerHTML).toBe('');
  });

  it('offers Take over as a real link to the host route', () => {
    render(
      <AgentHeaderControls
        agentName="Research assistant"
        takeOverHref="/chat/agents/a1/computer"
      />,
    );

    expect(screen.getByRole('link', { name: 'Take over' }).getAttribute('href')).toBe(
      '/chat/agents/a1/computer',
    );
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('asks before deleting and says what is deleted, what is kept and what cannot be undone', async () => {
    const onDelete = vi.fn();
    render(<AgentHeaderControls agentName="Research assistant" onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onDelete).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Delete Research assistant?');
    expect(dialog.textContent).toContain('memories and scheduled tasks are deleted');
    expect(dialog.textContent).toContain('Recently deleted');
    expect(dialog.textContent).toContain(
      "Its memories and scheduled tasks are deleted, and its thread moves to Recently deleted. Files and other chats are kept. This can't be undone.",
    );
    expect(dialog.textContent).toContain("can't be undone");
  });

  it('deletes only after the person confirms', async () => {
    const onDelete = vi.fn();
    render(<AgentHeaderControls agentName="Research assistant" onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete agent' }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
  });

  it('deletes nothing when the person cancels', async () => {
    const onDelete = vi.fn();
    render(<AgentHeaderControls agentName="Research assistant" onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('reaches both controls by keyboard in reading order', async () => {
    const user = userEvent.setup();
    render(
      <AgentHeaderControls
        agentName="Research assistant"
        takeOverHref="/chat/agents/a1/computer"
        onDelete={vi.fn()}
      />,
    );

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Take over' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete' }));
  });

  it('shows a focus ring and grows to 44px on a coarse pointer', () => {
    render(
      <AgentHeaderControls
        agentName="Research assistant"
        takeOverHref="/chat/agents/a1/computer"
        onDelete={vi.fn()}
      />,
    );

    for (const control of [
      screen.getByRole('link', { name: 'Take over' }),
      screen.getByRole('button', { name: 'Delete' }),
    ]) {
      expect(control.className).toContain('focus-visible:ring-2');
      expect(control.className).toContain('pointer-coarse:min-h-11');
      expect(control.className).toContain('pointer-coarse:min-w-11');
    }
  });
});
