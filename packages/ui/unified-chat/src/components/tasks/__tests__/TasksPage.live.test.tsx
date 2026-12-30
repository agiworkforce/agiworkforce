import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudAgentRun, ManagedCloudAgentRunClient } from '@agiworkforce/cloud-contracts';
import type { AgentEventEnvelope } from '@agiworkforce/types/protocol';
import { TasksPage, TASK_JOURNAL_POLL_INTERVAL_MS } from '../TasksPage';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';

const RUN_ID = '0190a000-0000-7000-8000-0000000000aa';

function makeRun(overrides: Partial<CloudAgentRun> = {}): CloudAgentRun {
  return {
    id: RUN_ID,
    userId: 'user-1',
    requestId: 'request-1',
    conversationId: 'conversation-1',
    originSurface: 'web',
    workMode: 'agiwork',
    state: 'running',
    provider: 'openai',
    model: 'fixture-task-model',
    lastEventSequence: 0,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: '2026-08-01T12:00:00.000Z',
    updatedAt: '2026-08-01T12:00:00.000Z',
    ...overrides,
  };
}

function event(sequence: number, value: AgentEventEnvelope['event']): AgentEventEnvelope {
  return {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: 'conversation-1',
    turnId: 'turn-1',
    sequence,
    emittedAtMs: 1_785_000_000_000 + sequence,
    event: value,
  };
}

function progress(sequence: number, summary: string): AgentEventEnvelope {
  return event(sequence, {
    type: 'progress-update',
    progressId: `step-${sequence}`,
    summary,
    status: 'completed',
  });
}

function client(overrides: Partial<ManagedCloudAgentRunClient>): ManagedCloudAgentRunClient {
  return {
    listRuns: vi.fn(async () => ({ runs: [makeRun()], nextCursor: null })),
    getRun: vi.fn(async () => ({ run: makeRun(), events: [], nextAfterSequence: 0 })),
    cancelRun: vi.fn(async () => makeRun()),
    followRun: vi.fn(),
    ...overrides,
  } as ManagedCloudAgentRunClient;
}

type JournalAnswer = Awaited<ReturnType<ManagedCloudAgentRunClient['getRun']>>;

