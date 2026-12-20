import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  BASELINE_PATH,
  REPO_ROOT,
  ROOT_CHAIN,
  chainClosure,
  checkGuardInventory,
  guardFiles,
  testFiles,
  unrunTests,
  workflowCommands,
} from './check-guard-inventory.mjs';

const roots = [];

function fixture({ scripts = {}, guards = [], tests = [], workflow = '', baseline }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-inventory-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'scripts/config'), { recursive: true });
  fs.mkdirSync(path.join(root, '.github/workflows'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts }));
  for (const guard of guards) {
    fs.mkdirSync(path.dirname(path.join(root, 'scripts', guard.file)), { recursive: true });
    fs.writeFileSync(path.join(root, 'scripts', guard.file), '// fixture\n');
    if (guard.selfTest) {
      fs.writeFileSync(
        path.join(root, 'scripts', guard.file.replace(/\.mjs$/, '.test.mjs')),
        '// fixture\n',
      );
    }
  }
  for (const file of tests) {
    fs.mkdirSync(path.dirname(path.join(root, 'scripts', file)), { recursive: true });
    fs.writeFileSync(path.join(root, 'scripts', file), '// fixture\n');
  }
  if (workflow.length > 0) {
    fs.writeFileSync(path.join(root, '.github/workflows/ci.yml'), workflow);
  }
  if (baseline !== undefined) {
    fs.writeFileSync(path.join(root, BASELINE_PATH), JSON.stringify(baseline));
  }
  return root;
}

const REASON =
  'Written by the fixture to stand in for a real reason that explains why nothing runs this guard yet.';
const OWED = 'Wire it into the chain and delete this entry.';

test.after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

test('a guard in the chain passes and an unwired one fails', () => {
  const wired = fixture({
    scripts: { [ROOT_CHAIN]: 'pnpm check:one', 'check:one': 'node scripts/check-one.mjs' },
    guards: [{ file: 'check-one.mjs' }],
  });
  assert.deepEqual(checkGuardInventory(wired).failures, []);

  const unwired = fixture({
    scripts: { [ROOT_CHAIN]: 'pnpm check:one', 'check:one': 'node scripts/check-one.mjs' },
    guards: [{ file: 'check-one.mjs' }, { file: 'check-two.mjs' }],
  });
  const { failures } = checkGuardInventory(unwired);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /check-two\.mjs is in neither/);
});

test('reachability follows a sub-chain, not only the one line', () => {
  const root = fixture({
    scripts: {
      [ROOT_CHAIN]: 'pnpm check:group',
      'check:group': 'pnpm check:deep',
      'check:deep': 'node scripts/check-deep.mjs',
    },
    guards: [{ file: 'check-deep.mjs' }],
  });
  assert.deepEqual(checkGuardInventory(root).failures, []);
});

test('a workflow step wires a guard but a paths trigger does not', () => {
  const step = fixture({
    scripts: { [ROOT_CHAIN]: 'true', 'check:one': 'node scripts/check-one.mjs' },
    guards: [{ file: 'check-one.mjs' }],
    workflow: 'jobs:\n  a:\n    steps:\n      - run: pnpm check:one\n',
  });
  assert.deepEqual(checkGuardInventory(step).failures, []);

  const trigger = fixture({
    scripts: { [ROOT_CHAIN]: 'true', 'check:one': 'node scripts/check-one.mjs' },
    guards: [{ file: 'check-one.mjs' }],
    workflow: "on:\n  push:\n    paths:\n      - 'scripts/check-one*'\n",
  });
  const { failures } = checkGuardInventory(trigger);
  assert.equal(failures.length, 1, 'a path filter starts a job, it does not run the guard');
  assert.match(failures[0], /check-one\.mjs is in neither/);
});

test('a declared entry needs a reason and the work that removes it', () => {
  const base = {
    scripts: { [ROOT_CHAIN]: 'true' },
    guards: [{ file: 'check-one.mjs' }],
  };
  const named = fixture({
    ...base,
    baseline: { unwired: [{ guard: 'check-one.mjs', reason: 'legacy', owed: OWED }] },
  });
  assert.match(checkGuardInventory(named).failures.join('\n'), /needs a reason, not a name/);

  const unowed = fixture({
    ...base,
    baseline: { unwired: [{ guard: 'check-one.mjs', reason: REASON, owed: 'later' }] },
  });
  assert.match(checkGuardInventory(unowed).failures.join('\n'), /needs the work that removes it/);

  const complete = fixture({
    ...base,
    baseline: { unwired: [{ guard: 'check-one.mjs', reason: REASON, owed: OWED }] },
  });
  assert.deepEqual(checkGuardInventory(complete).failures, []);
});

test('the list only shrinks: a wired guard and a deleted guard both fail their entry', () => {
  const wired = fixture({
    scripts: { [ROOT_CHAIN]: 'pnpm check:one', 'check:one': 'node scripts/check-one.mjs' },
    guards: [{ file: 'check-one.mjs' }],
    baseline: { unwired: [{ guard: 'check-one.mjs', reason: REASON, owed: OWED }] },
  });
  assert.match(checkGuardInventory(wired).failures.join('\n'), /runs now; drop its entry/);

  const gone = fixture({
    scripts: { [ROOT_CHAIN]: 'true' },
    guards: [],
    baseline: { unwired: [{ guard: 'check-gone.mjs', reason: REASON, owed: OWED }] },
  });
  assert.match(checkGuardInventory(gone).failures.join('\n'), /no longer a guard in the tree/);
});

