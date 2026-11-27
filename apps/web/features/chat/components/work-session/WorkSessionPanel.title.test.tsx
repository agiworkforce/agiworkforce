import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { WorkSessionPanel } from './WorkSessionPanel';
import { buildTaskDockSummary } from './taskDockSummary';
import {
  AGI_WORK_LABEL,
  CHAT_DOCK_FALLBACK_TITLE,
  TASK_DOCK_CONTEXT_LABEL,
  TASK_DOCK_FALLBACK_TITLE,
  TASK_DOCK_OUTPUTS_LABEL,
  TASK_DOCK_PROGRESS_LABEL,
  TASK_DOCK_SOURCES_LABEL,
} from '../../lib/agi-work';

vi.mock('../../utils/downloadArtifacts', () => ({
  downloadAllArtifacts: vi.fn().mockResolvedValue(undefined),
  downloadGeneratedFile: vi.fn().mockResolvedValue(undefined),
  downloadArtifactFile: vi.fn().mockResolvedValue(undefined),
}));

afterEach(() => {
  useChatStore.setState({ conversations: [], activeConversationId: null });
});

const GOAL = 'Draft the Q3 investor update';

function messages(withGoal: boolean): Message[] {
  return [
    {
      id: 'assistant-1',
      role: 'assistant',
      content: 'Working.',
      createdAt: '2026-07-30T12:00:01.000Z',
      metadata: {
        agentActivity: {
          schemaVersion: 1,
          sessionId: 'conv-1',
          turnId: 'assistant-1',
          lastSequence: 2,
          status: 'running',
          startedAtMs: 1,
          updatedAtMs: 2,
          entries: [
            ...(withGoal
              ? [
                  {
                    kind: 'progress' as const,
                    id: 'goal',
                    sequence: 1,
                    progressId: 'agiwork:goal',
                    summary: GOAL,
                    status: 'running' as const,
                  },
                ]
              : []),
            {
              kind: 'progress' as const,
              id: 'step-1',
              sequence: 2,
              progressId: 'step-1',
              summary: 'Collecting numbers',
              status: 'running' as const,
            },
          ],
        },
      },
    } as unknown as Message,
  ];
}

describe('WorkSessionPanel header (agentic-modes-gap-04)', () => {
  it('titles the session with the run own goal instead of a constant', () => {
    expect(buildTaskDockSummary({ messages: messages(true), artifacts: [] }).title).toBe(GOAL);

    render(<WorkSessionPanel messages={messages(true)} open onClose={vi.fn()} agiWork />);

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(GOAL);
    expect(screen.queryByText(TASK_DOCK_FALLBACK_TITLE)).toBeNull();
  });

  it('falls back to the generic label only when the run declared no goal', () => {
    expect(buildTaskDockSummary({ messages: messages(false), artifacts: [] }).title).toBeNull();

    render(<WorkSessionPanel messages={messages(false)} open onClose={vi.fn()} agiWork />);

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(TASK_DOCK_FALLBACK_TITLE);
  });

  it('shows no Work caption, keeps Progress and Used in this session, and hides empty Outputs and Sources', () => {
    render(<WorkSessionPanel messages={messages(true)} open onClose={vi.fn()} agiWork />);

    expect(screen.queryByText(AGI_WORK_LABEL)).toBeNull();
    expect(screen.getByText(TASK_DOCK_PROGRESS_LABEL)).toBeTruthy();
    expect(screen.queryByText(TASK_DOCK_SOURCES_LABEL)).toBeNull();
    expect(screen.queryByText(TASK_DOCK_OUTPUTS_LABEL)).toBeNull();
    expect(screen.getByText(TASK_DOCK_CONTEXT_LABEL)).toBeTruthy();
  });
});

describe('WorkSessionPanel header title in Work mode', () => {
  const LONG_GOAL =
    'Make a CSV file listing three fruits with their prices: apple 1.20, banana 0.90, cherry 2.10.';

  function longGoalMessages(): Message[] {
    const [message] = messages(true);
    if (!message) throw new Error('fixture has no message');
    const activity = (message.metadata as { agentActivity: { entries: { summary: string }[] } })
      .agentActivity;
    const [firstEntry] = activity.entries;
    if (!firstEntry) throw new Error('fixture has no activity entry');
    firstEntry.summary = LONG_GOAL;
    return [message];
  }

  function seedConversation(title: string) {
    useChatStore.setState({
      conversations: [
        {
          id: 'conv-1',
          title,
          createdAt: '2026-07-30T12:00:00.000Z',
          updatedAt: '2026-07-30T12:00:00.000Z',
        },
      ],
      activeConversationId: 'conv-1',
    });
  }

  it('uses the conversation title the sidebar shows instead of the full prompt', () => {
    seedConversation('CSV file of fruit prices');
    render(<WorkSessionPanel messages={longGoalMessages()} open onClose={vi.fn()} agiWork />);

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('CSV file of fruit prices');
  });

  it('replaces the first line with the title the moment it lands in the store', () => {
    seedConversation('New Chat');
    render(<WorkSessionPanel messages={longGoalMessages()} open onClose={vi.fn()} agiWork />);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('Make a CSV file');

    act(() => {
      useChatStore.getState().updateConversation('conv-1', { title: 'CSV file of fruit prices' });
    });

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('CSV file of fruit prices');
  });

  it('shows a truncated first line of the goal until the chat has a title', () => {
    seedConversation('New Chat');
    render(<WorkSessionPanel messages={longGoalMessages()} open onClose={vi.fn()} agiWork />);

    const heading = screen.getByRole('heading', { level: 2 }).textContent ?? '';
    expect(heading.length).toBeLessThanOrEqual(60);
    expect(heading.endsWith('…')).toBe(true);
    expect(LONG_GOAL.startsWith(heading.slice(0, -1))).toBe(true);
  });
});

describe('WorkSessionPanel header in a plain chat', () => {
  it('never claims to be a work session, and holds no empty sections', () => {
    render(<WorkSessionPanel messages={messages(true)} open onClose={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(CHAT_DOCK_FALLBACK_TITLE);
    expect(screen.queryByText(TASK_DOCK_FALLBACK_TITLE)).toBeNull();
    expect(screen.queryByText(AGI_WORK_LABEL)).toBeNull();
    expect(screen.getByText(TASK_DOCK_PROGRESS_LABEL)).toBeTruthy();
    expect(screen.queryByText(TASK_DOCK_SOURCES_LABEL)).toBeNull();
    expect(screen.queryByText(TASK_DOCK_OUTPUTS_LABEL)).toBeNull();
    expect(screen.queryByText(TASK_DOCK_CONTEXT_LABEL)).toBeNull();
  });

  it('titles the dock with the active conversation', () => {
    useChatStore.setState({
      conversations: [
        {
          id: 'conv-1',
          title: 'Population of the five largest cities',
          createdAt: '2026-07-30T12:00:00.000Z',
          updatedAt: '2026-07-30T12:00:00.000Z',
        },
      ],
      activeConversationId: 'conv-1',
    });

    render(<WorkSessionPanel messages={messages(true)} open onClose={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
      'Population of the five largest cities',
    );
  });
});