function heldAnswer() {
  let answer!: (value: JournalAnswer) => void;
  let fail!: (cause: Error) => void;
  const pending = new Promise<JournalAnswer>((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  return { pending, answer, fail };
}

async function openDetails() {
  fireEvent.click(
    await screen.findByRole('button', {
      name: /^View details for Task,/,
    }),
  );
}

async function advanceUntilCalled(
  mock: { mock: { calls: unknown[] } },
  times: number,
): Promise<void> {
  for (let step = 0; step < 5 && mock.mock.calls.length < times; step += 1) {
    await vi.advanceTimersByTimeAsync(TASK_JOURNAL_POLL_INTERVAL_MS + 1);
  }
  await waitFor(() => expect(mock.mock.calls.length).toBe(times));
}

describe('Tasks, in-flight journal auto-refresh', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('re-reads a running run and stops polling once it reaches a terminal state', async () => {
    const runningRun = makeRun({ state: 'running', lastEventSequence: 0 });
    const finishedRun = makeRun({
      state: 'completed',
      lastEventSequence: 1,
      completedAt: '2026-08-01T12:05:00.000Z',
    });

    const getRun = vi
      .fn()
      .mockResolvedValueOnce({
        run: runningRun,
        events: [progress(0, 'Gathering the source data')],
        nextAfterSequence: 0,
      })
      .mockResolvedValueOnce({
        run: runningRun,
        events: [progress(0, 'Gathering the source data')],
        nextAfterSequence: 0,
      })
      .mockResolvedValueOnce({
        run: finishedRun,
        events: [progress(0, 'Gathering the source data'), progress(1, 'Wrote the summary')],
        nextAfterSequence: 1,
      })
      .mockResolvedValue({
        run: finishedRun,
        events: [progress(0, 'Gathering the source data'), progress(1, 'Wrote the summary')],
        nextAfterSequence: 1,
      });

    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [runningRun], nextCursor: null })),
            getRun,
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );

    await openDetails();
    expect(await screen.findByText('Gathering the source data')).toBeTruthy();
    expect(screen.getByTestId('task-auto-refreshing')).toBeTruthy();
    expect(getRun).toHaveBeenCalledTimes(1);

    await advanceUntilCalled(getRun, 2);

    await advanceUntilCalled(getRun, 3);
    expect(await screen.findByText('Wrote the summary')).toBeTruthy();
    expect(getRun).toHaveBeenCalledTimes(3);

    await waitFor(() => expect(screen.queryByTestId('task-auto-refreshing')).toBeNull());
    await vi.advanceTimersByTimeAsync(TASK_JOURNAL_POLL_INTERVAL_MS * 5);
    expect(getRun).toHaveBeenCalledTimes(3);
  });

  it('re-reads only the events after the last one it already has', async () => {
    const runningRun = makeRun({ state: 'running', lastEventSequence: 0 });
    const advancedRun = makeRun({ state: 'running', lastEventSequence: 1 });
    const getRun = vi
      .fn()
      .mockResolvedValueOnce({
        run: runningRun,
        events: [progress(0, 'Gathering the source data')],
        nextAfterSequence: 0,
      })
      .mockResolvedValueOnce({
        run: advancedRun,
        events: [progress(1, 'Wrote the summary')],
        nextAfterSequence: 1,
      })
      .mockResolvedValue({ run: advancedRun, events: [], nextAfterSequence: 1 });

    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [runningRun], nextCursor: null })),
            getRun,
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );

    await openDetails();
    expect(await screen.findByText('Gathering the source data')).toBeTruthy();
    expect(getRun).toHaveBeenNthCalledWith(
      1,
      RUN_ID,
      expect.objectContaining({ afterSequence: -1 }),
    );

    await vi.advanceTimersByTimeAsync(TASK_JOURNAL_POLL_INTERVAL_MS + 1);
    await waitFor(() => expect(getRun).toHaveBeenCalledTimes(2));

    expect(getRun).toHaveBeenNthCalledWith(
      2,
      RUN_ID,
      expect.objectContaining({ afterSequence: 0 }),
    );
    expect(await screen.findByText('Wrote the summary')).toBeTruthy();
    expect(screen.getByText('Gathering the source data')).toBeTruthy();
  });

  it('never polls a run that is already terminal when it is opened', async () => {
    const done = makeRun({ state: 'completed', completedAt: '2026-08-01T12:05:00.000Z' });
    const getRun = vi.fn(async () => ({
      run: done,
      events: [progress(0, 'Finished the deliverable')],
      nextAfterSequence: 0,
    }));

    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [done], nextCursor: null })),
            getRun,
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );

    await openDetails();
    expect(await screen.findByText('Finished the deliverable')).toBeTruthy();
    expect(screen.queryByTestId('task-auto-refreshing')).toBeNull();

    await vi.advanceTimersByTimeAsync(TASK_JOURNAL_POLL_INTERVAL_MS * 4);
    expect(getRun).toHaveBeenCalledTimes(1);
  });

  it('stops the loop and says so when a background re-read fails', async () => {
    const runningRun = makeRun({ state: 'running' });
    const getRun = vi
      .fn()
      .mockResolvedValueOnce({
        run: runningRun,
        events: [progress(0, 'Gathering the source data')],
        nextAfterSequence: 0,
      })
      .mockRejectedValue(new Error('network down'));

    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [runningRun], nextCursor: null })),
            getRun,
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );

    await openDetails();
    expect(await screen.findByText('Gathering the source data')).toBeTruthy();

    await vi.advanceTimersByTimeAsync(TASK_JOURNAL_POLL_INTERVAL_MS + 1);
    expect(await screen.findByText(/Live updates stopped/)).toBeTruthy();

    await vi.advanceTimersByTimeAsync(TASK_JOURNAL_POLL_INTERVAL_MS * 4);
    expect(getRun).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Gathering the source data')).toBeTruthy();
  });
});

