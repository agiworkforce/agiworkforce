import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerApprovalOnce,
  approvalAnswer,
  approvalConfirmationSignal,
  approvalWasDeclined,
  beginApprovalConfirmation,
  endApprovalConfirmation,
  noteApprovalDeclined,
  noteApprovalSessionEvent,
  resetApprovalConfirmations,
} from '../runtime/approvalConfirmations';

const approval = { rootId: 'root-1', threadId: 'thread-1', requestId: 'ask-1' };
const other = { ...approval, requestId: 'ask-2' };

beforeEach(() => {
  resetApprovalConfirmations();
});

describe('the one dialog an approval may have open', () => {
  it('is claimed once, whoever asks, until it is closed', () => {
    expect(beginApprovalConfirmation(approval)).toBe(true);
    expect(beginApprovalConfirmation({ ...approval })).toBe(false);
    expect(beginApprovalConfirmation(other)).toBe(true);

    endApprovalConfirmation(approval);

    expect(beginApprovalConfirmation(approval)).toBe(true);
  });
});

describe('the same answer sent twice', () => {
  it('joins the answer already on its way, and is done once it arrived', async () => {
    let arrive: (sent: boolean) => void = () => undefined;
    const send = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          arrive = resolve;
        }),
    );
    const joined = vi.fn();

    const first = answerApprovalOnce(approval, 'approve_once', send, joined);
    const second = answerApprovalOnce({ ...approval }, 'approve_once', send, joined);
    arrive(true);

    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    await expect(answerApprovalOnce(approval, 'approve_once', send)).resolves.toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(joined).toHaveBeenCalledTimes(1);
    expect(approvalAnswer(approval)).toBe('approve_once');
  });

  it('sends a different answer on its own, and retries one that failed', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('gone')).mockResolvedValue(true);

    await expect(answerApprovalOnce(approval, 'approve_once', send)).rejects.toThrow('gone');
    await expect(answerApprovalOnce(approval, 'approve_once', send)).resolves.toBe(true);
    await expect(answerApprovalOnce(approval, 'deny', send)).resolves.toBe(true);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('counts an answer seen from the runtime as sent', async () => {
    noteApprovalSessionEvent('root-1', {
      type: 'approval-answered',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'ask-1',
      approved: false,
      decision: 'deny',
    });
    const send = vi.fn().mockResolvedValue(true);

    await expect(answerApprovalOnce(approval, 'deny', send)).resolves.toBe(true);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('an open dialog whose request stopped waiting', () => {
  it('is closed when the request is answered elsewhere', () => {
    beginApprovalConfirmation(approval);
    const signal = approvalConfirmationSignal(approval);

    noteApprovalSessionEvent('root-1', {
      type: 'approval-answered',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'ask-1',
      approved: true,
      decision: 'approve_once',
    });

    expect(signal?.aborted).toBe(true);
  });

  it("is closed when its turn ends or its runtime stops, and no other folder's is", () => {
    beginApprovalConfirmation(approval);
    beginApprovalConfirmation({ ...approval, rootId: 'root-2' });
    const mine = approvalConfirmationSignal(approval);
    const theirs = approvalConfirmationSignal({ ...approval, rootId: 'root-2' });

    noteApprovalSessionEvent('root-1', {
      type: 'turn-finished',
      threadId: 'thread-1',
      turnId: 'turn-1',
      outcome: 'interrupted',
      response: '',
      failure: null,
    });

    expect(mine?.aborted).toBe(true);
    expect(theirs?.aborted).toBe(false);
    noteApprovalSessionEvent('root-2', { type: 'runtime-stopped', message: 'gone' });
    expect(theirs?.aborted).toBe(true);
  });
});

describe('a Cancel chosen at this computer', () => {
  it('stays for the requester it answered, and not for the other', () => {
    noteApprovalDeclined(approval, 'phone');

    expect(approvalWasDeclined(approval, 'phone')).toBe(true);
    expect(approvalWasDeclined(approval, 'page')).toBe(false);
    expect(approvalWasDeclined(other, 'phone')).toBe(false);
  });

  it('is forgotten once the request is answered, its turn ends or its runtime stops', () => {
    const elsewhere = { ...approval, threadId: 'thread-2' };
    const mark = () => {
      for (const request of [approval, other, elsewhere]) noteApprovalDeclined(request, 'phone');
    };
    const declined = () =>
      [approval, other, elsewhere].map((request) => approvalWasDeclined(request, 'phone'));

    mark();
    noteApprovalSessionEvent('root-1', {
      type: 'approval-answered',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'ask-1',
      approved: false,
      decision: 'deny',
    });
    expect(declined()).toEqual([false, true, true]);

    mark();
    noteApprovalSessionEvent('root-1', {
      type: 'turn-finished',
      threadId: 'thread-1',
      turnId: 'turn-1',
      outcome: 'completed',
      response: '',
      failure: null,
    });
    expect(declined()).toEqual([false, false, true]);

    mark();
    noteApprovalSessionEvent('root-2', { type: 'runtime-stopped', message: 'gone' });
    expect(declined()).toEqual([true, true, true]);
    noteApprovalSessionEvent('root-1', { type: 'runtime-stopped', message: 'gone' });
    expect(declined()).toEqual([false, false, false]);
  });

  it('keeps no more than it needs, dropping the oldest', () => {
    for (let index = 0; index < 600; index += 1) {
      noteApprovalDeclined({ ...approval, requestId: `ask-${index}` }, 'page');
    }

    expect(approvalWasDeclined({ ...approval, requestId: 'ask-0' }, 'page')).toBe(false);
    expect(approvalWasDeclined({ ...approval, requestId: 'ask-599' }, 'page')).toBe(true);
  });
});
