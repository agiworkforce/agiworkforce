import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { URL } from 'node:url';
import { mergeCoverageSlices, runCoverage, runCoverageSlice } from './run-coverage.mjs';
import { parse } from 'yaml';

function fixture(t, cases) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-runner-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const projects = cases.map((_, i) => `packages/p${i}`);
  fs.writeFileSync(
    path.join(root, 'vitest.config.ts'),
    `({ test: { projects: ${JSON.stringify(projects)} } })`,
  );
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({
      scripts: {
        'test:coverage': 'node scripts/run-coverage.mjs --coverage.thresholds.lines=75',
      },
    }),
  );
  for (const [i, entry] of cases.entries()) {
    const cwd = path.join(root, projects[i]);
    const runner = path.join(cwd, 'node_modules/vitest');
    fs.mkdirSync(runner, { recursive: true });
    fs.writeFileSync(path.join(runner, 'package.json'), '{"name":"vitest"}');
    fs.writeFileSync(path.join(cwd, 'package.json'), '{}');
    const file = path.join(root, entry.shared ? 'shared.ts' : `file${i}.ts`);
    const report = {
      [file]: {
        path: file,
        statementMap: {
          0: { start: { line: 1, column: 0 }, end: { line: 1, column: 10 } },
          1: { start: { line: 2, column: 0 }, end: { line: 2, column: 10 } },
        },
        s: { 0: entry.hits?.[0] ?? 1, 1: entry.hits?.[1] ?? 1 },
        fnMap: {},
        f: {},
        branchMap: {},
        b: {},
      },
    };
    fs.writeFileSync(
      path.join(runner, 'vitest.mjs'),
      `
      import fs from 'node:fs'; import path from 'node:path';
      if(process.cwd() !== ${JSON.stringify(cwd)}) throw new Error('Wrong package cwd');
      const dir = process.argv.find(a=>a.startsWith('--coverage.reportsDirectory=')).split('=').slice(1).join('=');
      fs.mkdirSync(dir,{recursive:true});
      ${entry.missing ? '' : `fs.writeFileSync(path.join(dir,'coverage-final.json'),${JSON.stringify(entry.malformed ? 'broken' : JSON.stringify(entry.empty ? {} : report))});`}
      process.exitCode=${entry.exit ?? 0};
    `,
    );
  }
  return root;
}

test('uses each package runner and cwd, then merges duplicate source files by coverage', (t) => {
  const root = fixture(t, [
    { shared: true, hits: [1, 0] },
    { shared: true, hits: [0, 1] },
  ]);
  assert.equal(runCoverage(root), 0);
  const summary = JSON.parse(fs.readFileSync(path.join(root, 'coverage/coverage-summary.json')));
  assert.equal(summary.total.lines.total, 2);
  assert.equal(summary.total.lines.pct, 100);
});

test('a package test or threshold failure is not hidden by a passing aggregate', (t) => {
  assert.equal(runCoverage(fixture(t, [{ exit: 1 }, {}])), 1);
});

test('enforces the repository line floor', (t) => {
  assert.equal(runCoverage(fixture(t, [{ hits: [1, 0] }])), 1);
});

for (const kind of ['missing', 'malformed', 'empty']) {
  test(`${kind} reports fail even with stale passing evidence`, (t) => {
    const root = fixture(t, [{ [kind]: true }]);
    fs.mkdirSync(path.join(root, 'coverage'));
    fs.writeFileSync(path.join(root, 'coverage/coverage-final.json'), '{"stale":true}');
    assert.equal(runCoverage(root), 1);
    assert.equal(
      fs.readFileSync(path.join(root, 'coverage/coverage-final.json'), 'utf8').includes('stale'),
      false,
    );
  });
}

test('an empty project scope cannot report success', (t) => {
  assert.throws(() => runCoverage(fixture(t, [])), /nonempty/);
});

test('an invalid project scope cannot preserve a stale aggregate', (t) => {
  const root = fixture(t, []);
  fs.mkdirSync(path.join(root, 'coverage'));
  fs.writeFileSync(path.join(root, 'coverage/coverage-final.json'), '{"stale":true}');
  assert.throws(() => runCoverage(root), /nonempty/);
  assert.equal(fs.existsSync(path.join(root, 'coverage/coverage-final.json')), false);
});

function summaryOf(root) {
  return JSON.parse(fs.readFileSync(path.join(root, 'coverage/coverage-summary.json')));
}

test('a split run merges to the same aggregate as one run', (t) => {
  const root = fixture(t, [
    { shared: true, hits: [1, 0] },
    { shared: true, hits: [0, 1] },
  ]);
  assert.equal(
    runCoverageSlice(root, { project: 'packages/p0', shard: '1/2', out: 'coverage/slices/a' }),
    0,
  );
  assert.equal(
    runCoverageSlice(root, { project: 'packages/p0', shard: '2/2', out: 'coverage/slices/b' }),
    0,
  );
  assert.equal(runCoverageSlice(root, { except: ['packages/p0'], out: 'coverage/slices/rest' }), 0);
  assert.equal(mergeCoverageSlices(root, 'coverage/slices'), 0);
  assert.equal(summaryOf(root).total.lines.pct, 100);
  assert.deepEqual(summaryOf(root).failures, []);
});

