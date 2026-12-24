import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { parse as parseYaml } from 'yaml';

import {
  ALLOWED_SIGNERS_FILE,
  PROOF_NAMESPACE,
  PROOF_NOTES_REF,
  PROOF_PRINCIPAL,
  proofPayload,
  verifyProofSignature,
  computeLaneKey,
  jobDefinitionText,
  laneSteps,
  proofLanes,
  prove,
  provenLanes,
  readLaneProofs,
  readProofNote,
} from './ci-lane-proof.mjs';
import { GIT_MAX_BUFFER } from './lib/git-output.mjs';
import {
  CI_LANES,
  decideCiLane,
  lanesFailedInEarlierAttempts,
  selectCiLanes,
} from './production-deploy-scope.mjs';

const WORKFLOW_TEXT = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
// These tests never create key material. A fake signer stands in for
// ssh-keygen -Y sign; the real verifier is exercised on what it must refuse.
const fakeSign = ({ payload }) => `FAKE SIGNATURE ${payload}`;
const fakeVerify = (payload, signature) => signature === `FAKE SIGNATURE ${payload}`;
const sha = (character) => character.repeat(40);
const lane = (id) => CI_LANES['ci.yml'].find((entry) => entry.id === id);
const TOOLS = { node: 'v24.0.0', pnpm: '10.34.7' };
const TREE = [
  { path: 'apps/web/app/page.tsx', blob: sha('1') },
  { path: 'apps/mobile/app/index.tsx', blob: sha('2') },
  { path: 'packages/ui/core/src/index.ts', blob: sha('3') },
  { path: 'docs/development/ci-and-deploys.md', blob: sha('4') },
  { path: 'pnpm-lock.yaml', blob: sha('5') },
  { path: '.github/workflows/ci.yml', blob: sha('6') },
  { path: 'scripts/ci-lane-proof.mjs', blob: sha('7') },
];
const key = (overrides = {}) =>
  computeLaneKey({
    lane: lane(overrides.lane ?? 'js_test_web'),
    tree: overrides.tree ?? TREE,
    workflowText: overrides.workflowText ?? WORKFLOW_TEXT,
    tools: overrides.tools ?? TOOLS,
  });
const replaceBlob = (file, blob) =>
  TREE.map((entry) => (entry.path === file ? { ...entry, blob } : entry));

test('only the approved test lanes accept a laptop proof', () => {
  assert.deepEqual(
    proofLanes().map((entry) => entry.id),
    ['js_lint', 'js_typecheck', 'js_test_web', 'js_test_mobile', 'js_test_rest'],
  );
  // Never: CodeQL, security and secret scans, dependency audit, container and
  // IaC scans, repository guards, database, builds and packaging, E2E, and
  // every Rust lane (the Linux Rust job also runs cargo-deny advisories, and
  // macOS and Windows cannot be proven from this Mac).
  for (const lanes of Object.values(CI_LANES)) {
    for (const entry of lanes) {
      if (
        !['js_lint', 'js_typecheck', 'js_test_web', 'js_test_mobile', 'js_test_rest'].includes(
          entry.id,
        )
      ) {
        assert.notEqual(entry.laptopProof, true, entry.id);
      }
    }
  }
});

test('the key changes with any input file, the command, the lockfile or a tool version', () => {
  const base = key();
  assert.equal(key(), base, 'the key is deterministic');
  assert.equal(
    key({ tree: replaceBlob('docs/development/ci-and-deploys.md', sha('9')) }),
    base,
    'a file the lane does not read leaves the key alone',
  );
  assert.equal(key({ tree: [...TREE].reverse() }), base, 'tree order does not matter');
  for (const [what, changed] of [
    ['an input file', key({ tree: replaceBlob('apps/web/app/page.tsx', sha('9')) })],
    ['a shared package', key({ tree: replaceBlob('packages/ui/core/src/index.ts', sha('9')) })],
    ['a new input file', key({ tree: [...TREE, { path: 'apps/web/new.ts', blob: sha('8') }] })],
    ['the workflow file', key({ tree: replaceBlob('.github/workflows/ci.yml', sha('9')) })],
    ['the lockfile', key({ tree: replaceBlob('pnpm-lock.yaml', sha('9')) })],
    ['the proof runner', key({ tree: replaceBlob('scripts/ci-lane-proof.mjs', sha('9')) })],
    [
      'the command',
      key({
        workflowText: (() => {
          const needle = 'run_tests --filter=@agiworkforce/mobile';
          assert.ok(WORKFLOW_TEXT.includes(needle), 'the mutated command must exist in ci.yml');
          return WORKFLOW_TEXT.replace(needle, `${needle} --bail`);
        })(),
      }),
    ],
    ['the node version', key({ tools: { ...TOOLS, node: 'v24.0.1' } })],
    ['the pnpm version', key({ tools: { ...TOOLS, pnpm: '10.34.8' } })],
    ['the lane', key({ lane: 'js_test_mobile' })],
  ]) {
    assert.notEqual(changed, base, what);
  }
});

