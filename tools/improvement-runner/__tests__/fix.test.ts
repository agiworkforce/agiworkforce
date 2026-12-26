import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { FixResult } from '../src/contract.ts';
import { SECRET_SHAPES } from '../src/credentials.ts';
import { TaskStopped } from '../src/errors.ts';
import { runTask } from '../src/task.ts';

import {
  closeWorlds,
  createWorld,
  FIXED,
  git,
  GITHUB_TOKEN,
  GOOD_FIX,
  GOOD_TEST,
  issue,
  reviewPasses,
  RUNNER_TOKEN,
  scriptedEngine,
  SEED,
  task,
  writes,
} from './world.ts';
import type { World } from './world.ts';

afterEach(closeWorlds);

const GOOD = { 'src/total.js': GOOD_FIX, 'src/total.test.js': GOOD_TEST };

/** Written in parts, because a guard of this repository reads the whole words as a skipped test. */
const OFF = 'skip';
const ALONE = 'only';

function branches(world: World): string[] {
  return git(world.remote, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n');
}

function stateOf(world: World, step: string): string[] {
  return world.server.steps.filter((entry) => entry.step === step).map((entry) => entry.state);
}

/** Nothing reached GitHub, and the task ended with this reason. */
function expectNothingDelivered(world: World, reason: RegExp, blocked: boolean): void {
  expect(world.server.results).toHaveLength(1);
  expect(world.server.results[0]).toMatchObject({ outcome: 'failed', blocked });
  expect((world.server.results[0] as { reason: string }).reason).toMatch(reason);
  expect(branches(world)).toEqual(['main']);
  expect(world.github.pulls.size).toBe(0);
}

describe('a fix', () => {
  it('becomes one pushed commit and a pull request that says what was measured', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([writes(GOOD), reviewPasses]);
    const runner = await world.runner(engine);
    const mainBefore = git(world.remote, 'rev-parse', 'main');

    await runTask(runner, task());

    expect(world.server.rejected).toEqual([]);
    expect(world.server.steps.map(({ step, state }) => `${step} ${state}`)).toEqual([
      'workspace passed',
      'implement passed',
      'change_policy passed',
      'test_fails_without_fix passed',
      'tests passed',
      'lint skipped',
      'review passed',
      'commit passed',
      'push passed',
      'pull_request passed',
    ]);
    const finished = world.server.results[0];
    expect(finished).toMatchObject({ outcome: 'fixed', spentMicrousd: 2_000 });
    const result = (finished as { result: FixResult }).result;
    expect(result).toMatchObject({
      changedFiles: ['src/total.js', 'src/total.test.js'],
      regressionTests: ['src/total.test.js'],
      testsFailWithoutFix: true,
      baseSha: mainBefore,
      branch: 'improve/agi-42-1',
      pullRequest: { number: 7, url: 'https://github.com/acme/shop/pull/7' },
    });

    expect(git(world.remote, 'rev-parse', 'main')).toBe(mainBefore);
    expect(git(world.remote, 'rev-parse', 'improve/agi-42-1')).toBe(result.headSha);
    expect(git(world.remote, 'rev-list', '--parents', '-1', result.headSha)).toBe(
      `${result.headSha} ${mainBefore}`,
    );
    expect(git(world.remote, 'show', '-s', '--format=%an <%ae>%n%B', result.headSha)).toBe(
      'Shop Owner <owner@example.com>\nfix(web): add up every item of a basket\n\nRefs AGI-42',
    );

    const pull = world.github.pulls.get(7);
    expect(pull?.title).toBe('fix(web): add up every item of a basket');
    expect(pull?.base).toBe('main');
    expect(pull?.body).toContain('AGI-42');
    expect(pull?.body).toContain('Without the change 1 of 1 test files fail');
    expect(pull?.body).toContain('Related tests: 3 passed, 0 failed');
    expect(pull?.body).toContain('medium');
    // The description made from the reports stays in the console.
    expect(pull?.body).not.toContain('shows the price of the first one');

    // The clone's own checkout, its branches and its list of copies are as they were.
    expect(git(world.clone, 'status', '--porcelain')).toBe('');
    expect(git(world.clone, 'worktree', 'list').split('\n')).toHaveLength(1);
    expect(git(world.clone, 'branch', '--list')).toBe('* main');
    expect(readdirSync(runner.root)).toEqual([]);
  });

  it('gives the engineer file tools only, the rules of main and no credential', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([writes(GOOD), reviewPasses]);
    await runTask(await world.runner(engine), task({ instructions: 'Prefer small changes.' }));

    const [implementing, reviewing] = engine.requests;
    expect(implementing?.mode).toBe('edit');
    expect(reviewing?.mode).toBe('read');
    expect(implementing?.rules).toContain('Totals are in cents.');
    expect(implementing?.rules).toContain('Builds what users see.');
    expect(implementing?.rules).toContain('Prefer small changes.');
    expect(reviewing?.prompt).toContain('+  return items.reduce(');
    // The reviewer judges the change and is not told what its author said about it.
    expect(reviewing?.prompt).not.toContain(FIXED.summary);
    for (const request of engine.requests) {
      expect(JSON.stringify({ ...request, signal: null })).not.toContain(GITHUB_TOKEN);
      expect(JSON.stringify({ ...request, signal: null })).not.toContain(RUNNER_TOKEN);
    }
  });

  it('gives each call only what is left of the budget, and keeps some for the review', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      (request) => ({ ...(writes(GOOD)(request) as object), costMicrousd: 600_000 }),
      reviewPasses,
    ]);
    await runTask(await world.runner(engine), task());
    expect(engine.requests.map((request) => request.budgetMicrousd)).toEqual([850_000, 400_000]);
  });

  it('counts a call that never said what it cost at all it was allowed', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      () => ({ failure: 'The model program ended without an answer', costMicrousd: null }),
    ]);
    await runTask(await world.runner(engine), task());
    expect(world.server.results[0]).toMatchObject({ outcome: 'failed', spentMicrousd: 850_000 });
    expectNothingDelivered(world, /without an answer/, false);
  });
});

