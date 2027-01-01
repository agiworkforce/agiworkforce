import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

import { councilReferenceFrom } from '@/features/council/lib/council-reference';
import {
  beginCouncilStart,
  changeCouncilStart,
  endCouncilStart,
} from '@/features/council/stores/council-start-store';
import { receiveCouncilRun, resetCouncilRuns } from '@/features/council/stores/council-run-store';
import { runFixture, settledRun } from '@/features/council/__tests__/council-fixtures';
import { COUNCIL_NOTICES, type CouncilRun } from '@agiworkforce/cloud-contracts';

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

const EMPTY_NOTICE = /no answer came back/i;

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

  it('keeps the start of an answer that was stopped, without the raw source of an open block', () => {
    const answer = 'One page shows it.\n\n```html\n<html><body>Ledger draft';
    const run = settledRun({ outcome: 'cancelled', answer });
    receiveCouncilRun(run);
    const { container } = render(bubble(run, answer, false));
    expect(screen.getByTestId('council-activity')).toHaveTextContent('Council stopped.');
    expect(screen.getByText('One page shows it.')).toBeInTheDocument();
    expect(container).not.toHaveTextContent('<html>');
  });

  it('reads a new answer out from its first word, and never the earlier one again', () => {
    vi.useFakeTimers();
    const earlier = settledRun({ outcome: 'partial', answer: 'Keep two ledgers until March.' });
    receiveCouncilRun(earlier);
    const { rerender } = render(bubble(earlier, earlier.answer!, false));

    const next = runFixture({
      id: '99999999-9999-4999-8999-999999999999',
      continuedFromRunId: earlier.id,
    });
    act(() => receiveCouncilRun(next));
    rerender(bubble(next, earlier.answer!, true));
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByTestId('stream-announcer')).toBeEmptyDOMElement();

    const decided = settledRun({ id: next.id, continuedFromRunId: earlier.id });
    const done = {
      ...decided,
      tasks: decided.tasks.map((task) => ({ ...task, kind: 'decide' as const })),
    };
    act(() => receiveCouncilRun(done));
    rerender(bubble(done, done.answer!, false));
    expect(screen.getByTestId('stream-announcer')).toHaveTextContent(done.answer!);
    vi.useRealTimers();
  });

  it('says that it is not known whether the council started, and what a Stop will do', () => {
    const id = 'starting';
    render(
      <MessageBubble
        message={{ id, role: 'assistant', content: '', isStreaming: true, timestamp: new Date() }}
        isLatestTurn
      />,
    );
    act(() => beginCouncilStart(id));
    expect(screen.queryByTestId('council-starting')).not.toBeInTheDocument();
    act(() => changeCouncilStart(id, { unanswered: true }));
    expect(screen.getByTestId('council-starting')).toHaveTextContent(
      'No answer yet. Asking again…',
    );
    act(() => changeCouncilStart(id, { stopped: true }));
    expect(screen.getByTestId('council-starting')).toHaveTextContent(
      'If the council started, it stops as soon as it answers.',
    );
    act(() => endCouncilStart(id));
    expect(screen.queryByTestId('council-starting')).not.toBeInTheDocument();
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

  it('says once that a council was stopped, without the sentence for apps that show no council', () => {
    const stopped = settledRun({ outcome: 'cancelled', answer: null });
    receiveCouncilRun(stopped);
    render(bubble(stopped, COUNCIL_NOTICES.cancelled, false));
    expect(screen.getByText('Council stopped.')).toBeInTheDocument();
    expect(screen.queryByText(COUNCIL_NOTICES.cancelled)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /copy/i })).not.toBeInTheDocument();
    expect(screen.queryByText(EMPTY_NOTICE)).not.toBeInTheDocument();
  });

  it('does not pass the earlier answer off as one of a council that was stopped', () => {
    const stopped = settledRun({
      outcome: 'cancelled',
      answer: null,
      continuedFromRunId: '99999999-9999-4999-8999-999999999999',
    });
    receiveCouncilRun(stopped);
    render(bubble(stopped, 'Keep two ledgers until March.', false));
    expect(screen.getByText('Council stopped.')).toBeInTheDocument();
    expect(screen.getByText('Keep two ledgers until March.')).toBeInTheDocument();
  });
});
