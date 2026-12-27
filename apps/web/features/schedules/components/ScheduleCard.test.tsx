import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SCHEDULE_APPROVAL_WITH_TRIGGERS_NOTE,
  SCHEDULE_PAUSED_CHAT_REMOVED_NOTICE,
  SCHEDULE_PAUSED_EVENT_APPROVAL_NOTICE,
} from '@agiworkforce/cloud-contracts';
import { ScheduleCard } from './ScheduleCard';
import type { ScheduleHistoryState } from './ScheduleRunHistory';
import type { ScheduleTask } from '../types';

const EMPTY_HISTORY: ScheduleHistoryState = {
  status: 'idle',
  runs: [],
  error: null,
  hasMore: false,
  nextOffset: 0,
  loadingMore: false,
};

const baseSchedule: ScheduleTask = {
  id: 'schedule-1',
  userId: 'user-1',
  name: 'Weekly digest',
  description: null,
  scheduleType: 'cron',
  cronExpression: '0 9 * * 1',
  executeAt: null,
  intervalMs: null,
  timezone: 'America/Chicago',
  isEnabled: true,
  expiresAt: null,
  maxExecutions: null,
  executionCount: 0,
  actionType: 'agent',
  actionConfig: null,
  prompt: 'Summarize the week.',
  model: 'auto-balanced',
  status: 'active',
  lastExecutedAt: null,
  nextExecutionAt: '2026-07-20T14:00:00.000Z',
  lastError: null,
  metadata: { productRecurrence: 'custom' },
  createdAt: '2026-07-01T00:00:00.000Z',
  updatedAt: '2026-07-01T00:00:00.000Z',
};

function renderCard(schedule: ScheduleTask) {
  render(
    <ScheduleCard
      schedule={schedule}
      readOnly={false}
      operation={null}
      error={null}
      isRunningNow={false}
      historyExpanded={false}
      history={EMPTY_HISTORY}
      onToggleEnabled={vi.fn()}
      onRunNow={vi.fn()}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      onToggleHistory={vi.fn()}
      onResolveApproval={vi.fn()}
      onRetryHistory={vi.fn()}
      onLoadMoreHistory={vi.fn()}
      onShare={vi.fn()}
      onOpenNotificationSettings={vi.fn()}
      onViewResult={vi.fn()}
    />,
  );
}

function runHistory(error: string): ScheduleHistoryState {
  return {
    ...EMPTY_HISTORY,
    status: 'success',
    runs: [
      {
        id: 'run-1',
        taskId: baseSchedule.id,
        status: 'failed',
        triggerSource: 'manual',
        scheduledFor: null,
        startedAt: '2026-07-01T00:00:00.000Z',
        completedAt: '2026-07-01T00:00:01.000Z',
        durationMs: 1000,
        result: null,
        error,
        idempotencyKey: 'manual:test-run',
        leaseExpiresAt: null,
        attemptCount: 1,
      },
    ],
  };
}

describe('ScheduleCard timing', () => {
  it('renders a common cron shape in words, with the raw cron in a tooltip', () => {
    renderCard(baseSchedule);

    const timing = screen.getByText('Weekly on Monday at 9:00 AM');
    expect(timing).toBeInTheDocument();
    expect(timing).toHaveAttribute('title', '0 9 * * 1');
  });

  it('falls back to the raw cron for an unusual expression, with no tooltip duplicate', () => {
    renderCard({ ...baseSchedule, cronExpression: '0 9,17 * * *' });

    const timing = screen.getByText('0 9,17 * * *');
    expect(timing).toBeInTheDocument();
  });

  it('does not attach a cron tooltip to non-cron recurrences', () => {
    renderCard({
      ...baseSchedule,
      scheduleType: 'interval',
      cronExpression: null,
      intervalMs: 60 * 60_000,
      metadata: { productRecurrence: 'interval' },
    });

    const timing = screen.getByText('Every 1 hour');
    expect(timing).not.toHaveAttribute('title');
  });
});

describe('ScheduleCard once a one-time run has finished', () => {
  it('does not call the finished schedule paused', () => {
    renderCard({ ...baseSchedule, status: 'completed', isEnabled: false });

    expect(screen.queryByText('Paused')).not.toBeInTheDocument();
    expect(screen.getByText('Next run').nextElementSibling).toHaveTextContent('None');
  });
});

describe('ScheduleCard paused because its chat was removed', () => {
  it('says so in one line, and only for that reason', () => {
    renderCard({
      ...baseSchedule,
      status: 'paused',
      isEnabled: false,
      nextExecutionAt: null,
      pausedReason: 'chat_removed',
    });

    expect(screen.getByRole('status')).toHaveTextContent(SCHEDULE_PAUSED_CHAT_REMOVED_NOTICE);
  });
});

