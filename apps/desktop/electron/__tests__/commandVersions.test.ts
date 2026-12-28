import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import type { WorkspaceRoot } from '@agiworkforce/local-runtime-contract';
import {
  configureCommandVersions,
  earlierVersionsSentence,
  filesNamedByCommand,
  keepBeforeCommand,
  settleCommandVersions,
  type NamedFiles,
} from '../runtime/commandVersions';
import { runShellCommand, startBackgroundCommand } from '../runtime/shellService';
import { detectShellSandbox } from '../runtime/shellSandbox';

const POSIX = process.platform !== 'win32';

let base: string;
let project: string;
let store: string;
let bin: string;
let trash: ReturnType<typeof vi.fn<(file: string) => Promise<void>>>;

const write = async (name: string, text: string) => {
  const file = path.join(project, name);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
};

beforeEach(async () => {
  base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'agi-command-versions-')));
  [project, store, bin] = ['project', 'store', 'bin'].map((name) => path.join(base, name)) as [
    string,
    string,
    string,
  ];
  await fs.mkdir(project);
  await fs.mkdir(bin);
  trash = vi.fn(async (file: string) => fs.rename(file, path.join(bin, path.basename(file))));
  await configureCommandVersions({ folder: store, trash });
});

afterEach(async () => {
  await configureCommandVersions(null);
  await fs.rm(base, { recursive: true, force: true });
});

async function inTrash(folder = bin, below = ''): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
    const name = below + entry.name.replace(/\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d/, 'TIME');
    const absolute = path.join(folder, entry.name);
    if (entry.isDirectory()) Object.assign(found, await inTrash(absolute, `${name}/`));
    else found[name] = await fs.readFile(absolute, 'utf8');
  }
  return found;
}

const named = async (...args: string[]) =>
  (await filesNamedByCommand(args, project, project))!.files.map((file) =>
    path.relative(project, file),
  );

describe('the files a command names', () => {
  beforeEach(async () => {
    await write('log.txt', 'one');
    await write('notes/a.md', 'a');
    await write('notes/deep/b.md', 'b');
  });

  it('are found as an argument, in an option and in a script handed to a shell', async () => {
    expect(await named('log.txt')).toEqual(['log.txt']);
    expect(await named('--out=log.txt')).toEqual(['log.txt']);
    expect(await named('-c', 'echo two >log.txt; true')).toEqual(['log.txt']);
    expect(await named(path.join(project, 'log.txt'), 'new.txt')).toEqual(['log.txt']);
    await write('my log.txt', 'one');
    expect(await named('my log.txt')).toContain('my log.txt');
    expect(await named('-c', 'rm "my log.txt"')).toContain('my log.txt');
  });

  it('are those of a folder it names, or that a pattern may match', async () => {
    const notes = ['notes/a.md', 'notes/deep/b.md'];
    expect((await named('-r', 'notes')).sort()).toEqual(notes);
    expect((await named('-c', 'rm notes/*.md')).sort()).toEqual(notes);
    expect((await named('-c', 'rm *.txt')).sort()).toEqual(['log.txt', ...notes]);
  });

  it('are never outside the approved folder, also not through a link', async () => {
    await fs.writeFile(path.join(base, 'outside.txt'), 'x');
    await fs.symlink(path.join(base, 'outside.txt'), path.join(project, 'link.txt'));
    expect(await named('../outside.txt', path.join(base, 'outside.txt'), 'link.txt')).toEqual([]);
  });

  it('leave out .git, node_modules and a folder with too many files, and say so', async () => {
    await write('.git/HEAD', 'ref');
    await write('node_modules/x/index.js', 'x');
    const all = await filesNamedByCommand(['.'], project, project);
    expect(all).toMatchObject({ partly: true });
    expect(all!.files).toHaveLength(3);

    await Promise.all(Array.from({ length: 301 }, (_, index) => write(`many/${index}`, '')));
    const many = await filesNamedByCommand(['many', 'log.txt'], project, project);
    expect(many!.files).toEqual([path.join(project, 'log.txt')]);
    expect(many!.partly).toBe(true);
  });
});