test('a shard that never arrived fails the merge', (t) => {
  const root = fixture(t, [{}, {}]);
  runCoverageSlice(root, { project: 'packages/p0', shard: '1/2', out: 'coverage/slices/a' });
  runCoverageSlice(root, { except: ['packages/p0'], out: 'coverage/slices/rest' });
  assert.equal(mergeCoverageSlices(root, 'coverage/slices'), 1);
  assert.match(summaryOf(root).failures.join('\n'), /packages\/p0 was not measured exactly once/);
});

test('a project no slice measured fails the merge', (t) => {
  const root = fixture(t, [{}, {}]);
  runCoverageSlice(root, { except: ['packages/p1'], out: 'coverage/slices/rest' });
  assert.equal(mergeCoverageSlices(root, 'coverage/slices'), 1);
  assert.match(summaryOf(root).failures.join('\n'), /packages\/p1 was measured 0 times/);
});

test('a test failure inside one slice fails the merge', (t) => {
  const root = fixture(t, [{ exit: 1 }, {}]);
  assert.equal(
    runCoverageSlice(root, { project: 'packages/p0', shard: '1/1', out: 'coverage/slices/a' }),
    1,
  );
  runCoverageSlice(root, { except: ['packages/p0'], out: 'coverage/slices/rest' });
  assert.equal(mergeCoverageSlices(root, 'coverage/slices'), 1);
  assert.match(summaryOf(root).failures.join('\n'), /packages\/p0: exit 1/);
});

test('a project with its own line floor is never sharded', (t) => {
  const root = fixture(t, [{}]);
  fs.writeFileSync(
    path.join(root, 'packages/p0/vitest.config.ts'),
    'export default { test: { coverage: { thresholds: { lines: 95 } } } };',
  );
  assert.throws(
    () =>
      runCoverageSlice(root, { project: 'packages/p0', shard: '1/2', out: 'coverage/slices/a' }),
    /own line floor/,
  );
});

test('a slice needs a valid shard and a known project', (t) => {
  const root = fixture(t, [{}]);
  assert.throws(
    () => runCoverageSlice(root, { project: 'packages/p0', shard: '3/2', out: 'x' }),
    /--shard i\/n/,
  );
  assert.throws(
    () => runCoverageSlice(root, { project: 'packages/none', shard: '1/1', out: 'x' }),
    /not a coverage project/,
  );
  assert.throws(() => runCoverageSlice(root, { except: ['packages/p0'], out: 'x' }), /no project/);
});

test('CI propagates coverage failures and uploads only explicit coverage reports', () => {
  const workflow = parse(
    fs.readFileSync(new URL('../.github/workflows/test-l1.yml', import.meta.url), 'utf8'),
  );
  const slices = workflow.jobs['test-l1'];
  const measure = slices.steps.find((step) => step.name === 'Measure coverage slice');
  assert.match(measure.run, /^node scripts\/run-coverage\.mjs \$COVERAGE_ARGS --out /);
  assert.equal(measure.env.COVERAGE_ARGS, '${{ matrix.args }}');
  assert.equal(measure.env.COVERAGE_SLICE, '${{ matrix.id }}');
  assert.notEqual(measure['continue-on-error'], true);
  assert.equal(
    slices.steps.find((step) => step.name === 'Preserve coverage slice').with['if-no-files-found'],
    'error',
  );
  const merge = workflow.jobs['coverage-merge'];
  const steps = merge.steps;
  assert.equal(merge.needs, 'test-l1');
  assert.equal(merge.if, "${{ !cancelled() && needs.test-l1.result != 'skipped' }}");
  assert.ok(workflow.jobs.complete.needs.includes('coverage-merge'));
  const generation = steps.find((step) => step.name === 'Generate Coverage Report');
  assert.equal(generation.run, 'pnpm test:coverage:merge');
  assert.equal(generation.if, '${{ !cancelled() }}');
  assert.notEqual(generation['continue-on-error'], true);
  const artifact = steps.find((step) => step.name === 'Preserve coverage evidence');
  assert.equal(artifact.with['if-no-files-found'], 'error');
  assert.equal(
    workflow.jobs['upload-coverage'].steps.find(
      (step) => step.name === 'Upload Coverage to Codecov',
    ).with.disable_search,
    true,
  );
});

