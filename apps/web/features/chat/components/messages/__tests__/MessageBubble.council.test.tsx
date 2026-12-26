import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

import { councilReferenceFrom } from '@/features/council/lib/council-reference';
import { receiveCouncilRun, resetCouncilRuns } from '@/features/council/stores/council-run-store';
import { runFixture, settledRun } from '@/features/council/__tests__/council-fixtures';
import type { CouncilRun } from '@agiworkforce/cloud-contracts';

import { MessageBubble } from '../MessageBubble';

function bubble(run: CouncilRun, content: string, isStreaming: boolean) {
  return (
    <MessageBubble
      message={{
        id: run.messageId!,
        role: 'assistant',
        content,
        isStreaming,
        timestamp: new Date(run.createdAt),
        metadata: { council: councilReferenceFrom(run) },
      }}
      onRegenerate={vi.fn()}
      isLatestTurn
    />
  );
}

const EMPTY_NOTICE = /finished without returning a response/i;

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ changed: false, revision: 7 }))),
  );
});
afterEach(() => {
  resetCouncilRuns();
  vi.unstubAllGlobals();
});

describe('an answer a council writes', () => {
  it('shows the council above the text and never as an empty reply', () => {
    const run = runFixture();
    receiveCouncilRun(run);
    const { rerender } = render(bubble(run, '', true));
    expect(screen.getByTestId('council-activity')).toHaveTextContent('Answering independently');
    expect(screen.queryByText(EMPTY_NOTICE)).not.toBeInTheDocument();

    const done = settledRun();
    receiveCouncilRun(done);
    rerender(bubble(done, done.answer!, false));
    const block = screen.getByTestId('council-activity');
    expect(block).toHaveTextContent('Council of 9 agents, 4 min');
    expect(
      block.compareDocumentPosition(screen.getByText(done.answer!)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('draws again when only the council changed', () => {
    const run = runFixture();
    const { rerender } = render(bubble(run, 'The same text.', false));
    expect(screen.getByTestId('council-activity')).toHaveAttribute('data-status', 'running');
    rerender(bubble(settledRun(), 'The same text.', false));
    expect(screen.getByTestId('council-activity')).toHaveAttribute('data-status', 'completed');
  });

  it('says that a council failed instead of calling the reply empty', () => {
    const failed = settledRun({ outcome: 'failed', answer: null });
    receiveCouncilRun(failed);
    render(bubble(failed, '', false));
    expect(screen.getByText('The council could not finish.')).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_NOTICE)).not.toBeInTheDocument();
  });
});
