// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { runAgentLoop } from '../src/features/computer-use/agentLoop';
import {
  acquireDebugger,
  dropDebuggerHolds,
  sendDebuggerCommand,
} from '../src/features/computer-use/debuggerSession';

const TAB = 42;
const send = run.chrome.debugger.sendCommand;

/** From the first command `from` names on, the page's script never ends and nothing it is asked is answered. */
function freezeAt(from: (method: string, expression: string) => boolean): () => void {
  let frozen = false;
  const waiting: Array<() => void> = [];
  run.chrome.debugger.sendCommand = (target, method, params, callback) => {
    frozen ||= from(method, String(params?.['expression'] ?? ''));
    if (frozen) waiting.push(() => callback({}));
    else send(target, method, params, callback);
  };
  return () => waiting.splice(0).forEach((answer) => answer());
}

beforeEach(() => {
  run.reset();
  dropDebuggerHolds(TAB);
  vi.useFakeTimers();
});
afterEach(() => {
  run.chrome.debugger.sendCommand = send;
  vi.useRealTimers();
});

describe('a page that stops answering', () => {
  it('ends the wait and the task, soon', async () => {
    run.page('<title>Contacts</title><p>Saving</p>');
    freezeAt((_method, expression) => expression.includes('pageMeetsCondition'));
    run.model([{ calls: [['wait', { text: 'Saved', seconds: 5 }]] }, { text: 'Done.' }]);
    const ended = vi.fn();
    const from = Date.now();
    const steps: string[] = [];
    void runAgentLoop('Save the contact', TAB, {
      onProgress: (step) => steps.push(step.kind),
    }).then(ended, (error: Error) => ended(error.message, Date.now() - from));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(ended).toHaveBeenCalledWith(
      expect.stringContaining('stopped responding'),
      expect.any(Number),
    );
    expect(ended.mock.calls[0]![1]).toBeLessThan(60_000);
    expect(run.requests).toHaveLength(1);
    expect(steps).toEqual(['tool_call', 'error']);
  });

  it('is not one that waits for an answer to its own question', async () => {
    await acquireDebugger(TAB);
    const answer = freezeAt((method) => method === 'Input.dispatchMouseEvent');
    const settled = vi.fn();
    void sendDebuggerCommand(TAB, 'Input.dispatchMouseEvent', { type: 'mouseReleased' }).then(
      () => settled('taken'),
      (error: Error) => settled(error.message),
    );
    await vi.advanceTimersByTimeAsync(25_000);
    run.report('Page.javascriptDialogOpening', { type: 'confirm', message: 'Send it?', url: '' });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    run.report('Page.javascriptDialogClosed', { result: true });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(settled).not.toHaveBeenCalled();
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalledWith('taken');
  });

  it('cannot put the end off by asking question after question', async () => {
    await acquireDebugger(TAB);
    freezeAt((method) => method === 'Runtime.evaluate');
    const settled = vi.fn();
    void sendDebuggerCommand(TAB, 'Runtime.evaluate', {}).catch(settled);
    for (let round = 0; round < 60; round += 1) {
      run.report('Page.javascriptDialogOpening', { type: 'alert', message: 'Again', url: '' });
      await vi.advanceTimersByTimeAsync(400);
      run.report('Page.javascriptDialogClosed', { result: true });
      await vi.advanceTimersByTimeAsync(1_600);
    }
    expect(settled).toHaveBeenCalled();
  });

  it('is asked nothing more until it answers again', async () => {
    await acquireDebugger(TAB);
    const answer = freezeAt((method) => method === 'Runtime.evaluate');
    const first = vi.fn();
    void sendDebuggerCommand(TAB, 'Runtime.evaluate', {}).catch(first);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(first).toHaveBeenCalled();
    await expect(sendDebuggerCommand(TAB, 'Page.getFrameTree', {})).rejects.toThrow(
      'stopped responding',
    );
    answer();
    run.chrome.debugger.sendCommand = send;
    await expect(sendDebuggerCommand(TAB, 'Page.getFrameTree', {})).resolves.toBeDefined();
  });

  it('is given longer for a slow server, which is not the page', async () => {
    await acquireDebugger(TAB);
    const answer = freezeAt((method) => method === 'Page.navigate');
    const settled = vi.fn();
    void sendDebuggerCommand(TAB, 'Page.navigate', { url: 'https://example.com/slow' }).then(
      () => settled('there'),
      (error: Error) => settled(error.message),
    );
    await vi.advanceTimersByTimeAsync(90_000);
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalledWith('there');
  });
});
