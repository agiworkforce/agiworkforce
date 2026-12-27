import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentActivityTimeline } from '../AgentActivityTimeline';
import { REASONING_PROGRESS_SUMMARY, type AgentActivityState } from '@agiworkforce/client-runtime';

afterEach(cleanup);

function runningRun(overrides: Partial<AgentActivityState> = {}): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 4,
    status: 'running',
    startedAtMs: 1_000,
    updatedAtMs: 1_900,
    entries: [
      {
        kind: 'progress',
        id: 'progress:agiwork:plan:agiwork-plan-1',
        progressId: 'agiwork:plan:agiwork-plan-1',
        summary: '1. I will check each vendor pricing page and summarise the tiers.',
        status: 'completed',
        startedAtMs: 1_050,
      },
      {
        kind: 'progress',
        id: 'progress:agiwork:plan:agiwork-plan-2',
        progressId: 'agiwork:plan:agiwork-plan-2',
        summary: '2. Draft the comparison table.',
        status: 'completed',
        startedAtMs: 1_060,
      },
      {
        kind: 'tool',
        id: 'tool:search-1',
        toolCallId: 'search-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Searching official sources',
        status: 'running',
        startedAtMs: 1_100,
      },
    ],
    ...overrides,
  };
}

function triggerText(): string {
  return screen.getByRole('button', { name: /agent activity/i }).textContent ?? '';
}

describe('AgentActivityTimeline in AGI Work', () => {
  it('counts the run up live in a sweeping label beside a ring', () => {
    vi.useFakeTimers();
    vi.setSystemTime(4_000);
    try {
      render(<AgentActivityTimeline activity={runningRun()} workMode="agiwork" />);

      expect(triggerText()).toContain('Searching official sources, 3s');
      const trigger = screen.getByRole('button', { name: /agent activity/i });
      expect(trigger.querySelector('.agi-mark-spin')).toBeNull();
      const [ring, label] = trigger.children;
      expect(ring?.hasAttribute('data-running-ring')).toBe(true);
      expect(label?.classList.contains('chat-activity-shimmer')).toBe(true);

      act(() => {
        vi.advanceTimersByTime(2_000);
      });
      expect(triggerText()).toContain('Searching official sources, 5s');
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to the elapsed counter alone while no step is running', () => {
    vi.useFakeTimers();
    vi.setSystemTime(4_000);
    try {
      const between = runningRun();
      between.entries = between.entries.slice(0, 2);
      render(<AgentActivityTimeline activity={between} workMode="agiwork" />);

      expect(triggerText()).toContain('Working for 3s');
      expect(triggerText()).not.toContain(', ');
    } finally {
      vi.useRealTimers();
    }
  });

  it('names a reasoning step without a second elapsed counter', () => {
    vi.useFakeTimers();
    vi.setSystemTime(64_000);
    try {
      render(
        <AgentActivityTimeline
          activity={runningRun({
            entries: [
              {
                kind: 'progress',
                id: 'progress:generation',
                progressId: 'generation',
                summary: REASONING_PROGRESS_SUMMARY,
                status: 'running',
                startedAtMs: 4_000,
              },
            ],
          })}
          workMode="agiwork"
        />,
      );

      expect(triggerText()).toContain('Thinking, 1m 3s');
      expect(triggerText()).not.toMatch(/Thinking, \d+s/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the latest step label, sweeping, for an ordinary chat turn', () => {
    vi.useFakeTimers();
    vi.setSystemTime(4_000);
    try {
      render(<AgentActivityTimeline activity={runningRun()} />);

      expect(triggerText()).not.toContain('Working for');
      expect(triggerText()).toContain('Searching official sources');
      const trigger = screen.getByRole('button', { name: /agent activity/i });
      expect(trigger.querySelector('.agi-mark-spin')).toBeNull();
      expect(trigger.querySelector('.chat-activity-shimmer')?.textContent).toMatch(
        /^Searching official sources( \d+s)?$/,
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the model's plan sentence under the counter, without its ordinal", () => {
    render(<AgentActivityTimeline activity={runningRun()} workMode="agiwork" />);

    const plan = screen.getByTestId('agi-work-plan-sentence');
    expect(plan.textContent).toBe('I will check each vendor pricing page and summarise the tiers.');
  });

  it('prints the plan sentence once, not again as an activity row', () => {
    render(<AgentActivityTimeline activity={runningRun()} workMode="agiwork" />);
    fireEvent.click(screen.getByRole('button', { name: /show agent activity/i }));

    expect(
      screen.getAllByText(/I will check each vendor pricing page and summarise the tiers\./),
    ).toHaveLength(1);
    expect(screen.getByText('2. Draft the comparison table.')).not.toBeNull();
  });

  it('drops the goal entry from the rows instead of echoing the prompt back', () => {
    const withGoal = runningRun();
    withGoal.entries = [
      {
        kind: 'progress',
        id: 'progress:agiwork:goal',
        progressId: 'agiwork:goal',
        summary: 'Compare vendor pricing tiers and produce a table.',
        status: 'completed',
        startedAtMs: 1_010,
      },
      ...withGoal.entries,
    ];

    render(<AgentActivityTimeline activity={withGoal} workMode="agiwork" />);
    fireEvent.click(screen.getByRole('button', { name: /show agent activity/i }));

    expect(screen.queryByText('Compare vendor pricing tiers and produce a table.')).toBeNull();
    expect(screen.getByText('2. Draft the comparison table.')).not.toBeNull();
  });

  it('shows no plan line when the run streamed no plan', () => {
    render(
      <AgentActivityTimeline
        activity={runningRun({ entries: [runningRun().entries[2]!] })}
        workMode="agiwork"
      />,
    );

    expect(screen.queryByTestId('agi-work-plan-sentence')).toBeNull();
  });

  it('settles on the elapsed total when the run completes, even for a search-only run', () => {
    render(
      <AgentActivityTimeline
        activity={runningRun({
          status: 'completed',
          completedAtMs: 76_000,
          entries: [
            {
              kind: 'tool',
              id: 'tool:search-1',
              toolCallId: 'search-1',
              name: 'web_search',
              category: 'web-search',
              summary: 'Searched the web',
              status: 'completed',
              startedAtMs: 1_100,
            },
          ],
        })}
        workMode="agiwork"
      />,
    );

    expect(triggerText()).toContain('Worked for 1m 15s');
  });
});