describe('Tasks, a message sent while a re-read is on its way', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function sendDuringReread() {
    const { pending: older, answer, fail } = heldAnswer();
    const getRun = vi.fn<ManagedCloudAgentRunClient['getRun']>(async () => ({
      run: makeRun(),
      events: [],
      nextAfterSequence: 0,
    }));
    const steered = makeRun({
      pendingSteers: [
        { id: 'steer-1', text: 'Also check prices', queuedAt: '2026-08-01T12:01:00.000Z' },
      ],
    });
    render(
      <TasksPage
        transport={{
          client: client({
            getRun,
            steerRun: vi.fn(async () => ({ run: steered, steer: steered.pendingSteers![0]! })),
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );
    await openDetails();
    const box = await screen.findByTestId('task-steer-input');
    await waitFor(() => expect(getRun).toHaveBeenCalledTimes(1));

    getRun.mockImplementationOnce(() => older);
    await advanceUntilCalled(getRun, 2);
    getRun.mockResolvedValue({ run: steered, events: [], nextAfterSequence: 0 });
    fireEvent.change(box, { target: { value: 'Also check prices' } });
    await act(async () => void fireEvent.submit(box.closest('form')!));
    expect(await screen.findByText('Also check prices', { selector: 'p' })).toBeTruthy();
    return { answer, fail, getRun };
  }

  it('keeps the message when the older answer arrives', async () => {
    const { answer, getRun } = await sendDuringReread();

    await act(async () => answer({ run: makeRun(), events: [], nextAfterSequence: 0 }));

    expect(screen.queryByText('Also check prices', { selector: 'p' })).toBeTruthy();
    await advanceUntilCalled(getRun, 3);
  });

  it('keeps following the task when the older read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { fail, getRun } = await sendDuringReread();

    await act(async () => fail(new Error('network down')));

    expect(screen.queryByText(/Live updates stopped/)).toBeNull();
    await advanceUntilCalled(getRun, 3);
    vi.mocked(console.error).mockRestore();
  });
});

describe('Tasks, a read asked for by hand that answers late', () => {
  const OTHER_RUN_ID = '0190a000-0000-7000-8000-0000000000bb';
  const first = (overrides: Partial<CloudAgentRun> = {}) =>
    makeRun({ conversationTitle: 'First task', state: 'completed', ...overrides });
  const second = makeRun({
    id: OTHER_RUN_ID,
    conversationId: 'conversation-2',
    conversationTitle: 'Second task',
    state: 'completed',
  });
  const journalOf = (run: CloudAgentRun): JournalAnswer => ({
    run,
    events: [progress(0, run.id === OTHER_RUN_ID ? 'Second journal' : 'First journal')],
    nextAfterSequence: 0,
  });
  const open = async (title: string) =>
    void fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(`^View details for ${title},`) }),
    );

  function renderTasks(run: CloudAgentRun, overrides: Partial<ManagedCloudAgentRunClient> = {}) {
    const getRun = vi.fn<ManagedCloudAgentRunClient['getRun']>(async (id) =>
      journalOf(id === OTHER_RUN_ID ? second : run),
    );
    const setRunArchived = vi.fn(async (_runId: string, _archived: boolean) => run);
    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [run, second], nextCursor: null })),
            getRun,
            ...overrides,
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
          setRunArchived,
        }}
      />,
    );
    return { getRun, setRunArchived };
  }

  async function refreshFirstThenOpenSecond() {
    const { getRun } = renderTasks(first());
    await open('First task');
    expect(await screen.findByText('First journal')).toBeTruthy();
    const late = heldAnswer();
    getRun.mockImplementationOnce(() => late.pending);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh task details' }));
    await open('Second task');
    expect(await screen.findByText('Second journal')).toBeTruthy();
    return late;
  }

  it('keeps the task opened since a refresh of another one', async () => {
    const late = await refreshFirstThenOpenSecond();

    await act(async () => late.answer(journalOf(first())));

    expect(screen.getByText('Second journal')).toBeTruthy();
    expect(screen.queryByText('First journal')).toBeNull();
  });

  it('does not report the failure of a refresh of another task', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const late = await refreshFirstThenOpenSecond();

    await act(async () => late.fail(new Error('network down')));

    expect(screen.getByText('Second journal')).toBeTruthy();
    expect(screen.queryByText(/Could not load this task journal/)).toBeNull();
    logged.mockRestore();
  });

  it('keeps the task opened while another one was being resumed', async () => {
    let resumed!: () => void;
    const { getRun } = renderTasks(first({ state: 'paused' }), {
      resumePausedRun: vi.fn(
        () => new Promise((resolve) => (resumed = () => resolve(undefined as never))),
      ) as ManagedCloudAgentRunClient['resumePausedRun'],
    });
    await open('First task');
    expect(await screen.findByText('First journal')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await open('Second task');
    expect(await screen.findByText('Second journal')).toBeTruthy();
    const reads = getRun.mock.calls.length;

    await act(async () => resumed());

    expect(await screen.findByText('Second journal')).toBeTruthy();
    expect(screen.queryByText('First journal')).toBeNull();
    expect(getRun).toHaveBeenCalledTimes(reads);
  });

  it('keeps the task opened while another one was being archived', async () => {
    const { setRunArchived } = renderTasks(first());
    let archived!: () => void;
    setRunArchived.mockImplementationOnce(
      () => new Promise((resolve) => (archived = () => resolve(first({ state: 'archived' })))),
    );
    await open('First task');
    expect(await screen.findByText('First journal')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Archive' })[0]!);
    await open('Second task');
    expect(await screen.findByText('Second journal')).toBeTruthy();

    await act(async () => archived());

    expect(screen.getByText('Second journal')).toBeTruthy();
  });

  it.each(['opening', 'refreshing'] as const)(
    'keeps a message sent while %s the task, and reads the task again',
    async (moment) => {
      const running = first({ state: 'running' });
      const steered = first({
        state: 'running',
        pendingSteers: [
          { id: 'steer-1', text: 'Also check prices', queuedAt: '2026-08-01T12:01:00.000Z' },
        ],
      });
      const { getRun } = renderTasks(running, {
        steerRun: vi.fn(async () => ({ run: steered, steer: steered.pendingSteers![0]! })),
      });
      const late = heldAnswer();
      if (moment === 'opening') getRun.mockImplementationOnce(() => late.pending);
      await open('First task');
      const box = await screen.findByTestId('task-steer-input');
      if (moment === 'refreshing') {
        expect(await screen.findByText('First journal')).toBeTruthy();
        getRun.mockImplementationOnce(() => late.pending);
        fireEvent.click(screen.getByRole('button', { name: 'Refresh task details' }));
      }
      const reads = getRun.mock.calls.length;
      const again = heldAnswer();
      getRun.mockImplementationOnce(() => again.pending);
      fireEvent.change(box, { target: { value: 'Also check prices' } });
      await act(async () => void fireEvent.submit(box.closest('form')!));
      expect(await screen.findByText('Also check prices', { selector: 'p' })).toBeTruthy();

      await act(async () => late.answer(journalOf(running)));
      expect(screen.queryByText('Also check prices', { selector: 'p' })).toBeTruthy();
      expect(getRun).toHaveBeenCalledTimes(reads + 1);

      await act(async () => again.answer(journalOf(steered)));
      expect(screen.getByText('First journal')).toBeTruthy();
      expect(screen.queryByText('Also check prices', { selector: 'p' })).toBeTruthy();
    },
  );

  it('keeps a stop pressed during a refresh', async () => {
    const running = first({ state: 'running' });
    const stopped = first({ state: 'cancelled' });
    const { getRun } = renderTasks(running, { cancelRun: vi.fn(async () => stopped) });
    await open('First task');
    expect(await screen.findByText('First journal')).toBeTruthy();
    const late = heldAnswer();
    getRun.mockImplementationOnce(() => late.pending);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh task details' }));
    const again = heldAnswer();
    getRun.mockImplementationOnce(() => again.pending);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Stop' })));

    await act(async () => late.answer(journalOf(running)));

    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    await act(async () => again.answer(journalOf(stopped)));
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  });
});

