import { afterEach, describe, expect, it } from 'vitest';

import type { RunnerFixObservation, RunnerWatchedFix } from '../src/contract.ts';
import { watchOnce } from '../src/watch.ts';

import { startFakeProduction } from './fake-production.ts';
import { closeWorlds, createWorld, git } from './world.ts';
import type { World } from './world.ts';
import { GREEN } from './fake-github.ts';
import type { FakePullRequest } from './fake-github.ts';

afterEach(closeWorlds);

const FIX_ID = '33333333-3333-4333-8333-333333333333';
const HEAD = 'a'.repeat(40);

function watched(changes: Partial<RunnerWatchedFix> = {}): RunnerWatchedFix {
  return {
    fixId: FIX_ID,
    issueRef: 'AGI-42',
    pullRequestNumber: 7,
    branch: 'improve/agi-42-1',
    headSha: HEAD,
    mergeSha: null,
    surfaces: ['web'],
    merge: null,
    mergeRequested: false,
    ...changes,
  };
}

function seen(world: World): RunnerFixObservation | undefined {
  expect(world.server.rejected).toEqual([]);
  return world.server.observations.at(-1)?.fixes[0];
}

async function allowedMerge(): Promise<World> {
  const world = await createWorld();
  world.github.addPull({ headSha: HEAD });
  world.github.passChecks(HEAD);
  world.server.watch.fixes.push(watched({ merge: { headSha: HEAD, files: ['src/a.js'] } }));
  return world;
}

describe('watching an open pull request', () => {
  it.each([
    ['no check yet', [], 'pending'],
    ['a check still running', [{ ...GREEN, status: 'in_progress', conclusion: null }], 'pending'],
    ['a green check', [GREEN], 'passing'],
    ['a failed check', [{ ...GREEN, conclusion: 'failure' }], 'failing'],
    ['a skipped check', [{ ...GREEN, conclusion: 'skipped' }], 'failing'],
    ['one green and one failed run', [GREEN, { ...GREEN, conclusion: 'failure' }], 'failing'],
    ['a green check somebody else posted', [{ ...GREEN, app: 'helpful-bot' }], 'pending'],
    ['another check', [{ ...GREEN, name: 'Lint' }], 'pending'],
  ])('reads %s', async (_name, checks, expected) => {
    const world = await createWorld();
    world.github.addPull({ headSha: HEAD });
    world.github.checks.set(HEAD, checks);
    world.server.watch.fixes.push(watched());
    await watchOnce(await world.runner());
    expect(seen(world)).toMatchObject({ state: 'open', checks: expected, mergeRequested: false });
    // The trial merge GitHub names on an open pull request is not a merge.
    expect(seen(world)?.mergeSha).toBeNull();
    expect(world.github.enqueued).toEqual([]);
  });

  it('reports where it comes from and every path it touches, old names too', async () => {
    const world = await createWorld();
    const files = Array.from({ length: 120 }, (_, index) => ({ filename: `src/${index}.js` }));
    world.github.addPull({
      headSha: HEAD,
      branch: 'somebody/else',
      repository: 'mallory/shop',
      files: [
        ...files,
        { filename: 'src/new.js', status: 'renamed', previous_filename: 'src/old.js' },
        // What was copied is still where it was.
        { filename: 'src/copy.js', status: 'copied', previous_filename: 'src/kept.js' },
      ],
    });
    world.server.watch.fixes.push(watched());
    await watchOnce(await world.runner());
    expect(seen(world)).toMatchObject({
      headBranch: 'somebody/else',
      headRepository: 'mallory/shop',
      files: [...files.map(({ filename }) => filename), 'src/new.js', 'src/old.js', 'src/copy.js'],
    });
  });

  it('works for no other repository than the one the server is set to', async () => {
    const world = await createWorld();
    world.github.addPull({ headSha: HEAD });
    world.server.watch.fixes.push(watched());
    for (const repository of ['acme/other', null]) {
      world.server.watch.repository = repository;
      await expect(watchOnce(await world.runner())).rejects.toThrow(/web app/);
    }
    world.server.watch.repository = 'Acme/Shop';
    await watchOnce(await world.runner());
    expect(world.server.observations).toHaveLength(1);
  });

  it('still reports the others when one cannot be read', async () => {
    const world = await createWorld();
    world.github.addPull({ headSha: HEAD });
    world.server.watch.fixes.push(watched({ pullRequestNumber: 99 }), watched());
    await watchOnce(await world.runner());
    expect(world.server.observations[0]?.fixes).toHaveLength(1);
  });
});

