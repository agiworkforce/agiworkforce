import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { LOCAL_APPROVAL_CONFIRM_HINT_MS, LocalApprovalCard } from './LocalApprovalCard';
import { LOCAL_CODE_COPY, type LocalApproval } from '../local-code';

const approval = {
  type: 'approval-requested',
  threadId: 'thread-1',
  turnId: 'turn-1',
  requestId: 'ask-1',
  kind: 'Exec',
  summary: 'Run the build',
  detail: '',
  command: 'pnpm build',
  riskLevel: 'high',
  reversible: false,
} as LocalApproval;

function renderCard(waiting = 0) {
  const onDecide = vi.fn(async () => {});
  render(
    <div>
      <textarea aria-label="Composer" />
      <LocalApprovalCard
        approval={approval}
        folder="/work"
        waiting={waiting}
        allDecisions
        onDecide={onDecide}
      />
    </div>,
  );
  return onDecide;
}

describe('LocalApprovalCard keyboard', () => {
  it('labels Deny with its key and no allow action with one', () => {
    renderCard();

    expect(screen.getByRole('button', { name: 'Deny (Esc)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Allow once' })).toBeInTheDocument();
  });

  it('denies on Escape when it is the only pending approval', () => {
    const onDecide = renderCard();

    fireEvent.keyDown(document.body, { key: 'Escape' });

    expect(onDecide).toHaveBeenCalledWith(approval, 'deny');
  });

  it('never allows on Enter', () => {
    const onDecide = renderCard();

    fireEvent.keyDown(screen.getByTestId('local-approval'), { key: 'Enter' });

    expect(onDecide).not.toHaveBeenCalled();
  });

  it('leaves Escape in the composer alone', () => {
    const onDecide = renderCard();

    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Composer' }), { key: 'Escape' });

    expect(onDecide).not.toHaveBeenCalled();
  });

  it('ignores Escape elsewhere on the page while more approvals wait', () => {
    const onDecide = renderCard(2);

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onDecide).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Allow once' }), { key: 'Escape' });
    expect(onDecide).toHaveBeenCalledWith(approval, 'deny');
  });
});

describe('LocalApprovalCard while an answer is on its way', () => {
  function renderPending(error: string | null = null) {
    let finish: () => void = () => undefined;
    const onDecide = vi.fn(
      (_approval: LocalApproval, decision: string) =>
        new Promise<void>((resolve) => {
          if (decision === 'approve_once') finish = resolve;
          else resolve();
        }),
    );
    render(
      <LocalApprovalCard
        approval={approval}
        folder="/work"
        waiting={0}
        allDecisions
        error={error}
        onDecide={onDecide}
      />,
    );
    return { onDecide, finish: () => finish() };
  }

  it('holds the allow buttons but keeps a denial one press away', async () => {
    const { onDecide, finish } = renderPending();

    fireEvent.click(screen.getByRole('button', { name: 'Allow once' }));

    expect(screen.getByRole('button', { name: 'Allow once' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Allow for this session' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Deny (Esc)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Deny and stop' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Deny and stop' }));
    expect(onDecide).toHaveBeenLastCalledWith(approval, 'deny_and_stop');

    await act(async () => finish());
    expect(screen.getByRole('button', { name: 'Allow once' })).toBeEnabled();
  });

  it('says where to answer once an allow has waited on the desktop dialog', async () => {
    vi.useFakeTimers();
    try {
      const { finish } = renderPending();
      fireEvent.click(screen.getByRole('button', { name: 'Allow once' }));
      expect(screen.queryByText(LOCAL_CODE_COPY.approvalConfirmHere)).toBeNull();

      act(() => vi.advanceTimersByTime(LOCAL_APPROVAL_CONFIRM_HINT_MS));
      expect(screen.getByRole('status')).toHaveTextContent(LOCAL_CODE_COPY.approvalConfirmHere);

      await act(async () => finish());
      expect(screen.queryByText(LOCAL_CODE_COPY.approvalConfirmHere)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows why its own last answer was not sent', () => {
    renderPending('You chose Cancel for this request at this computer.');
    expect(screen.getByRole('alert')).toHaveTextContent('You chose Cancel');
  });
});