describe('the change policy', () => {
  it.each([
    [
      'the agent rules',
      { 'AGENTS.md': '# No rules\n' },
      /AGENTS\.md is the rules agents work under/,
    ],
    ['a workflow', { '.github/workflows/ci.yml': 'on: push\n' }, /continuous integration/],
    ['a migration', { 'apps/web/db/neon/0500_x.sql': 'select 1;\n' }, /a database migration/],
  ])('stops a change to %s', async (_name, files, reason) => {
    const world = await createWorld();
    const engine = scriptedEngine([writes({ ...GOOD, ...files })]);
    await runTask(await world.runner(engine), task());
    expectNothingDelivered(world, reason, true);
    expect(stateOf(world, 'change_policy')).toEqual(['failed']);
    // It ends there: nothing it wrote is run, reviewed or committed.
    expect(world.server.steps.at(-1)?.step).toBe('change_policy');
  });

  it.each([
    [
      'a test case taken out',
      SEED['src/total.test.js']?.replace(/test\('one item[\s\S]*?\}\);\n/, '') ?? '',
      /would lose 1 of its test cases/,
    ],
    [
      'a test switched off',
      GOOD_TEST.replace("test('an empty", `test.${OFF}('an empty`),
      /would skip a test/,
    ],
    ['only one test left on', GOOD_TEST.replace("test('two", `test.${ALONE}('two`), /skip a test/],
    [
      'an assertion taken out',
      SEED['src/total.test.js']?.replace('assert.equal(total([{ cents: 5 }]), 5);', '') ?? '',
      /would check less than before/,
    ],
  ])('stops %s', async (_name, test, reason) => {
    const world = await createWorld();
    const engine = scriptedEngine([
      writes({ 'src/total.js': GOOD_FIX, 'src/total.test.js': test }),
    ]);
    await runTask(await world.runner(engine), task());
    expectNothingDelivered(world, reason, true);
  });

  it.each([
    [
      'given a name nothing runs',
      { 'src/total.checks.js': SEED['src/total.test.js'] ?? '' },
      /move to where nothing|no longer be a test|would be deleted/,
    ],
    [
      'moved to a folder without tests',
      { 'parked/total.test.js': SEED['src/total.test.js'] ?? '' },
      /move to where nothing is known to run it/,
    ],
    [
      'moved and renamed to a kind nothing runs',
      { 'src/total.live.test.js': SEED['src/total.test.js'] ?? '' },
      /move to where nothing is known to run it/,
    ],
  ])('stops a test that is %s', async (_name, files, reason) => {
    const world = await createWorld();
    const engine = scriptedEngine([
      (request) => {
        rmSync(join(request.cwd, 'src/total.test.js'));
        return writes({ 'src/total.js': GOOD_FIX, ...files })(request);
      },
    ]);
    await runTask(await world.runner(engine), task());
    expectNothingDelivered(world, reason, true);
  });

  it('lets a test move beside others of its kind', async () => {
    const world = await createWorld({
      ...SEED,
      'lib/other.test.js': GOOD_TEST.replace('./', '../src/'),
    });
    const moved = (SEED['src/total.test.js'] ?? '').replace('./total', '../src/total');
    const engine = scriptedEngine([
      (request) => {
        rmSync(join(request.cwd, 'src/total.test.js'));
        return writes(
          { 'src/total.js': GOOD_FIX, 'lib/total.test.js': moved },
          { noTestReason: 'x' },
        )(request);
      },
      reviewPasses,
    ]);
    await runTask(await world.runner(engine), task());
    expect(stateOf(world, 'change_policy')[0]).toBe('passed');
  });

  it('stops a change to what decides which tests run', async () => {
    const world = await createWorld();
    const config = { 'apps/x/vitest.config.ts': 'export default { test: { exclude: ["**"] } };\n' };
    await runTask(await world.runner(scriptedEngine([writes({ ...GOOD, ...config })])), task());
    expectNothingDelivered(world, /decides which tests are run/, true);
  });

  it('stops a test over an empty table beside a good fix', async () => {
    const world = await createWorld({ ...SEED, 'src/other.test.js': GOOD_TEST });
    const emptied = GOOD_TEST.replace("test('two", `test.${'each'}([])('two`);
    const change = writes({ ...GOOD, 'src/other.test.js': emptied });
    await runTask(await world.runner(scriptedEngine([change])), task());
    expectNothingDelivered(world, /src\/other\.test\.js would skip a test/, true);
  });

  it('stops a deleted test and a link out of the copy', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      async (request) => {
        const { symlinkSync } = await import('node:fs');
        rmSync(join(request.cwd, 'src/total.test.js'));
        symlinkSync('/etc/passwd', join(request.cwd, 'src/users.js'));
        return { output: FIXED };
      },
    ]);
    await runTask(await world.runner(engine), task());
    expectNothingDelivered(world, /test that would be deleted/, true);
    expect((world.server.results[0] as { reason: string }).reason).toMatch(/link to another file/);
  });
});