test('a wired guard whose self-test nothing runs fails', () => {
  const unrun = fixture({
    scripts: { [ROOT_CHAIN]: 'pnpm check:one', 'check:one': 'node scripts/check-one.mjs' },
    guards: [{ file: 'check-one.mjs', selfTest: true }],
  });
  assert.match(checkGuardInventory(unrun).failures.join('\n'), /self-test that nothing runs/);

  const run = fixture({
    scripts: {
      [ROOT_CHAIN]: 'pnpm check:one',
      'check:one': 'node --test scripts/check-one.test.mjs && node scripts/check-one.mjs',
    },
    guards: [{ file: 'check-one.mjs', selfTest: true }],
  });
  assert.deepEqual(checkGuardInventory(run).failures, []);
});

test('a guard in a subfolder of scripts/ is inventoried, but not one in a fixture tree', () => {
  const root = fixture({
    scripts: { [ROOT_CHAIN]: 'true' },
    guards: [
      { file: 'release/check-nested.mjs' },
      { file: '__fixtures__/check-sample.mjs' },
      { file: 'tool/node_modules/check-vendored.mjs' },
    ],
  });
  assert.deepEqual(guardFiles(root), ['release/check-nested.mjs']);
  const { failures } = checkGuardInventory(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /release\/check-nested\.mjs is in neither/);

  const wired = fixture({
    scripts: { [ROOT_CHAIN]: 'true' },
    guards: [{ file: 'release/check-nested.mjs', selfTest: true }],
    workflow:
      'jobs:\n  a:\n    steps:\n      - run: node --test scripts/release/check-nested.test.mjs && node scripts/release/check-nested.mjs\n',
  });
  assert.deepEqual(checkGuardInventory(wired).failures, []);

  const untested = fixture({
    scripts: { [ROOT_CHAIN]: 'true' },
    guards: [{ file: 'release/check-nested.mjs', selfTest: true }],
    workflow: 'jobs:\n  a:\n    steps:\n      - run: node scripts/release/check-nested.mjs\n',
  });
  assert.match(checkGuardInventory(untested).failures.join('\n'), /self-test that nothing runs/);
});

test('a test that nothing runs fails until it runs or is declared with a reason', () => {
  const scripts = { [ROOT_CHAIN]: 'pnpm check:script-tests', 'check:script-tests': 'node --test' };
  const tests = ['ops/live.test.mjs', 'ops/offline.test.mjs', '__fixtures__/sample.test.mjs'];
  const run = { ...scripts, 'check:script-tests': 'node --test scripts/ops/offline.test.mjs' };
  assert.deepEqual(testFiles(fixture({ tests })), ['ops/live.test.mjs', 'ops/offline.test.mjs']);

  const undeclared = fixture({ scripts: run, tests });
  assert.deepEqual(unrunTests(undeclared), ['ops/live.test.mjs']);
  const failures = checkGuardInventory(undeclared).failures;
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /scripts\/ops\/live\.test\.mjs is a test that no chain/);

  const declared = fixture({
    scripts: run,
    tests,
    baseline: { unwired: [], unrunTests: [{ test: 'ops/live.test.mjs', reason: REASON }] },
  });
  assert.deepEqual(checkGuardInventory(declared).failures, []);

  const nameOnly = fixture({
    scripts: run,
    tests,
    baseline: { unwired: [], unrunTests: [{ test: 'ops/live.test.mjs', reason: 'live' }] },
  });
  assert.match(checkGuardInventory(nameOnly).failures.join('\n'), /needs a reason, not a name/);
});

test('an unrun-test entry fails once the test runs or is gone, so the list only shrinks', () => {
  const baseline = { unwired: [], unrunTests: [{ test: 'ops/live.test.mjs', reason: REASON }] };
  const runsNow = fixture({
    scripts: {
      [ROOT_CHAIN]: 'pnpm check:script-tests',
      'check:script-tests': 'node --test scripts/ops/live.test.mjs',
    },
    tests: ['ops/live.test.mjs'],
    baseline,
  });
  assert.match(checkGuardInventory(runsNow).failures.join('\n'), /runs now; drop its unrunTests/);

  const gone = fixture({ scripts: { [ROOT_CHAIN]: 'true' }, baseline });
  assert.match(checkGuardInventory(gone).failures.join('\n'), /no longer a test in the tree/);
});

test("a guard's own self-test is left to the guard's entry", () => {
  const root = fixture({
    scripts: { [ROOT_CHAIN]: 'pnpm check:one', 'check:one': 'node scripts/check-one.mjs' },
    guards: [{ file: 'check-one.mjs', selfTest: true }],
  });
  assert.deepEqual(unrunTests(root), []);
  const failures = checkGuardInventory(root).failures;
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /self-test that nothing runs/);
});

test('the chain closure is taken over script bodies', () => {
  const closure = chainClosure({ a: 'pnpm b && pnpm c', b: 'pnpm d', c: 'x', d: 'y' }, ['a']);
  assert.deepEqual([...closure.names].sort(), ['a', 'b', 'c', 'd']);
});

test('the repository itself passes and every guard is accounted for', () => {
  const { guards, failures } = checkGuardInventory(REPO_ROOT);
  assert.deepEqual(failures, []);
  assert.equal(guards.length, guardFiles(REPO_ROOT).length);
  assert.ok(guards.length > 150, `expected the full guard corpus, found ${guards.length}`);
  assert.ok(
    guards.some((guard) => guard.file.includes('/')),
    'guards in subfolders of scripts/ are inventoried',
  );
  assert.ok(workflowCommands(REPO_ROOT).includes('pnpm'), 'workflow run steps should be readable');
  assert.ok(testFiles(REPO_ROOT).length > 200, 'every test under scripts/ is inventoried');
  assert.deepEqual(unrunTests(REPO_ROOT), ['ops/wipe-test-billing.live.test.mjs']);
});