test('the command is the job definition CI runs, cut without a YAML parser', () => {
  const text = jobDefinitionText(WORKFLOW_TEXT, 'js-lint');
  assert.match(text, /^ {2}js-lint:\n/);
  assert.match(text, /pnpm exec turbo run lint\n/);
  assert.doesNotMatch(text, /^ {2}js-typecheck:/m);
  // The runner expression is an anchor the first job defines, so the cut text holds its alias.
  const job = parseYaml(WORKFLOW_TEXT).jobs['js-lint'];
  const anchor = `anchor: &linux ${job['runs-on']}`;
  assert.deepEqual(parseYaml(`${anchor}\njobs:\n${text}\n`).jobs['js-lint'], job);
});

test('the proof runner reproduces each lane job and refuses what it cannot', () => {
  const jobs = parseYaml(WORKFLOW_TEXT).jobs;
  const rest = laneSteps(jobs['js-verify'], {
    lane: 'rest',
    label: 'x',
    shard: 1,
    shards: 1,
    base: 'all',
  });
  assert.ok(rest.some((step) => step.name === 'Verify both database driver contracts'));
  const web = laneSteps(jobs['js-verify'], {
    lane: 'web',
    label: 'x',
    shard: 2,
    shards: 3,
    base: 'all',
  });
  assert.ok(!web.some((step) => step.name === 'Verify both database driver contracts'));
  assert.deepEqual(
    [web.at(-1).env.TEST_LANE, web.at(-1).env.TEST_SHARD, web.at(-1).env.TEST_BASE],
    ['web', '2', 'all'],
  );
  assert.equal(
    laneSteps(jobs['js-lint'], {}).at(-1).env.CI_LANE_BASE,
    'all',
    'a proof runs the whole graph',
  );
  assert.throws(() => laneSteps({ steps: [{ uses: 'someone/else@v1' }] }, {}), /cannot reproduce/);
  assert.throws(
    () => laneSteps({ steps: [{ run: 'x', env: { A: '${{ secrets.X }}' } }] }, {}),
    /cannot evaluate/,
  );
  assert.throws(
    () => laneSteps({ steps: [{ run: 'x', if: "github.event_name == 'push'" }] }, {}),
    /cannot evaluate the condition/,
  );
  const both = { steps: [{ run: 'x', if: "matrix.lane == 'web' && matrix.shard == 1" }] };
  assert.equal(laneSteps(both, { lane: 'web', shard: 1 }).length, 1);
  assert.equal(laneSteps(both, { lane: 'web', shard: 2 }).length, 0);
  assert.equal(laneSteps(both, { lane: 'rest', shard: 1 }).length, 0);
  const one = (condition, matrix) => laneSteps({ steps: [{ run: 'x', if: condition }] }, matrix);
  assert.equal(one("matrix.lane == 'WEB'", { lane: 'web' }).length, 1, 'strings ignore case');
  assert.equal(one("matrix.shard == '1'", { shard: 1 }).length, 1, 'a number equals its digits');
  assert.equal(one('matrix.shard == 1', { shard: '1' }).length, 1, 'digits equal the number');
  for (const [condition, matrix] of [
    ["matrix.lane == 'web' || matrix.shard == 1", { lane: 'web', shard: 1 }],
    ["(matrix.lane == 'web') && matrix.shard == 1", { lane: 'web', shard: 1 }],
    ["matrix.lane == 'web' && github.event_name == 'push'", { lane: 'web', shard: 1 }],
    ["matrix.lane=='web'", { lane: 'web' }],
    ["matrix.lane != 'web'", { lane: 'web' }],
    ["matrix.missing == ''", { lane: 'web' }],
    ['matrix.missing == 0', { lane: 'web' }],
    ["matrix.shard == '01'", { shard: 1 }],
    ['matrix.shard == 1', { shard: '01' }],
    ['matrix.shard == 1', { shard: 1.5 }],
    ["matrix.flag == 'true'", { flag: true }],
    ["matrix.empty == ''", { empty: null }],
    ["matrix.lane == 'wéb'", { lane: 'wéb' }],
  ]) {
    assert.throws(() => one(condition, matrix), /cannot evaluate the condition/, condition);
  }
});

