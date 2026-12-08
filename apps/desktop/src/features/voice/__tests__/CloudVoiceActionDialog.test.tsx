import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APPROVAL_ARMING_DELAY_MS, CloudVoiceActionDialog } from '../CloudVoiceActionDialog';

function waitOutArmingDelay(): void {
  act(() => {
    vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
  });
}

describe('CloudVoiceActionDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('does not run a classified desktop action until the user explicitly approves it', () => {
    const onApprove = vi.fn();
    render(
      <CloudVoiceActionDialog
        action="Open Notes and create a launch checklist."
        error={null}
        isExecuting={false}
        isStopping={false}
        isRecovery={false}
        requiresComputerUseConsent={true}
        onApprove={onApprove}
        onUseAsText={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Review voice action' })).toBeInTheDocument();
    expect(onApprove).not.toHaveBeenCalled();

    waitOutArmingDelay();
    fireEvent.click(screen.getByRole('button', { name: 'Enable desktop control and run' }));
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it('leaves keyboard focus off the run button and ignores it until the delay has passed', () => {
    const onApprove = vi.fn();
    render(
      <CloudVoiceActionDialog
        action="Open Notes and create a launch checklist."
        error={null}
        isExecuting={false}
        isStopping={false}
        isRecovery={false}
        requiresComputerUseConsent={false}
        onApprove={onApprove}
        onUseAsText={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const run = screen.getByRole('button', { name: 'Run this action' });
    expect(run).not.toHaveFocus();
    expect(screen.getByRole('dialog')).toHaveFocus();

    fireEvent.click(run);
    expect(onApprove).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS - 1);
    });
    fireEvent.click(run);
    expect(onApprove).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    fireEvent.click(run);
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it('waits again for a different action that replaces the one on screen', () => {
    const onApprove = vi.fn();
    const props = {
      error: null,
      isExecuting: false,
      isStopping: false,
      isRecovery: false,
      requiresComputerUseConsent: false,
      onApprove,
      onUseAsText: vi.fn(),
      onCancel: vi.fn(),
    };
    const { rerender } = render(<CloudVoiceActionDialog action="Open Notes." {...props} />);
    waitOutArmingDelay();

    rerender(<CloudVoiceActionDialog action="Open Mail." {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run this action' }));
    expect(onApprove).not.toHaveBeenCalled();

    waitOutArmingDelay();
    fireEvent.click(screen.getByRole('button', { name: 'Run this action' }));
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it('never delays stopping or sending the action back as text', () => {
    const onCancel = vi.fn();
    const onUseAsText = vi.fn();
    render(
      <CloudVoiceActionDialog
        action="Open Notes."
        error={null}
        isExecuting={false}
        isStopping={false}
        isRecovery={false}
        requiresComputerUseConsent={false}
        onApprove={vi.fn()}
        onUseAsText={onUseAsText}
        onCancel={onCancel}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use as text' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onUseAsText).toHaveBeenCalledTimes(1);
  });

  it('allows a misclassified action to be returned to the composer as text', () => {
    const onUseAsText = vi.fn();
    render(
      <CloudVoiceActionDialog
        action="Draft a note about the launch."
        error={null}
        isExecuting={false}
        isStopping={false}
        isRecovery={false}
        requiresComputerUseConsent={false}
        onApprove={vi.fn()}
        onUseAsText={onUseAsText}
        onCancel={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Use as text' }));
    expect(onUseAsText).toHaveBeenCalledTimes(1);
  });

  it('keeps an enabled Stop affordance while the native action is executing', () => {
    const onCancel = vi.fn();
    render(
      <CloudVoiceActionDialog
        action="Open Notes and create a launch checklist."
        error={null}
        isExecuting={true}
        isStopping={false}
        isRecovery={false}
        requiresComputerUseConsent={false}
        onApprove={vi.fn()}
        onUseAsText={vi.fn()}
        onCancel={onCancel}
      />,
    );

    const stop = screen.getByRole('button', { name: 'Stop' });
    expect(stop).toBeEnabled();
    fireEvent.click(stop);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows an honest disabled stopping state while native Stop is pending', () => {
    render(
      <CloudVoiceActionDialog
        action="Open Notes and create a launch checklist."
        error={null}
        isExecuting={true}
        isStopping={true}
        isRecovery={false}
        requiresComputerUseConsent={false}
        onApprove={vi.fn()}
        onUseAsText={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Stopping…' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Waiting for desktop control to stop…' }),
    ).toBeDisabled();
  });

  it('uses account-safe shutdown copy instead of an approval ceremony during recovery', () => {
    render(
      <CloudVoiceActionDialog
        action="A previous desktop-control action still needs to be confirmed stopped."
        error="Native desktop control did not acknowledge cancellation."
        isExecuting={true}
        isStopping={false}
        isRecovery={true}
        requiresComputerUseConsent={false}
        onApprove={vi.fn()}
        onUseAsText={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('dialog', { name: 'Stop previous desktop action' }),
    ).toBeInTheDocument();
    const retryStop = screen.getByRole('button', { name: 'Retry Stop' });
    expect(retryStop).toBeEnabled();
    expect(retryStop).toHaveFocus();
    expect(
      screen.getByRole('button', { name: 'Retry stopping previous desktop action' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use as text' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Nothing runs until you approve/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/does not reveal the previous account's instruction/),
    ).toBeInTheDocument();
  });

  it('renders the error banner from the shared destructive token, not a fixed colour', () => {
    render(
      <CloudVoiceActionDialog
        action="Open Notes and create a launch checklist."
        error="Desktop control could not complete this action."
        isExecuting={false}
        isStopping={false}
        isRecovery={false}
        requiresComputerUseConsent={false}
        onApprove={vi.fn()}
        onUseAsText={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Desktop control could not complete this action.');
    expect(alert.className).toContain('var(--chat-destructive)');
    expect(alert.className).toContain('var(--chat-destructive-text)');
    expect(alert.className).not.toMatch(/red-\d/);
  });
});
