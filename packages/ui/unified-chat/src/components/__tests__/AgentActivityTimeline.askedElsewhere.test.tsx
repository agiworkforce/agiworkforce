import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { AgentActivityState } from '@agiworkforce/client-runtime';

import { AgentActivityTimeline } from '../AgentActivityTimeline';

afterEach(cleanup);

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
