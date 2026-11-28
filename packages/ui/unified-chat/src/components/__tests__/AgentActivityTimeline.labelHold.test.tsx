import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentActivityEntry, AgentActivityState } from '@agiworkforce/client-runtime';
import { AgentActivityTimeline } from '../AgentActivityTimeline';

const START = 1_000_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START + 120_000);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function skill(status: 'running' | 'completed'): AgentActivityEntry {
  return {
    kind: 'tool',
    id: 'tool:skill-1',
    toolCallId: 'skill-1',
    name: 'skill',
    category: 'skill',
    summary: 'Reading skill',
    status,
    startedAtMs: START + 100_000,
    ...(status === 'completed' ? { completedAtMs: START + 100_100 } : {}),
  };
}

function run(entries: AgentActivityEntry[]): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 3,
    status: 'running',
    startedAtMs: START,
    updatedAtMs: START + 100_000,
    entries,
  };
}

function header(): string {
  return screen.getByRole('button', { name: /agent activity/i }).textContent ?? '';
}

describe('AgentActivityTimeline label hold', () => {
  it('does not drop to Thinking for a brief gap between steps, then does once it lasts', () => {
    const { rerender } = render(<AgentActivityTimeline activity={run([skill('running')])} />);
    expect(header()).toContain('Reading skill');

    act(() => {
      vi.advanceTimersByTime(1_100);
    });
    rerender(<AgentActivityTimeline activity={run([skill('completed')])} />);
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(header()).toContain('Reading skill');

    rerender(<AgentActivityTimeline activity={run([skill('running')])} />);
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(header()).toContain('Reading skill');

    rerender(<AgentActivityTimeline activity={run([skill('completed')])} />);
    act(() => {
      vi.advanceTimersByTime(1_600);
    });
    expect(header()).toContain('Thinking');
  });
});