test('a proof counts only for the exact commit, a pass, and the recomputed key', () => {
  const keys = new Map([['js_lint', 'k1']]);
  const note = (proof) => ({ version: 1, proofs: { js_lint: proof } });
  const unsigned = { key: 'k1', commit: sha('c'), result: 'pass', at: '2026-12-01T10:00:00.000Z' };
  const good = { ...unsigned, signature: fakeSign({ payload: proofPayload('js_lint', unsigned) }) };
  const verify = fakeVerify;
  assert.deepEqual(
    provenLanes({ note: note(good), commit: sha('c'), keys, verify }).get('js_lint'),
    {
      at: good.at,
    },
  );
  for (const bad of [
    { ...good, key: 'k2' },
    { ...good, commit: sha('d') },
    { ...good, result: 'fail' },
    { ...good, at: undefined },
    // The signature covers the key, commit, result and time: editing any of
    // them after signing breaks it, and so does dropping it.
    { ...good, at: '2026-12-02T10:00:00.000Z' },
    { ...unsigned },
    { ...good, signature: 'not a signature' },
  ]) {
    assert.equal(provenLanes({ note: note(bad), commit: sha('c'), keys, verify }).size, 0);
  }
  assert.equal(provenLanes({ note: null, commit: sha('c'), keys, verify }).size, 0);
  assert.equal(
    provenLanes({ note: note(good), commit: sha('c'), keys }).size,
    0,
    'without a verifier nothing is proven',
  );
});

const mainEnvironment = {
  GITHUB_EVENT_NAME: 'push',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_TOKEN: 'fixture-token',
  GITHUB_RUN_ID: '900',
  GITHUB_SHA: sha('c'),
};

function selectWithProofs(readLaneProofs, changes = ['apps/web/a.ts', 'packages/ui/core/a.ts']) {
  const jobs = CI_LANES['ci.yml'].flatMap((entry) =>
    entry.jobs.map((name) => ({ name, status: 'completed', conclusion: 'success' })),
  );
  const fetchImpl = async (url) =>
    new globalThis.Response(
      JSON.stringify(
        url.pathname.endsWith('/runs')
          ? {
              workflow_runs: [
                {
                  id: 10,
                  head_sha: sha('a'),
                  head_branch: 'main',
                  event: 'push',
                  head_repository: { full_name: 'owner/repo' },
                  path: '.github/workflows/ci.yml',
                },
              ],
            }
          : { jobs },
      ),
    );
  return selectCiLanes('ci.yml', mainEnvironment, {
    fetchImpl,
    apiUrl: 'https://api.github.test',
    isUsableBaseline: () => true,
    changedFiles: () => changes,
    readLaneProofs,
  });
}

test('a matching proof skips its lane and says so; other lanes still run', async () => {
  const at = '2026-12-01T10:00:00.000Z';
  let asked;
  const decisions = await selectWithProofs(async (request) => {
    asked = request;
    return new Map([
      ['js_test_web', { at }],
      // An ineligible lane is never passed in, and a stray answer is ignored.
      ['security', { at }],
    ]);
  });
  assert.equal(asked.commit, sha('c'));
  assert.deepEqual(
    asked.lanes.map((entry) => entry.id),
    proofLanes().map((entry) => entry.id),
  );
  assert.deepEqual(decisions.get('js_test_web'), {
    run: false,
    base: sha('a'),
    reason: `verified on the laptop at ${at}`,
  });
  assert.equal(decisions.get('js_test_mobile').run, true);
  assert.equal(decisions.get('security').run, true);
  assert.equal(decisions.get('js_build').run, true);
});

test('an ineligible lane ignores a proof', () => {
  for (const id of ['security', 'database', 'js_build', 'rust_desktop_cli', 'web_a11y']) {
    const decision = decideCiLane(lane(id), 'ci.yml', {
      mode: 'main',
      baseline: sha('a'),
      files: ['apps/web/a.ts', 'crates/x/src/lib.rs'],
      proof: { at: '2026-12-01T10:00:00.000Z' },
    });
    assert.equal(decision.run, true, id);
  }
  assert.equal(
    decideCiLane(lane('js_lint'), 'ci.yml', { mode: 'full', proof: { at: 'x' } }).run,
    true,
    'a scheduled or manual run ignores proofs',
  );
});

