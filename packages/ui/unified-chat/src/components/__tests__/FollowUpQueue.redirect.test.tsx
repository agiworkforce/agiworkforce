import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FollowUpQueue, type FollowUpQueueProps } from '../FollowUpQueue';
import { useFollowUpStore } from '../../queue/followUps';

function seed(content = 'use the March numbers instead') {
  useFollowUpStore.getState().add('thread-1', {
    id: 'follow-1',
    content,
    state: 'queued',
    args: [content],
  });
}

function renderQueue(props: Partial<FollowUpQueueProps> = {}) {
  const handlers = { onEdit: vi.fn(), onRemove: vi.fn(), onSendNow: vi.fn() };
  const view = render(
    <FollowUpQueue conversationId="thread-1" isStreaming={false} {...handlers} {...props} />,
  );
  return { ...view, ...handlers };
}

describe('FollowUpQueue redirect in an agent thread', () => {
  beforeEach(() => {
    useFollowUpStore.setState({ byConversation: {}, held: {} });
  });
  afterEach(cleanup);

  it('steers the active run with a message sent now, and starts no new turn', async () => {
    seed();
    const onSteer = vi.fn().mockResolvedValue(undefined);
    const { onSendNow } = renderQueue({ redirect: { active: true, onSteer } });

    await waitFor(() => expect(onSteer).toHaveBeenCalledTimes(1));
    expect(onSteer).toHaveBeenCalledWith('use the March numbers instead');
    expect(onSendNow).not.toHaveBeenCalled();
    await waitFor(() => expect(useFollowUpStore.getState().byConversation['thread-1']).toEqual([]));
  });

  it('claims the message as steering at once so the turn drain skips it', async () => {
    seed();
    let release: () => void = () => undefined;
    const onSteer = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    renderQueue({ redirect: { active: true, onSteer } });

    await waitFor(() => expect(onSteer).toHaveBeenCalled());
    expect(useFollowUpStore.getState().byConversation['thread-1']?.[0]?.state).toBe('steering');
    expect(screen.getByText('Steering')).toBeTruthy();

    await act(async () => release());
  });

  it('leaves the message queued for the next turn when no run is steerable', () => {
    seed();
    const onSteer = vi.fn();
    renderQueue({ redirect: { active: false, onSteer } });

    expect(onSteer).not.toHaveBeenCalled();
    expect(useFollowUpStore.getState().byConversation['thread-1']?.[0]?.state).toBe('queued');
    expect(screen.getByText('Queued')).toBeTruthy();
  });

  it('keeps a refused message, says why, and retries through the run from Send now', async () => {
    seed();
    const onSteer = vi
      .fn()
      .mockRejectedValueOnce(new Error('The run just finished.'))
      .mockResolvedValueOnce(undefined);
    const { onSendNow } = renderQueue({ redirect: { active: true, onSteer } });

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('The run just finished.'),
    );
    expect(screen.getByText('Not sent')).toBeTruthy();
    expect(onSteer).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));

    await waitFor(() => expect(onSteer).toHaveBeenCalledTimes(2));
    expect(onSendNow).not.toHaveBeenCalled();
  });

  it('steers a message once even when the queue re-renders', async () => {
    seed();
    const onSteer = vi.fn().mockResolvedValue(undefined);
    const { rerender, onEdit, onRemove, onSendNow } = renderQueue({
      redirect: { active: true, onSteer },
    });
    rerender(
      <FollowUpQueue
        conversationId="thread-1"
        isStreaming
        onEdit={onEdit}
        onRemove={onRemove}
        onSendNow={onSendNow}
        redirect={{ active: true, onSteer }}
      />,
    );

    await waitFor(() => expect(onSteer).toHaveBeenCalledTimes(1));
    expect(onSteer).toHaveBeenCalledTimes(1);
  });
});
