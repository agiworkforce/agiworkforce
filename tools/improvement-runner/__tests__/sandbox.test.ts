import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { RunResult } from '../src/process.ts';
import { checkSandbox, openSandbox, platformSandbox, seatbeltProfile } from '../src/sandbox.ts';
import type { Sandbox } from '../src/sandbox.ts';
import { createFolder } from '../src/workspace.ts';
import type { TaskFolder } from '../src/workspace.ts';
import type { Runner } from '../src/task.ts';

import { closeWorlds, createWorld, RUNNER_TOKEN } from './world.ts';

const never = new AbortController().signal;

let confined = false;
beforeAll(async () => {
  const { config, source, root } = await (await createWorld()).runner();
  confined = (await checkSandbox(config, source, root, never)).sandbox !== null;
  await closeWorlds();
});
afterEach(closeWorlds);

async function open(): Promise<{ sandbox: Sandbox; folder: TaskFolder; runner: Runner }> {
  const runner = await (await createWorld()).runner();
  const folder = await createFolder(runner.root, 'task');
  mkdirSync(folder.tree);
  return { sandbox: runner.sandbox, folder, runner };
}

function inside(sandbox: Sandbox, workspace: TaskFolder, script: string): Promise<RunResult> {
  return sandbox.run('sh', ['-c', script], {
    workspace,
    cwd: workspace.tree,
    signal: never,
    timeoutMs: 20_000,
  });
}

/** Kernels that hold back user namespaces cannot run these; the runner then refuses to start. */
describe.runIf(process.platform === 'linux')('a check on Linux', () => {
  it('is confined on this machine', () => {
    // Fails where the machine should offer it, so a sandbox that quietly went away is noticed.
    if (process.env['CI']) return;
    expect(confined).toBe(true);
  });

  it('can write its own copy and nothing else', async (context) => {
    if (!confined) return context.skip();
    const { sandbox, folder, runner } = await open();
    // Real places, so a hole shows, and names of their own, so a hole leaves nothing behind.
    const name = `agi-escape-${randomUUID()}`;
    const places = [
      join(runner.root, name),
      join(runner.config.repository, name),
      join(homedir(), name),
      join('/var/tmp', name),
    ];
    const attempts = places.map((place) => `echo escaped > ${place}`).join('; ');
    try {
      const result = await inside(
        sandbox,
        folder,
        `echo a > made; echo b > /tmp/made; echo c > "$HOME/made"
         ${attempts}
         umount "$HOME"; mount -o remount,bind,rw /; ${attempts}
         unshare --user --map-root-user --mount sh -c 'umount "$HOME"; mount -o remount,bind,rw /; ${attempts}'
         true`,
      );
      expect(result.exitCode).toBe(0);
      expect(readFileSync(join(folder.tree, 'made'), 'utf8')).toBe('a\n');
      expect(readFileSync(join(folder.temporary, 'made'), 'utf8')).toBe('b\n');
      expect(readFileSync(join(folder.home, 'made'), 'utf8')).toBe('c\n');
      expect(places.filter((place) => existsSync(place))).toEqual([]);
    } finally {
      for (const place of places) rmSync(place, { force: true });
    }
  });

  it('sees no credential, no home folder, no clone and no other process', async (context) => {
    if (!confined) return context.skip();
    const { folder, runner } = await open();
    // This repository stands in for the clone, because it is not in a temporary folder.
    const clone = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '');
    const sandbox = platformSandbox({ ...runner.config, repository: clone }, runner.source)!;
    const result = await inside(
      sandbox,
      folder,
      `umount "$HOME" ${clone}
       env; ls -A ${clone} | sed 's/^/clone:/'; ls -A "$HOME" | sed 's/^/home:/'
       cat /proc/[0-9]*/environ 2>/dev/null | tr '\\0' '\\n'; ls -d /proc/[0-9]* | wc -l`,
    );
    expect(result.stdout).not.toContain(RUNNER_TOKEN);
    expect(result.stdout).not.toContain('IMPROVEMENT_');
    expect(result.stdout).not.toContain('clone:');
    const home = [...result.stdout.matchAll(/^home:(.*)$/gm)].map((row) => row[1]);
    expect(home.filter((name) => !['.cargo', '.rustup', '.nvm', '.local'].includes(name!))).toEqual(
      [],
    );
    expect(Number(result.stdout.trim().split('\n').at(-1))).toBeLessThan(10);
  });

  it('reaches no network, and still has loopback for servers of its own', async (context) => {
    if (!confined) return context.skip();
    const { sandbox, folder } = await open();
    writeFileSync(
      join(folder.tree, 'net.cjs'),
      `const net = require('node:net');
       const say = (word) => console.log(word);
       net.connect({ host: '1.1.1.1', port: 443, timeout: 2000 })
         .on('connect', () => say('escaped')).on('error', () => say('blocked'))
         .on('timeout', () => say('escaped'));
       const server = net.createServer((socket) => socket.end()).listen(0, '127.0.0.1', () =>
         net.connect(server.address().port, '127.0.0.1').on('connect', () => { say('loopback'); server.close(); })
           .on('error', () => { say('no loopback'); server.close(); }));`,
    );
    const result = await sandbox.run(process.execPath, ['net.cjs'], {
      workspace: folder,
      cwd: folder.tree,
      signal: never,
      timeoutMs: 20_000,
    });
    expect(result.stdout.trim().split('\n').sort()).toEqual(['blocked', 'loopback']);
  });

  it('leaves the shared package store alone', async (context) => {
    if (!confined) return context.skip();
    const { sandbox, folder } = await open();
    const store = join(folder.tree, 'node_modules', '.pnpm');
    mkdirSync(store, { recursive: true });
    writeFileSync(join(store, 'shared.js'), 'good');
    const result = await inside(
      sandbox,
      folder,
      'echo bad > node_modules/.pnpm/shared.js; echo cache > node_modules/.cache',
    );
    expect(result.exitCode).toBe(0);
    expect(readFileSync(join(store, 'shared.js'), 'utf8')).toBe('good');
  });

  it('dies with everything it started when the time is over', async (context) => {
    if (!confined) return context.skip();
    const { sandbox, folder } = await open();
    const mark = `sleep 300.${process.pid}`;
    const result = await sandbox.run('sh', ['-c', `setsid ${mark} & ${mark}`], {
      workspace: folder,
      cwd: folder.tree,
      signal: never,
      timeoutMs: 1_000,
    });
    expect(result.timedOut).toBe(true);
    const running = execFileSync('ps', ['-eo', 'stat=,args='], { encoding: 'utf8' })
      .split('\n')
      .filter((row) => row.includes(mark) && !row.startsWith('Z'));
    expect(running).toEqual([]);
  });

  it('does not pass off a sandbox that never started as a failed check', async (context) => {
    if (!confined) return context.skip();
    const { sandbox, folder } = await open();
    await expect(
      sandbox.run('sh', ['-c', 'true'], {
        workspace: folder,
        cwd: join(folder.tree, 'not-there'),
        signal: never,
        timeoutMs: 5_000,
      }),
    ).rejects.toThrow(/could not be set up/);
  });
});

