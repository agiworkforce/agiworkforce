import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { parse as parseYaml } from 'yaml';

import { CI_LANES, decideCiLane } from './production-deploy-scope.mjs';

const WORKFLOW = path.join(process.cwd(), '.github/workflows/ci.yml');
const AGGREGATE = 'ci-complete';

const LANE_MARKERS = {
  guards: [
    'check-no-conflict-markers.py',
    'check:hook-fire-sites',
    'check:module-reachability',
    'check:hardcoded-arrays',
    'check:secrets',
  ],
  javascript: [
    'turbo run lint --affected',
    'turbo run typecheck --affected',
    'turbo run build --affected',
    'pnpm test:affected',
  ],
  rust: ['cargo clippy', 'cargo deny', 'cargo test'],
  security: ['semgrep scan', 'pnpm audit --audit-level'],
  database: ['pnpm test:db-migrate', 'db:migrate -- verify', 'db:rls-probe', 'db:hold-probe'],
  e2e: ['playwright test', 'detox build', 'test:e2e', 'a11y:audit'],
};

function parseJobs(source) {
  const lines = source.split('\n');
  const jobsAt = lines.indexOf('jobs:');
  assert.notEqual(jobsAt, -1, 'ci.yml declares no jobs');

  const header = /^ {2}([A-Za-z0-9_-]+):$/;
  const starts = [];
  for (let i = jobsAt + 1; i < lines.length; i += 1) {
    if (header.test(lines[i])) starts.push(i);
  }

  const jobs = new Map();
  for (let n = 0; n < starts.length; n += 1) {
    const from = starts[n];
    const to = n + 1 < starts.length ? starts[n + 1] : lines.length;
    const block = lines.slice(from, to);
    const name = header.exec(lines[from])[1];

    const needs = [];
    for (let i = 1; i < block.length; i += 1) {
      const inline = /^ {4}needs: (.+)$/.exec(block[i]);
      if (inline) {
        needs.push(
          ...inline[1]
            .replace(/^\[|\]$/g, '')
            .split(',')
            .map((entry) => entry.trim().replace(/^['"]|['"]$/g, ''))
            .filter(Boolean),
        );
        break;
      }
      if (block[i] === '    needs:') {
        for (let j = i + 1; j < block.length; j += 1) {
          const item = /^ {6}- (\S+)$/.exec(block[j]);
          if (!item) break;
          needs.push(item[1]);
        }
        break;
      }
    }

    const condition = /^ {4}if: (.+)$/m.exec(block.join('\n'))?.[1] ?? '';
    const commands = block.filter((line) => !/^\s*#/.test(line)).join('\n');

    jobs.set(name, { needs, condition, commands });
  }
  return jobs;
}

function lanesOf(job) {
  return Object.entries(LANE_MARKERS)
    .filter(([, markers]) => markers.some((marker) => job.commands.includes(marker)))
    .map(([lane]) => lane);
}

const jobs = parseJobs(fs.readFileSync(WORKFLOW, 'utf8'));

test('CI lane selection runs every lane whenever it cannot prove a lane unchanged', () => {
  const step = parseYaml(fs.readFileSync(WORKFLOW, 'utf8')).jobs.scope.steps.find(
    (entry) => entry.id === 'scope',
  );
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-change-scope-'));
  const environment = {
    PATH: process.env.PATH,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(directory, 'empty-config'),
    GIT_AUTHOR_NAME: 'Scope Fixture',
    GIT_AUTHOR_EMAIL: 'scope@example.invalid',
    GIT_COMMITTER_NAME: 'Scope Fixture',
    GIT_COMMITTER_EMAIL: 'scope@example.invalid',
  };
  function git(...args) {
    const result = spawnSync('git', args, {
      cwd: directory,
      env: environment,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  try {
    fs.writeFileSync(environment.GIT_CONFIG_GLOBAL, '');
    git('init', '--quiet');
    for (const file of [
      'scripts/production-deploy-scope.mjs',
      'scripts/ci-lane-proof.mjs',
      'scripts/lib/git-output.mjs',
      'scripts/verify-deployment.mjs',
      'scripts/config/deploy-gates.json',
    ]) {
      fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
      fs.copyFileSync(path.join(process.cwd(), file), path.join(directory, file));
    }
    fs.mkdirSync(path.join(directory, 'apps/web'), { recursive: true });
    fs.writeFileSync(path.join(directory, 'apps/web/fixture.txt'), 'before');
    git('add', '.');
    git('commit', '--quiet', '-m', 'fixture: before');
    git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
    fs.writeFileSync(path.join(directory, 'apps/web/fixture.txt'), 'after');
    git('commit', '--quiet', '-am', 'fixture: after');

    const run = (event, extra = {}) => {
      const output = path.join(directory, 'github-output');
      fs.writeFileSync(output, '');
      const result = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', step.run], {
        cwd: directory,
        env: {
          ...environment,
          GITHUB_EVENT_NAME: event,
          GITHUB_REF: event === 'pull_request' ? 'refs/pull/1/merge' : 'refs/heads/main',
          BASE_REF: 'main',
          GITHUB_OUTPUT: output,
          ...extra,
        },
        encoding: 'utf8',
        timeout: 20000,
      });
      assert.equal(result.error, undefined);
      assert.equal(result.signal, null);
      assert.equal(result.status, 0, `${event}: ${result.stderr}`);
      return Object.fromEntries(
        fs
          .readFileSync(output, 'utf8')
          .trim()
          .split('\n')
          .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
      );
    };
    const lanes = Object.keys(run('schedule')).filter(
      (key) => !key.endsWith('_base') && key !== 'js_test_matrix',
    );
    assert.ok(lanes.length >= 20, `expected every ci.yml lane, saw ${lanes.length}`);

    // No token, an unreachable API, or another event: every lane runs whole.
    for (const [event, extra] of [
      ['push', {}],
      [
        'push',
        {
          GITHUB_REPOSITORY: 'owner/repo',
          GITHUB_TOKEN: 'fixture',
          GITHUB_API_URL: 'http://127.0.0.1:9',
        },
      ],
      ['schedule', {}],
      ['workflow_dispatch', {}],
      // A pushed commit with no reachable refs/notes/ci-proofs: no laptop proof.
      [
        'push',
        {
          GITHUB_SHA: git('rev-parse', 'HEAD'),
          GITHUB_REPOSITORY: 'owner/repo',
          GITHUB_TOKEN: 'fixture',
          GITHUB_API_URL: 'http://127.0.0.1:9',
        },
      ],
    ]) {
      const flags = run(event, extra);
      for (const lane of lanes) {
        assert.equal(flags[lane], 'true', `${event} ${lane}`);
        assert.equal(flags[`${lane}_base`], 'all', `${event} ${lane}`);
      }
      assert.equal(JSON.parse(flags.js_test_matrix).length, 5);
    }

    // A pull request that touched only apps/web selects only what reads it,
    // measured from the merge base.
    const flags = run('pull_request');
    const base = git('rev-parse', 'origin/main');
    for (const lane of lanes) {
      const expected = [
        'database',
        'js_lint',
        'js_typecheck',
        'js_test_web',
        // Shared-package tests and the contract suites read files under
        // apps/web (TEST_EXTERNAL_READS).
        'js_test_rest',
        'contracts',
        'js_build',
        'security',
        'web_renderer_e2e',
        'web_a11y',
      ].includes(lane);
      assert.equal(flags[lane], String(expected), lane);
    }
    assert.equal(flags.js_lint_base, base);
    assert.deepEqual(
      JSON.parse(flags.js_test_matrix).map((entry) => [entry.label, entry.base]),
      [
        ['web 1 of 3', base],
        ['web 2 of 3', base],
        ['web 3 of 3', base],
        ['shared packages and other apps', base],
      ],
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('every job depends only on jobs that exist', () => {
  for (const [name, job] of jobs) {
    for (const dependency of job.needs) {
      assert.ok(jobs.has(dependency), `${name} needs unknown job ${dependency}`);
    }
  }
});

test('no verification lane is a dependency of another lane', () => {
  const verification = new Set(
    [...jobs]
      .filter(([name, job]) => name !== AGGREGATE && lanesOf(job).length > 0)
      .map(([name]) => name),
  );
  assert.ok(verification.size > 1, 'expected more than one verification lane');

  const violations = [];
  for (const [name, job] of jobs) {
    if (name === AGGREGATE) continue;
    for (const dependency of job.needs) {
      if (verification.has(dependency)) {
        violations.push(`${name} needs ${dependency} (${lanesOf(jobs.get(dependency)).join('+')})`);
      }
    }
  }
  assert.deepEqual(
    violations,
    [],
    `a failure in these dependencies would skip the dependent lane instead of reporting it:\n${violations.join('\n')}`,
  );
});

test('no single job bundles more than one verification lane', () => {
  const bundled = [];
  for (const [name, job] of jobs) {
    if (name === AGGREGATE) continue;
    const lanes = lanesOf(job);
    if (lanes.length > 1) bundled.push(`${name} runs ${lanes.join(' + ')}`);
  }
  assert.deepEqual(bundled, [], `monolithic jobs:\n${bundled.join('\n')}`);
});

test('the aggregate gate waits on every other job', () => {
  const aggregate = jobs.get(AGGREGATE);
  assert.ok(aggregate, `ci.yml has no ${AGGREGATE} job`);
  const missing = [...jobs.keys()].filter(
    (name) => name !== AGGREGATE && !aggregate.needs.includes(name),
  );
  assert.deepEqual(missing, [], `${AGGREGATE} does not wait on: ${missing.join(', ')}`);
  assert.match(aggregate.condition, /always\(\)/);
});

test('platform lanes still gate on change detection', () => {
  const gated = [...jobs].filter(([, job]) =>
    /needs\.\w[\w-]*\.outputs\.\w+_changed/.test(job.condition),
  );
  assert.ok(
    gated.length >= 8,
    `expected the expensive lanes to stay change-gated, saw ${gated.length}`,
  );
  for (const [name, job] of gated) {
    const source = /needs\.([\w-]+)\.outputs/.exec(job.condition)[1];
    assert.ok(job.needs.includes(source), `${name} reads ${source} outputs without needing it`);
    assert.deepEqual(
      lanesOf(jobs.get(source)),
      [],
      `${name} gates on ${source}, which also runs verification work`,
    );
  }
});

const securitySteps = parseYaml(fs.readFileSync(WORKFLOW, 'utf8')).jobs.security.steps;

for (const level of ['critical', 'high']) {
  const step = securitySteps.find((entry) =>
    entry.name?.startsWith(`Dependency audit (JS), ${level} (blocking`),
  );

  for (const scenario of ['clean', 'advisory', 'transient', 'persistent']) {
    test(`${level} audit preserves output and blocking decisions under bash errexit: ${scenario}`, () => {
      assert.ok(step?.run, `missing actual ${level} dependency audit script`);
      assert.equal(step.shell, 'bash');
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-audit-capture-'));
      try {
        fs.writeFileSync(
          path.join(directory, 'pnpm'),
          `#!/bin/sh
set -eu
printf '%s\\n' "$*" >> "$AUDIT_CASE_DIR/calls"
count=$(wc -l < "$AUDIT_CASE_DIR/calls" | tr -d ' ')
case "$AUDIT_SCENARIO" in
  clean) printf '%s\\n' 'synthetic audit clean'; exit 0 ;;
  advisory) printf '%s\\n' 'synthetic vulnerability blocks audit'; exit 7 ;;
  transient)
    if [ "$count" -eq 1 ]; then printf '%s\\n' 'ERR_SOCKET_TIMEOUT synthetic transient'; exit 1; fi
    printf '%s\\n' 'synthetic audit recovered'; exit 0 ;;
  persistent) printf '%s\\n' 'ERR_PNPM_FETCH synthetic persistent'; exit 1 ;;
  *) exit 99 ;;
esac
`,
          { mode: 0o700 },
        );
        fs.writeFileSync(
          path.join(directory, 'sleep'),
          '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$AUDIT_CASE_DIR/sleeps"\n',
          { mode: 0o700 },
        );
        const result = spawnSync('/bin/bash', ['-e', '-o', 'pipefail', '-c', step.run], {
          encoding: 'utf8',
          env: {
            PATH: `${directory}:/usr/bin:/bin`,
            AUDIT_CASE_DIR: directory,
            AUDIT_SCENARIO: scenario,
          },
          timeout: 5000,
        });
        assert.equal(result.error, undefined);
        assert.equal(result.signal, null);
        const expectedCalls = { clean: 1, advisory: 1, transient: 2, persistent: 3 }[scenario];
        assert.deepEqual(
          fs.readFileSync(path.join(directory, 'calls'), 'utf8').trim().split('\n'),
          Array(expectedCalls).fill(`audit --audit-level=${level}`),
        );
        const sleeps = fs.existsSync(path.join(directory, 'sleeps'))
          ? fs.readFileSync(path.join(directory, 'sleeps'), 'utf8').trim().split('\n')
          : [];
        assert.deepEqual(
          sleeps,
          Array(scenario === 'persistent' ? 3 : scenario === 'transient' ? 1 : 0).fill('60'),
        );
        assert.equal(
          result.status,
          scenario === 'advisory' ? 7 : scenario === 'persistent' ? 1 : 0,
        );
        assert.equal(result.stderr, '');
        if (scenario === 'advisory') {
          assert.match(result.stdout, /synthetic vulnerability blocks audit/);
          assert.doesNotMatch(result.stdout, /retrying|unreachable/);
        } else if (scenario === 'transient') {
          assert.match(result.stdout, /ERR_SOCKET_TIMEOUT synthetic transient/);
          assert.match(result.stdout, /synthetic audit recovered/);
          assert.match(result.stdout, /unreachable on attempt 1; retrying/);
          assert.doesNotMatch(result.stdout, /after 3 attempts/);
        } else if (scenario === 'persistent') {
          assert.equal(
            (result.stdout.match(/ERR_PNPM_FETCH synthetic persistent/g) ?? []).length,
            3,
          );
          assert.match(result.stdout, /unreachable after 3 attempts/);
        } else {
          assert.match(result.stdout, /synthetic audit clean/);
          assert.doesNotMatch(result.stdout, /retrying|unreachable/);
        }
      } finally {
        fs.rmSync(directory, { recursive: true, force: true });
      }
    });
  }
}

for (const [workflowPath, jobName, consumer] of [
  ['.github/workflows/ci.yml', 'rust-desktop-cli', 'pnpm check:trust-boundaries'],
  ['.github/workflows/release-desktop.yml', 'validate', 'pnpm test'],
]) {
  test(`${workflowPath} provisions the mobile privacy parser before ${consumer}`, () => {
    const mobile = JSON.parse(fs.readFileSync('apps/mobile/package.json', 'utf8'));
    assert.match(mobile.scripts.test, /^pnpm run test:node(?: &&|$)/);
    if (consumer === 'pnpm check:trust-boundaries') {
      assert.match(
        fs.readFileSync('scripts/check-trust-boundaries.mjs', 'utf8'),
        /cmd: \['pnpm', \['--filter', '@agiworkforce\/mobile', 'run', 'test', 'trust-boundary.test'\]\]/,
      );
    } else {
      const root = JSON.parse(fs.readFileSync('package.json', 'utf8'));
      assert.match(root.scripts.test, /^turbo run test(?: |$)/);
    }
    const workflow = parseYaml(fs.readFileSync(workflowPath, 'utf8'));
    const steps = workflow.jobs[jobName].steps;
    const setupCommand = 'pnpm --filter @agiworkforce/mobile setup:privacy-parser';
    const setupIndex = steps.findIndex((step) => step.run === setupCommand);
    const installIndex = steps.findIndex((step) => step.run === 'pnpm install --frozen-lockfile');
    const consumerIndex = steps.findIndex((step) => step.run === consumer);
    assert.ok(setupIndex >= 0, `${jobName} must prepare the canonical mobile privacy parser`);
    assert.equal(steps.filter((step) => step.run === setupCommand).length, 1);
    assert.ok(installIndex >= 0 && installIndex < setupIndex);
    assert.ok(consumerIndex > setupIndex);
    assert.equal(steps[setupIndex].if, undefined);
    assert.notEqual(steps[setupIndex]['continue-on-error'], true);
    assert.notEqual(steps[consumerIndex]['continue-on-error'], true);
  });
}

test('CI executes the full MCP package with its integration targets', () => {
  const workflow = parseYaml(fs.readFileSync(WORKFLOW, 'utf8'));
  const step = workflow.jobs['rust-desktop-cli'].steps.find((entry) =>
    entry.run?.includes('cargo test --locked -p agiworkforce-desktop --lib'),
  );
  assert.ok(step?.run);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-mcp-command-'));
  const calls = path.join(directory, 'calls');
  try {
    const result = spawnSync(
      '/bin/bash',
      [
        '-e',
        '-o',
        'pipefail',
        '-c',
        `
cargo() { printf '%s\\0' "$*" >> "$CI_CARGO_CALLS"; }
xvfb-run() { shift; "$@"; }
${step.run}`,
      ],
      {
        cwd: process.cwd(),
        env: { PATH: '/usr/bin:/bin', CI_CARGO_CALLS: calls },
        encoding: 'utf8',
        timeout: 10000,
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
      fs
        .readFileSync(calls, 'utf8')
        .split('\0')
        .filter((call) => call.includes('agiworkforce-mcp')),
      ['test --locked -p agiworkforce-mcp'],
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('security scans cover source and canonical container inputs', () => {
  const workflow = parseYaml(fs.readFileSync('.github/workflows/security-scanning.yml', 'utf8'));
  assert.equal(workflow.on.pull_request, null, 'the selector owns the scan inputs');
  assert.equal(workflow.on.push.paths, undefined);
  const lanes = CI_LANES['security-scanning.yml'];
  for (const [source, scans] of [
    ['apps/web/app/page.tsx', ['web_image_scan']],
    ['services/signaling-server/src/index.ts', ['signaling_image_scan']],
    ['packages/ui/core/src/index.ts', ['web_image_scan']],
    ['infrastructure/sandbox/vercel.json', ['iac_scan']],
    ['patches/some-package.patch', ['iac_scan', 'signaling_image_scan', 'web_image_scan']],
    ['apps/web/Dockerfile', ['iac_scan', 'web_image_scan']],
    ['services/upload-scanner/Dockerfile', ['iac_scan']],
    ['infra/main.tf', ['iac_scan']],
    ['package.json', ['iac_scan', 'signaling_image_scan', 'web_image_scan']],
    ['pnpm-lock.yaml', ['iac_scan', 'signaling_image_scan', 'web_image_scan']],
    ['.github/zap-baseline-rules.tsv', ['web_image_scan']],
    ['.dockerignore', ['iac_scan', 'signaling_image_scan', 'web_image_scan']],
    ['scripts/scan-allowlist.json', ['iac_scan', 'signaling_image_scan', 'web_image_scan']],
    [
      '.github/workflows/security-scanning.yml',
      ['iac_scan', 'signaling_image_scan', 'web_image_scan'],
    ],
  ]) {
    const selected = lanes
      .filter(
        (lane) =>
          decideCiLane(lane, 'security-scanning.yml', {
            mode: 'pull_request',
            baseline: 'a'.repeat(40),
            files: [source],
          }).run,
      )
      .map((lane) => lane.id);
    for (const scan of scans) assert.ok(selected.includes(scan), `${source} must select ${scan}`);
  }
});

test('the signaling image scanner builds the canonical Dockerfile from the repository context', () => {
  const workflow = parseYaml(fs.readFileSync('.github/workflows/security-scanning.yml', 'utf8'));
  const step = workflow.jobs['signaling-server-image-scan'].steps.find(
    (entry) => entry.name === 'Build the signaling server image',
  );
  assert.ok(step?.run);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-signaling-context-'));
  const calls = path.join(directory, 'calls');
  try {
    const result = spawnSync(
      '/bin/bash',
      [
        '-e',
        '-o',
        'pipefail',
        '-c',
        `
docker() { printf '%s\\0' "$PWD" "$@" > "$CI_DOCKER_CALLS"; }
${step.run}`,
      ],
      {
        cwd: path.resolve(process.cwd(), step['working-directory'] ?? '.'),
        env: { PATH: '/usr/bin:/bin', CI_DOCKER_CALLS: calls },
        encoding: 'utf8',
        timeout: 5000,
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(fs.readFileSync(calls, 'utf8').split('\0').slice(0, -1), [
      process.cwd(),
      'build',
      '--file',
      'services/signaling-server/Dockerfile',
      '--tag',
      'agiworkforce-signaling-scan',
      '.',
    ]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
