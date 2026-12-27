import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { WorkSessionPanel } from './WorkSessionPanel';
import { TASK_LABEL } from '../../lib/agi-work';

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

function titleOfOwnWindow(list: Message[], agiWork: boolean): string {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const own = frame.contentDocument!;
  render(
    createPortal(
      <WorkSessionPanel
        messages={list}
        agiWork={agiWork}
        windowControls={{ detached: true, onToggle: vi.fn() }}
      />,
      own.body,
    ),
  );
  const { title } = own;
  frame.remove();
  return title;
}

function nameChat(title: string) {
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

describe('the overview in a window of its own', () => {
  it('carries the name the list shows', () => {
    nameChat('Population of the five largest cities');
    expect(titleOfOwnWindow(messages(true), false)).toBe('Population of the five largest cities');
    expect(titleOfOwnWindow(messages(true), true)).toBe('Population of the five largest cities');
  });

  it('carries the goal of a task until its chat has a name', () => {
    nameChat('New Chat');
    expect(titleOfOwnWindow(messages(true), true)).toBe(GOAL);
    expect(titleOfOwnWindow(messages(false), true)).toBe('This task');
  });
});

describe('the overview of a plain chat', () => {
  it('never calls it a task', () => {
    render(<WorkSessionPanel messages={messages(false)} />);
    expect(screen.queryByText(TASK_LABEL)).toBeNull();
  });
});