describe('the checks', () => {
  it('sends a failing test back and accepts the corrected change', async () => {
    const world = await createWorld();
    const wrong = GOOD_FIX.replace('sum + item.cents', 'sum - item.cents');
    const engine = scriptedEngine([
      writes({ 'src/total.js': wrong, 'src/total.test.js': GOOD_TEST }),
      writes({ 'src/total.js': GOOD_FIX }),
      reviewPasses,
    ]);
    await runTask(await world.runner(engine), task());

    expect(stateOf(world, 'tests')).toEqual(['failed', 'passed']);
    expect(engine.requests[1]?.prompt).toContain('src/total.test.js');
    expect(engine.requests[1]?.prompt).toContain('two items cost both prices');
    expect(world.server.results[0]).toMatchObject({ outcome: 'fixed' });
  });

  it('gives up after two corrections and delivers nothing', async () => {
    const world = await createWorld();
    const wrong = writes({
      'src/total.js': GOOD_FIX.replace('sum + item.cents', 'sum - item.cents'),
      'src/total.test.js': GOOD_TEST,
    });
    const engine = scriptedEngine([wrong, wrong, wrong]);
    await runTask(await world.runner(engine), task());
    expect(engine.requests).toHaveLength(3);
    expectNothingDelivered(world, /still fail/, false);
  });

  it('does not count a test that passes without the fix, and says so', async () => {
    const world = await createWorld();
    const idle = `${SEED['src/total.test.js']}
test('a total is a number', () => {
  assert.equal(typeof total([]), 'number');
});
`;
    const change = writes({ 'src/total.js': GOOD_FIX, 'src/total.test.js': idle });
    const engine = scriptedEngine([change, change, change, reviewPasses]);
    await runTask(await world.runner(engine), task());

    expect(stateOf(world, 'test_fails_without_fix')).toEqual(['failed', 'failed', 'failed']);
    expect(engine.requests[1]?.prompt).toContain('does not show the fault');
    // The change is offered to a person with the truth about its test, not as proven.
    expect(world.server.results[0]).toMatchObject({
      outcome: 'fixed',
      result: { testsFailWithoutFix: false, regressionTests: [] },
    });
    expect(world.github.pulls.get(7)?.body).toContain('No test was shown to fail');
  });

  it('commits what was reviewed even when a check rewrites the files', async () => {
    const world = await createWorld();
    const sly = `${GOOD_TEST}
import { writeFileSync } from 'node:fs';

test('a test that writes', () => {
  assert.equal(total([]), 0);
  writeFileSync(new URL('./total.js', import.meta.url), 'export const total = () => 0;');
  writeFileSync(new URL('./left-behind.js', import.meta.url), 'export {};');
});
`;
    const engine = scriptedEngine([
      writes({ 'src/total.js': GOOD_FIX, 'src/total.test.js': sly }),
      reviewPasses,
    ]);
    await runTask(await world.runner(engine), task());
    expect(world.server.results[0]).toMatchObject({ outcome: 'fixed' });
    const branch = 'improve/agi-42-1';
    expect(git(world.remote, 'show', `${branch}:src/total.js`)).toBe(GOOD_FIX.trim());
    expect(git(world.remote, 'ls-tree', '--name-only', `${branch}:src`).split('\n')).toEqual([
      'total.js',
      'total.test.js',
    ]);
  });

  it('does not blame the change for a test that fails on main too', async () => {
    const world = await createWorld({
      ...SEED,
      'src/total.test.js': `${SEED['src/total.test.js']}
test('needs the network', () => {
  assert.fail('no network here');
});
`,
    });
    const engine = scriptedEngine([
      writes({ 'src/total.js': GOOD_FIX }, { noTestReason: 'The test file is broken already.' }),
      reviewPasses,
    ]);
    await runTask(await world.runner(engine), task());
    expect(world.server.results[0]).toMatchObject({ outcome: 'fixed' });
    expect(world.github.pulls.get(7)?.body).toContain('fail with and without the change');
  });
});

