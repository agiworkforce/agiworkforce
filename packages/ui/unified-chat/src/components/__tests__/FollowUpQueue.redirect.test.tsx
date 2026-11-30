import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FollowUpQueue, type FollowUpQueueProps } from '../FollowUpQueue';
import { useFollowUpStore } from '../../queue/followUps';

function renderQueue(props: Partial<FollowUpQueueProps> = {}) {
  const handlers = { onEdit: vi.fn(), onRemove: vi.fn(), onSendNow: vi.fn() };
  const view = render(
    <FollowUpQueue conversationId="thread-1" isStreaming={false} {...handlers} {...props} />,
  );
  return { ...view, ...handlers };
}

describe('FollowUpQueue in an agent thread', () => {
  beforeEach(() => {
    useFollowUpStore.setState({ byConversation: {}, held: {} });
  });
  afterEach(cleanup);

  it('keeps a steer the run has accepted visible until the agent reads it', () => {
    renderQueue({
      redirect: {
        active: true,
        onSteer: vi.fn(),
        pendingSteers: [
          { id: 'steer-1', text: 'use the March numbers' },
          { id: 'steer-2', text: 'and cite sources' },
        ],
      },
    });

    expect(screen.getByRole('region', { name: 'Follow-up messages' })).toBeTruthy();
    expect(screen.getByText('use the March numbers')).toBeTruthy();
    expect(screen.getByText('and cite sources')).toBeTruthy();
    expect(screen.getAllByText('Steering')).toHaveLength(2);
  });

  it('offers no edit or remove on a steer the run already holds', () => {
    renderQueue({
      redirect: {
        active: true,
        onSteer: vi.fn(),
        pendingSteers: [{ id: 'steer-1', text: 'use the March numbers' }],
      },
    });

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows nothing when the run holds no steers and nothing is queued', () => {
    const { container } = renderQueue({ redirect: { active: true, onSteer: vi.fn() } });

    expect(container.innerHTML).toBe('');
  });

  it('shows a held message and lets Send now retry while the run is active, even with no stream', () => {
    useFollowUpStore.getState().add('thread-1', {
      id: 'follow-1',
      content: 'one more thing',
      state: 'queued',
      args: ['one more thing'],
      heldReason: 'The run just finished.',
    });
    const { onSendNow } = renderQueue({
      isStreaming: true,
      redirect: { active: true, onSteer: vi.fn() },
    });

    expect(screen.getByText('Not sent')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('The run just finished.');
    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    expect(onSendNow).toHaveBeenCalledWith('follow-1');
  });

  it('hides Send now while a plain chat streams, as before', () => {
    useFollowUpStore.getState().add('thread-1', {
      id: 'follow-1',
      content: 'later',
      state: 'queued',
      args: ['later'],
    });
    renderQueue({ isStreaming: true });

    expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
  });
});
