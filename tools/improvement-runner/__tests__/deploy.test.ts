import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { deploy } from '../src/deploy.ts';
import type { DeployTimes } from '../src/deploy.ts';
import type { Environment } from '../src/environment.ts';
import { watchOnce } from '../src/watch.ts';

import { startFakeProduction } from './fake-production.ts';
import type { FakeProduction } from './fake-production.ts';
import { closeWorlds, createWorld, git, GITHUB_TOKEN, RUNNER_TOKEN } from './world.ts';
import type { World } from './world.ts';

const QUICK: DeployTimes = {
  deployMs: 10_000,
  settleMs: 300,
  failedSettleMs: 100,
  rollbackMs: 10_000,
  pollMs: 20,
};
const DEPLOYMENT = {
  deploymentId: '55555555-5555-4555-8555-555555555555',
  leaseToken: '66666666-6666-4666-8666-666666666666',
};

let world: World;
let production: FakeProduction;
let before: string;
let commit: string;

/** A deploy tool: it says it worked, writes down what it was given, and moves production or not. */
function tool(name: string, options: { moves: boolean; exit?: number }): string {
  const path = join(world.folder, name);
  writeFileSync(
    path,
    `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(`${path}.calls`)}, JSON.stringify({ args: process.argv.slice(2), env: process.env }) + '\\n');
console.log('Deployed ' + process.argv[2] + ' successfully');
${options.moves ? `await fetch(${JSON.stringify(production.url)} + '/serve/' + process.argv[2]);` : ''}
process.exitCode = ${options.exit ?? 0};
`,
  );
  return `node ${path} {sha} "two words"`;
}

function calls(name: string): { args: string[]; env: Record<string, string> }[] {
  const path = join(world.folder, `${name}.calls`);
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { args: string[]; env: Record<string, string> });
}

function settings(deployCommand: string, rollbackCommand?: string): Environment {
  return {
    IMPROVEMENT_PRODUCTION_URL: production.url,
    IMPROVEMENT_DEPLOY_COMMAND: deployCommand,
    ...(rollbackCommand ? { IMPROVEMENT_ROLLBACK_COMMAND: rollbackCommand } : {}),
    DEPLOY_ACCOUNT: 'the-operator',
  };
}

beforeEach(async () => {
  world = await createWorld();
  before = git(world.remote, 'rev-parse', 'main');
  commit = world.commitToMain({ 'src/a.js': 'export {};\n' }, 'fix: one');
  production = await startFakeProduction(before);
  world.github.passChecks(commit);
});
afterEach(async () => {
  await production.close();
  await closeWorlds();
});

