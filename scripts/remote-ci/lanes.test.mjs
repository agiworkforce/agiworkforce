import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluate, evaluateCondition, interpolate } from './expressions.mjs';
import {
  allLanes,
  applyStepResult,
  assertNoKey,
  expandMatrix,
  initialState,
  jobOutputs,
  parseFileCommands,
  renderStep,
  workflowLanes,
} from './lanes.mjs';

const pins = { nodeMajor: '24', pnpm: '10.34.7', rust: '1.100.1' };
const run = {
  event: 'pull_request',
  sha: 'a'.repeat(40),
  ref: 'refs/heads/feature',
  baseRef: 'main',
  repository: 'owner/repo',
};
const lanesOf = (yaml, extra = {}) => workflowLanes('ci.yml', yaml, { run, pins, ...extra });
const byId = (lanes, id) => {
  const lane = lanes.find((entry) => entry.id === id);
  assert.ok(lane, `lane ${id} in ${lanes.map((entry) => entry.id).join(', ')}`);
  return lane;
};
const context = (values, status = 'success') => ({
  status,
  values: { github: {}, env: {}, matrix: {}, ...values },
});

describe('expressions', () => {
  it('compares strings case-insensitively and coerces mixed types to numbers', () => {
    assert.equal(evaluate("'Linux' == 'linux'", context({})), true);
    assert.equal(evaluate("'1' == 1", context({})), true);
    assert.equal(evaluate('null == 0', context({})), true);
    assert.equal(evaluate('matrix.shard >= 2', context({ matrix: { shard: 2 } })), true);
  });

  it('returns operands from && and ||, and supports the documented functions', () => {
    assert.equal(evaluate("matrix.x || 'fallback'", context({ matrix: {} })), 'fallback');
    assert.equal(evaluate('contains(fromJSON(\'["a","b"]\'), \'B\')', context({})), true);
    assert.equal(evaluate("format('{0}/{1}', 'web', 3)", context({})), 'web/3');
    assert.equal(
      evaluate(
        "startsWith(github.ref, 'refs/heads/')",
        context({ github: { ref: 'refs/heads/x' } }),
      ),
      true,
    );
    assert.equal(evaluate("join(fromJSON('[1,2]'), '+')", context({})), '1+2');
  });

  it('reads `.*` filters and bracket access', () => {
    const needs = { a: { result: 'success' }, b: { result: 'failure' } };
    assert.equal(evaluate("contains(needs.*.result, 'failure')", context({ needs })), true);
    assert.equal(evaluate("needs['a'].result", context({ needs })), 'success');
  });

  it('implies success() unless a status function appears', () => {
    assert.equal(
      evaluateCondition("matrix.id == 'rest'", context({ matrix: { id: 'rest' } }, 'failure')),
      false,
    );
    assert.equal(evaluateCondition('${{ !cancelled() }}', context({}, 'failure')), true);
    assert.equal(evaluateCondition('always()', context({}, 'failure')), true);
    assert.equal(evaluateCondition('failure()', context({}, 'failure')), true);
    assert.equal(evaluateCondition(undefined, context({}, 'failure')), false);
  });

  it('rejects contexts it does not know instead of guessing', () => {
    assert.throws(() => evaluate('unknown.thing', context({})), /Unknown context/);
    assert.throws(
      () => interpolate('${{ toLower(github.ref) }}', context({ github: { ref: 'x' } })),
      /Unsupported function/,
    );
  });
});