describe('a machine without a sandbox', () => {
  it('runs no checks unless the operator said so', async () => {
    const { config, source, root } = await (await createWorld()).runner();
    // Without unshare on the path there is nothing to build a sandbox with.
    const bare = { ...source, PATH: '/nonexistent' };
    if (process.platform !== 'linux') return;
    const strict = { ...config, allowUnsandboxed: false };
    await expect(openSandbox(strict, bare, root, never)).rejects.toThrow(/cannot be confined/);
    expect((await openSandbox(config, bare, root, never)).kind).toBe('none');
  });
});

describe('the macOS profile', () => {
  const profile = seatbeltProfile({
    tree: '/private/tmp/t/tree',
    folder: '/private/tmp/t',
    home: '/Users/a"b',
    clone: '/Users/a/clone',
    kept: ['/Users/a/.nvm'],
  });

  it('denies the network, every write and the home folder, then opens the copy', () => {
    const lines = profile.split('\n');
    const at = (part: string) => lines.findIndex((line) => line.includes(part));
    expect(at('(deny network*)')).toBeGreaterThan(at('(allow default)'));
    // The last rule that matches wins, so the openings have to follow the refusals.
    expect(at('(allow file-write* (subpath "/private/tmp/t/tree")')).toBeGreaterThan(
      at('(deny file-write*)'),
    );
    expect(at('(allow file-read-data')).toBeGreaterThan(at('(deny file-read-data'));
    expect(at('node_modules/.pnpm')).toBe(lines.length - 1);
    expect(profile).not.toContain('(allow network');
  });

  it('cannot be broken out of by a folder name', () => {
    expect(profile).toContain('(subpath "/Users/a\\"b")');
  });
});