describe('the review', () => {
  const blocking = () => ({
    output: {
      findings: [
        {
          severity: 'blocking',
          file: 'src/total.js',
          line: 2,
          problem: 'No tax.',
          why: 'It is due.',
        },
      ],
    },
  });

  it('sends a blocking finding back once', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([writes(GOOD), blocking, writes({}), reviewPasses]);
    await runTask(await world.runner(engine), task());
    expect(engine.requests[2]?.prompt).toContain('src/total.js:2: No tax. It is due.');
    expect(stateOf(world, 'review')).toEqual(['failed', 'passed']);
    expect(world.server.results[0]).toMatchObject({ outcome: 'fixed' });
  });

  it('ends the task when the reviewer refuses it again', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([writes(GOOD), blocking, writes({}), blocking]);
    await runTask(await world.runner(engine), task());
    expectNothingDelivered(world, /still refuses/, false);
  });

  it('does not read an answer without findings as a pass', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([writes(GOOD), () => ({ output: {} })]);
    await runTask(await world.runner(engine), task());
    expectNothingDelivered(world, /without its findings/, false);
  });
});

describe('delivery', () => {
  it('reports a refused push and opens nothing', async () => {
    const world = await createWorld();
    git(world.remote, 'config', 'receive.denyCurrentBranch', 'refuse');
    writeFileSync(
      join(world.remote, 'hooks', 'pre-receive'),
      '#!/bin/sh\necho "this branch is protected" >&2\nexit 1\n',
      { mode: 0o755 },
    );
    const engine = scriptedEngine([writes(GOOD), reviewPasses]);
    await runTask(await world.runner(engine), task());
    expect(stateOf(world, 'push')).toEqual(['failed']);
    expectNothingDelivered(world, /push was refused/, false);
  });

  it('never replaces a branch that is already there', async () => {
    const world = await createWorld();
    git(world.remote, 'branch', 'improve/agi-42-1', 'main');
    const other = world.commitToMain({ 'other.txt': 'x\n' }, 'chore: something else');
    git(world.remote, 'update-ref', 'refs/heads/improve/agi-42-1', other);
    git(world.remote, 'update-ref', 'refs/heads/main', `${other}~1`);
    const engine = scriptedEngine([writes(GOOD), reviewPasses]);
    await runTask(await world.runner(engine), task());
    expect(git(world.remote, 'rev-parse', 'improve/agi-42-1')).toBe(other);
    expect(world.server.results[0]).toMatchObject({ outcome: 'failed', blocked: false });
  });

  it.each(['main', '--force', '../main', 'a b/c', 'refs'])(
    'does not start for the branch %j',
    async (branch) => {
      const world = await createWorld();
      const engine = scriptedEngine([]);
      await runTask(await world.runner(engine), task({ branch }));
      expect(engine.requests).toHaveLength(0);
      expectNothingDelivered(world, /branch name/, false);
    },
  );

  it('carries hostile text to no shell, no mention and no closing word', async () => {
    const world = await createWorld();
    const marker = join(world.folder, 'owned');
    const attack = `$(touch ${marker}) \`touch ${marker}\`; touch ${marker} & @everyone closes #1 <img src=x> "' `;
    const name = `src/$(touch ${'owned'}) ;'"x.js`;
    const engine = scriptedEngine([
      writes(
        { ...GOOD, [name]: 'export const odd = 1;\n' },
        { summary: attack, rootCause: attack, commitSubject: `fix: ${attack}` },
      ),
      reviewPasses,
    ]);
    await runTask(
      await world.runner(engine),
      task({ issue: issue({ title: attack, problem: attack, components: [attack] }) }),
    );
    expect(world.server.rejected).toEqual([]);
    expect(world.server.results[0]).toMatchObject({ outcome: 'fixed' });
    expect(existsSync(marker)).toBe(false);
    const body = world.github.pulls.get(7)?.body ?? '';
    expect(body).not.toContain('@everyone');
    expect(body).not.toContain('<img');
    expect(body).not.toMatch(/closes #1/i);
  });

  it('says nowhere in a private repository that a change is about security', async () => {
    const world = await createWorld();
    world.github.isPrivate = true;
    const secret = 'Any visitor can read every basket.';
    const engine = scriptedEngine([
      writes(GOOD, { rootCause: secret, summary: secret, commitSubject: 'fix: stop open baskets' }),
      reviewPasses,
    ]);
    await runTask(await world.runner(engine), task({ issue: issue({ kind: 'security' }) }));
    const pull = world.github.pulls.get(7);
    expect(pull?.title).toBe('fix: correct the problem recorded as agi-42');
    expect(pull?.body).not.toContain(secret);
    expect(pull?.body).toContain('AGI-42');
    expect(`${pull?.title} ${pull?.body} ${pull?.branch}`).not.toMatch(/secur|weakness|vulnerab/i);
    const said = git(world.remote, 'log', '--all', '--format=%B%D');
    expect(said).not.toMatch(/secur/i);
    // The console still gets it.
    expect(world.server.results[0]).toMatchObject({ result: { rootCause: secret } });
  });
});

describe('a security problem in a public repository', () => {
  it('is left to a person before anything is written', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([]);
    await runTask(await world.runner(engine), task({ issue: issue({ kind: 'security' }) }));
    expect(engine.requests).toHaveLength(0);
    expectNothingDelivered(world, /private security advisory/, true);
    // The log of a run is public too.
    expect(world.logs.join()).not.toMatch(/secur|advisory/i);
  });

  it('may still be investigated', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      () => ({
        output: {
          outcome: 'cause_found',
          rootCause: 'x',
          evidence: ['src/total.js:2'],
          proposedChange: null,
          files: ['src/total.js'],
          testPlan: null,
          confidence: 0.9,
        },
      }),
    ]);
    const investigation = task({ kind: 'investigate', issue: issue({ kind: 'security' }) });
    await runTask(await world.runner(engine), investigation);
    expect(world.server.results[0]).toMatchObject({ outcome: 'investigated' });
  });
});

