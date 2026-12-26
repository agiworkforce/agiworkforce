import { EventEmitter } from 'node:events';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ChildProcess = typeof import('node:child_process');

class Picker extends EventEmitter {
  kill = vi.fn(() => {
    queueMicrotask(() => this.emit('close', null));
    return true;
  });
}

let picker = new Picker();
let file = '';
const spawn = vi.fn((_command: string, args: string[]) => {
  file = args.at(-1) ?? '';
  return picker;
});
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<ChildProcess>()),
  spawn: (command: string, args: string[]) => spawn(command, args),
}));

const held = new Map<string, () => void>();
const app = new EventEmitter();
vi.mock('electron', () => ({
  app,
  globalShortcut: {
    register: (key: string, run: () => void) => {
      held.set(key, run);
      return true;
    },
    unregister: (key: string) => held.delete(key),
  },
}));

const { pickScreenArea } = await import('../areaPicker');

const platform = process.platform;
const runOn = (value: NodeJS.Platform): void => {
  Object.defineProperty(process, 'platform', { value });
};

async function opened(): Promise<void> {
  await vi.waitFor(() => expect(held.has('Return')).toBe(true));
}

beforeEach(() => {
  picker = new Picker();
  spawn.mockClear();
  held.clear();
  file = '';
  runOn('darwin');
});

afterEach(() => {
  runOn(platform);
  expect(held.size).toBe(0);
  expect(app.listenerCount('will-quit')).toBe(0);
  if (file !== '') expect(existsSync(path.dirname(file))).toBe(false);
});

describe('picking what to capture', () => {
  it('gives the picture the macOS picker saved, and keeps no copy on disk', async () => {
    const picked = pickScreenArea();
    await opened();
    expect(spawn).toHaveBeenCalledWith('/usr/sbin/screencapture', ['-i', '-x', file]);
    writeFileSync(file, 'area');
    picker.emit('close', 0);
    await expect(picked).resolves.toEqual({ kind: 'picture', png: Buffer.from('area') });
  });

  it('is cancelled when Escape leaves no picture', async () => {
    const picked = pickScreenArea();
    await opened();
    picker.emit('close', 1);
    await expect(picked).resolves.toEqual({ kind: 'cancelled' });
  });

  it('ends the picker for the whole display on Return', async () => {
    const picked = pickScreenArea();
    await opened();
    held.get('Return')?.();
    await expect(picked).resolves.toEqual({ kind: 'whole-display' });
    expect(picker.kill).toHaveBeenCalledTimes(1);
  });

  it('takes the whole display when the picker cannot start', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const picked = pickScreenArea();
    await opened();
    picker.emit('error', new Error('ENOENT'));
    await expect(picked).resolves.toEqual({ kind: 'whole-display' });
  });

  it('takes the whole display where the system has no picker to borrow', async () => {
    runOn('win32');
    await expect(pickScreenArea()).resolves.toEqual({ kind: 'whole-display' });
    expect(spawn).not.toHaveBeenCalled();
  });

  it('closes the picker and removes its file when the app quits', async () => {
    const picked = pickScreenArea();
    await opened();
    writeFileSync(file, 'half');
    app.emit('will-quit');
    expect(picker.kill).toHaveBeenCalled();
    await expect(picked).resolves.toEqual({ kind: 'cancelled' });
  });
});
