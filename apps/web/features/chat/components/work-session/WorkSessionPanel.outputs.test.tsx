import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Message } from '@shared/stores/web-chat-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { useSidePanelStore } from '../side-panel/side-panel-store';
import { WorkSessionPanel } from './WorkSessionPanel';

vi.mock('../../utils/downloadArtifacts', () => ({
  downloadAllArtifacts: vi.fn().mockResolvedValue(undefined),
  downloadGeneratedFile: vi.fn().mockResolvedValue(undefined),
  downloadArtifactFile: vi.fn().mockResolvedValue(undefined),
}));

const NOW = 1_700_000_000_000;

function run(
  status: 'running' | 'completed',
  entries: unknown[],
  generatedFiles: unknown[] = [],
): Message[] {
  return [
    {
      id: 'assistant-1',
      role: 'assistant',
      content: '',
      createdAt: '2026-09-13T12:00:00.000Z',
      metadata: {
        ...(generatedFiles.length > 0 ? { generatedFiles } : {}),
        agentActivity: {
          schemaVersion: 1,
          sessionId: 'conv-outputs',
          turnId: 'assistant-1',
          lastSequence: entries.length,
          status,
          startedAtMs: NOW - 20_000,
          updatedAtMs: NOW,
          ...(status === 'completed' ? { completedAtMs: NOW } : {}),
          entries,
        },
      },
    },
  ] as unknown as Message[];
}

const planStep = (id: string, summary: string, status: string) => ({
  kind: 'progress',
  id,
  progressId: id,
  summary,
  status,
  startedAtMs: NOW - 10_000,
  ...(status === 'completed' ? { completedAtMs: NOW - 5_000 } : {}),
});

describe('WorkSessionPanel outputs rail', () => {
  beforeEach(() => {
    useArtifactsStore.getState().clearArtifacts();
    useChatStore.getState().setActiveConversation('conv-outputs');
    useSidePanelStore.setState({ overviewFolded: [] });
    vi.setSystemTime(NOW);
  });

  it('counts the finished steps while the run is still working', () => {
    render(
      <WorkSessionPanel
        messages={run('running', [
          planStep('plan-1', 'Read the brief', 'completed'),
          planStep('plan-2', 'Draft the summary', 'running'),
        ])}
        agiWork
      />,
    );

    expect(screen.getByText('Read the brief')).toBeVisible();
    expect(screen.getByText('Draft the summary')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Progress' }));
    expect(screen.getByRole('button', { name: /^Progress/ })).toHaveTextContent('1 of 2 steps');
  });

  it('lists each finished deliverable with its kind, its size and a download control', () => {
    render(
      <WorkSessionPanel
        messages={run(
          'completed',
          [planStep('plan-1', 'Write the brief', 'completed')],
          [
            {
              id: 'file-brief',
              fileName: 'brief.md',
              mimeType: 'text/markdown',
              uri: '/api/files/file-brief',
              byteCount: 2048,
              kind: 'markdown',
            },
          ],
        )}
        agiWork
      />,
    );

    expect(screen.getByText('brief.md')).toBeVisible();
    expect(screen.getByText('Document')).toBeVisible();
    expect(screen.getByTitle('brief.md, 2.0 KB')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Download brief.md' })).toBeVisible();
  });

  it('names the kind of a page AGI wrote and opens it', () => {
    useArtifactsStore.getState().upsertArtifact({
      id: 'artifact-calculator',
      type: 'html',
      title: 'Desk Calculator',
      language: 'html',
      content: '<!doctype html><title>Desk Calculator</title><main>0</main>',
      messageId: 'assistant-calculator',
      conversationId: 'conv-outputs',
    });

    render(<WorkSessionPanel messages={run('completed', [])} agiWork />);

    expect(screen.getByText('HTML')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Open Desk Calculator' }));
    expect(useArtifactsStore.getState().selectedArtifactId).toBe('artifact-calculator');
    expect(useArtifactsStore.getState().panelOpen).toBe(true);
  });
});
