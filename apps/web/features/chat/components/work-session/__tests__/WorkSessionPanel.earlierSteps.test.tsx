import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Message } from '@shared/stores/web-chat-store';
import { useSidePanelStore } from '../../side-panel/side-panel-store';
import { WorkSessionPanel } from '../WorkSessionPanel';

vi.mock('../../../utils/downloadArtifacts', () => ({
  downloadAllArtifacts: vi.fn().mockResolvedValue(undefined),
  downloadGeneratedFile: vi.fn().mockResolvedValue(undefined),
  downloadArtifactFile: vi.fn().mockResolvedValue(undefined),
}));

const NOW = 1_700_000_000_000;

function run(entries: unknown[]): Message[] {
  return [
    {
      id: 'assistant-1',
      role: 'assistant',
      content: '',
      createdAt: '2026-09-13T12:00:00.000Z',
      metadata: {
        agentActivity: {
          schemaVersion: 1,
          sessionId: 'conv-earlier',
          turnId: 'assistant-1',
          lastSequence: entries.length,
          status: 'running',
          startedAtMs: NOW - 20_000,
          updatedAtMs: NOW,
          entries,
        },
      },
    },
  ] as unknown as Message[];
}

const planStep = (index: number, status: string) => ({
  kind: 'progress',
  id: `progress-${index}`,
  progressId: `agiwork:plan:${index}`,
  summary: `Step ${index}`,
  status,
  startedAtMs: NOW - 10_000,
  ...(status === 'completed' ? { completedAtMs: NOW - 5_000 } : {}),
});

beforeEach(() => useSidePanelStore.setState({ overviewFolded: [] }));

describe('WorkSessionPanel progress folds earlier steps', () => {
  it('keeps the two latest finished steps and the current one, and reveals the rest on request', () => {
    const steps = [1, 2, 3, 4, 5, 6].map((i) => planStep(i, 'completed'));
    render(
      <WorkSessionPanel
        messages={run([...steps, planStep(7, 'running'), planStep(8, 'pending')])}
        agiWork
      />,
    );

    const list = () => within(screen.getByRole('list', { name: 'session steps' }));
    const toggle = screen.getByTestId('task-dock-earlier-steps');
    expect(toggle.textContent).toBe('4 earlier steps');
    expect(list().queryByText('Step 1')).toBeNull();
    expect(list().queryByText('Step 4')).toBeNull();
    for (const visible of ['Step 5', 'Step 6', 'Step 7', 'Step 8']) {
      expect(list().getByText(visible)).toBeTruthy();
    }

    fireEvent.click(toggle);
    expect(screen.queryByTestId('task-dock-earlier-steps')).toBeNull();
    expect(list().getByText('Step 1')).toBeTruthy();
  });

  it('does not fold a short run', () => {
    render(
      <WorkSessionPanel
        messages={run([planStep(1, 'completed'), planStep(2, 'completed'), planStep(3, 'running')])}
        agiWork
      />,
    );
    expect(screen.queryByTestId('task-dock-earlier-steps')).toBeNull();
    const list = within(screen.getByRole('list', { name: 'session steps' }));
    expect(list.getByText('Step 1')).toBeTruthy();
  });
});