describe('ScheduleCard paused because a run waits for approval', () => {
  it('says what happens to new events, on an event schedule and on a timed one', () => {
    const paused: ScheduleTask = {
      ...baseSchedule,
      isEnabled: false,
      status: 'paused',
      pausedReason: 'approval_required',
    };
    renderCard({
      ...paused,
      scheduleType: 'event',
      cronExpression: null,
      metadata: { productRecurrence: 'event' },
    });
    expect(screen.getByText(SCHEDULE_PAUSED_EVENT_APPROVAL_NOTICE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
    cleanup();

    renderCard(paused);
    const note = screen.getByText(/resume the schedule to run it again/);
    expect(note).toHaveTextContent(SCHEDULE_APPROVAL_WITH_TRIGGERS_NOTE);
  });
});

describe('ScheduleCard next-run chips', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-19T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows one chip for a weekly schedule inside the lookahead, labelled Next', () => {
    renderCard(baseSchedule);

    expect(screen.getByText('Next:')).toBeInTheDocument();
    expect(screen.getByText('Times are shown in America/Chicago')).toBeInTheDocument();
    const chips = within(screen.getByRole('list', { name: 'Next runs for Weekly digest' }));
    expect(chips.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Next run').nextElementSibling).toHaveTextContent(/2026/);
  });

  it('computes upcoming runs from the cron and shows overflow as +N', () => {
    renderCard({ ...baseSchedule, cronExpression: '0 9 * * *' });

    const chips = within(screen.getByRole('list', { name: 'Next runs for Weekly digest' }));
    expect(chips.getAllByRole('listitem')).toHaveLength(5);
    expect(chips.getByText('+2')).toHaveAccessibleName('2 more upcoming runs');
  });

  it('says Paused once in the header of a paused schedule', () => {
    renderCard({ ...baseSchedule, isEnabled: false, status: 'paused' });

    // The status badge and Next run; no third line under the header.
    expect(screen.getAllByText(/^paused$/i)).toHaveLength(2);
    expect(screen.queryByText('Next:')).toBeNull();
  });

  it('shows Paused instead of chips when disabled', () => {
    renderCard({ ...baseSchedule, isEnabled: false });

    expect(screen.getAllByText('Paused')).toHaveLength(2);
    expect(screen.queryByText('Next:')).toBeNull();
  });

  it('renders no chips when enabled with no next run scheduled', () => {
    renderCard({ ...baseSchedule, nextExecutionAt: null });

    expect(screen.queryByText('Next:')).toBeNull();
    expect(screen.queryByText('Paused')).toBeNull();
  });
});

describe('ScheduleCard failure presentation', () => {
  const hostile = 'HTTP 500: upstream exploded: trace 0xdeadbeef';

  it('does not render stored operator diagnostics in the card', () => {
    renderCard({ ...baseSchedule, lastError: hostile });

    expect(screen.getByText(/something went wrong on our side/i)).toBeInTheDocument();
    expect(screen.queryByText(/deadbeef|upstream exploded/i)).toBeNull();
  });

  it('does not render stored operator diagnostics in run history', () => {
    render(
      <ScheduleCard
        schedule={baseSchedule}
        readOnly={false}
        operation={null}
        error={null}
        isRunningNow={false}
        historyExpanded
        history={runHistory(hostile)}
        onToggleEnabled={vi.fn()}
        onRunNow={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onToggleHistory={vi.fn()}
        onResolveApproval={vi.fn()}
        onRetryHistory={vi.fn()}
        onLoadMoreHistory={vi.fn()}
        onShare={vi.fn()}
        onOpenNotificationSettings={vi.fn()}
        onViewResult={vi.fn()}
      />,
    );

    expect(screen.getByText(/something went wrong on our side/i)).toBeInTheDocument();
    expect(screen.queryByText(/deadbeef|upstream exploded/i)).toBeNull();
  });
});

describe('ScheduleCard actions menu', () => {
  const CLIPPING_OVERFLOW = /^overflow-(?:[xy]-)?(?:hidden|clip|auto|scroll)$/;

  it('opens its menu inside no box that clips it, so a phone shows every action', () => {
    renderCard(baseSchedule);

    fireEvent.click(screen.getByRole('button', { name: 'More actions for Weekly digest' }));
    const menu = screen.getByRole('menu', { name: 'Actions for Weekly digest' });
    const clipping: string[] = [];
    for (let node = menu.parentElement; node; node = node.parentElement) {
      const classes = [...node.classList].filter((name) => CLIPPING_OVERFLOW.test(name));
      if (classes.length > 0) clipping.push(`${node.tagName.toLowerCase()} ${classes.join(' ')}`);
    }

    expect(clipping).toEqual([]);
  });
});
