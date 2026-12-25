import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { parse } from 'yaml';

import { CI_LANES, decideCiLane, formatCiLaneOutputs } from './production-deploy-scope.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ACTION = '.github/actions/prepare-runner-memory';
const workflow = (name) => parse(readFileSync(path.join(ROOT, '.github/workflows', name), 'utf8'));

test('database CI blocks on the isolated project knowledge lifecycle suite', () => {
  const job = workflow('ci.yml').jobs.database;
  // Gated only by its lane, which runs on every main commit whatever changed.
  assert.equal(job.needs, 'scope');
  assert.equal(job.if, "needs.scope.outputs.database_changed == 'true'");
  const lane = CI_LANES['ci.yml'].find((entry) => entry.id === 'database');
  for (const files of [[], ['docs/development/ci-and-deploys.md'], ['apps/mobile/app/index.tsx']]) {
    assert.equal(
      decideCiLane(lane, 'ci.yml', { mode: 'main', baseline: 'a'.repeat(40), files }).run,
      true,
      files.join(),
    );
  }
  assert.equal(job['continue-on-error'], undefined);
  const command = 'pnpm --filter @agiworkforce/web test:knowledge-lifecycle';
  const steps = job.steps.filter((step) =>
    step.run?.split('\n').some((line) => line.trim() === command),
  );
  assert.equal(steps.length, 1);
  assert.equal(steps[0].if, undefined);
  assert.equal(steps[0]['continue-on-error'], undefined);
  assert.equal(steps[0].shell, 'bash');
  assert.match(steps[0].run, /set -euo pipefail/);
});

test('repository guard jobs retain the complete blocking chain within a finite runner budget', () => {
  for (const [name, id] of [
    ['ci.yml', 'repo-guards'],
    ['repo-operability.yml', 'llm-operability'],
  ]) {
    const job = workflow(name).jobs[id];
    assert.equal(job['timeout-minutes'], 45);
    assert.equal(job['continue-on-error'], undefined);
    const steps = job.steps.filter((step) => step.run === 'pnpm check:llm-operability');
    assert.equal(steps.length, 1);
    assert.equal(steps[0]['continue-on-error'], undefined);
  }
  const ciChain = workflow('ci.yml').jobs['repo-guards'].steps.find(
    (step) => step.run === 'pnpm check:llm-operability',
  );
  assert.equal(ciChain.if, '${{ !cancelled() }}');
});

