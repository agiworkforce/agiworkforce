import { describe, expect, it, vi } from 'vitest';
import type { E2BExecutor } from '@/lib/e2b/types';
import { EDIT_FILE_TOOL, WRITE_FILE_TOOL } from '@/lib/e2b/execution-tool-names';
import {
  CHECKPOINT_MAX_BYTES,
  captureStepCheckpoint,
  restoreStepCheckpoint,
  type CloudCodeStepCheckpoint,
} from '../cloud-code-step-checkpoint';

const WORKSPACE = '/home/user';

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function sandbox(files: Record<string, Uint8Array>, overrides: Partial<E2BExecutor> = {}) {
  const writeFile = vi.fn(async () => ({ ok: true, output: '' }));
  const removeFile = vi.fn(async () => ({ ok: true, output: '' }));
  const executor = {
    readFileBytes: vi.fn(async (path: string) => files[path] ?? null),
    runCommand: vi.fn(async ({ command }: { command: string }) => {
      const path = /\[ -e '([^']*)' \]/.exec(command)?.[1] ?? '';
      const stdout = path in files ? 'agi-file-present\n' : 'agi-file-absent\n';
      return { ok: true, output: stdout, stdout, stderr: '', exitCode: 0 };
    }),
    writeFile,
    removeFile,
    ...overrides,
  } as unknown as E2BExecutor;
  return { executor, writeFile, removeFile };
}

describe('captureStepCheckpoint', () => {
  it('records that a file written by the step did not exist', async () => {
    const { executor } = sandbox({});

    expect(
      await captureStepCheckpoint(executor, WORKSPACE, WRITE_FILE_TOOL, {
        path: 'hello.py',
        content: 'x',
      }),
    ).toEqual({ path: 'hello.py', existed: false });
  });

  it('keeps the text a write or an edit is about to replace', async () => {
    const { executor } = sandbox({ '/home/user/src/a.ts': bytes('old\n') });

    for (const tool of [WRITE_FILE_TOOL, EDIT_FILE_TOOL]) {
      expect(await captureStepCheckpoint(executor, WORKSPACE, tool, { path: 'src/a.ts' })).toEqual({
        path: 'src/a.ts',
        existed: true,
        content: 'old\n',
      });
    }
  });

  it('skips a file that is binary or past the size bound, and says why', async () => {
    const { executor } = sandbox({
      '/home/user/logo.png': new Uint8Array([0x89, 0x50, 0x00, 0xff]),
      '/home/user/notes-utf16.txt': bytes('a\u0000b\u0000'),
      '/home/user/big.txt': new Uint8Array(CHECKPOINT_MAX_BYTES + 1).fill(97),
    });

    expect(
      await captureStepCheckpoint(executor, WORKSPACE, WRITE_FILE_TOOL, { path: 'logo.png' }),
    ).toEqual({ path: 'logo.png', skipped: 'binary' });
    // Stored without its NULs, undo would put back a different file.
    expect(
      await captureStepCheckpoint(executor, WORKSPACE, WRITE_FILE_TOOL, {
        path: 'notes-utf16.txt',
      }),
    ).toEqual({ path: 'notes-utf16.txt', skipped: 'binary' });
    expect(
      await captureStepCheckpoint(executor, WORKSPACE, WRITE_FILE_TOOL, { path: 'big.txt' }),
    ).toEqual({ path: 'big.txt', skipped: 'oversized' });
  });

  it('does not take an unreadable file for a missing one', async () => {
    const { executor } = sandbox({}, {
      readFileBytes: vi.fn(async () => null),
      runCommand: vi.fn(async () => ({
        ok: true,
        output: '',
        stdout: '',
        stderr: '',
        exitCode: 0,
      })),
    } as never);

    expect(
      await captureStepCheckpoint(executor, WORKSPACE, WRITE_FILE_TOOL, { path: 'locked.txt' }),
    ).toEqual({ path: 'locked.txt', skipped: 'unreadable' });
  });

  it('captures nothing for a tool that writes no file or a path outside the workspace', async () => {
    const { executor } = sandbox({});

    expect(
      await captureStepCheckpoint(executor, WORKSPACE, 'run_command', { command: 'ls' }),
    ).toBeNull();
    expect(
      await captureStepCheckpoint(executor, WORKSPACE, WRITE_FILE_TOOL, { path: '../etc/passwd' }),
    ).toBeNull();
    expect(
      await captureStepCheckpoint(executor, WORKSPACE, WRITE_FILE_TOOL, { path: '/etc/passwd' }),
    ).toBeNull();
  });
});

describe('restoreStepCheckpoint', () => {
  it('undoes a new file by deleting it', async () => {
    const { executor, removeFile, writeFile } = sandbox({
      '/home/user/hello.py': bytes('print(1)'),
    });
    const checkpoint: CloudCodeStepCheckpoint = { path: 'hello.py', existed: false };

    await restoreStepCheckpoint(executor, WORKSPACE, checkpoint);

    expect(removeFile).toHaveBeenCalledWith('/home/user/hello.py');
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('undoes an overwrite by writing the earlier text back', async () => {
    const { executor, removeFile, writeFile } = sandbox({ '/home/user/a.ts': bytes('new') });

    await restoreStepCheckpoint(executor, WORKSPACE, {
      path: 'a.ts',
      existed: true,
      content: 'old\n',
    });

    expect(writeFile).toHaveBeenCalledWith({ path: '/home/user/a.ts', content: 'old\n' });
    expect(removeFile).not.toHaveBeenCalled();
  });

  it('refuses a file whose earlier state was not kept', async () => {
    const { executor, removeFile, writeFile } = sandbox({});

    await expect(
      restoreStepCheckpoint(executor, WORKSPACE, { path: 'logo.png', skipped: 'binary' }),
    ).rejects.toThrow(/cannot be undone/);
    expect(removeFile).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('reports a delete or a write the sandbox refused', async () => {
    const { executor } = sandbox({}, {
      removeFile: vi.fn(async () => ({ ok: false, output: '', error: 'denied' })),
    } as never);

    await expect(
      restoreStepCheckpoint(executor, WORKSPACE, { path: 'hello.py', existed: false }),
    ).rejects.toThrow(/hello\.py/);
  });
});