describe('Tasks, failure reason', () => {
  it('renders the engine error message recorded on a failed run', async () => {
    const failed = makeRun({ state: 'failed', lastEventSequence: 1, completedAt: null });
    const getRun = vi.fn(async () => ({
      run: failed,
      events: [
        progress(0, 'Started the spreadsheet build'),
        event(1, {
          type: 'error',
          message: 'The code_execution sandbox ran out of memory before the file was written.',
          code: 'sandbox_oom',
          retryable: true,
        }),
      ],
      nextAfterSequence: 1,
    }));

    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [failed], nextCursor: null })),
            getRun,
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );

    await openDetails();

    const panel = await screen.findByTestId('task-failure-reason');
    await waitFor(() =>
      expect(panel.textContent).toContain(
        'The code_execution sandbox ran out of memory before the file was written.',
      ),
    );
    expect(panel.textContent).toContain('sandbox_oom');
    expect(panel.textContent).toContain('Temporary, safe to run again');
  });

  it('admits when a failed run recorded no reason instead of showing a bare badge', async () => {
    const failed = makeRun({ state: 'failed' });
    const getRun = vi.fn(async () => ({
      run: failed,
      events: [progress(0, 'Started the spreadsheet build')],
      nextAfterSequence: 0,
    }));

    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [failed], nextCursor: null })),
            getRun,
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );

    await openDetails();
    const panel = await screen.findByTestId('task-failure-reason');
    await waitFor(() =>
      expect(panel.textContent).toContain('No reason was recorded. Open the chat for details.'),
    );
  });

  it('shows no failure section for a healthy run', async () => {
    const done = makeRun({ state: 'completed', completedAt: '2026-08-01T12:05:00.000Z' });
    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [done], nextCursor: null })),
            getRun: vi.fn(async () => ({
              run: done,
              events: [progress(0, 'Finished the deliverable')],
              nextAfterSequence: 0,
            })),
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );

    await openDetails();
    expect(await screen.findByText('Finished the deliverable')).toBeTruthy();
    expect(screen.queryByTestId('task-failure-reason')).toBeNull();
  });
});