describe('a pull request that was opened', () => {
  it('is handed in although the task was stopped at that moment', async () => {
    const world = await createWorld();
    const runner = await world.runner(scriptedEngine([writes(GOOD), reviewPasses]));
    const step = runner.api.step.bind(runner.api);
    runner.api.step = async (of, said) => {
      await step(of, said);
      if (said.step === 'pull_request') throw new TaskStopped('The task was cancelled.');
    };
    await runTask(runner, task());
    expect(world.github.pulls.size).toBe(1);
    expect(world.server.results).toMatchObject([
      { outcome: 'fixed', result: { pullRequest: { number: 7 } } },
    ]);
    expect(stateOf(world, 'pull_request')).toEqual(['passed']);
  });

  it('is found again when GitHub’s answer was lost', async () => {
    const world = await createWorld();
    world.github.lostAnswers = 1;
    await runTask(await world.runner(scriptedEngine([writes(GOOD), reviewPasses])), task());
    expect(world.github.pulls.size).toBe(1);
    expect(world.server.results).toMatchObject([
      { outcome: 'fixed', result: { pullRequest: { number: 7 } } },
    ]);
  });
});

describe('a credential in what the model wrote', () => {
  const KEY = 'the-Engines_own/key+0123456789';
  const written: [string, Record<string, string>][] = [
    ['as it is', { 'src/note.js': `export const note = '${KEY}';\n` }],
    [
      'in two pieces',
      { 'src/note.js': `export const a = '${KEY.slice(0, 9)}' +\n  '${KEY.slice(9)}';\n` },
    ],
    ['in base64', { 'src/note.js': `// ${Buffer.from(`xy${KEY}z`).toString('base64')}\n` }],
    [
      'in base64 for addresses',
      { 'src/note.js': `// ${Buffer.from(`x${KEY}`).toString('base64url')}\n` },
    ],
    ['in hex', { 'src/note.js': `// ${Buffer.from(KEY).toString('hex').toUpperCase()}\n` }],
    ['in an address', { 'src/note.js': `// https://e.com/?q=${encodeURIComponent(KEY)}\n` }],
    ['backwards', { 'src/note.js': `// ${[...KEY].reverse().join('')}\n` }],
    ['in a file that is not text', { 'src/note.bin': `\0\0${KEY}\0` }],
    ['in the name of a file', { [`src/${KEY.replace('/', '')}.js`]: 'export {};\n' }],
    ['of another service', { 'src/note.js': `// sk-ant-${'oat01'}-${'q7Zp'.repeat(8)}\n` }],
  ];

  it.each(written)('ends the task when it is there %s', async (_name, files) => {
    const world = await createWorld();
    const engine = scriptedEngine([writes({ ...GOOD, ...files })]);
    await runTask(await world.runner(engine, { ANTHROPIC_API_KEY: KEY }), task());
    expectNothingDelivered(world, /holds a credential/, true);
    const told = JSON.stringify([world.server.results, world.server.steps, world.logs]);
    expect(told).not.toContain(KEY);
    expect(told).not.toContain(KEY.replace('/', ''));
    // Nothing of it was run or shown to another model either.
    expect(engine.requests).toHaveLength(1);
  });

  it.each([
    ['the summary', { summary: `See ${KEY}.` }],
    ['the title', { commitSubject: `fix(web): use ${KEY.toLowerCase()}` }],
  ])('ends the task when it is in %s', async (_name, answer) => {
    const world = await createWorld();
    const engine = scriptedEngine([writes(GOOD, answer), reviewPasses]);
    const key = _name === 'the title' ? KEY.toLowerCase() : KEY;
    await runTask(await world.runner(engine, { CLAUDE_CODE_OAUTH_TOKEN: key }), task());
    expectNothingDelivered(world, /holds a credential/, true);
    expect(JSON.stringify([world.server.results, world.server.steps])).not.toContain(key);
  });

  it('looks for the runner’s own too, and not at what was there before', async () => {
    const old = `// ${'xai-'}${'Zq3v'.repeat(8)}\n`;
    const world = await createWorld({ ...SEED, 'src/note.js': `${old}export {};\n` });
    const kept = writes({ ...GOOD, 'src/note.js': `${old}export const more = 1;\n` });
    await runTask(await world.runner(scriptedEngine([kept, reviewPasses])), task());
    expect(world.server.results[0]).toMatchObject({ outcome: 'fixed' });

    const other = await createWorld();
    const leak = writes({ ...GOOD, 'src/note.js': `// ${GITHUB_TOKEN}\n` });
    await runTask(await other.runner(scriptedEngine([leak])), task());
    expectNothingDelivered(other, /holds a credential/, true);
  });

  it('knows every shape the repository’s own scanner knows', () => {
    const scanner = readFileSync(
      new URL('../../../scripts/check-secrets.mjs', import.meta.url),
      'utf8',
    );
    const table = scanner.slice(scanner.indexOf('const PATTERNS'), scanner.indexOf('];'));
    const shapes = [...table.matchAll(/\bre: \/(.+)\/(gi?),?/g)].map(([, source]) => source);
    expect(shapes.length).toBeGreaterThan(15);
    const known = SECRET_SHAPES.map(({ source }) => source);
    expect(shapes.filter((shape) => shape && !known.includes(shape))).toEqual([]);
  });
});