test('a missing notes ref, or a failing reader, runs every lane as without proofs', async () => {
  const failingGit = (args) => {
    if (args[0] === 'fetch') throw new Error("couldn't find remote ref refs/notes/ci-proofs");
    if (args[0] === 'notes') throw new Error('no note found');
    throw new Error(`unexpected git ${args.join(' ')}`);
  };
  assert.equal(readProofNote(sha('c'), { fetch: true, run: failingGit }), null);
  const without = await selectWithProofs(undefined);
  const missing = await selectWithProofs(async () => new Map());
  const broken = await selectWithProofs(async () => {
    throw new Error('notes ref unreadable');
  });
  for (const decisions of [missing, broken]) {
    assert.deepEqual([...decisions], [...without]);
  }
  assert.equal(without.get('js_test_web').run, true);
});

test('a lane red on main is skipped only by a proof of this exact commit', async () => {
  // No green baseline: the lane would run whole. A proof recorded for another
  // commit (even with an equal key) cannot stand in.
  const keys = new Map([['js_lint', 'k']]);
  const proof = { key: 'k', commit: sha('b'), result: 'pass', at: 'then' };
  assert.equal(
    provenLanes({ note: { version: 1, proofs: { js_lint: proof } }, commit: sha('c'), keys }).size,
    0,
  );
  assert.equal(
    decideCiLane(lane('js_lint'), 'ci.yml', { mode: 'main', baseline: null, files: null }).run,
    true,
  );
  assert.equal(
    decideCiLane(lane('js_lint'), 'ci.yml', {
      mode: 'main',
      baseline: null,
      files: null,
      proof: { at: 'now' },
    }).run,
    false,
  );
});