test('repo-operability runs the chain exactly when ci.yml does not', () => {
  const job = workflow('repo-operability.yml').jobs['llm-operability'];
  const scopeIndex = job.steps.findIndex((step) => step.id === 'chain-scope');
  const chainIndex = job.steps.findIndex((step) => step.run === 'pnpm check:llm-operability');
  assert.ok(scopeIndex !== -1 && scopeIndex < chainIndex);
  assert.equal(job.steps[chainIndex].if, "steps.chain-scope.outputs.run == 'true'");

  const scope = job.steps[scopeIndex];
  const decide = (event, changed) => {
    const directory = mkdtempSync(path.join(tmpdir(), 'chain-scope-'));
    try {
      const bin = path.join(directory, 'bin');
      mkdirSync(bin);
      const git = path.join(bin, 'git');
      writeFileSync(
        git,
        changed === null ? '#!/bin/sh\nexit 128\n' : `#!/bin/sh\nprintf '%s' "$CHANGED"\n`,
      );
      chmodSync(git, 0o755);
      const output = path.join(directory, 'output');
      writeFileSync(output, '');
      const result = spawnSync('bash', ['-c', scope.run], {
        env: {
          PATH: `${bin}:${process.env.PATH}`,
          GITHUB_EVENT_NAME: event,
          GITHUB_OUTPUT: output,
          BASE_REF: 'main',
          CHANGED: changed ?? '',
        },
        encoding: 'utf8',
      });
      assert.equal(result.status, 0, result.stderr);
      return readFileSync(output, 'utf8').trim();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  };

  assert.equal(decide('push', 'apps/web/page.tsx\n'), 'run=false');
  assert.equal(decide('pull_request', 'apps/web/page.tsx\ndocs/guide.md\n'), 'run=false');
  assert.equal(decide('pull_request', '.github/workflows/ci.yml\n'), 'run=false');
  // Every file is one ci.yml path-ignores, so ci.yml never starts.
  assert.equal(decide('pull_request', 'docs/guide.md\nREADME.md\n'), 'run=true');
  assert.equal(decide('pull_request', 'docs/data.json\n'), 'run=true');
  assert.equal(decide('pull_request', '.github/ISSUE_TEMPLATE/bug.yml\n'), 'run=true');
  // Broader than ci.yml's root-only *.md, so a doubt runs the chain.
  assert.equal(decide('pull_request', 'apps/web/README.md\n'), 'run=true');
  assert.equal(decide('pull_request', ''), 'run=true');
  assert.equal(decide('pull_request', null), 'run=true');
  assert.equal(decide('workflow_dispatch', 'apps/web/page.tsx\n'), 'run=true');
});

function memoryPreparation(t, overrides = {}) {
  const directory = mkdtempSync(path.join(tmpdir(), 'runner-memory-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const commands = path.join(directory, 'commands');
  const fake = {
    sudo: '#!/bin/sh\nprintf "%s\\n" "$*" >> "$COMMAND_LOG"\n',
    df: '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 50000000 0 %s 0%% /\\n" "$AVAILABLE_KIB"\n',
    free: '#!/bin/sh\nexit 0\n',
    swapon: '#!/bin/sh\nexit 0\n',
  };
  for (const [name, content] of Object.entries(fake)) {
    const filename = path.join(directory, name);
    writeFileSync(filename, content);
    chmodSync(filename, 0o755);
  }
  const result = spawnSync('bash', [path.join(ROOT, ACTION, 'prepare.sh')], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${directory}${path.delimiter}${process.env.PATH}`,
      RUNNER_OS: 'Linux',
      RUNNER_ENVIRONMENT: 'github-hosted',
      RUNNER_TEMP: directory,
      AGI_SWAP_GIB: '8',
      AGI_MIN_FREE_GIB: '14',
      AVAILABLE_KIB: String(30 * 1024 * 1024),
      COMMAND_LOG: commands,
      ...overrides,
    },
  });
  let calls = '';
  try {
    calls = readFileSync(commands, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { ...result, calls };
}

test('runner preparation reclaims disk before creating private swap and activating it', (t) => {
  const result = memoryPreparation(t);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const calls = result.calls.trim().split('\n');
  assert.match(calls[0], /^rm -rf \/usr\/share\/dotnet /);
  assert.match(calls[1], /^install -m 600 \/dev\/null /);
  assert.match(calls[2], /^fallocate -l 8G /);
  assert.match(calls[3], /^mkswap /);
  assert.match(calls[4], /^swapon /);
  assert.equal(calls.length, 5);
});

test('insufficient disk cannot be consumed by a swap allocation', (t) => {
  const result = memoryPreparation(t, { AVAILABLE_KIB: String(10 * 1024 * 1024) });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Insufficient disk/);
  assert.doesNotMatch(result.calls, /fallocate|mkswap|swapon/);
});

test('runner preparation rejects local machines and invalid capacities before privileged commands', (t) => {
  for (const overrides of [
    { RUNNER_ENVIRONMENT: 'self-hosted' },
    { RUNNER_OS: 'macOS' },
    { AGI_SWAP_GIB: '8; echo unsafe' },
    { AGI_MIN_FREE_GIB: '0' },
  ]) {
    const result = memoryPreparation(t, overrides);
    assert.equal(result.status, 1);
    assert.equal(result.calls, '');
  }
});

test('every affected small-runner job prepares memory after checkout and before dependency installation', () => {
  for (const [name, id] of [
    ['ci.yml', 'js-lint'],
    ['ci.yml', 'js-typecheck'],
    ['ci.yml', 'js-verify'],
    ['ci.yml', 'js-build'],
    ['ci.yml', 'web-a11y'],
    ['security-scanning.yml', 'web-image-scan-and-dast'],
    ['web-container-drill.yml', 'boot-outside-the-platform'],
    ['web-public-matrix.yml', 'public-matrix'],
    ['web-public-matrix.yml', 'public-runtime-proof'],
  ]) {
    const steps = workflow(name).jobs[id].steps;
    const checkout = steps.findIndex((step) => step.uses?.startsWith('actions/checkout@'));
    const prepare = steps.findIndex((step) => step.uses === `./${ACTION}`);
    const install = steps.findIndex((step) => step.run === 'pnpm install --frozen-lockfile');
    assert.ok(prepare > checkout && prepare < install, `${name}:${id}`);
    assert.equal(
      steps[prepare].if,
      "github.event.repository.private == true && runner.environment == 'github-hosted'",
    );
  }
});

test('the JavaScript test lanes together run every package and every web shard', () => {
  const job = workflow('ci.yml').jobs['js-verify'];
  assert.equal(job.needs, 'scope');
  assert.equal(job.if, "needs.scope.outputs.js_test_matrix != '[]'");
  assert.equal(job['continue-on-error'], undefined);
  assert.equal(job.strategy['fail-fast'], false);
  assert.equal(job.strategy.matrix.include, '${{ fromJSON(needs.scope.outputs.js_test_matrix) }}');
  // The scope job emits the matrix; when it selects everything it must be
  // every lane and every web shard exactly once.
  const decisions = new Map(
    CI_LANES['ci.yml'].map((lane) => [lane.id, { run: true, base: 'all' }]),
  );
  const line = formatCiLaneOutputs('ci.yml', decisions)
    .split('\n')
    .find((entry) => entry.startsWith('js_test_matrix='));
  const lanes = JSON.parse(line.slice('js_test_matrix='.length));
  assert.deepEqual([...new Set(lanes.map((entry) => entry.lane))].sort(), [
    'mobile',
    'rest',
    'web',
  ]);
  for (const lane of ['web', 'mobile', 'rest']) {
    const entries = lanes.filter((entry) => entry.lane === lane);
    const total = entries[0].shards;
    assert.ok(Number.isInteger(total) && total > 0, lane);
    assert.deepEqual(
      entries.map((entry) => [entry.shard, entry.shards]),
      Array.from({ length: total }, (_, index) => [index + 1, total]),
      `${lane} must list every shard exactly once`,
    );
  }
  assert.equal(lanes.filter((entry) => entry.lane !== 'web').length, 2);
  assert.ok(lanes.every((entry) => entry.base === 'all'));

  const tests = job.steps.filter((step) => step.run?.includes('pnpm test:affected'));
  assert.equal(tests.length, 1);
  const [step] = tests;
  assert.equal(step.if, undefined);
  assert.equal(step['continue-on-error'], undefined);
  assert.deepEqual(
    [step.env.TEST_LANE, step.env.TEST_SHARD, step.env.TEST_SHARDS, step.env.TEST_BASE],
    ['${{ matrix.lane }}', '${{ matrix.shard }}', '${{ matrix.shards }}', '${{ matrix.base }}'],
  );
  const commands = step.run
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('run_tests ') || line.includes(' run_tests '));
  assert.deepEqual(commands, [
    'AGI_VITEST_MAX_WORKERS=3 run_tests --filter=@agiworkforce/web -- --shard="$TEST_SHARD/$TEST_SHARDS"',
    'run_tests --filter=@agiworkforce/mobile',
    "run_tests --filter='!@agiworkforce/web' --filter='!@agiworkforce/mobile'",
  ]);
  // `all` runs the whole graph through the root test script; any other base
  // is the root affected script measured from it.
  assert.match(
    step.run,
    /if \[ "\$TEST_BASE" = all \]; then\n\s*run_tests\(\) \{ pnpm test "\$@"; \}\n\s*else\n\s*export TURBO_SCM_BASE="\$TEST_BASE"\n\s*run_tests\(\) \{ pnpm test:affected "\$@"; \}\n\s*fi/,
  );
  const root = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(root.scripts.test, /^turbo run test /);
  assert.match(root.scripts['test:affected'], /^turbo run test --affected /);
  assert.match(step.run, /\*\)\n\s+echo "::error::Unknown test lane \$TEST_LANE"\n\s+exit 1/);
  assert.ok(
    JSON.parse(
      readFileSync(path.join(ROOT, 'turbo.json'), 'utf8'),
    ).tasks.test.passThroughEnv.includes('AGI_VITEST_MAX_WORKERS'),
  );
});

test('the web browser lane shards by the size of its own matrix', () => {
  const job = workflow('ci.yml').jobs['web-a11y'];
  assert.equal(job.strategy['fail-fast'], false);
  const shards = job.strategy.matrix.shard;
  assert.deepEqual(
    shards,
    Array.from({ length: shards.length }, (_, index) => index + 1),
  );
  assert.deepEqual(Object.keys(job.strategy.matrix), ['shard']);
  const flows = job.steps.find((step) => step.name === 'Run signed-out Web Playwright flows');
  assert.equal(flows.if, undefined);
  assert.equal(flows.env.PLAYWRIGHT_SHARD, '${{ matrix.shard }}/${{ strategy.job-total }}');
  assert.match(flows.run, /--shard="\$PLAYWRIGHT_SHARD"\s*$/);
  const audit = job.steps.find((step) => step.name === 'Run blocking WCAG 2.1 A/AA audit');
  assert.equal(audit.if, undefined);
});

test('Linux and macOS Rust lanes cache the directory cargo writes, once', () => {
  for (const id of ['rust-desktop-cli', 'clippy-all-features', 'macos-smoke']) {
    const job = workflow('ci.yml').jobs[id];
    const setup = job.steps.find((step) =>
      step.uses?.startsWith('actions-rust-lang/setup-rust-toolchain@'),
    );
    assert.equal(setup.with.cache, false, id);
    const caches = job.steps.filter((step) => step.uses?.startsWith('Swatinem/rust-cache@'));
    assert.equal(caches.length, 1, id);
    assert.equal(caches[0].with.workspaces, '. -> target', id);
  }
});

test('private repositories cannot reach CodeQL extraction and retain an explicit Semgrep notice', () => {
  const { jobs } = workflow('codeql-analysis.yml');
  assert.equal(jobs.interpreted.if, 'github.event.repository.private == false');
  const scope = jobs.scope.steps;
  for (const step of scope.filter((item) => item.uses || item.id === 'rust')) {
    assert.equal(step.if, 'github.event.repository.private == false');
  }
  const notices = scope.filter((step) => step.run?.includes('::notice::'));
  assert.equal(notices.length, 1);
  assert.equal(notices[0].if, 'github.event.repository.private == true');
  assert.match(notices[0].run, /Semgrep gate in ci.yml remains the enforced static analysis/);
  assert.equal(jobs.rust.needs, 'scope');
  assert.equal(jobs.rust.if, "needs.scope.outputs.rust == 'true'");
  assert.deepEqual(jobs.interpreted.strategy.matrix.language, [
    'actions',
    'javascript-typescript',
    'ruby',
  ]);
});

test('Clerk inspects public production settings only on main without production credentials', () => {
  const document = workflow('clerk-bot-protection.yml');
  const logic = document.jobs['inspection-logic'];
  const inspection = document.jobs['inspect-production'];
  assert.equal(inspection.needs, 'inspection-logic');
  assert.equal(logic['continue-on-error'], undefined);
  assert.ok(
    logic.steps.some(
      (step) =>
        step.run === 'node --test scripts/check-clerk-bot-protection.test.mjs' &&
        !step['continue-on-error'],
    ),
  );
  assert.deepEqual(document.permissions, { contents: 'read' });
  assert.deepEqual(inspection.permissions ?? document.permissions, { contents: 'read' });
  assert.equal(inspection.environment, undefined);
  assert.equal(document.env, undefined);
  assert.deepEqual(inspection.env, {
    PRODUCTION_WEB_URL: "${{ vars.PRODUCTION_WEB_URL || 'https://agiworkforce.com' }}",
  });
  assert.doesNotMatch(
    JSON.stringify(document),
    /\bsecrets\s*(?:\.|\[)|VERCEL_|--unverified-users/u,
  );
  assert.deepEqual(
    inspection.steps.filter((step) => step.run).map((step) => step.run),
    ['node scripts/check-clerk-bot-protection.mjs --target production'],
  );
  assert.equal(inspection['continue-on-error'], undefined);
  assert.ok(inspection.steps.every((step) => !step['continue-on-error']));
  assert.equal(
    inspection.if,
    "github.event_name != 'pull_request' && github.ref == 'refs/heads/main'",
  );
  for (const [event, ref, expected] of [
    ['schedule', 'refs/heads/main', true],
    ['workflow_dispatch', 'refs/heads/main', true],
    ['pull_request', 'refs/heads/main', false],
    ['pull_request', 'refs/pull/1/merge', false],
    ['workflow_dispatch', 'refs/heads/feature', false],
    ['workflow_dispatch', 'refs/tags/main', false],
    ['workflow_dispatch', '', false],
    ['workflow_dispatch', undefined, false],
  ]) {
    assert.equal(
      runInNewContext(inspection.if, { github: { event_name: event, ref } }, { timeout: 1000 }),
      expected,
      `${event} ${ref}`,
    );
  }
});

test('the environment consumer inventory matches Clerk’s public-only workflow', () => {
  const manifest = JSON.parse(
    readFileSync(path.join(ROOT, '.github/rulesets/environments.json'), 'utf8'),
  );
  const declared = manifest.environments
    .filter((environment) =>
      environment.used_by.includes('.github/workflows/clerk-bot-protection.yml'),
    )
    .map((environment) => environment.name);
  const referenced = Object.values(workflow('clerk-bot-protection.yml').jobs)
    .map((job) => job.environment?.name ?? job.environment)
    .filter(Boolean);
  assert.deepEqual(declared.sort(), referenced.sort());
  assert.deepEqual(referenced, []);
});

test('the public acceptance matrix visits the canonical origin compiled into its server', () => {
  const { jobs } = workflow('web-public-matrix.yml');
  for (const id of ['public-runtime-proof', 'public-matrix']) {
    const environment = jobs[id].env;
    assert.ok(environment.PLAYWRIGHT_BASE_URL);
    assert.equal(environment.PLAYWRIGHT_BASE_URL, environment.NEXT_PUBLIC_APP_URL);
  }
  assert.equal(
    jobs['public-runtime-proof'].env.NEXT_PUBLIC_APP_URL,
    jobs['public-matrix'].env.NEXT_PUBLIC_APP_URL,
  );
});

test('the public matrix consumes one complete proof and the exact built images without rebuilding', () => {
  const { jobs } = workflow('web-public-matrix.yml');
  const producer = jobs['public-runtime-proof'];
  const consumer = jobs['public-matrix'];
  const commands = (job) => job.steps.map((step) => step.run ?? '').join('\n');
  assert.equal(consumer.needs, 'public-runtime-proof');
  assert.equal((commands(producer).match(/docker build\b/g) ?? []).length, 1);
  assert.match(commands(producer), /git rev-parse HEAD/);
  assert.match(commands(producer), /git status --porcelain/);
  assert.match(commands(producer), /docker image save "\$app_image" "\$postgres_image"/);
  assert.match(commands(consumer), /sha256sum --check runtime-images.sha256/);
  assert.match(commands(consumer), /docker image load/);
  assert.doesNotMatch(commands(consumer), /docker build\b|db:migrate/);
  const upload = producer.steps.find((step) => step.name === 'Upload the shared runtime evidence');
  const download = consumer.steps.find(
    (step) => step.name === 'Download the shared runtime evidence',
  );
  assert.equal(upload.with.name, download.with.name);
  assert.equal(upload.with['if-no-files-found'], 'error');
  assert.equal(upload.with['include-hidden-files'], true);
  for (const job of [producer, consumer]) {
    assert.ok(
      job.steps.some(
        (step) => step.if === 'always()' && step.run === 'node scripts/public-runtime/cleanup.mjs',
      ),
    );
    for (const step of job.steps.filter((step) =>
      step.run?.includes('playwright test e2e/matrix/'),
    )) {
      assert.match(step.run, /--workers=1 --retries=0/);
    }
  }
});

test('the first-view baseline survives standard assertion failure but excludes setup failure and cancellation', () => {
  const steps = workflow('web-public-matrix.yml').jobs['public-matrix'].steps;
  const standard = steps.find(
    (step) => step.name === 'Run the public acceptance matrix at this width',
  );
  const baseline = steps.find((step) => step.name === 'Capture the public frontend baseline');
  assert.equal(standard.id, 'public_standard');
  assert.equal(standard['continue-on-error'], undefined);
  assert.equal(
    baseline.if,
    "${{ !cancelled() && matrix.width == 390 && (steps.public_standard.outcome == 'success' || steps.public_standard.outcome == 'failure') }}",
  );
  const outcomes = [...baseline.if.matchAll(/steps\.public_standard\.outcome == '([^']+)'/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(outcomes.sort(), ['failure', 'success']);
  for (const unavailable of ['skipped', 'cancelled', ''])
    assert.ok(!outcomes.includes(unavailable));
  assert.ok(steps.indexOf(standard) < steps.indexOf(baseline));
});

test('Rust auditing has one cache owner and reports without issue-writing permissions', () => {
  const { jobs, on } = workflow('codeql.yml');
  const job = jobs['rust-security'];
  assert.ok(Object.hasOwn(on, 'workflow_dispatch'));
  const setup = job.steps.find((step) =>
    step.uses?.startsWith('actions-rust-lang/setup-rust-toolchain@'),
  );
  assert.equal(setup.with.cache, false);
  const caches = job.steps.filter((step) => step.uses?.startsWith('Swatinem/rust-cache@'));
  assert.equal(caches.length, 1);
  assert.equal(caches[0].with['cache-bin'], false);
  assert.equal(caches[0].with.workspaces, '. -> target');
  assert.equal(job.permissions.issues, undefined);
  assert.ok(!job.steps.some((step) => step.uses?.startsWith('rustsec/audit-check@')));
  const audit = job.steps.find((step) => step.name === 'Run cargo audit (CVE scanning)');
  assert.match(audit.run, /test -f .cargo\/audit.toml/);
  assert.match(audit.run, /cargo audit --json --file Cargo.lock/);
  assert.match(audit.run, /exit "\$audit_status"/);
  assert.match(audit.run, /node scripts\/report-cargo-audit.mjs/);
});

test('the model rollback drill reuses Canary evidence for the same commit and fails closed', (t) => {
  const { canary, stable } = workflow('model-probe.yml').jobs;
  const signal = canary.steps.find((step) => step.id === 'signal');
  assert.equal(canary.outputs.quality_state, '${{ steps.signal.outputs.state }}');
  assert.equal(canary.outputs.quality_commit, '${{ steps.signal.outputs.commit }}');
  assert.match(signal.run, /commits\/\$\{GITHUB_SHA\}\/status/);
  assert.match(signal.run, /echo "commit=\$GITHUB_SHA" >> "\$GITHUB_OUTPUT"/);
  assert.equal(stable.needs, 'canary');
  assert.equal(stable.if, "github.event_name != 'pull_request'");
  const drill = stable.steps.find((step) => step.run?.includes('release-cli.mjs drill'));
  assert.deepEqual(drill.env, {
    QUALITY_STATE: '${{ needs.canary.outputs.quality_state }}',
    QUALITY_COMMIT: '${{ needs.canary.outputs.quality_commit }}',
  });

  const directory = mkdtempSync(path.join(tmpdir(), 'model-rollback-evidence-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const commandLog = path.join(directory, 'commands');
  const executable = path.join(directory, 'pnpm');
  writeFileSync(
    executable,
    '#!/bin/sh\nprintf "%s\\n" "$@" > "$COMMAND_LOG"\nexit "$DRILL_STATUS"\n',
  );
  chmodSync(executable, 0o755);
  const commit = 'a'.repeat(40);
  const invoke = (environment) => {
    rmSync(commandLog, { force: true });
    const result = spawnSync('/bin/bash', ['-e', '-c', drill.run], {
      encoding: 'utf8',
      env: {
        PATH: directory,
        COMMAND_LOG: commandLog,
        GITHUB_SHA: commit,
        DRILL_STATUS: '0',
        ...environment,
      },
    });
    let argumentsPassed = [];
    try {
      argumentsPassed = readFileSync(commandLog, 'utf8').trim().split('\n');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return { ...result, argumentsPassed };
  };

  for (const environment of [
    {},
    { QUALITY_STATE: 'success' },
    { QUALITY_STATE: 'success', QUALITY_COMMIT: '' },
    { QUALITY_STATE: 'success', QUALITY_COMMIT: 'b'.repeat(40) },
    ...['missing', 'pending', 'failure', 'error'].map((state) => ({
      QUALITY_STATE: state,
      QUALITY_COMMIT: commit,
    })),
  ]) {
    const result = invoke(environment);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.deepEqual(result.argumentsPassed, []);
  }

  const expectedArguments = [
    'exec',
    'tsx',
    'packages/ai/routing/src/promotion/release-cli.mjs',
    'drill',
    '--families',
    '--require-quality',
    '--quality-commit',
    commit,
    '--quality-verdict',
    'held',
  ];
  for (const status of [0, 7]) {
    const result = invoke({
      QUALITY_STATE: 'success',
      QUALITY_COMMIT: commit,
      DRILL_STATUS: String(status),
    });
    assert.equal(result.status, status, result.stdout + result.stderr);
    assert.deepEqual(result.argumentsPassed, expectedArguments);
  }
});

test('Windows caches the Cargo workspace once without removing toolchain binaries or reducing coverage', () => {
  const job = workflow('ci.yml').jobs['windows-smoke'];
  const setup = job.steps.find((step) =>
    step.uses?.startsWith('actions-rust-lang/setup-rust-toolchain@'),
  );
  assert.equal(setup.with.cache, false);
  const caches = job.steps.filter((step) => step.uses?.startsWith('Swatinem/rust-cache@'));
  assert.equal(caches.length, 1);
  assert.equal(caches[0].with.workspaces, '. -> target');
  assert.equal(caches[0].with['cache-bin'], false);
  assert.equal(caches[0].with['cache-on-failure'], true);
  assert.equal(caches[0].with.key, 'windows-smoke');
  assert.equal(job['timeout-minutes'], 90);
  assert.deepEqual(
    job.steps.filter((step) => step.run?.startsWith('cargo ')).map((step) => step.run),
    [
      'cargo check --locked --workspace',
      'cargo test --locked --no-fail-fast --workspace --lib -- --skip landlock --skip seccomp --skip linux_sandbox',
      'cargo clippy --locked --workspace --lib -- -D warnings -D unsafe-code',
    ],
  );
});

// The whole web program, tests included, outgrew the build's heap cap; the build checks production
// code and route types only, and `tsc --noEmit` in the JS typecheck job checks everything.
const WEB = path.join(ROOT, 'apps/web');
const WEB_BUILD_TSCONFIG = 'tsconfig.build.json';
const WEB_TEST_EXCLUDES = [
  '**/*.test.ts',
  '**/*.test.tsx',
  '**/*.spec.ts',
  '**/*.spec.tsx',
  '**/__tests__/**',
  '**/__fixtures__/**',
  '**/__mocks__/**',
  'e2e/**',
  'test/**',
  'vitest.config.ts',
  'playwright.config.ts',
];

// Written apart from the globs above so that a glob matching more than intended is caught: a test
// file is named *.test.* or *.spec.*, sits under a __tests__, __fixtures__ or __mocks__ directory or
// the app's root e2e/ or test/ directory, or is the Vitest or Playwright configuration.
const isWebTestFile = (file) =>
  /\.(test|spec)\.[^/]+$/.test(file) ||
  /(^|\/)(__tests__|__fixtures__|__mocks__)\//.test(file) ||
  /^(e2e|test)\//.test(file) ||
  /^(vitest|playwright)\.config\.ts$/.test(file);

const webTypeScript = () => createRequire(path.join(WEB, 'package.json'))('typescript');
const readWebTsconfig = (name) => {
  const { config, error } = webTypeScript().readConfigFile(path.join(WEB, name), (file) =>
    readFileSync(file, 'utf8'),
  );
  assert.equal(error, undefined, name);
  return config;
};
const webRootFiles = (name) => {
  const ts = webTypeScript();
  const parsed = ts.parseJsonConfigFileContent(
    readWebTsconfig(name),
    ts.sys,
    WEB,
    undefined,
    path.join(WEB, name),
  );
  return new Set(
    parsed.fileNames.map((file) => path.relative(WEB, file).split(path.sep).join('/')),
  );
};

test('the web build type-checks the whole program except tests, and typecheck still checks all', () => {
  const base = readWebTsconfig('tsconfig.json');
  const build = readWebTsconfig(WEB_BUILD_TSCONFIG);
  assert.deepEqual(Object.keys(build).sort(), ['exclude', 'extends', 'include']);
  assert.equal(build.extends, './tsconfig.json');
  assert.deepEqual(build.include, base.include);
  assert.deepEqual(build.exclude, [...base.exclude, ...WEB_TEST_EXCLUDES]);

  // Whole lines and one mention: a commented-out line, a second `typescript` key or an
  // assignment elsewhere would put the build back on the whole program, or switch its check off.
  const nextConfig = readFileSync(path.join(WEB, 'next.config.ts'), 'utf8');
  assert.equal(nextConfig.match(/typescript/gi).length, 1);
  const lines = nextConfig.split('\n');
  const start = lines.indexOf('  typescript: {');
  assert.deepEqual(lines.slice(start, start + 4), [
    '  typescript: {',
    '    ignoreBuildErrors: false,',
    "    tsconfigPath: 'tsconfig.build.json',",
    '  },',
  ]);
  const { scripts } = JSON.parse(readFileSync(path.join(WEB, 'package.json'), 'utf8'));
  assert.equal(scripts.typecheck, 'tsc --noEmit');
});

test('the whole web program is type-checked in CI and before a push, at one heap size', () => {
  const step = workflow('ci.yml').jobs['js-typecheck'].steps.find(
    ({ name }) => name === 'Type check',
  );
  const [, megabytes] = /^--max-old-space-size=(\d+)$/.exec(step.env.NODE_OPTIONS);
  // The program keeps about 8.3 GB live (WEB-TYPECHECK-PROGRAM-AT-HEAP-CAP-01).
  assert.ok(Number(megabytes) >= 10240, step.env.NODE_OPTIONS);
  assert.deepEqual(
    step.run
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.includes('turbo')),
    [
      'pnpm exec turbo run typecheck',
      'TURBO_SCM_BASE="$CI_LANE_BASE" pnpm exec turbo run typecheck --affected',
    ],
  );
  for (const file of ['.husky/pre-push', 'scripts/prepush-clean-worktree.sh']) {
    const script = readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(script.includes(`NODE_OPTIONS="\${NODE_OPTIONS:-${step.env.NODE_OPTIONS}}"`), file);
    assert.equal(script.match(/max-old-space-size/g).length, 1, file);
  }
});

test('the web build tsconfig excludes test files and nothing else', () => {
  const full = webRootFiles('tsconfig.json');
  const build = webRootFiles(WEB_BUILD_TSCONFIG);
  const listed = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '--', '.'], {
    cwd: WEB,
    encoding: 'utf8',
  });
  assert.equal(listed.status, 0, listed.stderr);
  const excluded = listed.stdout.split('\n').filter((file) => full.has(file) && !build.has(file));

  assert.ok(full.has('instrumentation-platform-keys.test.ts'));
  assert.ok(excluded.includes('instrumentation-platform-keys.test.ts'));
  assert.ok(build.has('app/api/developers/webhooks/[endpointId]/test/route.ts'));
  assert.deepEqual(
    excluded.filter((file) => !isWebTestFile(file)),
    [],
  );
});
