import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { run } from '../src/process.ts';
import { runTask } from '../src/task.ts';
import { sweepWorkspaces } from '../src/workspace.ts';

import {
  closeWorlds,
  createWorld,
  FIXED,
  git,
  GOOD_FIX,
  GOOD_TEST,
  reviewPasses,
  scriptedEngine,
  task,
  writes,
} from './world.ts';
import type { EngineStep, World } from './world.ts';

afterEach(closeWorlds);

/** An engine call that starts a process of its own and waits for it, as a real one does. */
function working(world: World, started: () => void): EngineStep {
  return async (request) => {
    const pids = join(world.folder, 'pids');
    const child = run('sh', ['-c', `sleep 300 & echo "$$ $!" > ${pids}; wait`], {
      cwd: request.cwd,
      env: { PATH: process.env['PATH'] ?? '' },
      signal: request.signal,
    });
    while (!existsSync(pids)) await new Promise((resolve) => setTimeout(resolve, 10));
    started();
    await child;
    return { output: FIXED };
  };
}

/** Children of the engine that still run. One that ended and waits to be collected does not. */
function alive(world: World): string[] {
  const pids = readFileSync(join(world.folder, 'pids'), 'utf8').trim().split(/\s+/);
  const { stdout } = spawnSync('ps', ['-o', 'pid=,stat=', '-p', pids.join(',')], {
    encoding: 'utf8',
  });
  return stdout.split('\n').filter((row) => row.trim() !== '' && !/\sZ/.test(row));
}

function expectEnded(world: World, reason: RegExp): void {
  expect(world.server.results).toHaveLength(1);
  expect(world.server.results[0]).toMatchObject({ outcome: 'failed', blocked: false });
  expect((world.server.results[0] as { reason: string }).reason).toMatch(reason);
  expect(alive(world)).toEqual([]);
  expect(git(world.remote, 'for-each-ref', '--format=%(refname:short)', 'refs/heads')).toBe('main');
}

describe('a task that has to stop', () => {
  it('kills what it started when the server says stop, and gives the copy back', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      working(world, () => {
        world.server.heartbeat = { stop: true, reason: 'The task was cancelled.' };
      }),
    ]);
    const runner = await world.runner(engine, {}, { heartbeatMs: 50 });
    await runTask(runner, task());
    expectEnded(world, /was cancelled/);
    expect(readdirSync(runner.root)).toEqual([]);
    expect(git(world.clone, 'worktree', 'list').split('\n')).toHaveLength(1);
  });

  it.each([404, 409])('stops when the lease was lost (%i)', async (status) => {
    const world = await createWorld();
    const engine = scriptedEngine([
      working(world, () => {
        world.server.heartbeatStatus = status;
      }),
    ]);
    await runTask(await world.runner(engine, {}, { heartbeatMs: 50 }), task());
    expectEnded(world, /no longer this runner/);
  });

  it('stops when the server is silent for as long as the lease lasts', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      working(world, () => {
        world.server.heartbeatStatus = 503;
      }),
    ]);
    const short = task({ leaseSeconds: 1 });
    await runTask(await world.runner(engine, {}, { heartbeatMs: 50 }), short);
    expectEnded(world, /could not be reached/);
  });

  it('goes on after one heartbeat that did not get through', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      async (request) => {
        world.server.heartbeatStatus = 503;
        await new Promise((resolve) => setTimeout(resolve, 200));
        world.server.heartbeatStatus = 200;
        return writes({ 'src/total.js': GOOD_FIX, 'src/total.test.js': GOOD_TEST })(request);
      },
      reviewPasses,
    ]);
    await runTask(await world.runner(engine, {}, { heartbeatMs: 50 }), task());
    expect(world.server.results[0]).toMatchObject({ outcome: 'fixed' });
  });

  it('stops when the runner is shut down', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([working(world, () => world.shutdown.abort())]);
    await runTask(await world.runner(engine), task());
    expectEnded(world, /shutting down/);
  });

  it('reports what was spent while it works', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      (request) => ({
        ...(writes({ 'src/total.js': GOOD_FIX, 'src/total.test.js': GOOD_TEST })(
          request,
        ) as object),
        costMicrousd: 250_000,
      }),
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        return { output: { findings: [] } };
      },
    ]);
    await runTask(await world.runner(engine, {}, { heartbeatMs: 50 }), task());
    expect(world.server.spent).toContain(250_000);
  });
});

describe('what a crashed runner left behind', () => {
  it('is swept, and the folder of a runner that still works is kept', async () => {
    const world = await createWorld();
    const runner = await world.runner();
    const left = join(runner.root, 'left', 'tree');
    git(world.clone, 'worktree', 'add', '--detach', '--quiet', left, 'main');
    writeFileSync(join(runner.root, 'left', 'owner'), '999999999');
    mkdirSync(join(runner.root, 'busy'));
    writeFileSync(join(runner.root, 'busy', 'owner'), String(process.ppid));

    await sweepWorkspaces(runner.root, runner.git, runner.log);

    expect(readdirSync(runner.root)).toEqual(['busy']);
    expect(git(world.clone, 'worktree', 'list').split('\n')).toHaveLength(1);
  });
});