describe('Tasks, a run that waits on a person', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stops re-reading on a page nobody touches, and re-reads at once on the next touch', async () => {
    const waiting = makeRun({ state: 'awaiting_input' });
    const getRun = vi.fn(async () => ({
      run: waiting,
      events: [progress(0, 'Asked to send the mail')],
      nextAfterSequence: 0,
    }));
    render(
      <TasksPage
        transport={{
          client: client({
            listRuns: vi.fn(async () => ({ runs: [waiting], nextCursor: null })),
            getRun,
          }),
          openConversation: vi.fn(),
          notifyError: vi.fn(),
        }}
      />,
    );
    await openDetails();
    expect(await screen.findByText('Asked to send the mail')).toBeTruthy();
    const leave = async (minutes: number) => {
      for (let polls = 0; polls < (minutes * 60_000) / TASK_JOURNAL_POLL_INTERVAL_MS; polls += 1) {
        await act(
          async () => void (await vi.advanceTimersByTimeAsync(TASK_JOURNAL_POLL_INTERVAL_MS)),
        );
      }
    };
    await leave(1);
    expect(getRun.mock.calls.length).toBeGreaterThan(5);

    await leave(11);
    const untouched = getRun.mock.calls.length;
    await leave(5);
    expect(getRun).toHaveBeenCalledTimes(untouched);

    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Shift' });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(getRun).toHaveBeenCalledTimes(untouched + 1);
  });
});