describe('a merge the server allowed', () => {
  it('goes through the queue for exactly the allowed commit', async () => {
    const world = await allowedMerge();
    await watchOnce(await world.runner());
    expect(world.github.enqueued).toEqual([{ pullRequestId: 'PR_7', head: HEAD }]);
    expect(world.github.merges).toEqual([]);
    expect(seen(world)).toMatchObject({ mergeRequested: true, state: 'open' });

    await watchOnce(await world.runner());
    expect(world.github.enqueued).toHaveLength(1);
  });

  it.each([
    [
      'comes from another branch',
      (pull: FakePullRequest) => (pull.branch = 'somebody/else'),
      /another branch/,
    ],
    [
      'comes from a fork',
      (pull: FakePullRequest) => (pull.repository = 'mallory/shop'),
      /another repository/,
    ],
    [
      'comes from a fork that is gone',
      (pull: FakePullRequest) => (pull.repository = null),
      /another repository/,
    ],
    [
      'holds one more file',
      (pull: FakePullRequest) => pull.files.push({ filename: 'src/pay.js' }),
      /files are not the ones/,
    ],
    [
      'hides the old name of a file',
      (pull: FakePullRequest) =>
        (pull.files = [
          { filename: 'src/a.js', status: 'renamed', previous_filename: 'src/guard.js' },
        ]),
      /files are not the ones/,
    ],
    [
      'holds more files than can be listed',
      (pull: FakePullRequest) =>
        (pull.files = Array.from({ length: 230 }, (_, index) => ({ filename: `src/${index}.js` }))),
      /files are not the ones/,
    ],
  ])('never happens when the pull request %s', async (_name, change, reason) => {
    const world = await allowedMerge();
    change(world.github.pulls.get(7)!);
    await watchOnce(await world.runner());
    expect(world.github.enqueued).toEqual([]);
    expect(world.github.merges).toEqual([]);
    expect(world.logs.join('\n')).toMatch(reason);
    expect(seen(world)).toMatchObject({ mergeRequested: false });
  });

  it('never happens for a file no agent may edit, whatever the server allowed', async () => {
    const world = await allowedMerge();
    const filename = '.github/workflows/ci.yml';
    world.github.pulls.get(7)!.files = [{ filename }];
    world.server.watch.fixes[0]!.merge!.files = [filename];
    await watchOnce(await world.runner());
    expect(world.github.enqueued).toEqual([]);
    expect(world.logs.join('\n')).toContain('no agent may edit');
  });

  it('is not asked for twice, and the runner says when the queue dropped it', async () => {
    const world = await allowedMerge();
    const runner = await world.runner();
    const before = Date.now();
    await watchOnce(runner);
    expect(seen(world)).toMatchObject({ mergeRequested: true, queued: null });
    expect(Date.parse(seen(world)!.readAt)).toBeGreaterThanOrEqual(before);

    // From here on the server knows, so it hands out no merge and asks what became of it.
    world.server.watch.fixes[0] = watched({ mergeRequested: true });
    await watchOnce(runner);
    expect(seen(world)).toMatchObject({ state: 'open', mergeRequested: false, queued: true });
    world.github.pulls.get(7)!.queued = false;
    for (let pass = 0; pass < 3; pass += 1) await watchOnce(runner);
    expect(seen(world)).toMatchObject({ state: 'open', mergeRequested: false, queued: false });
    expect(world.github.enqueued).toHaveLength(1);
  });

  it('never happens for another commit than the allowed one', async () => {
    const world = await allowedMerge();
    const newer = 'b'.repeat(40);
    world.github.pulls.get(7)!.headSha = newer;
    world.github.passChecks(newer);
    await watchOnce(await world.runner());
    expect(world.github.enqueued).toEqual([]);
    expect(seen(world)).toMatchObject({ headSha: newer, mergeRequested: false });
  });

  it('is refused by GitHub when the branch moves at the last moment', async () => {
    const world = await allowedMerge();
    world.github.beforeMerge = () => {
      world.github.pulls.get(7)!.headSha = 'c'.repeat(40);
    };
    await watchOnce(await world.runner());
    expect(world.github.enqueued).toEqual([]);
    expect(seen(world)).toMatchObject({ mergeRequested: false });
  });

  it.each([
    ['the check is not there', (world: World) => world.github.checks.clear()],
    ['the check failed', (world: World) => world.github.passChecks(HEAD, 'failure')],
    ['a conversation is open', (world: World) => world.github.pulls.get(7)!.threads.push(false)],
    ['it conflicts', (world: World) => (world.github.pulls.get(7)!.mergeable = 'CONFLICTING')],
    [
      'GitHub does not know yet',
      (world: World) => (world.github.pulls.get(7)!.mergeable = 'UNKNOWN'),
    ],
    ['it targets another branch', (world: World) => (world.github.pulls.get(7)!.base = 'beta')],
  ])('waits while %s', async (_name, change) => {
    const world = await allowedMerge();
    change(world);
    await watchOnce(await world.runner());
    expect(world.github.enqueued).toEqual([]);
    expect(world.github.merges).toEqual([]);
    expect(seen(world)).toMatchObject({ mergeRequested: false });
  });

  it('merges directly only without a queue and with a branch that holds main', async () => {
    const world = await allowedMerge();
    world.github.hasQueue = false;
    world.github.behindBy = 2;
    await watchOnce(await world.runner());
    expect(world.github.merges).toEqual([]);

    world.github.behindBy = 0;
    await watchOnce(await world.runner());
    expect(world.github.merges).toEqual([{ number: 7, sha: HEAD, method: 'merge' }]);
    expect(seen(world)).toMatchObject({ state: 'merged', mergeSha: HEAD, mergeRequested: true });
  });
});

