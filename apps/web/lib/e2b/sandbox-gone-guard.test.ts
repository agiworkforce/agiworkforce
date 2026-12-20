import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  FileNotFoundError,
  NotFoundError,
  SandboxUnreachableError as SdkSandboxUnreachableError,
  TimeoutError,
} from '@e2b/code-interpreter';
import { describe, expect, it, vi } from 'vitest';
import {
  guardGoneSandbox,
  isSandboxGone,
  SANDBOX_ENDED_MESSAGE,
  SandboxEndedError,
} from './sandbox-gone-guard';

class SandboxNotRunningError extends Error {
  constructor() {
    super('The sandbox was not found: The sandbox was killed or reached its timeout.');
    this.name = 'SandboxNotRunningError';
  }
}

/** The client's error for a sandbox it could not reach and did not confirm stopped. */
class SandboxUnreachableError extends Error {
  constructor() {
    super(
      'stream ended: The sandbox could not be reached and its state is unknown, it may have been killed or reached its timeout, or the connection to it was lost.',
    );
    this.name = 'SandboxUnreachableError';
  }
}

function namedError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

function fakeSandbox() {
  const write = vi.fn(async (_path: string): Promise<string> => {
    throw new SandboxNotRunningError();
  });
  const run = vi.fn(async (command: string) => `ran ${command}`);
  return { sandbox: { sandboxId: 'sbx-1', files: { write }, commands: { run } }, write, run };
}

describe('guardGoneSandbox', () => {
  it('releases a gone sandbox once and fails every later call without asking it again', async () => {
    const { sandbox, write, run } = fakeSandbox();
    const release = vi.fn(async () => undefined);
    const guarded = guardGoneSandbox(sandbox, release);

    await expect(guarded.files.write('/home/user/j1-temp.xlsx')).rejects.toBeInstanceOf(
      SandboxEndedError,
    );
    await expect(guarded.commands.run('ls')).rejects.toThrow(SANDBOX_ENDED_MESSAGE);
    await expect(guarded.files.write('/again')).rejects.toBeInstanceOf(SandboxEndedError);

    expect(release).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it('lets other errors and plain values through untouched', async () => {
    const boom = new Error('disk full');
    const sandbox = {
      sandboxId: 'sbx-2',
      files: {
        write: vi.fn(async () => {
          throw boom;
        }),
      },
    };
    const release = vi.fn(async () => undefined);
    const guarded = guardGoneSandbox(sandbox, release);

    expect(guarded.sandboxId).toBe('sbx-2');
    await expect(guarded.files.write()).rejects.toBe(boom);
    expect(release).not.toHaveBeenCalled();
  });

  it('keeps a sandbox the client could not reach and did not confirm stopped, and asks it again', async () => {
    const unreachable = new SandboxUnreachableError();
    const run = vi
      .fn<(command: string) => Promise<string>>()
      .mockRejectedValueOnce(unreachable)
      .mockResolvedValueOnce('ran ls');
    const release = vi.fn(async () => undefined);
    const guarded = guardGoneSandbox({ sandboxId: 'sbx-3', commands: { run } }, release);

    await expect(guarded.commands.run('ls')).rejects.toBe(unreachable);
    await expect(guarded.commands.run('ls')).resolves.toBe('ran ls');

    expect(release).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('keeps a sandbox when a file in it is missing, whatever the path is called', async () => {
    const missing = namedError('FileNotFoundError', 'File /home/user/sandbox was not found');
    const read = vi.fn(async (_path: string): Promise<string> => {
      throw missing;
    });
    const release = vi.fn(async () => undefined);
    const guarded = guardGoneSandbox({ sandboxId: 'sbx-5', files: { read } }, release);

    await expect(guarded.files.read('/home/user/sandbox')).rejects.toBe(missing);
    await expect(guarded.files.read('/home/user/sandbox')).rejects.toBe(missing);

    expect(release).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([
    namedError(
      'SandboxNotRunningError',
      'stream ended: The sandbox was killed or reached its end of life while the request was in flight.',
    ),
    namedError(
      'TimeoutError',
      'The sandbox was not found: This error is likely due to sandbox timeout.',
    ),
    namedError('NotFoundError', 'The sandbox sbx-4 was not found'),
    namedError('SandboxError', '502: sandbox "sbx-4" was not found'),
  ])('releases a sandbox confirmed stopped: $name', async (stopped) => {
    const run = vi.fn(async (_command: string): Promise<string> => {
      throw stopped;
    });
    const release = vi.fn(async () => undefined);
    const guarded = guardGoneSandbox({ sandboxId: 'sbx-4', commands: { run } }, release);

    await expect(guarded.commands.run('ls')).rejects.toBeInstanceOf(SandboxEndedError);
    await expect(guarded.commands.run('ls')).rejects.toBeInstanceOf(SandboxEndedError);

    expect(release).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

/**
 * The code interpreter's own sentences, read from the installed package so a
 * reworded SDK fails here instead of silently changing what is kept.
 */
function installedInterpreterText(): string {
  return readFileSync(createRequire(import.meta.url).resolve('@e2b/code-interpreter'), 'utf8');
}

function killedMidRequestSentence(): string {
  const match =
    /TimeoutError\("(The sandbox was killed while the request was in progress[^"]*)"\)/.exec(
      installedInterpreterText(),
    );
  if (!match?.[1]) throw new Error('the code interpreter no longer raises the killed sentence');
  return match[1];
}

describe('isSandboxGone, read against the installed SDK', () => {
  it.each([
    [
      'the 502 TimeoutError that only guesses at a timeout',
      () =>
        new TimeoutError(
          "Bad Gateway: This error is likely due to sandbox timeout. You can modify the sandbox timeout by passing 'timeoutMs' when starting the sandbox or calling '.setTimeout' on the sandbox with the desired timeout.",
        ),
    ],
    [
      'a request timeout',
      () =>
        new TimeoutError(
          "Request timed out, the 'requestTimeoutMs' option can be used to increase this timeout",
        ),
    ],
    [
      'an execution timeout',
      () =>
        new TimeoutError(
          "Execution timed out, the 'timeoutMs' option can be used to increase this timeout",
        ),
    ],
    [
      // Sandbox.isRunning() answers false for any 502 from the health endpoint,
      // the proxy's 'port is not open' for a running sandbox included, so this
      // sentence can follow a sandbox that is still running.
      'the code interpreter TimeoutError raised after isRunning() said false',
      () => new TimeoutError(killedMidRequestSentence()),
    ],
    [
      'an unreachable sandbox carrying the killed sentence',
      () => new SdkSandboxUnreachableError(killedMidRequestSentence()),
    ],
    [
      'the unreachable sandbox the SDK cannot confirm stopped',
      () =>
        new SdkSandboxUnreachableError(
          'stream ended: The sandbox could not be reached and its state is unknown, it may have been killed or reached its timeout, or the connection to it was lost.',
        ),
    ],
    ['a plain NotFoundError naming a sandbox', () => new NotFoundError('Sandbox sbx-8 not found')],
    ['a missing file naming a sandbox', () => new FileNotFoundError('Sandbox sbx-8 not found')],
  ])('keeps the sandbox for %s', async (_label, build) => {
    const error = build();
    expect(isSandboxGone(error)).toBe(false);

    const run = vi.fn(async (_command: string): Promise<string> => {
      throw error;
    });
    const release = vi.fn(async () => undefined);
    const guarded = guardGoneSandbox({ sandboxId: 'sbx-8', commands: { run } }, release);
    await expect(guarded.commands.run('ls')).rejects.toBe(error);
    expect(release).not.toHaveBeenCalled();
  });
});