describe('a deployment', () => {
  it('is verified by what production reports, and gets the operator’s sign-in only', async () => {
    const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: true })));
    const outcome = await deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    expect(outcome).toMatchObject({ state: 'verified', previousSha: before, servingSha: commit });
    expect(world.server.rejected).toEqual([]);
    expect(world.server.deployments).toMatchObject([{ state: 'verified' }]);
    const [call] = calls('go.mjs');
    expect(call?.args).toEqual([commit, 'two words']);
    expect(call?.env['DEPLOY_ACCOUNT']).toBe('the-operator');
    expect(JSON.stringify(call?.env)).not.toContain(RUNNER_TOKEN);
    expect(JSON.stringify(call?.env)).not.toContain(GITHUB_TOKEN);
  });

  it('starts the program the operator named, and none a commit names', async () => {
    tool('named.mjs', { moves: true });
    writeFileSync(
      join(world.folder, commit),
      `#!/bin/sh\nexec node ${join(world.folder, 'named.mjs')} ${commit}\n`,
      { mode: 0o755 },
    );
    const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: false })));
    const config = { ...runner.config, deployCommand: [join(world.folder, '{sha}')] };
    const outcome = await deploy(
      { ...runner, config },
      { ...DEPLOYMENT, commitSha: commit },
      QUICK,
    );
    expect(outcome.state).toBe('failed');
    expect(calls('named.mjs')).toEqual([]);
  });

  it('is rolled back when production does not change, whatever the command printed', async () => {
    const runner = await world.runner(
      undefined,
      settings(tool('go.mjs', { moves: false }), tool('back.mjs', { moves: true })),
    );
    const outcome = await deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    expect(outcome).toMatchObject({
      state: 'rolled_back',
      previousSha: before,
      servingSha: before,
    });
    expect(calls('back.mjs')[0]?.args[0]).toBe(before);
  });

  it('does not take one of two servers for the whole of production', async () => {
    const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: false })));
    const answer = deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    while (calls('go.mjs').length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    production.alternate(commit);
    expect((await answer).state).toBe('failed');
  });

  it('says so when the rollback did not bring the old commit back', async () => {
    const broken = 'd'.repeat(40);
    const go = tool('go.mjs', { moves: false, exit: 1 });
    const runner = await world.runner(
      undefined,
      settings(go, tool('back.mjs', { moves: false, exit: 1 })),
    );
    // The command left something half done behind.
    const answer = deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    while (calls('go.mjs').length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    production.serve(broken);
    expect(await answer).toMatchObject({ state: 'rollback_failed', servingSha: broken });
  });

  it('believes production when the command failed and the commit is live all the same', async () => {
    const runner = await world.runner(
      undefined,
      settings(tool('go.mjs', { moves: true, exit: 3 }), tool('back.mjs', { moves: true })),
    );
    const outcome = await deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    expect(outcome).toMatchObject({ state: 'verified', servingSha: commit });
    expect(outcome.evidence).toContain('ended with 3');
    expect(calls('back.mjs')).toEqual([]);
  });

  it('replaces nothing that was put live past main', async () => {
    git(world.remote, 'branch', 'hotfix', before);
    const tree = git(world.remote, 'rev-parse', `${commit}^{tree}`);
    const hotfix = git(world.remote, 'commit-tree', tree, '-p', before, '-m', 'fix: urgent');
    git(world.remote, 'update-ref', 'refs/heads/hotfix', hotfix);
    production.serve(hotfix);
    const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: true })));
    const outcome = await deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    expect(outcome).toMatchObject({ state: 'failed', servingSha: hotfix });
    expect(outcome.evidence).toContain('would be lost');
    expect(calls('go.mjs')).toEqual([]);
  });

  it('takes nothing back when somebody put a newer commit live meanwhile', async () => {
    const newer = world.commitToMain({ 'src/b.js': 'export {};\n' }, 'feat: two');
    const go = tool('go.mjs', { moves: false });
    const runner = await world.runner(undefined, settings(go, tool('back.mjs', { moves: true })));
    const answer = deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    while (calls('go.mjs').length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    production.serve(newer);
    expect(await answer).toMatchObject({ state: 'failed', servingSha: newer });
    expect(calls('back.mjs')).toEqual([]);
  });

  it('starts nothing when production holds the commit already, as after a newer one', async () => {
    const newer = world.commitToMain({ 'src/b.js': 'export {};\n' }, 'feat: two');
    for (const serving of [newer, commit]) {
      production.serve(serving);
      const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: true })));
      const outcome = await deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
      expect(outcome).toMatchObject({ state: 'already_live', servingSha: serving });
    }
    expect(calls('go.mjs')).toEqual([]);
    expect(world.server.rejected).toEqual([]);
    expect(world.server.deployments).toMatchObject([
      { state: 'already_live' },
      { state: 'already_live' },
    ]);
  });

  it.each([
    ['does not answer', () => (production.status = 503), /does not say which commit/],
    ['gives two answers', () => production.alternate(commit), /does not say which commit/],
    [
      'serves a commit nobody here knows',
      () => production.serve('d'.repeat(40)),
      /does not know commit dddddddddd/,
    ],
  ])('starts nothing when production %s', async (_name, change, reason) => {
    const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: true })));
    change();
    const outcome = await deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    expect(outcome.state).toBe('failed');
    expect(outcome.evidence).toMatch(reason);
    expect(calls('go.mjs')).toEqual([]);
  });

  describe('that the server hands over', () => {
    const handOver = () => {
      world.server.watch.deployment = { ...DEPLOYMENT, commitSha: commit };
    };

    it('is taken only after everything else was looked at, so a fault loses nothing', async () => {
      handOver();
      world.server.watch.waitingForWeb = [commit];
      const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: true })));
      renameSync(world.remote, `${world.remote}.gone`);
      await expect(watchOnce(runner)).rejects.toThrow(/git fetch/);
      expect(world.server.deployLeases).toEqual([]);
    });

    it('is asked for with the same key until an answer arrives', async () => {
      const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: true })));
      world.server.lostAnswers = 2;
      await watchOnce(runner);
      expect(new Set(world.server.deployLeases).size).toBe(1);
      expect(world.server.deployLeases).toHaveLength(3);
      await watchOnce(runner);
      expect(new Set(world.server.deployLeases).size).toBe(2);
    });
  });

  it.each([
    ['its check is not green', () => world.github.checks.clear(), /CI complete is pending/],
    [
      'it is not on main',
      () => {
        git(world.remote, 'update-ref', 'refs/heads/other', commit);
        git(world.remote, 'update-ref', 'refs/heads/main', before);
      },
      /not on main/,
    ],
  ])('does not start when %s', async (_name, change, reason) => {
    const runner = await world.runner(undefined, settings(tool('go.mjs', { moves: true })));
    change();
    const outcome = await deploy(runner, { ...DEPLOYMENT, commitSha: commit }, QUICK);
    expect(outcome).toMatchObject({ state: 'failed', servingSha: before });
    expect(outcome.evidence).toMatch(reason);
    expect(calls('go.mjs')).toEqual([]);
  });

  it('is never taken by a runner that holds no deploy command', async () => {
    world.server.watch.deployment = { ...DEPLOYMENT, commitSha: commit };
    await watchOnce(await world.runner());
    expect(world.server.deployments).toEqual([]);
    expect(
      await deploy(await world.runner(), { ...DEPLOYMENT, commitSha: commit }, QUICK),
    ).toMatchObject({ state: 'failed' });
  });
});