describe('the earlier versions of what a command changed', () => {
  const command = async (args: string[], change: () => Promise<unknown>) => {
    const kept = await keepBeforeCommand(await filesNamedByCommand(args, project, project));
    await change();
    await settleCommandVersions(kept);
  };

  it('go to the Trash as one folder when there are several, and what stayed does not', async () => {
    await write('notes/a.md', 'a');
    await write('notes/deep/b.md', 'b');
    await write('notes/same.md', 'same');
    await command(['notes'], async () => {
      await write('notes/a.md', 'changed');
      await fs.rm(path.join(project, 'notes/deep'), { recursive: true });
      await write('notes/same.md', 'same');
    });

    expect(await inTrash()).toEqual({
      [`Earlier versions (before ${PRODUCT_NAMES.desktop} command TIME)/notes/a.md`]: 'a',
      [`Earlier versions (before ${PRODUCT_NAMES.desktop} command TIME)/notes/deep/b.md`]: 'b',
    });
    expect(await fs.readdir(store)).toEqual([]);
  });

  it('are not kept of a file that only got another name, but of the one it replaced', async () => {
    await write('a.txt', 'a');
    await write('b.txt', 'b');
    await command(['a.txt', 'b.txt'], () =>
      fs.rename(path.join(project, 'a.txt'), path.join(project, 'b.txt')),
    );
    await write('notes/c.md', 'c');
    await command(['notes', 'moved'], () =>
      fs.rename(path.join(project, 'notes'), path.join(project, 'moved')),
    );

    expect(await inTrash()).toEqual({
      [`b (before ${PRODUCT_NAMES.desktop} command TIME).txt`]: 'b',
    });
  });

  it('wait for the next start when the app ended first or the Trash did not take them', async () => {
    await write('log.txt', 'one');
    const kept = await keepBeforeCommand(await filesNamedByCommand(['log.txt'], project, project));
    await write('log.txt', 'two');
    trash.mockRejectedValueOnce(new Error('no Trash'));
    await settleCommandVersions(kept);
    expect(await inTrash()).toEqual({});

    await configureCommandVersions({ folder: store, trash });
    expect(await inTrash()).toEqual({
      [`log (before ${PRODUCT_NAMES.desktop} command TIME).txt`]: 'one',
    });
    expect(await fs.readdir(store)).toEqual([]);
  });
});

// llm-guardrail-allow: the command under test is run by sh, which Windows does not have.
describe.skipIf(!POSIX)('a command that runs in an approved folder', () => {
  const start = async (
    command: string,
    run: typeof runShellCommand | typeof startBackgroundCommand,
  ) => {
    const root: WorkspaceRoot = {
      id: 'r',
      path: project,
      name: 'project',
      grantedAtMs: 0,
      lastOpenedAtMs: 0,
    };
    const asked: NamedFiles[] = [];
    await run({
      runId: randomUUID(),
      root,
      relativePath: '',
      command,
      policy: { allow: [], deny: [] },
      sandbox: await detectShellSandbox(),
      approve: async (request) => {
        asked.push(request.named);
        return { approved: true, allowNetwork: false };
      },
      emit: () => undefined,
    });
    return asked;
  };

  it.each([
    ['answered', runShellCommand],
    ['kept running', startBackgroundCommand],
  ])('keeps the earlier version of a file it writes over once it has %s', async (_case, run) => {
    await write('log.txt', 'First line\n');
    const asked = await start('sh -c "echo Second line > log.txt"', run);

    expect(asked).toMatchObject([{ files: [path.join(project, 'log.txt')], partly: false }]);
    expect(await fs.readFile(path.join(project, 'log.txt'), 'utf8')).toBe('Second line\n');
    await vi.waitFor(
      async () =>
        expect(await inTrash()).toEqual({
          [`log (before ${PRODUCT_NAMES.desktop} command TIME).txt`]: 'First line\n',
        }),
      { timeout: 10_000 },
    );
  });
});

describe('what the question about a command says of earlier versions', () => {
  it('promises them only for what the command names', () => {
    expect(earlierVersionsSentence({ files: [], partly: false })).toBe(
      `${PRODUCT_NAMES.desktop} keeps no earlier version of a file this command changes or removes.`,
    );
    expect(earlierVersionsSentence({ files: ['/p/log.txt'], partly: false })).toBe(
      'If it changes or removes something it names in this folder, the earlier version goes to the Trash. No earlier version is kept of anything else it changes.',
    );
    expect(earlierVersionsSentence({ files: ['/p/log.txt'], partly: true })).toContain(
      'to the Trash, except .git, node_modules and what is too large to copy.',
    );
  });
});
