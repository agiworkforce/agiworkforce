import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COUNCIL_NOTICES, type CouncilRun } from '@agiworkforce/cloud-contracts';
import {
  selectConversationAllRows,
  useChatStore,
  type Message,
} from '@shared/stores/web-chat-store';

import { useCouncilTurns } from '../hooks/use-council-turns';
import { councilApi, CouncilRequestError } from '../lib/council-client';
import { councilReferenceFrom } from '../lib/council-reference';
import { useUnsettledCouncils } from '../hooks/use-council-run';
import {
  receiveCouncilRun,
  resetCouncilRuns,
  useCouncilRunStore,
} from '../stores/council-run-store';
import {
  beginCouncilStart,
  endCouncilStart,
  useCouncilStartStore,
} from '../stores/council-start-store';
import { CONVERSATION_ID, MESSAGE_ID, RUN_ID, runFixture, settledRun } from './council-fixtures';

const NEXT_RUN = '99999999-9999-4999-8999-999999999999';
const BRANCH = '88888888-8888-4888-8888-888888888888';
const ANSWER = 'Keep two ledgers until March.';

beforeEach(() => {
  vi.useFakeTimers();
  useChatStore.getState().reset();
  vi.spyOn(councilApi, 'poll').mockReturnValue(new Promise(() => {}));
});
afterEach(() => {
  resetCouncilRuns();
  useChatStore.getState().reset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const councilRow = (run: CouncilRun, patch: Partial<Message> = {}): Message => ({
  id: MESSAGE_ID,
  role: 'assistant',
  content: '',
  createdAt: run.createdAt,
  metadata: { council: councilReferenceFrom(run) },
  ...patch,
});
const rowsOf = (id: string) => useChatStore.getState().messagesByConversation[id] ?? [];
const row = (id = MESSAGE_ID) => rowsOf(CONVERSATION_ID).find((message) => message.id === id)!;
const busy = (id = CONVERSATION_ID) =>
  useChatStore.getState().streamingConversationIds.includes(id);
const receive = (run: CouncilRun) => act(() => receiveCouncilRun(run));

function openChat(rows: Message[], id = CONVERSATION_ID) {
  const chat = useChatStore.getState();
  chat.setActiveConversation(id);
  chat.setMessages(rows, id);
  return renderHook(() => useCouncilTurns(id, useChatStore(selectConversationAllRows(id)))).result;
}

describe('the Stop of the composer', () => {
  it('stops the council while it works, and is left to the replies while it is held', () => {
    const turns = openChat([councilRow(runFixture())]);
    receive(runFixture());
    expect(turns.current.requestStop).not.toBeNull();
    receive(
      runFixture({
        revision: 8,
        hold: { reason: 'person', message: 'You paused the council.', detail: null },
      }),
    );
    expect(turns.current.requestStop).toBeNull();
  });

  it('means the reply written beside a council, which goes on when the council ends', () => {
    const run = runFixture();
    const turns = openChat([
      councilRow(run),
      { id: 'reply', role: 'assistant', content: 'Half a', createdAt: run.createdAt },
    ]);
    act(() => useChatStore.getState().startStreaming('reply', CONVERSATION_ID));
    receive(run);
    expect(row().isStreaming).toBe(true);
    expect(turns.current).toEqual({ requestStop: null, atWork: null });

    receive(settledRun());
    expect(row().isStreaming).toBe(false);
    expect(row('reply').isStreaming).toBe(true);
    expect(busy()).toBe(true);
  });
});

describe('a council that is starting', () => {
  const waiting: Message = {
    id: MESSAGE_ID,
    role: 'assistant',
    content: '',
    createdAt: runFixture().createdAt,
  };
  afterEach(() => endCouncilStart(MESSAGE_ID));

  it('takes the Stop without a question, and leaves the composer free', () => {
    act(() => beginCouncilStart(MESSAGE_ID, null));
    const turns = openChat([waiting]);
    expect(busy()).toBe(true);
    expect(turns.current.atWork).toBe(MESSAGE_ID);
    const confirm = vi.fn();
    act(() => turns.current.requestStop!(confirm));
    expect(confirm).not.toHaveBeenCalled();
    expect(useCouncilStartStore.getState().starts[MESSAGE_ID]).toMatchObject({ stopped: true });
    expect(busy()).toBe(false);
    expect(turns.current.requestStop).toBeNull();
  });

  it('keeps the chat busy when an earlier reply ends late', () => {
    act(() => beginCouncilStart(MESSAGE_ID, null));
    openChat([waiting]);
    act(() => useChatStore.getState().stopStreaming(CONVERSATION_ID));
    expect(busy()).toBe(true);
    expect(useCouncilStartStore.getState().starts[MESSAGE_ID]).toMatchObject({ stopped: false });
  });
});

describe('what was queued behind a council', () => {
  const later: Message = {
    id: 'later',
    role: 'assistant',
    content: 'Amortise means to spread a cost.',
    createdAt: runFixture().createdAt,
  };
  const awaited = (rows: Message[]) => renderHook(() => useUnsettledCouncils(rows)).result.current;

  it('waits for a council that is held above later messages', () => {
    const held = runFixture({ hold: { reason: 'plan_approval', message: '', detail: null } });
    expect(awaited([councilRow(held), later])).toEqual([MESSAGE_ID]);
    expect(awaited([councilRow(settledRun()), later])).toEqual([]);
  });

  it('waits for no council that can no longer be read', () => {
    useCouncilRunStore.setState({ unreachable: { [RUN_ID]: 'gone' } });
    expect(awaited([councilRow(runFixture()), later])).toEqual([]);
  });
});

describe('a council this account can no longer read', () => {
  it('leaves the chat free, with no Stop for it', async () => {
    vi.spyOn(councilApi, 'poll')
      .mockResolvedValueOnce({ changed: true, run: runFixture() })
      .mockRejectedValue(new CouncilRequestError('', 404));
    const turns = openChat([councilRow(runFixture())]);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(busy()).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(busy()).toBe(false);
    expect(row().isStreaming).toBe(false);
    expect(turns.current.requestStop).toBeNull();
  });
});

describe('a council that was gone before it was read once', () => {
  it('is not asked for again with every change in the chat', async () => {
    const poll = vi.spyOn(councilApi, 'poll').mockRejectedValue(new CouncilRequestError('', 404));
    openChat([councilRow(runFixture())]);
    await act(() => vi.advanceTimersByTimeAsync(0));
    for (const content of ['One', 'One more']) {
      act(() => useChatStore.getState().updateMessage(MESSAGE_ID, { content }, CONVERSATION_ID));
      await act(() => vi.advanceTimersByTimeAsync(0));
    }
    expect(poll).toHaveBeenCalledTimes(1);
  });
});

describe('a council continued from one that had an answer', () => {
  const next = (patch: Partial<CouncilRun> = {}) =>
    runFixture({ id: NEXT_RUN, continuedFromRunId: RUN_ID, ...patch });

  it('leaves that answer on screen until it has decided on its own', () => {
    openChat([councilRow(next(), { content: ANSWER })]);
    expect(row().content).toBe(ANSWER);
    receive(next());
    expect(row().content).toBe(ANSWER);
    receive(next({ revision: 9, stage: 'decide', answer: 'Move to one' }));
    expect(row().content).toBe(ANSWER);
    const decided = settledRun({ id: NEXT_RUN, continuedFromRunId: RUN_ID });
    receive({ ...decided, tasks: decided.tasks.map((task) => ({ ...task, kind: 'decide' })) });
    expect(row().content).toBe(decided.answer);
  });

  it('leaves it there when the council ends without a decision of its own', () => {
    openChat([councilRow(next(), { content: ANSWER })]);
    const undecided = settledRun({
      id: NEXT_RUN,
      continuedFromRunId: RUN_ID,
      outcome: 'failed',
      answer: 'My own answer, number 4.',
    });
    receive({
      ...undecided,
      tasks: undecided.tasks.map((task) => ({ ...task, status: 'failed' })),
    });
    expect(row().content).toBe(ANSWER);
  });

  it('shows no old notice as if it were an answer', () => {
    openChat([councilRow(next(), { content: COUNCIL_NOTICES.cancelled })]);
    receive(next());
    expect(row().content).toBe('');
  });
});

describe('a branched chat', () => {
  it('does not take part in the council of the chat it was copied from', () => {
    const run = runFixture();
    useChatStore.getState().setMessages([councilRow(run)], CONVERSATION_ID);
    const turns = openChat([councilRow(run, { id: 'copy', content: ANSWER })], BRANCH);
    receive(run);
    expect(busy(BRANCH)).toBe(false);
    expect(turns.current.requestStop).toBeNull();

    receive(settledRun());
    expect(rowsOf(BRANCH)[0]!.content).toBe(ANSWER);
    expect(row().content).toBe(settledRun().answer);
  });
});
