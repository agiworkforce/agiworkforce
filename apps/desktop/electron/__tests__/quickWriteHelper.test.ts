import { EventEmitter } from 'node:events';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { isPackaged: true } }));

const { createQuickWriteHelper, readFocus, readHeldKeys } = await import('../quickWrite/helper');

type Sent = { id: number; action: string } & Record<string, unknown>;

/** The native process as this side sees it: lines in, lines out, and an end. */
class FakeProcess extends EventEmitter {
  readonly sent: Sent[] = [];
  closed = false;
  readonly stdin = Object.assign(new EventEmitter(), {
    write: (line: string) => this.sent.push(JSON.parse(line) as Sent),
    end: (line?: string) => {
      if (line) this.sent.push(JSON.parse(line) as Sent);
      this.closed = true;
    },
  });
  readonly stdout = Object.assign(new EventEmitter(), { setEncoding: vi.fn(), resume: vi.fn() });
  readonly stderr = { resume: vi.fn() };

  say(message: unknown): void {
    this.stdout.emit('data', JSON.stringify(message) + '\n');
  }
  asked(action: string): Sent {
    const found = this.sent.filter((request) => request.action === action).at(-1);
    if (!found) throw new Error('the helper was never asked to ' + action);
    return found;
  }
  answer(action: string, fields: Record<string, unknown> = {}): void {
    this.say({ id: this.asked(action).id, ok: true, ...fields });
  }
}

let processes: FakeProcess[];
const events = {
  keys: vi.fn(),
  otherKey: vi.fn(),
  escape: vi.fn(),
  refused: vi.fn(),
  heard: vi.fn(),
  lost: vi.fn(),
  back: vi.fn(),
};

function helper() {
  return createQuickWriteHelper(events, () => {
    const made = new FakeProcess();
    processes.push(made);
    return made as unknown as ChildProcessWithoutNullStreams;
  });
}
const latest = (): FakeProcess => {
  const found = processes.at(-1);
  if (!found) throw new Error('no helper was started');
  return found;
};

async function watching(keys: Parameters<ReturnType<typeof helper>['watch']>[0] = ['fn']) {
  const quickWrite = helper();
  const watched = quickWrite.watch(keys);
  latest().answer('watch');
  await watched;
  return { quickWrite, child: latest() };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  processes = [];
});
afterEach(() => vi.useRealTimers());

describe('requests and answers', () => {
  it('belong together by their number, in whatever order and pieces they arrive', async () => {
    const { quickWrite, child } = await watching();
    const front = quickWrite.front();
    const listening = quickWrite.listening();
    child.say({ id: child.asked('listening').id, ok: true, listening: true });
    expect(await listening).toBe(true);
    const line = JSON.stringify({
      id: child.asked('front').id,
      ok: true,
      front: { app: 'Notes', pid: 4, bundleId: 'com.apple.Notes' },
    });
    child.stdout.emit('data', line.slice(0, 12));
    child.stdout.emit('data', line.slice(12) + '\nnot json\n');
    expect(await front).toEqual({
      app: 'Notes',
      pid: 4,
      bundleId: 'com.apple.Notes',
      secure: false,
    });
  });

  it('starts one process for all of them', async () => {
    const { quickWrite } = await watching();
    void quickWrite.front().catch(() => undefined);
    void quickWrite.focus().catch(() => undefined);
    expect(processes).toHaveLength(1);
  });

  it('carry the reason of a refusal', async () => {
    const { quickWrite, child } = await watching();
    const typed = quickWrite.insert(4, 'hello');
    expect(child.asked('insert')).toMatchObject({ pid: 4, text: 'hello' });
    child.say({ id: child.asked('insert').id, ok: false, code: 'secure', error: 'A password.' });
    await expect(typed).rejects.toMatchObject({ code: 'secure', message: 'A password.' });
  });

  it('time out, and an answer that comes late is not taken for the next one', async () => {
    const { quickWrite, child } = await watching();
    const slow = quickWrite.focus();
    const told = expect(slow).rejects.toMatchObject({ code: 'slow' });
    const late = child.asked('focus').id;
    await vi.advanceTimersByTimeAsync(5_000);
    await told;
    const next = quickWrite.focus();
    child.say({ id: late, ok: true, focus: { pid: 1, app: 'Old' } });
    child.answer('focus', { focus: { pid: 2, app: 'New' } });
    expect(await next).toMatchObject({ pid: 2, app: 'New' });
  });

  it('wait as long as a person takes to answer a question', async () => {
    const { quickWrite, child } = await watching();
    const answer = quickWrite.ask('Read?', 'detail', ['Not Now', 'Read Once']);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    child.answer('ask', { answer: 1 });
    expect(await answer).toBe(1);
    const closed = quickWrite.ask('Read?', 'detail', ['Not Now']);
    child.answer('ask', { answer: -1 });
    expect(await closed).toBeNull();
  });

  it('bring back the text of a window with what that window was', async () => {
    const { quickWrite, child } = await watching();
    const read = quickWrite.windowText(8_000);
    child.answer('windowText', { focus: { pid: 4, app: 'Notes' }, text: 'words' });
    expect(await read).toMatchObject({ focus: { pid: 4 }, text: 'words' });
    const nameless = quickWrite.windowText(8_000);
    child.answer('windowText', { text: 'words' });
    expect(await nameless).toEqual({ focus: null, text: 'words' });
  });
});