function fixtureRepository(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-proof-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const environment = {
    PATH: process.env.PATH,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(directory, '.empty-config'),
    GIT_AUTHOR_NAME: 'Proof Fixture',
    GIT_AUTHOR_EMAIL: 'proof@example.invalid',
    GIT_COMMITTER_NAME: 'Proof Fixture',
    GIT_COMMITTER_EMAIL: 'proof@example.invalid',
  };
  fs.writeFileSync(environment.GIT_CONFIG_GLOBAL, '');
  const git = (args) =>
    execFileSync('git', args, {
      cwd: directory,
      env: environment,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  git(['init', '--quiet']);
  for (const file of [
    '.github/workflows/ci.yml',
    'package.json',
    'scripts/ci-lane-proof.mjs',
    ALLOWED_SIGNERS_FILE,
  ]) {
    fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    fs.copyFileSync(file, path.join(directory, file));
  }
  fs.writeFileSync(path.join(directory, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');
  fs.mkdirSync(path.join(directory, 'apps/web'), { recursive: true });
  fs.writeFileSync(path.join(directory, 'apps/web/a.ts'), 'export {};\n');
  fs.writeFileSync(path.join(directory, '.gitignore'), '.empty-config\n');
  git(['add', '.']);
  git(['commit', '--quiet', '-m', 'fixture']);
  return { directory, git };
}

const proveOptions = (git, passes) => ({
  git,
  sign: fakeSign,
  verify: fakeVerify,
  signingKey: '/nonexistent/owner-key',
  runSteps: () => passes,
  pnpmVersion: () => '10.34.7',
  nodeVersion: 'v24.0.0',
  parseYaml,
  log: () => {},
  now: () => new Date('2026-12-01T10:00:00.000Z'),
});

test('prove writes a proof only when every step passed, and CI reads the same key', async (t) => {
  const { git } = fixtureRepository(t);
  const commit = git(['rev-parse', 'HEAD']).trim();

  assert.deepEqual(await prove('js_lint', proveOptions(git, false)), { proven: false });
  assert.equal(readProofNote(commit, { run: git }), null, 'a failed run writes nothing');

  const result = await prove('js_lint', proveOptions(git, true));
  assert.equal(result.proven, true);
  const note = readProofNote(commit, { run: git });
  const recorded = { key: result.key, commit, result: 'pass', at: '2026-12-01T10:00:00.000Z' };
  assert.deepEqual(note.proofs.js_lint, {
    ...recorded,
    signature: fakeSign({ payload: proofPayload('js_lint', recorded) }),
  });

  const read = (nodeVersion, verify = fakeVerify) =>
    readLaneProofs(
      { workflow: 'ci.yml', lanes: proofLanes(), commit },
      { git, fetch: false, nodeVersion, verify },
    );
  assert.deepEqual([...(await read('v24.0.0'))], [['js_lint', { at: '2026-12-01T10:00:00.000Z' }]]);
  assert.equal((await read('v24.0.1')).size, 0, 'another node version does not match');
  assert.equal((await read('v24.0.0', () => false)).size, 0, 'a rejected signature');
  // With the real verifier and the committed allowed signers, the fake
  // signature is refused.
  const real = await readLaneProofs(
    { workflow: 'ci.yml', lanes: proofLanes(), commit },
    { git, fetch: false, nodeVersion: 'v24.0.0' },
  );
  assert.equal(real.size, 0);

  await prove('js_test_mobile', proveOptions(git, true));
  assert.deepEqual(Object.keys(readProofNote(commit, { run: git }).proofs).sort(), [
    'js_lint',
    'js_test_mobile',
  ]);
});

test('prove refuses an ineligible lane, a dirty tree and a mismatched pnpm', async (t) => {
  const { directory, git } = fixtureRepository(t);
  await assert.rejects(prove('security', proveOptions(git, true)), /cannot be proven/);
  await assert.rejects(
    prove('js_lint', { ...proveOptions(git, true), pnpmVersion: () => '9.0.0' }),
    /pins 10\.34\.7/,
  );
  fs.writeFileSync(path.join(directory, 'apps/web/a.ts'), 'export const changed = 1;\n');
  await assert.rejects(prove('js_lint', proveOptions(git, true)), /Commit or remove every change/);
  fs.writeFileSync(path.join(directory, 'apps/web/a.ts'), 'export {};\n');
  fs.writeFileSync(path.join(directory, 'apps/web/untracked.ts'), 'export {};\n');
  await assert.rejects(prove('js_lint', proveOptions(git, true)), /Commit or remove every change/);
});

test('only the proof script writes the notes ref, and CI only reads it', () => {
  // Every script, workflow and hook that could run git against the notes ref.
  const tracked = execFileSync(
    'git',
    ['ls-files', '-co', '--exclude-standard', '--', 'scripts', '.github', '.husky', 'package.json'],
    { encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER },
  )
    .split('\n')
    .filter(
      (file) =>
        (/\.(mjs|js|cjs|sh|ya?ml|json)$/.test(file) || file.startsWith('.husky/')) &&
        fs.existsSync(file),
    );
  const writers = tracked.filter((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return /notes[^\n]*\badd\b/.test(text) && /ci-proofs|PROOF_NOTES_REF/.test(text);
  });
  assert.deepEqual(writers, ['scripts/ci-lane-proof.mjs']);
  assert.equal(PROOF_NOTES_REF, 'refs/notes/ci-proofs');
  const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(
    manifest.scripts['ci:prove'],
    'bash scripts/dev/heavy-job.sh node scripts/ci-lane-proof.mjs prove',
  );
  const scope = parseYaml(WORKFLOW_TEXT).jobs.scope;
  const step = scope.steps.find((entry) => entry.id === 'scope');
  assert.equal(step.env.PR_HEAD_SHA, '${{ github.event.pull_request.head.sha }}');
});

test('prove refuses to record a proof the listed signer did not sign', async (t) => {
  const { git } = fixtureRepository(t);
  const commit = git(['rev-parse', 'HEAD']).trim();
  await assert.rejects(
    prove('js_lint', { ...proveOptions(git, true), verify: () => false }),
    /is not the signer/,
  );
  assert.equal(readProofNote(commit, { run: git }), null);
});

test('the real verifier refuses unsigned, malformed and unlisted proofs', () => {
  const allowedSigners = fs.readFileSync(ALLOWED_SIGNERS_FILE, 'utf8');
  const payload = proofPayload('js_lint', { key: 'k', commit: sha('c'), result: 'pass', at: 'x' });
  const armored = [
    '-----BEGIN SSH SIGNATURE-----',
    Buffer.from('SSHSIG not a real signature').toString('base64'),
    '-----END SSH SIGNATURE-----',
  ].join('\n');
  for (const [signature, signers] of [
    [undefined, allowedSigners],
    ['', allowedSigners],
    ['FAKE SIGNATURE', allowedSigners],
    [armored, allowedSigners],
    [armored, ''],
  ]) {
    assert.equal(verifyProofSignature({ payload, signature, allowedSigners: signers }), false);
  }
  assert.equal(
    verifyProofSignature({ payload, signature: armored, allowedSigners, keygen: '/nonexistent' }),
    false,
  );
});

test('the allowed signers file lists only the owner principal for the proof namespace', () => {
  const lines = fs
    .readFileSync(ALLOWED_SIGNERS_FILE, 'utf8')
    .split('\n')
    .filter((line) => line.trim() && !line.startsWith('#'));
  assert.equal(lines.length, 1);
  assert.match(
    lines[0],
    new RegExp(`^${PROOF_PRINCIPAL} namespaces="${PROOF_NAMESPACE}" ssh-ed25519 [A-Za-z0-9+/=]+$`),
  );
});

test('a pull request reads the allowed signers from its target branch', async () => {
  let asked;
  await selectCiLanes(
    'ci.yml',
    {
      GITHUB_EVENT_NAME: 'pull_request',
      BASE_REF: 'main',
      PR_HEAD_SHA: sha('c'),
    },
    {
      mergeBase: () => sha('b'),
      changedFiles: () => ['apps/web/a.ts'],
      readLaneProofs: async (request) => {
        asked = request;
        return new Map();
      },
    },
  );
  assert.equal(asked.trustedRef, 'origin/main');
});

function attemptsApi(attempts, { fail = false } = {}) {
  return async (url) => {
    if (fail) return new globalThis.Response('{}', { status: 502 });
    const match = /\/attempts\/(\d+)\/jobs$/.exec(url.pathname);
    if (match) {
      return new globalThis.Response(JSON.stringify({ jobs: attempts[Number(match[1]) - 1] }));
    }
    const jobs = CI_LANES['ci.yml'].flatMap((entry) =>
      entry.jobs.map((name) => ({ name, status: 'completed', conclusion: 'success' })),
    );
    return new globalThis.Response(
      JSON.stringify(
        url.pathname.endsWith('/runs')
          ? {
              workflow_runs: [
                {
                  id: 10,
                  head_sha: sha('a'),
                  head_branch: 'main',
                  event: 'push',
                  head_repository: { full_name: 'owner/repo' },
                  path: '.github/workflows/ci.yml',
                },
              ],
            }
          : { jobs },
      ),
    );
  };
}

test('a proof cannot turn a lane that failed in an earlier attempt of the run green', async () => {
  const at = '2026-12-01T10:00:00.000Z';
  const failedWeb = [
    { name: 'JS tests (web 2 of 3)', status: 'completed', conclusion: 'failure' },
    { name: 'JS lint', status: 'completed', conclusion: 'success' },
  ];
  const select = (attempt, fetchImpl) =>
    selectCiLanes(
      'ci.yml',
      { ...mainEnvironment, GITHUB_RUN_ATTEMPT: String(attempt) },
      {
        fetchImpl,
        apiUrl: 'https://api.github.test',
        isUsableBaseline: () => true,
        changedFiles: () => ['apps/web/a.ts', 'packages/ui/core/a.ts'],
        readLaneProofs: async () =>
          new Map([
            ['js_test_web', { at }],
            ['js_lint', { at }],
          ]),
      },
    );
  const rerun = await select(2, attemptsApi([failedWeb]));
  assert.equal(rerun.get('js_test_web').run, true, 'failed in attempt 1');
  assert.equal(rerun.get('js_lint').run, false, 'passed in attempt 1');
  const first = await select(1, attemptsApi([]));
  assert.equal(first.get('js_test_web').run, false);
  // When the earlier attempts cannot be read, no proof is accepted.
  let calls = 0;
  const flaky = async (url) => {
    if (url.pathname.includes('/attempts/')) {
      calls += 1;
      return new globalThis.Response('{}', { status: 502 });
    }
    return attemptsApi([])(url);
  };
  const unknown = await select(3, flaky);
  assert.ok(calls > 0);
  assert.equal(unknown.get('js_test_web').run, true);
  assert.equal(unknown.get('js_lint').run, true);
  await assert.rejects(
    lanesFailedInEarlierAttempts('ci.yml', CI_LANES['ci.yml'], { GITHUB_RUN_ATTEMPT: '2' }),
    /run is unknown/,
  );
});
