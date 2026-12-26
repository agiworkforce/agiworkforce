import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilRun, CouncilRunPollReply } from '@agiworkforce/cloud-contracts';

import { IN_FLIGHT_TURN_SETTLED_EVENT } from '@/lib/hooks/inFlightTurnRecovery';
import { useChatStore } from '@shared/stores/web-chat-store';

import { CouncilRequestError, type CouncilApi } from '../lib/council-client';
import { councilReferenceFrom } from '../lib/council-reference';
import {
  attachCouncilMessage,
  COUNCIL_POLL_MS,
  followCouncil,
  receiveCouncilRun,
  resetCouncilRuns,
  useCouncilRunStore,
} from '../stores/council-run-store';
import { CONVERSATION_ID, MESSAGE_ID, RUN_ID, runFixture, settledRun } from './council-fixtures';

function apiAnswering(...replies: (CouncilRunPollReply | Error)[]) {
  const poll = vi.fn(async () => {
    const reply = replies.length > 1 ? replies.shift()! : replies[0]!;
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return { api: { poll } as unknown as CouncilApi, poll };
}

const changed = (run: CouncilRun): CouncilRunPollReply => ({ changed: true, run });

function seedChat(run: CouncilRun) {
  const chat = useChatStore.getState();
  chat.reset();
  chat.setActiveConversation(CONVERSATION_ID);
  chat.setMessages(
    [
      {
        id: MESSAGE_ID,
        role: 'assistant',
        content: 'The council is working on this.',
        createdAt: run.createdAt,
        metadata: { council: councilReferenceFrom(run), isPinned: true },
      },
    ],
    CONVERSATION_ID,
  );
  attachCouncilMessage(run.id, { conversationId: CONVERSATION_ID, messageId: MESSAGE_ID });
}

const message = () => useChatStore.getState().messagesByConversation[CONVERSATION_ID]![0]!;
const busy = () => useChatStore.getState().streamingConversationIds.includes(CONVERSATION_ID);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  resetCouncilRuns();
  useChatStore.getState().reset();
  vi.useRealTimers();
});

describe('following a council', () => {
  it('asks again with the last revision, writes the answer as it grows and stops when it ends', async () => {
    const run = runFixture();
    const deciding = runFixture({ revision: 9, stage: 'decide', answer: 'Move to one' });
    const done = settledRun();
    seedChat(run);
    const settled = vi.fn();
    window.addEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, settled);
    const { api, poll } = apiAnswering(
      changed(run),
      { changed: false, revision: run.revision },
      changed(deciding),
      changed(done),
    );

    followCouncil(RUN_ID, api);
    await vi.advanceTimersByTimeAsync(0);
    expect(poll).toHaveBeenLastCalledWith(RUN_ID, null, expect.anything());
    expect(busy()).toBe(true);
    expect(message().isStreaming).toBe(true);
    expect(message().content).toBe('');

    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS);
    expect(poll).toHaveBeenLastCalledWith(RUN_ID, run.revision, expect.anything());

    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS);
    expect(message().content).toBe('Move to one');

    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS);
    expect(message().content).toBe(done.answer);
    expect(message().metadata).toMatchObject({
      isPinned: true,
      council: { status: 'completed', endedAt: done.completedAt },
    });
    expect(busy()).toBe(false);
    expect(settled).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS * 10);
    expect(poll).toHaveBeenCalledTimes(4);
    expect(settled).toHaveBeenCalledTimes(3);
    window.removeEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, settled);
  });

  it('leaves the composer to the person while the council is held, and goes on once it moves', async () => {
    const run = runFixture();
    const held = runFixture({
      revision: 8,
      state: 'paused',
      hold: { reason: 'person', message: 'You paused this council.' },
    });
    seedChat(run);
    const { api, poll } = apiAnswering(changed(held));
    followCouncil(RUN_ID, api);
    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS * 3);
    expect(poll).toHaveBeenCalledTimes(1);
    expect(busy()).toBe(false);
    expect(message().metadata?.council?.status).toBe('paused');

    receiveCouncilRun(runFixture({ revision: 9 }), api);
    expect(busy()).toBe(true);
    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS);
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it('keeps what it knows when a read fails and waits longer before the next one', async () => {
    const run = runFixture();
    seedChat(run);
    const { api, poll } = apiAnswering(changed(run), new TypeError('offline'));
    followCouncil(RUN_ID, api);
    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS);
    expect(poll).toHaveBeenCalledTimes(2);
    expect(useCouncilRunStore.getState().unreachable[RUN_ID]).toBe('retrying');
    expect(useCouncilRunStore.getState().runs[RUN_ID]).toBe(run);
    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS);
    expect(poll).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS);
    expect(poll).toHaveBeenCalledTimes(3);
  });

  it('gives the chat back when the council no longer exists', async () => {
    const run = runFixture();
    seedChat(run);
    const { api, poll } = apiAnswering(changed(run), new CouncilRequestError('', 404));
    followCouncil(RUN_ID, api);
    await vi.advanceTimersByTimeAsync(COUNCIL_POLL_MS * 6);
    expect(poll).toHaveBeenCalledTimes(2);
    expect(busy()).toBe(false);
  });

  it('never goes back to an older state', () => {
    const run = settledRun();
    seedChat(run);
    receiveCouncilRun(run);
    receiveCouncilRun(runFixture());
    expect(useCouncilRunStore.getState().runs[RUN_ID]).toBe(run);
  });
});
