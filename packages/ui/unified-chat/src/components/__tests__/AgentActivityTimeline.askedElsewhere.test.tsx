import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentActivityState } from '@agiworkforce/client-runtime';

import { AgentActivityTimeline } from '../AgentActivityTimeline';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const WHY = 'I would like to tell Lena before I change them.';

const waiting: AgentActivityState = {
  schemaVersion: 1,
  sessionId: 'session-1',
  turnId: 'turn-1',
  lastSequence: 4,
  status: 'awaiting-approval',
  startedAtMs: 1_000,
  updatedAtMs: 2_000,
  entries: [
    {
      kind: 'tool',
      id: 'tool:mail',
      toolCallId: 'mail',
      name: 'mcp__gmail__send_email',
      category: 'connector',
      summary: 'Send email in Gmail',
      status: 'awaiting-approval',
      input: { to: 'lena@example.com' },
      startedAtMs: 1_100,
      approval: { id: 'approval-1', riskLevel: 'low' },
    },
  ],
};

const timeline = (askedElsewhere: boolean) => (
  <AgentActivityTimeline
    activity={waiting}
    notes={[WHY]}
    approvalAskedElsewhere={askedElsewhere}
    approvalAction={<button type="button">Answer</button>}
    renderApprovalRequest={() => <p>the request</p>}
  />
);

describe('a request that is asked outside the timeline', () => {
  it('keeps one line, the words that say why, and what the surface puts beside it', () => {
    render(timeline(true));
    const line = screen.getByRole('button', { name: /Waiting for your answer/ });
    expect(line.textContent).not.toMatch(/Gmail/);
    expect(line.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('the request')).toBeNull();
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Answer' })).toBeTruthy();

    fireEvent.click(line);
    expect(screen.getByText('the request')).toBeTruthy();
    expect(screen.getAllByText(WHY)).toHaveLength(1);
  });

  it('says that the step did not run once the request can no longer be answered', () => {
    render(<AgentActivityTimeline activity={waiting} isApprovalExpired={() => true} />);
    expect(screen.getByRole('button', { name: /Did not run: Send email in Gmail/ })).toBeTruthy();
    expect(screen.queryByText(/Waiting for your answer/)).toBeNull();
  });

  it('opens by itself where the request is asked in place', () => {
    render(timeline(false));
    expect(screen.getByText('the request')).toBeTruthy();
  });
});

describe('a request that can no longer be answered', () => {
  const lapsed = (props: Partial<Parameters<typeof AgentActivityTimeline>[0]> = {}) =>
    render(<AgentActivityTimeline activity={waiting} isApprovalExpired={() => true} {...props} />);

  it('says of its step that it did not run, not that a part of it did', () => {
    lapsed();
    expect(screen.getByRole('button', { name: 'Send email in Gmail, Did not run' })).toBeTruthy();
    expect(screen.queryByText(/Partial/)).toBeNull();
    expect(screen.getByText(/This approval request expired/)).toBeTruthy();
  });

  it('leaves the reason to a surface that gives it, and still offers Resend', () => {
    const onResend = vi.fn();
    lapsed({ renderApprovalRequest: () => null, onResend });
    expect(screen.getByRole('button', { name: 'Send email in Gmail, Did not run' })).toBeTruthy();
    expect(screen.queryByText(/This approval request expired/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resend' }));
    expect(onResend).toHaveBeenCalledWith('mail');
  });

  it('holds no height, so a folded step leaves no hole', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(240);
    const { rerender } = render(<AgentActivityTimeline activity={waiting} />);
    expect(screen.getByTestId('agent-activity-rows').style.minHeight).toBe('240px');

    rerender(<AgentActivityTimeline activity={waiting} isApprovalExpired={() => true} />);
    expect(screen.getByTestId('agent-activity-rows').style.minHeight).toBe('');
  });

  it('still folds as a whole', () => {
    lapsed();
    fireEvent.click(screen.getByRole('button', { name: /Did not run: Send email in Gmail/ }));
    expect(screen.queryByTestId('agent-activity-rows')).toBeNull();
  });
});
