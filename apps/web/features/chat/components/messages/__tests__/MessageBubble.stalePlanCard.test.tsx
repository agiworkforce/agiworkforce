import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
type ScanModule0 = typeof import('@agiworkforce/unified-chat');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
  };
});

import { MessageBubble } from '../MessageBubble';

type PlanStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'cancelled';

function planTurn(options: { awaitingApproval: boolean; statuses: PlanStatus[] }) {
  return {
    id: 'plan-msg',
    role: 'assistant' as const,
    content: "Here's the plan. Edit any step, then start or cancel it.",
    timestamp: new Date('2026-11-26T10:00:00.000Z'),
    sessionId: 'conv-1',
    metadata: {
      agiWorkPlan: options.statuses.map((status, index) => ({
        id: `step-${index + 1}`,
        description: `Step number ${index + 1}`,
        status,
      })),
      agiWorkPlanReview: {
        goal: { goal: 'Prepare the dispatch brief' },
        awaitingApproval: options.awaitingApproval,
      },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

describe('a plan that is waiting for approval', () => {
  const waiting = () => planTurn({ awaitingApproval: true, statuses: ['pending', 'pending'] });

  it('offers Start task, Add a step and Cancel on the latest turn', () => {
    const onDecision = vi.fn();
    render(<MessageBubble message={waiting()} isLatestTurn onAgiWorkPlanDecision={onDecision} />);

    expect(screen.getByTestId('agiwork-plan-review')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start task' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Add a step' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Start task' }));
    expect(onDecision).toHaveBeenCalledWith('plan-msg', {
      kind: 'start',
      steps: ['Step number 1', 'Step number 2'],
    });
  });

  it('is history with no live buttons when the same message is an older turn', () => {
    const onDecision = vi.fn();
    render(
      <MessageBubble message={waiting()} isLatestTurn={false} onAgiWorkPlanDecision={onDecision} />,
    );

    expect(screen.queryByTestId('agiwork-plan-review')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start task' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a step' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Step 1' })).toBeNull();
    expect(onDecision).not.toHaveBeenCalled();
  });

  it('is history when no turn is marked latest at all', () => {
    render(<MessageBubble message={waiting()} onAgiWorkPlanDecision={vi.fn()} />);

    expect(screen.queryByRole('button', { name: 'Start task' })).toBeNull();
  });

  it('loses its buttons when a newer turn arrives and the same bubble re-renders', () => {
    const onDecision = vi.fn();
    const message = waiting();
    const { rerender } = render(
      <MessageBubble message={message} isLatestTurn onAgiWorkPlanDecision={onDecision} />,
    );
    expect(screen.getByRole('button', { name: 'Start task' })).toBeInTheDocument();

    rerender(
      <MessageBubble message={message} isLatestTurn={false} onAgiWorkPlanDecision={onDecision} />,
    );

    expect(screen.queryByRole('button', { name: 'Start task' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});

describe('a plan that already ran', () => {
  const failedRun = () =>
    planTurn({ awaitingApproval: false, statuses: ['completed', 'failed', 'pending'] });

  it.each([true, false])(
    'keeps Retry from this step on the failed step (latest turn: %s)',
    (isLatestTurn) => {
      const onDecision = vi.fn();
      render(
        <MessageBubble
          message={failedRun()}
          isLatestTurn={isLatestTurn}
          onAgiWorkPlanDecision={onDecision}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Start task' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Retry from this step' }));
      expect(onDecision).toHaveBeenCalledWith('plan-msg', { kind: 'retry', fromIndex: 1 });
    },
  );

  it('shows nothing live for a finished plan on an older turn', () => {
    render(
      <MessageBubble
        message={planTurn({ awaitingApproval: false, statuses: ['completed', 'completed'] })}
        isLatestTurn={false}
        onAgiWorkPlanDecision={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('agiwork-plan-review')).toBeNull();
    expect(screen.queryByTestId('agiwork-plan-retry')).toBeNull();
  });
});
