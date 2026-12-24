import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
type UnifiedChatModule = typeof import('@agiworkforce/unified-chat');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<UnifiedChatModule>();
  return {
    ...actual,
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
  };
});

import { MessageBubble } from '../MessageBubble';
import { singleAnswerPlanNotice } from '@agiworkforce/types';
import { agiWorkLowestPlan, agiWorkUpgradeReason } from '@features/chat/lib/agiwork-access';
import { onAppCommand } from '@shared/lib/app-commands';

function answer(overrides: { isStreaming?: boolean; workWithheld?: string } = {}) {
  return {
    id: 'answer-1',
    role: 'assistant' as const,
    content: 'Here is a chat answer.',
    timestamp: new Date('2026-11-26T10:00:00.000Z'),
    sessionId: 'conv-1',
    ...(overrides.isStreaming ? { isStreaming: true } : {}),
    metadata: overrides.workWithheld ? { workWithheld: overrides.workWithheld } : {},
  };
}

let stopListening: (() => void) | null = null;

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

afterEach(() => {
  stopListening?.();
  stopListening = null;
  vi.unstubAllGlobals();
});

describe('an answer the server would have run as a task on a plan with tasks', () => {
  it('says what the plan left out and opens the upgrade dialog on the lowest plan with tasks', () => {
    const opened = vi.fn();
    stopListening = onAppCommand('open-upgrade', opened);

    render(<MessageBubble message={answer({ workWithheld: 'plan_required' })} isLatestTurn />);

    const notice = screen.getByTestId('work-withheld-notice');
    expect(notice).toHaveTextContent(singleAnswerPlanNotice());
    expect(notice).not.toHaveTextContent(/ran as chat|AGI Work/i);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));

    expect(opened).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledWith({
      reason: agiWorkUpgradeReason(),
      targetTier: agiWorkLowestPlan(),
    });
  });

  it('waits for the answer to finish before showing the notice', () => {
    render(
      <MessageBubble
        message={answer({ isStreaming: true, workWithheld: 'plan_required' })}
        isLatestTurn
      />,
    );

    expect(screen.queryByTestId('work-withheld-notice')).not.toBeInTheDocument();
  });

  it('shows nothing on an ordinary chat answer', () => {
    render(<MessageBubble message={answer()} isLatestTurn />);

    expect(screen.queryByTestId('work-withheld-notice')).not.toBeInTheDocument();
  });
});