describe('matrix expansion', () => {
  it('crosses axes, then applies exclude and include as GitHub does', () => {
    const combinations = expandMatrix({
      os: ['ubuntu', 'windows'],
      node: [22, 24],
      exclude: [{ os: 'windows', node: 22 }],
      include: [
        { node: 24, extra: 'yes' },
        { os: 'macos', node: 24 },
      ],
    });
    assert.deepEqual(combinations, [
      { os: 'ubuntu', node: 22 },
      { os: 'ubuntu', node: 24, extra: 'yes' },
      { os: 'windows', node: 24, extra: 'yes' },
      { os: 'macos', node: 24 },
    ]);
  });

  it('treats an include-only matrix as the list of combinations', () => {
    assert.deepEqual(expandMatrix({ include: [{ id: 'a' }, { id: 'b' }] }), [
      { id: 'a' },
      { id: 'b' },
    ]);
  });

  it('names lanes from the matrix id, label or values', () => {
    const lanes = lanesOf(`
jobs:
  t:
    runs-on: ubuntu-24.04
    strategy:
      matrix:
        include:
          - { id: web-1, args: --shard 1/2 }
          - { id: rest, args: --except web }
    steps:
      - run: node run.mjs \${{ matrix.args }}
  a:
    name: A (\${{ matrix.shard }} of \${{ strategy.job-total }})
    runs-on: ubuntu-24.04
    strategy:
      matrix:
        shard: [1, 2]
    steps:
      - run: echo
`);
    assert.deepEqual(
      lanes.map((lane) => lane.id),
      ['ci/t/web-1', 'ci/t/rest', 'ci/a/1', 'ci/a/2'],
    );
    assert.equal(byId(lanes, 'ci/a/2').name, 'A (2 of 2)');
  });

  it('expands a matrix from planning job outputs once they are known', () => {
    const yaml = `
jobs:
  scope:
    runs-on: ubuntu-24.04
    outputs:
      matrix: \${{ steps.s.outputs.matrix }}
    steps:
      - id: s
        run: echo "matrix=[]" >> "$GITHUB_OUTPUT"
  verify:
    runs-on: ubuntu-24.04
    needs: scope
    if: needs.scope.outputs.matrix != '[]'
    strategy:
      matrix:
        include: \${{ fromJSON(needs.scope.outputs.matrix) }}
    steps:
      - run: echo \${{ matrix.lane }}
`;
    const unplanned = lanesOf(yaml);
    assert.equal(byId(unplanned, 'ci/scope').planning, true);
    assert.equal(
      byId(unplanned, 'ci/verify/*').selection,
      'selected at run time by the planning job',
    );
    const matrix = JSON.stringify([
      { lane: 'web', label: 'web 1 of 2' },
      { lane: 'web', label: 'web 2 of 2' },
    ]);
    const planned = lanesOf(yaml, { plan: { scope: { result: 'success', outputs: { matrix } } } });
    assert.deepEqual(
      planned.filter((lane) => !lane.planning).map((lane) => [lane.id, lane.selected]),
      [
        ['ci/verify/web-1-of-2', true],
        ['ci/verify/web-2-of-2', true],
      ],
    );
    const empty = lanesOf(yaml, {
      plan: { scope: { result: 'success', outputs: { matrix: '[]' } } },
    });
    assert.equal(empty.find((lane) => lane.jobId === 'verify').selected, false);
  });
});

