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
/** What the clipboard holds, by type; the system's picker writes here when Control is held. */
let copied: Record<string, string> = {};
let copiedCanBeRead = true;
const written = vi.fn();
vi.mock('electron', () => ({
  app,
  clipboard: {
    read: async () => {
      if (!copiedCanBeRead) throw new Error('the clipboard is busy');
      const held = { ...copied };
      return Object.keys(held).length === 0
        ? []
        : [
            {
              types: Object.keys(held),
              getType: async (type: string) => new Blob([copied[type] ?? 'gone'], { type }),
            },
          ];
    },
    clear: () => {
      copied = {};
    },
    write: async (items: { parts: Record<string, Blob> }[]) => {
      written();
      copied = {};
      for (const [type, blob] of Object.entries(items[0]?.parts ?? {})) {
        copied[type] = await blob.text();
      }
    },
  },
  ClipboardItem: class {
    constructor(readonly parts: Record<string, Blob>) {}
  },
  nativeImage: {},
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
  copied = {};
  copiedCanBeRead = true;
  written.mockClear();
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

  it.each([
    ['text and a picture', { 'text/plain': 'my words', 'image/png': 'my picture' }],
    ['files', { 'text/uri-list': 'file:///tmp/report.pdf' }],
    ['nothing', {}],
  ])(
    'attaches what Control sent to the clipboard, and puts back a copy of %s',
    async (_name, before) => {
      copied = { ...before };
      const picked = pickScreenArea();
      await opened();
      copied = { 'image/png': 'area' };
      picker.emit('close', 0);
      await expect(picked).resolves.toEqual({ kind: 'picture', png: Buffer.from('area') });
      expect(copied).toEqual(before);
    },
  );

  it('says when what the person had copied could not be put back', async () => {
    copiedCanBeRead = false;
    const picked = pickScreenArea();
    await opened();
    copiedCanBeRead = true;
    copied = { 'image/png': 'area' };
    picker.emit('close', 0);
    await expect(picked).resolves.toEqual({
      kind: 'picture',
      png: Buffer.from('area'),
      replacedCopy: true,
    });
  });

  it('leaves a copied picture alone after Escape', async () => {
    copied = { 'image/png': 'my picture' };
    const picked = pickScreenArea();
    await opened();
    picker.emit('close', 1);
    await expect(picked).resolves.toEqual({ kind: 'cancelled' });
    expect(written).not.toHaveBeenCalled();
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