describe('what the listener reports', () => {
  it('reaches the shell, with only the keys that are known', async () => {
    const { child } = await watching();
    child.say({ event: 'keys', held: ['fn', 'left-shift'] });
    child.say({ event: 'other' });
    child.say({ event: 'escape' });
    child.say({ event: 'heard', text: 'hel' });
    expect(events.keys).toHaveBeenCalledExactlyOnceWith(['fn']);
    expect(events.otherKey).toHaveBeenCalledOnce();
    expect(events.escape).toHaveBeenCalledOnce();
    expect(events.heard).toHaveBeenCalledExactlyOnceWith('hel');
  });

  it('says when macOS took the permission away, without starting again', async () => {
    const { child } = await watching();
    child.say({ event: 'lost-permission' });
    expect(events.refused).toHaveBeenCalledOnce();
    expect(events.lost).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(processes).toHaveLength(1);
  });

  it('reads a field that says little as unknown and never as open', () => {
    expect(readFocus({ pid: 4 })).toEqual({
      app: 'this app',
      pid: 4,
      bundleId: null,
      secure: false,
      browser: false,
      editable: 'unknown',
      terminal: false,
      window: null,
      address: null,
      selection: '',
      selectionCut: false,
      before: null,
      after: null,
    });
    expect(readFocus({ pid: 4, browser: true, before: '', after: 'x' })).toMatchObject({
      browser: true,
      before: '',
      after: 'x',
    });
    expect(readFocus({ app: 'Notes' })).toBeNull();
    expect(readFocus(null)).toBeNull();
    expect(readHeldKeys('fn')).toEqual([]);
  });
});

describe('a helper that stops by itself', () => {
  it('fails what was waiting, says so, and listens again for the same keys', async () => {
    const { quickWrite, child } = await watching(['right-command', 'right-option']);
    const waiting = expect(quickWrite.focus()).rejects.toMatchObject({ code: 'stopped' });
    child.emit('exit');
    child.emit('error', new Error('twice'));
    await waiting;
    expect(events.lost).toHaveBeenCalledOnce();
    expect(processes).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(500);
    expect(processes).toHaveLength(2);
    expect(latest().asked('watch')).toMatchObject({ keys: ['right-command', 'right-option'] });
    expect(events.back).not.toHaveBeenCalled();
    latest().answer('watch');
    await vi.advanceTimersByTimeAsync(0);
    expect(events.back).toHaveBeenCalledOnce();
  });

  it('gives back the sound it had muted, on the device it muted', async () => {
    const { quickWrite, child } = await watching();
    quickWrite.mute();
    child.answer('mute', { device: 73 });
    await vi.advanceTimersByTimeAsync(0);
    child.emit('exit');
    expect(processes).toHaveLength(2);
    expect(latest().sent).toEqual([{ id: 0, action: 'unmute', device: 73 }]);
    expect(latest().closed).toBe(true);
  });

  it('leaves the sound alone when it was already given back or never taken', async () => {
    const { quickWrite, child } = await watching();
    quickWrite.mute();
    child.answer('mute', { device: 73 });
    quickWrite.unmute();
    child.answer('unmute');
    await vi.advanceTimersByTimeAsync(0);
    child.emit('exit');
    expect(processes).toHaveLength(1);
  });

  it('is not started for ever', async () => {
    const { child } = await watching();
    child.emit('exit');
    for (const delay of [500, 2_000, 10_000]) {
      const before = processes.length;
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(processes).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(processes).toHaveLength(before + 1);
      latest().emit('exit');
    }
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(processes).toHaveLength(4);
  });

  it('is started again with every key off, because the shortcut needs Escape', async () => {
    const { quickWrite, child } = await watching([]);
    const listening = quickWrite.listening();
    child.answer('listening', { listening: true });
    expect(await listening).toBe(true);
    child.emit('exit');
    await vi.advanceTimersByTimeAsync(500);
    expect(processes).toHaveLength(2);
    expect(latest().asked('watch')).toMatchObject({ keys: [] });
  });
});

describe('turning it off', () => {
  it('closes the input, fails what was waiting and starts nothing again', async () => {
    const { quickWrite, child } = await watching();
    const waiting = expect(quickWrite.focus()).rejects.toMatchObject({ code: 'stopped' });
    quickWrite.stop();
    await waiting;
    expect(child.closed).toBe(true);
    child.emit('exit');
    child.say({ event: 'escape' });
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(processes).toHaveLength(1);
    expect(events.lost).not.toHaveBeenCalled();
    expect(events.escape).not.toHaveBeenCalled();
  });

  it('forgets a restart that was on its way', async () => {
    const { quickWrite, child } = await watching();
    child.emit('exit');
    quickWrite.stop();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(processes).toHaveLength(1);
  });

  it('starts no process to put things back that nothing changed', async () => {
    const quickWrite = helper();
    quickWrite.wantEscape(false);
    quickWrite.unmute();
    quickWrite.cancelSpeech();
    expect(await quickWrite.listening()).toBe(false);
    expect(processes).toEqual([]);
  });
});