describe('support verdicts', () => {
  const lanes = lanesOf(`
jobs:
  mac:
    runs-on: macos-15
    steps: [{ run: echo }]
  redis:
    runs-on: ubuntu-24.04
    services:
      redis: { image: 'redis:7', ports: ['6379:6379'] }
    steps: [{ run: echo }]
  pg:
    runs-on: ubuntu-24.04
    services:
      postgres:
        image: pgvector/pgvector:pg16
        env: { POSTGRES_DB: test_db, POSTGRES_USER: postgres, POSTGRES_PASSWORD: pw }
        ports: ['5432:5432']
    steps: [{ run: echo }]
  secret-env:
    runs-on: ubuntu-24.04
    env:
      DATABASE_URL: \${{ secrets.DB_URL }}
    steps: [{ run: echo }]
  secret-run:
    runs-on: ubuntu-24.04
    steps:
      - run: deploy --token \${{ secrets.DEPLOY_TOKEN }}
  gui:
    runs-on: ubuntu-24.04
    steps:
      - run: xvfb-run --auto-servernum cargo test
  browsers:
    runs-on: ubuntu-24.04
    steps:
      - run: pnpm exec playwright install --with-deps
  chromium:
    runs-on: ubuntu-24.04
    steps:
      - run: pnpm exec playwright install --with-deps chromium
  apt:
    runs-on: ubuntu-24.04
    steps:
      - run: sudo apt-get install -y libwebkit2gtk-4.1-dev git
  after:
    runs-on: ubuntu-24.04
    needs: [pg]
    steps: [{ run: echo }]
  private-only:
    runs-on: ubuntu-24.04
    steps:
      - if: github.event.repository.private == true
        uses: ./.github/actions/prepare-runner-memory
      - uses: actions/checkout@abc
      - uses: pnpm/action-setup@abc
      - uses: actions/setup-node@abc
        with: { node-version: 24, cache: pnpm }
      - run: echo
  other-node:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/setup-node@abc
        with: { node-version: 20 }
  unknown-action:
    runs-on: ubuntu-24.04
    steps:
      - uses: codecov/codecov-action@abc
`);
  const verdict = (id) => byId(lanes, id);

  it('keeps non-Linux runners on GitHub', () => {
    assert.equal(verdict('ci/mac').supported, false);
    assert.match(verdict('ci/mac').reasons[0], /non-Linux runner \(macos-15\)/);
  });

  it('stands in for a pg16 service and refuses any other', () => {
    assert.equal(verdict('ci/pg').supported, true);
    assert.match(verdict('ci/pg').servicesScript, /createdb -O 'postgres' 'test_db'/);
    assert.ok(
      verdict('ci/pg').servicesScript.includes("-qc 'ALTER ROLE postgres PASSWORD '\\''pw'\\'';'"),
    );
    assert.equal(verdict('ci/redis').supported, false);
  });

  it('does not take a file named *-secrets.test.mjs for a secret', () => {
    const [lane] = lanesOf(
      'jobs: { a: { runs-on: ubuntu-24.04, steps: [{ run: node --test scripts/require-ci-secrets.test.mjs }] } }',
    );
    assert.deepEqual(lane.reasons, []);
  });

  it('runs a lane whose secrets are env only, with the value empty, and refuses one whose command reads a secret', () => {
    assert.equal(verdict('ci/secret-env').supported, true);
    assert.equal(verdict('ci/secret-env').jobEnv.DATABASE_URL, '');
    assert.match(verdict('ci/secret-env').notes.join(), /secrets\.DB_URL is empty/);
    assert.equal(verdict('ci/secret-run').supported, false);
    assert.match(verdict('ci/secret-run').reasons[0], /secrets\.DEPLOY_TOKEN/);
  });

  it('refuses xvfb, browsers beyond Chromium and system packages the template lacks', () => {
    assert.match(verdict('ci/gui').reasons.join(), /xvfb/);
    assert.match(verdict('ci/browsers').reasons.join(), /firefox, webkit/);
    assert.equal(verdict('ci/chromium').supported, true);
    assert.match(
      verdict('ci/apt').reasons.join(),
      /1 system packages the template lacks \(libwebkit2gtk-4\.1-dev\)/,
    );
  });

  it('refuses a lane that needs another lane, but not one that needs only a planning job', () => {
    assert.match(verdict('ci/after').reasons.join(), /other lanes \(pg\)/);
  });

  it('maps setup actions and ignores a step whose condition is false before the run', () => {
    assert.equal(verdict('ci/private-only').supported, true);
    assert.equal(verdict('ci/private-only').steps[0].skipped, true);
    assert.match(
      verdict('ci/other-node').reasons.join(),
      /Node 20 requested, template has Node 24/,
    );
    assert.match(
      verdict('ci/unknown-action').reasons.join(),
      /codecov\/codecov-action is not mapped/,
    );
  });
});