describe('where a merged fix is live', () => {
  async function merged(surfaces: RunnerWatchedFix['surfaces']) {
    const world = await createWorld();
    const before = git(world.remote, 'rev-parse', 'main');
    const merge = world.commitToMain({ 'src/a.js': 'export {};\n' }, 'fix: one');
    const after = world.commitToMain({ 'src/b.js': 'export {};\n' }, 'feat: two');
    world.github.addPull({ headSha: merge, mergeSha: merge, state: 'closed' });
    world.server.watch.fixes.push(watched({ surfaces, mergeSha: merge }));
    return { world, before, merge, after };
  }

  it('reads the web from the commit production reports', async () => {
    const { world, before, after } = await merged(['web']);
    const production = await startFakeProduction(before);
    const runner = await world.runner(undefined, { IMPROVEMENT_PRODUCTION_URL: production.url });
    await watchOnce(runner);
    expect(seen(world)?.releases).toMatchObject([
      { surface: 'web', state: 'waiting', commitSha: before },
    ]);
    production.serve(after);
    await watchOnce(runner);
    expect(seen(world)?.releases).toMatchObject([
      { surface: 'web', state: 'released', commitSha: after },
    ]);
    await production.close();
  });

  it('says when production was asked, and not when the last pull request was', async () => {
    const { world, after } = await merged(['web']);
    const production = await startFakeProduction(after);
    const runner = await world.runner(undefined, { IMPROVEMENT_PRODUCTION_URL: production.url });
    const second = world.commitToMain({ 'src/c.js': 'export {};\n' }, 'fix: three');
    world.github.addPull({ headSha: second, mergeSha: second, state: 'closed' });
    world.server.watch.fixes.push(
      watched({ pullRequestNumber: 8, fixId: FIX_ID.replace(/^3/, '4'), mergeSha: second }),
    );
    await watchOnce(runner);
    const [first, last] = world.server.observations.at(-1)?.fixes ?? [];
    // Reading production takes longer than this, and the second look began after it.
    expect(Date.parse(last!.readAt) - Date.parse(first!.readAt)).toBeLessThan(1_000);
    await production.close();
  });

  it('says nothing when production cannot be read, because "not live" would mean a rollback', async () => {
    const { world, before, after } = await merged(['web']);
    const production = await startFakeProduction(after);
    const runner = await world.runner(undefined, { IMPROVEMENT_PRODUCTION_URL: production.url });
    production.status = 503;
    await watchOnce(runner);
    expect(seen(world)).toMatchObject({ state: 'merged', releases: [] });
    // Two servers answering differently during a rollout are no answer either.
    production.status = 200;
    production.alternate(before);
    await watchOnce(runner);
    expect(seen(world)?.releases).toEqual([]);
    await production.close();
  });

  it('reads the apps from their release tags, and counts no trial version', async () => {
    const { world, before, merge, after } = await merged(['cli', 'desktop', 'mobile', 'other']);
    git(world.remote, 'tag', 'v-cli-1.2.0', before);
    git(world.remote, 'tag', 'v-cli-1.10.0', after);
    git(world.remote, 'tag', 'v-cli-1.9.0', merge);
    git(world.remote, 'tag', 'v-desktop-2.0.0-beta.1', after);
    git(world.remote, 'tag', 'v-desktop-1.0.0', before);
    await watchOnce(await world.runner());
    const releases = new Map(seen(world)?.releases.map((entry) => [entry.surface, entry]));
    expect(releases.get('cli')).toMatchObject({ state: 'released', version: '1.9.0' });
    expect(releases.get('desktop')).toMatchObject({ state: 'waiting', version: null });
    expect(releases.get('mobile')).toMatchObject({ state: 'waiting' });
    expect(releases.has('other')).toBe(false);
    // The clone's own tags are not touched.
    expect(git(world.clone, 'tag')).toBe('');
  });

  it('offers a deployment, and says when somebody else’s commit would go with it', async () => {
    const { world, before, merge } = await merged(['web']);
    const production = await startFakeProduction(before);
    const settings = {
      IMPROVEMENT_PRODUCTION_URL: production.url,
      IMPROVEMENT_DEPLOY_COMMAND: 'deploy {sha}',
    };
    await watchOnce(await world.runner(undefined, settings));
    expect(world.server.observations.at(-1)?.deployCandidate).toEqual({
      commitSha: merge,
      servingSha: before,
      onlyEngineChanges: true,
    });

    const late = world.commitToMain({ 'src/c.js': 'export {};\n' }, 'fix: three');
    world.github.addPull({ headSha: late, mergeSha: late, state: 'closed' });
    world.server.watch.fixes.push(
      watched({ pullRequestNumber: 8, fixId: FIX_ID.replace(/^3/, '4'), mergeSha: late }),
    );
    await watchOnce(await world.runner(undefined, settings));
    expect(world.server.observations.at(-1)?.deployCandidate).toEqual({
      commitSha: late,
      servingSha: before,
      onlyEngineChanges: false,
    });

    // The server names every fix that waits, so the newest is offered when it cannot be read.
    world.github.pulls.delete(8);
    world.server.watch.waitingForWeb = [merge, late];
    await watchOnce(await world.runner(undefined, settings));
    expect(world.server.observations.at(-1)?.fixes).toHaveLength(1);
    expect(world.server.observations.at(-1)?.deployCandidate?.commitSha).toBe(late);

    // A runner without a deploy command has nothing to offer.
    await watchOnce(await world.runner(undefined, { IMPROVEMENT_PRODUCTION_URL: production.url }));
    expect(world.server.observations.at(-1)?.deployCandidate).toBeNull();
    await production.close();
  });
});