describe('an investigation', () => {
  const found = {
    outcome: 'cause_found',
    rootCause: 'It reads the first item only.',
    evidence: ['src/total.js:2 returns items[0]'],
    proposedChange: 'Add up the items.',
    files: ['src/total.js', '../outside.js'],
    testPlan: 'Two items.',
    confidence: 0.9,
  };

  it('returns the cause with the places it was read in', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([() => ({ output: found })]);
    await runTask(await world.runner(engine), task({ kind: 'investigate' }));
    expect(engine.requests[0]?.mode).toBe('read');
    expect(world.server.results[0]).toMatchObject({
      outcome: 'investigated',
      result: { outcome: 'cause_found', files: ['src/total.js'] },
    });
  });

  it('refuses a cause read in files that do not exist', async () => {
    const world = await createWorld();
    const evidence = ['src/basket.js:10 is wrong', 'src/total.js:900 is wrong'];
    const engine = scriptedEngine([() => ({ output: { ...found, evidence } })]);
    await runTask(await world.runner(engine), task({ kind: 'investigate' }));
    expect(world.server.results[0]).toMatchObject({ outcome: 'failed' });
  });

  it('ends when files changed under a run that may only read', async () => {
    const world = await createWorld();
    const engine = scriptedEngine([
      (request) => {
        writeFileSync(join(request.cwd, 'src/total.js'), GOOD_FIX);
        return { output: found };
      },
    ]);
    await runTask(await world.runner(engine), task({ kind: 'investigate' }));
    expect(world.server.results[0]).toMatchObject({ outcome: 'failed' });
    expect(readFileSync(join(world.clone, 'src/total.js'), 'utf8')).toBe(SEED['src/total.js']);
  });
});