test('the coverage slices measure every project: whole shards of one, the rest together', () => {
  const workflow = parse(
    fs.readFileSync(new URL('../.github/workflows/test-l1.yml', import.meta.url), 'utf8'),
  );
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(
    pkg.scripts['test:coverage:merge'],
    'node scripts/run-coverage.mjs --merge coverage/slices',
  );
  const include = workflow.jobs['test-l1'].strategy.matrix.include;
  assert.equal(new Set(include.map((entry) => entry.id)).size, include.length);
  const sharded = include
    .map((entry) => /^--project (\S+) --shard (\d+)\/(\d+)$/.exec(entry.args))
    .filter(Boolean);
  const rest = include.filter((entry) => entry.args.startsWith('--except '));
  assert.equal(sharded.length + rest.length, include.length);
  assert.equal(rest.length, 1);
  const project = sharded[0][1];
  const total = Number(sharded[0][3]);
  assert.ok(sharded.every((match) => match[1] === project && Number(match[3]) === total));
  assert.deepEqual(
    sharded.map((match) => Number(match[2])).sort((a, b) => a - b),
    Array.from({ length: total }, (_, index) => index + 1),
  );
  assert.equal(rest[0].args, `--except ${project}`);
});

test('only the isolated main-push uploader receives OIDC permission', () => {
  const workflow = parse(
    fs.readFileSync(new URL('../.github/workflows/test-l1.yml', import.meta.url), 'utf8'),
  );
  assert.equal(workflow.permissions['id-token'], undefined);
  assert.equal(workflow.jobs['test-l1'].permissions?.['id-token'], undefined);
  const job = workflow.jobs['upload-coverage'];
  assert.equal(job.needs, 'coverage-merge');
  assert.ok(job.if.includes("github.event_name == 'push'"));
  assert.ok(job.if.includes("needs.coverage-merge.result == 'success'"));
  assert.ok(job.if.includes("vars.CODECOV_ENABLED == 'true'"));
  assert.deepEqual(job.permissions, { contents: 'read', 'id-token': 'write' });
  assert.ok(job.steps.every((step) => !step.run));
  const upload = job.steps.find((step) => step.name === 'Upload Coverage to Codecov');
  assert.equal(upload.with.use_oidc, true);
  assert.equal(upload.with.fail_ci_if_error, true);
});

test('an unconfigured Codecov account is reported without weakening coverage validation', () => {
  const workflow = parse(
    fs.readFileSync(new URL('../.github/workflows/test-l1.yml', import.meta.url), 'utf8'),
  );
  const status = workflow.jobs['coverage-publication-status'];
  assert.equal(status.needs, 'coverage-merge');
  assert.ok(status.if.includes("github.event_name == 'push'"));
  assert.equal(status.steps.length, 1);
  assert.equal(status.steps[0].env.CODECOV_ENABLED, '${{ vars.CODECOV_ENABLED }}');
  assert.match(status.steps[0].run, /Coverage tests, the repository floor/);
  assert.match(status.steps[0].run, /CODECOV_ENABLED/);
});

test('coverage provisions Chromium before running browser-backed tests', () => {
  const workflow = parse(
    fs.readFileSync(new URL('../.github/workflows/test-l1.yml', import.meta.url), 'utf8'),
  );
  for (const [job, consumer] of [
    ['test-l1', 'Measure coverage slice'],
    ['test-l1', 'Run Priority Level 1 tests'],
  ]) {
    const steps = workflow.jobs[job].steps;
    const browserIndex = steps.findIndex((step) => step.name === 'Install Chromium');
    const consumerIndex = steps.findIndex((step) => step.name === consumer);
    assert.ok(browserIndex >= 0 && browserIndex < consumerIndex, job);
    assert.equal(steps[browserIndex].run, 'pnpm exec playwright install --with-deps chromium');
    assert.notEqual(steps[browserIndex]['continue-on-error'], true);
  }
});

test('L1 provisions the mobile privacy parser before Node tests and coverage', () => {
  const workflow = parse(
    fs.readFileSync(new URL('../.github/workflows/test-l1.yml', import.meta.url), 'utf8'),
  );
  const mobile = JSON.parse(
    fs.readFileSync(new URL('../apps/mobile/package.json', import.meta.url), 'utf8'),
  );
  assert.match(mobile.scripts.test, /^pnpm run test:node(?: &&|$)/);
  const setupCommand = 'pnpm --filter @agiworkforce/mobile setup:privacy-parser';
  for (const [job, consumer] of [
    ['test-l1', 'Run Priority Level 1 tests'],
    ['test-l1', 'Measure coverage slice'],
  ]) {
    const steps = workflow.jobs[job].steps;
    const setupIndex = steps.findIndex((step) => step.run === setupCommand);
    assert.ok(setupIndex >= 0, `${job} must prepare the canonical mobile privacy parser`);
    assert.equal(steps.filter((step) => step.run === setupCommand).length, 1);
    assert.equal(steps[setupIndex].if, undefined);
    assert.notEqual(steps[setupIndex]['continue-on-error'], true);
    const installIndex = steps.findIndex((step) => step.run === 'pnpm install --frozen-lockfile');
    assert.ok(installIndex >= 0 && installIndex < setupIndex);
    const consumerIndex = steps.findIndex((step) => step.name === consumer);
    assert.ok(consumerIndex > setupIndex, `${consumer} must run after parser setup`);
  }
});