describe('step rendering', () => {
  const yaml = `
env:
  LEVEL: workflow
  SHARED: workflow
jobs:
  build:
    runs-on: ubuntu-24.04
    strategy:
      matrix:
        include:
          - { id: rest, args: --except web }
    env:
      SHARED: job
      E2B_API_KEY: \${{ secrets.E2B_API_KEY }}
    defaults:
      run:
        working-directory: apps
    steps:
      - id: first
        run: |
          echo "FROM_STEP=one" >> "$GITHUB_ENV"
          echo "value=42" >> "$GITHUB_OUTPUT"
      - name: Strict
        shell: bash
        working-directory: packages/x
        env:
          SHARED: step
        run: node run.mjs \${{ matrix.args }} \${{ steps.first.outputs.value }}
      - name: Only rest
        if: matrix.id == 'web'
        run: echo never
      - name: After failure
        if: \${{ !cancelled() }}
        run: echo cleanup
`;
  const lane = lanesOf(yaml)[0];

  it('expands matrix and step outputs and uses GitHub default shells', () => {
    let state = initialState();
    const first = renderStep(run, lane, lane.steps[0], state, { pins });
    assert.equal(first.command, 'bash -e /tmp/agi-ci/steps/0.sh');
    assert.equal(first.cwd, '/home/user/repo/apps');
    state = applyStepResult(state, lane.steps[0], {
      exitCode: 0,
      envFile: 'FROM_STEP=one\n',
      outputFile: 'value=42\n',
      pathFile: '/opt/tool/bin\n',
    });
    const second = renderStep(run, lane, lane.steps[1], state, { pins });
    assert.equal(second.script, 'node run.mjs --except web 42');
    assert.equal(second.command, 'bash --noprofile --norc -eo pipefail /tmp/agi-ci/steps/1.sh');
    assert.equal(second.cwd, '/home/user/repo/packages/x');
    assert.equal(second.envs.SHARED, 'step');
    assert.equal(second.envs.LEVEL, 'workflow');
    assert.equal(second.envs.FROM_STEP, 'one');
    assert.equal(second.envs.CI, 'true');
    assert.equal(second.envs.GITHUB_OUTPUT, '/tmp/agi-ci/file-commands/output_1');
    assert.equal(second.envs.RUNNER_TEMP, '/tmp/agi-ci/runner-temp');
    assert.match(second.envs.PATH, /^\/opt\/tool\/bin:/);
    assert.deepEqual(renderStep(run, lane, lane.steps[2], state, { pins }), { skip: true });
  });

  it('runs !cancelled() steps after a failure and skips default ones', () => {
    const failed = applyStepResult(initialState(), lane.steps[0], {
      exitCode: 1,
      envFile: '',
      outputFile: '',
      pathFile: '',
    });
    assert.equal(failed.status, 'failure');
    assert.deepEqual(renderStep(run, lane, lane.steps[1], failed, { pins }), { skip: true });
    assert.equal(renderStep(run, lane, lane.steps[3], failed, { pins }).skip, false);
  });

  it('never forwards the E2B key, even when a workflow names it', () => {
    const key = 'e2b_test_key_value_1234567890';
    const rendered = renderStep(run, lane, lane.steps[1], initialState(), { pins });
    assert.equal('E2B_API_KEY' in rendered.envs, false);
    assert.doesNotThrow(() => assertNoKey({ envs: rendered.envs, script: rendered.script }, key));
    assert.throws(
      () => assertNoKey({ script: `echo ${key}` }, key),
      /Refusing to send the E2B key/,
    );
    assert.throws(
      () => assertNoKey({ envs: { E2B_API_KEY: 'x' } }, key),
      /Refusing to send E2B_API_KEY/,
    );
    const lifted = applyStepResult(initialState(), lane.steps[0], {
      exitCode: 0,
      envFile: 'E2B_API_KEY=x\nGITHUB_SHA=y\nOK=1\n',
      outputFile: '',
      pathFile: '',
    });
    assert.deepEqual(lifted.env, { OK: '1' });
  });

  it('parses multi-line file commands and computes job outputs', () => {
    assert.deepEqual(parseFileCommands('A=1\nB<<EOF\nline 1\nline 2\nEOF\nC=x=y\n'), {
      A: '1',
      B: 'line 1\nline 2',
      C: 'x=y',
    });
    const planner = lanesOf(`
jobs:
  scope:
    runs-on: ubuntu-24.04
    outputs:
      go: \${{ steps.s.outputs.go }}
    steps:
      - { id: s, run: echo }
  use:
    runs-on: ubuntu-24.04
    needs: scope
    steps: [{ run: echo }]
`)[0];
    const state = applyStepResult(initialState(), planner.steps[0], {
      exitCode: 0,
      envFile: '',
      outputFile: 'go=true\n',
      pathFile: '',
    });
    assert.deepEqual(jobOutputs(planner, state), { go: 'true' });
  });

  it('maps the rust toolchain action to the template and its default flags', () => {
    const rust = lanesOf(`
jobs:
  r:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions-rust-lang/setup-rust-toolchain@abc
        with: { toolchain: '1.100.1', components: 'clippy, llvm-tools' }
`)[0];
    const rendered = renderStep(run, rust, rust.steps[0], initialState(), { pins });
    assert.match(rendered.script, /rustup component add llvm-tools --toolchain 1\.100\.1/);
    // setup-rust-toolchain v2.0.2 defaults: no RUSTFLAGS, CARGO_BUILD_WARNINGS=deny.
    assert.doesNotMatch(rendered.script, /RUSTFLAGS/);
    assert.match(
      rendered.script,
      /\[ -n "\$\{CARGO_BUILD_WARNINGS\+set\}" \] \|\| echo 'CARGO_BUILD_WARNINGS=deny'/,
    );
  });
});

describe('repository workflows', () => {
  it('translates every workflow without throwing', async () => {
    const fs = await import('node:fs');
    const texts = Object.fromEntries(
      ['ci.yml', 'test-l1.yml', 'repo-operability.yml'].map((file) => [
        file,
        fs.readFileSync(new URL(`../../.github/workflows/${file}`, import.meta.url), 'utf8'),
      ]),
    );
    const lanes = allLanes(texts, { run, pins });
    assert.ok(lanes.some((lane) => lane.id === 'ci/repo-guards' && lane.supported));
    assert.ok(lanes.some((lane) => lane.id === 'ci/macos-smoke' && !lane.supported));
  });
});
