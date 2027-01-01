#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { parse as parseYaml } from 'yaml';
import { GIT_MAX_BUFFER } from './lib/git-output.mjs';
import { CI_LANES, RELEASE_READINESS } from './production-deploy-scope.mjs';
import { checkRunners } from './lib/ci-runners.mjs';
import { PUBLIC_OR_BY_HAND, checkPrivateWorkflows } from './lib/private-workflows.mjs';
import { downloadsBaseErrors } from './lib/release-downloads.mjs';
import { tauriCargoFeatureMismatches } from './lib/tauri-cargo-features.mjs';

const root = process.cwd();
const errors = [];

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

function readText(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function requireIncludes(relativePath, expected) {
  if (!exists(relativePath)) {
    errors.push(`Missing required CI file: ${relativePath}`);
    return;
  }

  const body = readText(relativePath);
  if (!body.includes(expected)) {
    errors.push(`${relativePath} must include ${JSON.stringify(expected)}`);
  }
}

// For assertions on a YAML block Prettier may reflow between one line and many.
// A literal substring pins the formatter's current choice, so the guard breaks on
// a reformat that changed nothing it cares about.
function requireMatches(relativePath, pattern, description) {
  if (!exists(relativePath)) {
    errors.push(`Missing required CI file: ${relativePath}`);
    return;
  }

  if (!pattern.test(readText(relativePath))) {
    errors.push(`${relativePath} must ${description}`);
  }
}

function requireNotIncludes(relativePath, forbidden) {
  // A missing file used to return silently, which turned every assertion over a
  // moved or deleted file into a permanent no-op that still reported green.
  if (!exists(relativePath)) {
    errors.push(
      `${relativePath} is asserted not to include ${JSON.stringify(forbidden)} but does not exist; delete the assertion or fix the path`,
    );
    return;
  }
  const body = readText(relativePath);
  if (body.includes(forbidden)) {
    errors.push(`${relativePath} must not include ${JSON.stringify(forbidden)}`);
  }
}

function requireOnlyAfter(relativePath, anchor, expected) {
  if (!exists(relativePath)) {
    errors.push(`Missing required CI file: ${relativePath}`);
    return;
  }
  const body = readText(relativePath);
  const anchorIndex = body.indexOf(anchor);
  if (anchorIndex === -1) {
    errors.push(`${relativePath} must include anchor ${JSON.stringify(anchor)}`);
    return;
  }
  if (body.slice(0, anchorIndex).includes(expected)) {
    errors.push(
      `${relativePath} must keep ${JSON.stringify(expected)} inside or after ${JSON.stringify(anchor)}`,
    );
  }
  if (!body.slice(anchorIndex).includes(expected)) {
    errors.push(
      `${relativePath} must include ${JSON.stringify(expected)} after ${JSON.stringify(anchor)}`,
    );
  }
}

requireIncludes('.github/workflows/repo-operability.yml', 'pull_request:');
requireIncludes('.github/workflows/repo-operability.yml', 'bash scripts/check-node-version.sh');
requireIncludes('.github/workflows/repo-operability.yml', 'pnpm install --frozen-lockfile');
requireIncludes('.github/workflows/repo-operability.yml', 'fetch-depth: 0');
requireIncludes(
  '.github/workflows/repo-operability.yml',
  'pnpm exec turbo run build lint test typecheck --dry=json',
);
requireIncludes('.github/workflows/repo-operability.yml', 'pnpm check:audit-inventory');
requireIncludes('.github/workflows/repo-operability.yml', 'pnpm check:ui-gaps');
requireIncludes('.github/workflows/repo-operability.yml', 'pnpm check:ui-gaps:monotonic');
requireIncludes('.github/workflows/repo-operability.yml', 'openssl dgst -sha256 -sign');
requireIncludes('.github/workflows/repo-operability.yml', 'openssl dgst -sha256 -verify');
requireIncludes('.github/workflows/repo-operability.yml', 'pnpm check:llm-operability');

/**
 * repo-operability.yml skips its copy of check:llm-operability whenever ci.yml
 * runs the same chain on the same tree: always on a push to main, and on a pull
 * request unless every changed file matches ci.yml's paths-ignore. That is only
 * sound while ci.yml's triggers are exactly what the skip assumes and its
 * Repository guards job runs the chain unconditionally. A new paths-ignore
 * entry, a push filter or a condition on the chain would leave commits that no
 * workflow holds to the chain, so each of those fails here instead.
 */
function requireOperabilityChainCoveredByCi() {
  const ciPath = '.github/workflows/ci.yml';
  const operabilityPath = '.github/workflows/repo-operability.yml';
  if (!exists(ciPath) || !exists(operabilityPath)) {
    errors.push(`${ciPath} and ${operabilityPath} must both exist`);
    return;
  }
  const ci = parseYaml(readText(ciPath));
  const triggers = ci?.on ?? {};
  const push = triggers.push ?? {};
  const pullRequest = triggers.pull_request ?? {};
  if (JSON.stringify(push.branches) !== JSON.stringify(['main'])) {
    errors.push(`${ciPath} must run on every push to main`);
  }
  for (const filter of ['paths', 'paths-ignore', 'tags', 'tags-ignore', 'branches-ignore']) {
    if (push[filter] !== undefined) {
      errors.push(
        `${ciPath} push must not declare ${filter}: ${operabilityPath} skips the chain on every push`,
      );
    }
  }
  if (pullRequest.paths !== undefined) {
    errors.push(`${ciPath} pull_request must not declare paths`);
  }
  const ignored = JSON.stringify(pullRequest['paths-ignore'] ?? []);
  const assumed = JSON.stringify(['docs/**', '*.md', '.github/ISSUE_TEMPLATE/**']);
  if (ignored !== assumed) {
    errors.push(
      `${ciPath} pull_request paths-ignore is ${ignored}; ${operabilityPath} assumes ${assumed}. ` +
        'Change both in the same commit.',
    );
  }
  const chainSteps = (ci?.jobs?.['repo-guards']?.steps ?? []).filter(
    (step) => step.run === 'pnpm check:llm-operability',
  );
  // `!cancelled()` and nothing else: the chain must still run after an earlier
  // gate in the job fails, or that commit would get no chain verdict anywhere.
  if (
    chainSteps.length !== 1 ||
    chainSteps[0].if !== '${{ !cancelled() }}' ||
    ci.jobs['repo-guards'].if !== PUBLIC_OR_BY_HAND
  ) {
    errors.push(
      `${ciPath} repo-guards must always run while the repository is public, and run ` +
        'pnpm check:llm-operability with exactly "if: ${{ !cancelled() }}"',
    );
  }
  const operability = readText(operabilityPath);
  for (const expected of [
    "grep -Eqv '^docs/|\\.md$|^\\.github/ISSUE_TEMPLATE/'",
    'if [ "$GITHUB_EVENT_NAME" = "push" ]; then',
    "if: steps.chain-scope.outputs.run == 'true'",
  ]) {
    if (!operability.includes(expected)) {
      errors.push(`${operabilityPath} must include ${JSON.stringify(expected)}`);
    }
  }
}

/**
 * `main` merges through GitHub's merge queue, which waits for the required
 * `CI complete` on the merge group's head commit. Without the `merge_group`
 * trigger no run reports it and every queued pull request times out. Each
 * group has its own ref, and a cancelled group reports a failed check and
 * ejects its pull request, so merge group runs never cancel. The scope job
 * needs the group's base and head to measure lanes from the group's base.
 */
function requireMergeQueueCoveredByCi() {
  const ciPath = '.github/workflows/ci.yml';
  if (!exists(ciPath)) return;
  const ci = parseYaml(readText(ciPath));
  const mergeGroup = ci?.on?.merge_group;
  if (JSON.stringify(mergeGroup?.types) !== JSON.stringify(['checks_requested'])) {
    errors.push(`${ciPath} must run on merge_group with types: [checks_requested]`);
  }
  if (ci?.concurrency?.['cancel-in-progress'] !== "${{ github.event_name != 'merge_group' }}") {
    errors.push(
      `${ciPath} concurrency must set cancel-in-progress to ` +
        `"\${{ github.event_name != 'merge_group' }}" so no merge group run is cancelled`,
    );
  }
  const scopeEnv = (ci?.jobs?.scope?.steps ?? []).find((step) => step.id === 'scope')?.env ?? {};
  for (const [name, expression] of [
    ['MERGE_GROUP_BASE_SHA', '${{ github.event.merge_group.base_sha }}'],
    ['MERGE_GROUP_HEAD_SHA', '${{ github.event.merge_group.head_sha }}'],
  ]) {
    if (scopeEnv[name] !== expression) {
      errors.push(`${ciPath} scope step must pass ${name}: ${expression}`);
    }
  }
}

// Every lane the selector declares must be wired to exactly one gated job, and
// every workflow the release gate reads must start on every push and keep one
// job that always runs: a run whose jobs were all skipped concludes `skipped`,
// which the release gate refuses. Path lists live only in the selector.
function requireCiLanesWired() {
  for (const workflow of RELEASE_READINESS.workflows) {
    const relativePath = `.github/workflows/${workflow}`;
    if (!exists(relativePath)) {
      errors.push(`Missing required CI file: ${relativePath}`);
      continue;
    }
    const document = parseYaml(readText(relativePath));
    const push = document?.on?.push ?? {};
    for (const filter of ['paths', 'paths-ignore']) {
      if (push[filter] !== undefined) {
        errors.push(
          `${relativePath} push must not declare ${filter}; the release gate needs a run`,
        );
      }
    }
    const jobs = document?.jobs ?? {};
    if (!Object.values(jobs).some((job) => job?.if === PUBLIC_OR_BY_HAND)) {
      errors.push(
        `${relativePath} needs one job that always runs while the repository is public, or a fully skipped run blocks release`,
      );
    }
    const lanes = CI_LANES[workflow] ?? [];
    if (!lanes.length) continue;
    const scope = jobs.scope;
    if (!scope || scope.if !== PUBLIC_OR_BY_HAND || scope.permissions?.actions !== 'read') {
      errors.push(
        `${relativePath} scope must always run while the repository is public and may read Actions history`,
      );
    }
    const scopeSteps = (scope?.steps ?? []).filter((step) =>
      step.run?.includes(`node scripts/production-deploy-scope.mjs --ci-lanes ${workflow} `),
    );
    if (scopeSteps.length !== 1 || scopeSteps[0].env?.GITHUB_TOKEN !== '${{ github.token }}') {
      errors.push(`${relativePath} scope must run the lane selector once with the workflow token`);
    }
    if (document?.on?.pull_request?.paths !== undefined) {
      errors.push(`${relativePath} pull_request must not filter paths; the selector owns them`);
    }
    // A missing scope output skips a lane without failing anything, so the
    // run needs a verdict job that checks every selected lane succeeded.
    // CodeQL is exempt: on a private repository its scope step is skipped by
    // design and the Rust output is empty.
    if (workflow !== 'codeql-analysis.yml') {
      const laneJobs = [...new Set(lanes.flatMap((lane) => [lane.job, ...(lane.after ?? [])]))];
      const verdicts = Object.values(jobs).filter((job) =>
        (job?.steps ?? []).some(
          (step) =>
            step.run === `node scripts/production-deploy-scope.mjs --ci-complete ${workflow}` &&
            step.env?.CI_NEEDS === '${{ toJSON(needs) }}',
        ),
      );
      const needs = (job) => (Array.isArray(job.needs) ? job.needs : [job.needs]);
      if (
        verdicts.length !== 1 ||
        verdicts[0].if !== `always() && (${PUBLIC_OR_BY_HAND})` ||
        !['scope', ...laneJobs].every((name) => needs(verdicts[0]).includes(name))
      ) {
        errors.push(
          `${relativePath} needs one always() job that needs scope and every lane job and runs ` +
            `--ci-complete ${workflow}`,
        );
      }
    }
    for (const lane of lanes) {
      const job = jobs[lane.job];
      if (!job) {
        errors.push(`${relativePath} has no job ${lane.job} for lane ${lane.id}`);
        continue;
      }
      for (const name of lane.after ?? []) {
        const after = jobs[name];
        if (
          after?.needs !== lane.job ||
          after.if !== `\${{ !cancelled() && needs.${lane.job}.result != 'skipped' }}`
        ) {
          errors.push(
            `${relativePath} ${name} must need ${lane.job} alone and run whenever ${lane.job} ran`,
          );
        }
      }
      if (job.needs !== 'scope') {
        errors.push(`${relativePath} ${lane.job} must need scope`);
      }
      if (lane.job === 'js-verify') {
        if (
          job.if !== "needs.scope.outputs.js_test_matrix != '[]'" ||
          job.strategy?.matrix?.include !== '${{ fromJSON(needs.scope.outputs.js_test_matrix) }}'
        ) {
          errors.push(
            `${relativePath} js-verify must run exactly the matrix the scope job selects`,
          );
        }
        continue;
      }
      const output = workflow === 'codeql-analysis.yml' ? 'rust' : `${lane.id}_changed`;
      if (job.if !== `needs.scope.outputs.${output} == 'true'`) {
        errors.push(`${relativePath} ${lane.job} must be gated exactly on ${output}`);
      }
      const source = scope?.outputs?.[output] ?? '';
      if (!source.endsWith(`.outputs.${lane.id} }}`)) {
        errors.push(`${relativePath} scope output ${output} must carry lane ${lane.id}`);
      }
    }
  }
}

requireOperabilityChainCoveredByCi();
errors.push(...checkRunners(root));
errors.push(...checkPrivateWorkflows(root));
errors.push(...downloadsBaseErrors(root));

requireIncludes('.github/workflows/ci.yml', 'python3 scripts/check-no-conflict-markers.py');
requireIncludes('.github/workflows/ci.yml', 'fetch-depth: 0');
requireIncludes('.github/workflows/ci.yml', 'pnpm audit --audit-level=critical');
requireIncludes('.github/workflows/ci.yml', 'pnpm audit --audit-level=high');
requireIncludes('.github/workflows/ci.yml', 'pnpm exec turbo run lint --affected');
requireIncludes(
  '.github/workflows/ci.yml',
  'cargo test --locked -p agiworkforce-model-registry --test auto_route_conformance',
);
// These gates must run in the blocking workflow. A step of their own satisfies
// that, and so does ci.yml running the whole check:llm-operability chain, which
// is how they are reached today: a literal-string requirement would otherwise
// force a second copy of a guard the chain already runs, and the duplicate is
// what rots. Asking both questions is stricter than the string match was,
// because it also fails when the chain quietly stops containing the guard.
function requireGatedByCi(guardCommand, chainCommand = guardCommand) {
  const workflow = exists('.github/workflows/ci.yml') ? readText('.github/workflows/ci.yml') : '';
  if (workflow.includes(guardCommand)) return;
  if (!workflow.includes('pnpm check:llm-operability')) {
    errors.push(
      `.github/workflows/ci.yml must run ${JSON.stringify(guardCommand)}, either as its own step ` +
        'or through "pnpm check:llm-operability"',
    );
    return;
  }
  const manifest = exists('package.json') ? JSON.parse(readText('package.json')) : { scripts: {} };
  const chain = manifest.scripts?.['check:llm-operability'] ?? '';
  if (!chain.includes(chainCommand)) {
    errors.push(
      `check:llm-operability no longer runs ${JSON.stringify(chainCommand)}, and ` +
        '.github/workflows/ci.yml relies on the chain to reach it',
    );
    return;
  }
  // When the chain reaches the gate under a different name, that alias has to
  // still mean what the gate is. Without this the guard passes on a script
  // renamed to run something else entirely.
  if (chainCommand === guardCommand) return;
  const alias = chainCommand.replace(/^pnpm\s+/, '');
  const definition = manifest.scripts?.[alias];
  if (definition === undefined || !definition.includes(guardCommand)) {
    errors.push(
      `package.json ${JSON.stringify(alias)} no longer runs ${JSON.stringify(guardCommand)}`,
    );
  }
}

requireGatedByCi('pnpm check:module-reachability');
requireGatedByCi('pnpm check:no-hex-mobile');
requireGatedByCi('pnpm --filter @agiworkforce/web check:no-hex-web');
requireGatedByCi('pnpm check:concurrent-step-lease');
requireGatedByCi('pnpm check:public-share-dlp');
requireGatedByCi('pnpm check:unsafe-retry');
requireGatedByCi('pnpm check:work-client-state');
requireGatedByCi('pnpm check:worktask-scope');
requireIncludes('.github/workflows/ci.yml', 'pnpm exec turbo run typecheck --affected');
// js-verify runs the root affected script from the lane's base, or the root
// test script when the scope job says `all`; both carry the concurrency bound.
requireIncludes('.github/workflows/ci.yml', 'run_tests() { pnpm test:affected "$@"; }');
requireIncludes('.github/workflows/ci.yml', 'run_tests() { pnpm test "$@"; }');
requireIncludes('.github/workflows/ci.yml', 'export TURBO_SCM_BASE="$TEST_BASE"');
requireIncludes('.github/workflows/ci.yml', 'pnpm exec turbo run build --affected');
requireIncludes('package.json', '"test": "turbo run test --concurrency=2"');
requireIncludes('package.json', '"test:affected": "turbo run test --affected --concurrency=2"');
for (const gate of [
  'pnpm check:model-catalog',
  'pnpm check:model-id-literals',
  'pnpm check:marketing-models',
]) {
  requireIncludes('package.json', gate);
}
// Reached through the chain in Repository guards, which runs on every CI run;
// the native lane used to run a second copy of the same cargo export test.
requireGatedByCi('pnpm check:protocol-types');
requireIncludes('.github/workflows/ci.yml', 'image: pgvector/pgvector:pg16');
requireIncludes('.github/workflows/ci.yml', 'pnpm db:migrate -- apply --target ci');
requireIncludes('.github/workflows/ci.yml', 'pnpm db:migrate -- verify');
requireIncludes('.github/workflows/ci.yml', 'pnpm db:rls-probe -- --target ci');
requireIncludes('.github/workflows/ci.yml', 'pnpm db:hold-probe -- --target ci');
requireIncludes('.github/workflows/ci.yml', 'node scripts/production-deploy-scope.mjs');
requireCiLanesWired();
requireMergeQueueCoveredByCi();
requireIncludes('.github/workflows/codeql-analysis.yml', 'security-events: write');
requireIncludes(
  '.github/workflows/codeql-analysis.yml',
  'language: [actions, javascript-typescript, ruby]',
);
requireIncludes('.github/workflows/codeql-analysis.yml', "if: needs.scope.outputs.rust == 'true'");
requireIncludes(
  '.github/workflows/codeql-analysis.yml',
  'node scripts/production-deploy-scope.mjs --ci-lanes codeql-analysis.yml >> "$GITHUB_OUTPUT"',
);
requireIncludes(
  '.github/workflows/codeql-analysis.yml',
  'rust: ${{ steps.rust.outputs.codeql_rust }}',
);
requireIncludes('.github/workflows/ci.yml', '--filter=@agiworkforce/web');
requireIncludes('.github/workflows/ci.yml', '--filter=agi-workforce');
requireIncludes('.github/workflows/ci.yml', 'pnpm --filter agi-workforce package');
requireIncludes('.github/workflows/ci.yml', 'pnpm --filter @agiworkforce/extension package');
requireIncludes('.github/workflows/ci.yml', 'cargo deny check bans sources licenses');
requireIncludes('.github/workflows/ci.yml', 'cargo deny check advisories');
requireIncludes(
  '.github/workflows/ci.yml',
  'cargo clippy --locked -p agiworkforce-desktop -p agiworkforce-cli --lib',
);
requireGatedByCi('bash apps/desktop/check-wiring.sh', 'pnpm check:tauri-wiring');
requireIncludes('.github/workflows/ci.yml', 'cargo test --locked -p agiworkforce-cli');
requireMatches(
  '.github/workflows/ci.yml',
  /^\s*cargo test --locked -p agiworkforce-mcp\s*$/m,
  'run the full MCP package, including integration tests',
);
requireNotIncludes(
  '.github/workflows/ci.yml',
  'cargo test --locked -p agiworkforce-desktop -p agiworkforce-cli --lib',
);
requireIncludes('.github/workflows/ci.yml', 'pnpm --filter @agiworkforce/extension test:e2e');
requireIncludes(
  '.github/workflows/ci.yml',
  'xvfb-run --auto-servernum pnpm --filter agi-workforce test:integration',
);
requireIncludes(
  '.github/workflows/ci.yml',
  'pnpm --filter @agiworkforce/mobile exec detox build --configuration ios.sim.release',
);
requireIncludes('.github/workflows/ci.yml', 'pnpm --filter @agiworkforce/mobile test:e2e:ios:ci');
// The spec list itself is checked by apps/web/__tests__/web-e2e-ci-coverage.test.ts
// against the specs that do not sign in, so pinning the literal command here
// would only freeze the list the moment a public spec is added.
requireIncludes('.github/workflows/ci.yml', 'Run signed-out Web Playwright flows');
requireIncludes('.github/workflows/ci.yml', 'public-auth-clean.spec.ts');
requireIncludes('.github/workflows/ci.yml', 'checkout.spec.ts');
requireIncludes('apps/mobile/detox.config.js', 'ONLY_ACTIVE_ARCH=YES');
requireIncludes('apps/mobile/detox.config.js', 'DETOX_IOS_DEVICE');
requireIncludes('apps/mobile/package.json', '"test:e2e:ios:ci"');
for (const seen of [
  'age-gate-input',
  'hero-tagline',
  'hero-cloud-btn',
  'hero-start-chatting-btn',
]) {
  requireIncludes('apps/mobile/scripts/screenshots/specs/ci-smoke.spec.ts', `'${seen}'`);
}
requireIncludes('.github/workflows/ci.yml', '--project=visual-regression');
requireIncludes('.github/workflows/ci.yml', '--project=accessibility-audit');
requireIncludes('.github/workflows/ci.yml', 'pnpm --filter @agiworkforce/web a11y:audit');
requireIncludes('apps/desktop/playwright.config.ts', "name: 'visual-regression'");
requireIncludes('apps/desktop/playwright.config.ts', "testMatch: '**/visual-regression.spec.ts'");
requireNotIncludes('apps/desktop/playwright.config.ts', "name: 'visual-verification'");
requireIncludes('apps/desktop/playwright.config.ts', "name: 'accessibility-audit'");
requireIncludes('apps/desktop/playwright.config.ts', "testMatch: '**/accessibility-audit.spec.ts'");

requireIncludes('.github/workflows/deploy-production.yml', "workflows: ['CI']");
requireIncludes(
  '.github/workflows/deploy-production.yml',
  "github.event.workflow_run.conclusion == 'success'",
);
requireIncludes(
  '.github/workflows/deploy-production.yml',
  'github.event.workflow_run.head_repository.full_name == github.repository',
);
requireIncludes('.github/workflows/deploy-production.yml', 'vercel build --prod');
requireIncludes('.github/workflows/deploy-production.yml', 'vercel deploy --prebuilt --prod');
requireIncludes('.github/workflows/deploy-production.yml', 'vercel@58.4.0');
requireIncludes('.github/workflows/deploy-production.yml', 'environment=production');
requireIncludes('.github/workflows/deploy-production.yml', 'environment:');
requireIncludes('.github/workflows/deploy-production.yml', 'pnpm db:migrate -- verify');
requireIncludes('.dockerignore', '**/.env.*');
requireIncludes('.dockerignore', '**/node_modules');
requireIncludes('.dockerignore', '**/.next');
requireIncludes('.dockerignore', '**/target');
requireIncludes(
  '.github/workflows/deploy-signaling-server.yml',
  "github.event.workflow_run.conclusion == 'success'",
);
requireIncludes(
  '.github/workflows/deploy-signaling-server.yml',
  'Verify manually selected ref passed CI',
);
requireNotIncludes('.github/workflows/deploy-signaling-server.yml', "github.event_name == 'push'");

const vercelConfig = JSON.parse(readText('vercel.json'));
const gitDeploymentsOff =
  vercelConfig.git?.deploymentEnabled === false ||
  vercelConfig.git?.deploymentEnabled?.main === false;
if (!gitDeploymentsOff) {
  errors.push(
    'vercel.json must disable automatic main deployments so CI owns production promotion',
  );
}

const productionMutationOwners = new Set([
  '.github/workflows/deploy-production.yml',
  '.github/workflows/deploy-signaling-server.yml',
]);
const productionMutationPatterns = [
  /\bvercel(?:\s+deploy)?\s+[^\n]*--prod\b/,
  /\bflyctl\s+deploy\b/,
  /\brailway\s+up\b/,
];
const repositoryFiles = spawnSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { maxBuffer: GIT_MAX_BUFFER, cwd: root, encoding: 'utf8' },
);
if (repositoryFiles.status !== 0) {
  errors.push('Unable to inventory repository files for production deployment bypasses');
} else {
  for (const relativePath of repositoryFiles.stdout.split('\0').filter(Boolean)) {
    if (
      productionMutationOwners.has(relativePath) ||
      relativePath.startsWith('docs/') ||
      // Audit evidence quotes the commands it reports on; nothing under audit/ runs.
      relativePath.startsWith('audit/') ||
      relativePath.includes('.test.') ||
      // Lists commands the automatic check of the CLI must leave to the person; it runs none.
      relativePath === 'apps/cli/src/safety/checkable_tests.rs' ||
      relativePath === 'scripts/check-ci-guardrails.mjs'
    ) {
      continue;
    }

    let body;
    try {
      body = readText(relativePath);
    } catch {
      continue;
    }
    if (productionMutationPatterns.some((pattern) => pattern.test(body))) {
      errors.push(
        `${relativePath} contains a production mutation outside the CI-owned deploy workflows`,
      );
    }
  }
}

requireIncludes('.github/workflows/ci.yml', 'Semgrep (security audit)');

requireIncludes('.github/workflows/ci.yml', 'This is a broken scanner, not a clean scan');
requireIncludes('.github/workflows/ci.yml', 'semgrep==');
requireIncludes('.github/workflows/ci.yml', 'node scripts/check-semgrep-findings.mjs');
requireNotIncludes('.github/workflows/ci.yml', '--exclude-rule');
requireOnlyAfter(
  '.github/workflows/ci.yml',
  '      - name: Semgrep gate',
  'node scripts/check-semgrep-findings.mjs',
);

const semgrepAllowlist = spawnSync(
  process.execPath,
  ['scripts/check-semgrep-findings.mjs', '--allowlist-only'],
  { cwd: root, encoding: 'utf8' },
);
if (semgrepAllowlist.status !== 0) {
  errors.push(
    'scripts/semgrep-allowlist.json is malformed or has expired entries: ' +
      `${semgrepAllowlist.stdout ?? ''}${semgrepAllowlist.stderr ?? ''}`,
  );
}

requireIncludes(
  '.github/workflows/actions-pinned-check.yml',
  'All third-party actions are SHA-pinned',
);
requireIncludes(
  '.github/workflows/actions-pinned-check.yml',
  'VERIFY_ACTION_PIN_OBJECTS=1 bash scripts/check-action-pins.sh',
);
requireIncludes('.github/workflows/release-cli.yml', 'agiworkforce-*.${{ matrix.archive }}');
requireIncludes('.github/workflows/release-cli.yml', 'group: release-cli-${{ github.ref_name }}');
requireIncludes('.github/workflows/release-cli.yml', 'cancel-in-progress: false');
requireNotIncludes('.github/workflows/release-cli.yml', 'gh-release@');
requireNotIncludes('.github/workflows/release-cli.yml', 'AGI_CLI_RELEASE_SIGNING_KEY');
requireIncludes('.github/workflows/release-cli.yml', 'name: Validate CLI source');
requireIncludes('.github/workflows/release-cli.yml', 'cargo fmt --all -- --check');
requireIncludes(
  '.github/workflows/release-cli.yml',
  'node apps/cli/scripts/generate-third-party-notices.mjs --check',
);
requireIncludes(
  '.github/workflows/ci.yml',
  'node apps/cli/scripts/generate-third-party-notices.mjs --check',
);
requireIncludes(
  '.github/workflows/release-cli.yml',
  'cargo clippy --locked -p agiworkforce-cli --lib -- -D warnings',
);
requireIncludes('.github/workflows/release-cli.yml', 'cargo test --locked -p agiworkforce-cli');
requireIncludes(
  '.github/workflows/release-cli.yml',
  'cargo install cross --version 0.2.5 --locked',
);
requireIncludes('.github/workflows/release-cli.yml', 'needs: [validate-version, validate]');
requireIncludes('.github/workflows/release-cli.yml', 'Smoke exact release archive (Unix)');
requireIncludes('.github/workflows/release-cli.yml', 'Smoke exact release archive (Windows)');
requireIncludes('.github/workflows/release-cli.yml', 'AGI_CLI_SMOKE_BINARY');
requireNotIncludes('.github/workflows/release-desktop.yml', 'Available in v1.2.1');
requireIncludes('.github/workflows/release-desktop.yml', "format('v-desktop-{0}', inputs.version)");
requireIncludes('.github/workflows/release-desktop.yml', 'cancel-in-progress: false');
requireNotIncludes('.github/workflows/release-desktop.yml', 'Coming Q3 2026');
requireNotIncludes('.github/workflows/release-desktop.yml', '| Linux | x86_64 | Signed');
requireIncludes('.github/workflows/release-desktop.yml', 'Tauri updater signature');
requireNotIncludes('.github/workflows/release-desktop.yml', 'last shipped');
requireNotIncludes('.github/workflows/release-desktop.yml', '$249/yr');
requireNotIncludes('.github/workflows/release-desktop.yml', '${tag}...HEAD');
requireNotIncludes('.github/workflows/release-desktop.yml', 'windows-x64-artifacts');
requireNotIncludes('.github/workflows/release-desktop.yml', 'apps/desktop/src-tauri/target/');
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'target/release/bundle/appimage/*.AppImage',
);
requireIncludes('.github/workflows/release-desktop.yml', 'target/release/bundle/deb/*.deb');
requireIncludes('.github/workflows/release-desktop.yml', 'projectPath: apps/desktop');
requireIncludes(
  '.github/workflows/release-desktop.yml',
  "workspaces: 'apps/desktop/src-tauri -> target'",
);
requireIncludes('.github/workflows/release-desktop.yml', 'args: --bundles appimage,deb');
requireIncludes('.github/workflows/release-desktop.yml', 'uploadUpdaterJson: false');
requireIncludes('.github/workflows/release-desktop.yml', 'Verify Linux release artifacts');
requireIncludes('.github/workflows/release-desktop.yml', 'minisign -Vm');
requireIncludes('.github/workflows/release-desktop.yml', 'dpkg-deb --info');
requireIncludes('.github/workflows/release-desktop.yml', "'agi-macos' || 'macos-15' }}");
requireIncludes('.github/workflows/release-desktop.yml', 'name: macos-release');
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'target: aarch64-apple-darwin,x86_64-apple-darwin',
);
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'args: --target universal-apple-darwin --bundles app,dmg',
);
requireIncludes('.github/workflows/release-desktop.yml', 'APPLE_CERTIFICATE:');
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'echo "APPLE_API_KEY_PATH=${key_path}" >> "$GITHUB_ENV"',
);
requireIncludes('.github/workflows/release-desktop.yml', 'lipo "$main_executable" -verify_arch');
requireIncludes('.github/workflows/release-desktop.yml', 'lipo "${sidecars[0]}" -verify_arch');
requireIncludes('.github/workflows/release-desktop.yml', 'codesign --verify --deep --strict');
requireIncludes('.github/workflows/release-desktop.yml', 'spctl --assess --type execute');
requireIncludes('.github/workflows/release-desktop.yml', 'xcrun stapler validate');
requireIncludes('.github/workflows/release-desktop.yml', 'macos-universal-artifacts');
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'macos-universal-artifacts darwin-aarch64 .app.tar.gz',
);
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'macos-universal-artifacts darwin-x86_64 .app.tar.gz',
);
requireNotIncludes('.github/workflows/release-desktop.yml', '--no-sign');
requireNotIncludes('.github/workflows/release-desktop.yml', '--skip-stapling');
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'NEON_DATABASE_URL is required before a desktop release',
);
requireIncludes('.github/workflows/release-desktop.yml', 'return 1');
requireIncludes('.github/workflows/release-desktop.yml', 'run: pnpm lint:extension');
requireIncludes('.github/workflows/release-desktop.yml', 'HAS_PRERELEASE=');
requireIncludes('.github/workflows/release-desktop.yml', 'stable channel requires a stable SemVer');
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'non-stable channels require a pre-release SemVer',
);
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'CHANNEL: ${{ needs.prepare-release.outputs.channel }}',
);
requireIncludes(
  'apps/web/db/neon/0079_desktop_release_channels.sql',
  "check (channel in ('stable', 'beta', 'nightly'))",
);
requireIncludes('apps/web/db/neon/0079_desktop_release_channels.sql', 'r.channel = p_channel');
requireIncludes(
  'apps/web/db/neon/0079_desktop_release_channels.sql',
  "p_is_prerelease <> (p_channel <> 'stable')",
);
requireIncludes(
  'apps/web/app/api/releases/[target]/[version]/route.ts',
  'fetchLatestDesktopRelease(channel)',
);
requireIncludes(
  'apps/web/lib/releases/github-desktop-releases.ts',
  'DESKTOP_RELEASE_CHANNELS = RELEASE_CHANNELS',
);
requireIncludes(
  'packages/contracts/types/src/model-catalog.ts',
  "RELEASE_CHANNELS = ['stable', 'beta', 'nightly'] as const",
);
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'needs: [prepare-release, build-linux, build-macos, publish-release, downloads]',
);
requireNotIncludes(
  '.github/workflows/release-desktop.yml',
  'needs: [prepare-release, build-linux, update-database]',
);
requireMatches(
  '.github/workflows/release-desktop.yml',
  /publish-release:[\s\S]*?needs:\s*\[\s*prepare-release,\s*build-linux,\s*build-macos,\s*clean-install-linux,\s*upgrade-from-previous-linux,?\s*\]/,
  'gate publish-release on both platform builds and both Linux smoke tests',
);
requireIncludes(
  '.github/workflows/release-desktop.yml',
  'needs: [prepare-release, publish-release]',
);
requireIncludes(
  '.github/workflows/release-desktop.yml',
  "needs.publish-release.result != 'success'",
);

requireIncludes('apps/mobile/eas.json', '"beta"');
requireIncludes('apps/mobile/eas.json', '"buildType": "app-bundle"');
requireNotIncludes('apps/mobile/eas.json', '"ascAppId": "$ASC_APP_ID"');
requireNotIncludes('apps/mobile/eas.json', '"appleId": "$APPLE_ID"');
requireIncludes('.github/workflows/release-mobile.yml', "- 'v-mobile-*'");
requireIncludes('.github/workflows/release-mobile.yml', 'name: mobile-store-release');
requireIncludes('.github/workflows/release-mobile.yml', "EAS_CLI_VERSION: '25.1.1'");
requireIncludes('.github/workflows/release-mobile.yml', 'release:ios:prod --auto-submit');
requireIncludes('.github/workflows/release-mobile.yml', 'release:android:prod --local');
requireIncludes(
  '.github/workflows/release-mobile.yml',
  'release:android:prod:submit --path artifacts/release/agi-production.aab',
);
requireIncludes(
  'apps/mobile/scripts/release/android-prod.sh',
  'BUNDLE="${MOBILE_DIR}/artifacts/release/agi-${PROFILE}.aab"',
);
requireNotIncludes('.github/workflows/release-mobile.yml', ' -- --auto-submit');
requireIncludes('.github/workflows/release-mobile.yml', 'release:verify-associations');
requireIncludes(
  '.github/workflows/release-mobile.yml',
  'ANDROID_APP_LINKS_SHA256_CERT_FINGERPRINTS',
);
requireIncludes('.github/workflows/release-mobile.yml', 'ASC_API_PRIVATE_KEY_BASE64');
requireIncludes('.github/workflows/release-mobile.yml', 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_BASE64');
requireNotIncludes('.github/workflows/release-mobile.yml', '--latest');
requireIncludes('apps/mobile/scripts/release/configure-ios-submit.sh', 'ASC_APP_ID must be');
requireIncludes(
  'apps/mobile/scripts/release/configure-ios-submit.sh',
  '.submit.production.ios.ascAppId',
);
requireIncludes(
  'apps/mobile/scripts/release/verify-production-associations.mjs',
  "redirect: 'manual'",
);
requireIncludes(
  'apps/mobile/scripts/release/verify-production-associations.mjs',
  'fingerprints do not match the protected Play signing value',
);
requireIncludes('apps/mobile/scripts/release/preflight.sh', 'EAS project is not linked');
requireIncludes('apps/mobile/scripts/release/preflight.sh', 'numeric ascAppId');
requireIncludes('apps/mobile/scripts/release/ios-beta.sh', 'PROFILE="beta"');
requireIncludes('apps/mobile/scripts/release/android-beta.sh', 'PROFILE="beta"');
for (const releaseScript of [
  'apps/mobile/scripts/release/ios-beta.sh',
  'apps/mobile/scripts/release/ios-prod.sh',
  'apps/mobile/scripts/release/android-beta.sh',
  'apps/mobile/scripts/release/android-prod.sh',
]) {
  requireIncludes(releaseScript, 'eas_build');
  requireIncludes(releaseScript, '--auto-submit');
  requireIncludes(releaseScript, '"${PROFILE}" "${AUTO_SUBMIT}"');
  requireNotIncludes(releaseScript, 'eas_submit');
  requireNotIncludes(releaseScript, '--latest');
}
for (const submitScript of [
  'apps/mobile/scripts/release/submit-ios.sh',
  'apps/mobile/scripts/release/submit-android.sh',
]) {
  requireIncludes(submitScript, 'provide --build-id or --path');
  requireNotIncludes(submitScript, 'ARGS+=(--latest)');
  requireNotIncludes(submitScript, 'Defaults to the latest');
}
requireNotIncludes('scripts/release.sh', 'gh release create');
requireIncludes('scripts/release.sh', 'v-desktop-${VERSION}');

requireIncludes('vercel.json', '"path": "/api/cron/reset-credits"');
requireIncludes('apps/web/lib/api-host-route-contract.ts', "source: '/v1/chat/completions'");
requireIncludes('apps/web/next.config.ts', 'API_HOST_REWRITE_ROUTES.map');
requireNotIncludes('vercel.json', '"source": "/v1/chat/completions"');
requireIncludes('vercel.json', 'pnpm install --frozen-lockfile');
requireIncludes('vercel.json', 'pnpm install --frozen-lockfile');
requireNotIncludes('vercel.json', '--no-frozen-lockfile');
requireIncludes('apps/web/scripts/build-with-chat.sh', 'SCRIPT_DIR=');
requireNotIncludes('apps/web/scripts/build-with-chat.sh', 'cd ../..');

requireIncludes('docs/runbooks/vscode-marketplace-publish.md', 'vsce publish --azure-credential');
requireIncludes('docs/runbooks/vscode-marketplace-publish.md', 'December 1, 2026');
requireNotIncludes('docs/runbooks/vscode-marketplace-publish.md', '--pat');
requireIncludes('.github/workflows/release-vscode-extension.yml', "- 'v-vscode-*'");
requireIncludes(
  '.github/workflows/release-vscode-extension.yml',
  "grep -Eq '^v-vscode-[0-9]+\\.[0-9]+\\.[0-9]+$'",
);
requireIncludes(
  '.github/workflows/release-vscode-extension.yml',
  'does not match extension version',
);
requireIncludes(
  '.github/workflows/release-vscode-extension.yml',
  'pnpm --filter agi-workforce test:webview',
);
requireIncludes(
  '.github/workflows/release-vscode-extension.yml',
  'pnpm --dir apps/extension-vscode verify:package',
);
requireIncludes('.github/workflows/ci.yml', 'name: VS Code + CLI clean-profile E2E');
requireIncludes('.github/workflows/ci.yml', 'cargo build --locked -p agiworkforce-cli --bin agi');
requireIncludes(
  '.github/workflows/ci.yml',
  'AGI_VSCODE_E2E_CLI: ${{ github.workspace }}/target/debug/agi',
);
requireIncludes('.github/workflows/release-vscode-extension.yml', 'sha256sum --check');
requireIncludes('.github/workflows/release-vscode-extension.yml', 'name: vscode-marketplace');
requireIncludes('.github/workflows/release-vscode-extension.yml', 'id-token: write');
requireIncludes(
  '.github/workflows/release-vscode-extension.yml',
  'azure/login@a641126d1b8aa4d1fa005f4f92df94a3a4c4c906 # v3.1.0',
);
requireIncludes('.github/workflows/release-vscode-extension.yml', '--azure-credential');
requireIncludes(
  '.github/workflows/release-vscode-extension.yml',
  '--packagePath "$GITHUB_WORKSPACE/$VSIX_PATH"',
);
requireNotIncludes('.github/workflows/release-vscode-extension.yml', 'VSCE_PAT');
requireNotIncludes('.github/workflows/release-vscode-extension.yml', '--pat');
requireNotIncludes('.github/workflows/release-vscode-extension.yml', '--skip-duplicate');
requireNotIncludes('.github/workflows/release-vscode-extension.yml', '--no-verify');
requireIncludes('apps/extension-vscode/.vscodeignore', '**/*.map');
requireNotIncludes('apps/extension-vscode/.vscodeignore', '!out/**');
requireIncludes('apps/extension-vscode/scripts/vsce-package.js', 'rejectDevelopmentArtifacts');
requireIncludes('apps/extension-vscode/scripts/vsce-package.js', 'PackageManager.None');
requireIncludes('apps/extension-vscode/scripts/verify-vsix.mjs', 'extension/package.json');
requireIncludes('apps/extension-vscode/scripts/verify-vsix.mjs', 'development-only or sensitive');
requireIncludes('apps/extension/package.json', 'node scripts/prepare-package.mjs');
requireIncludes(
  'apps/extension/scripts/prepare-package.mjs',
  "fs.rmSync(path.join(extensionRoot, 'extension.zip')",
);
requireIncludes(
  'apps/extension/scripts/prepare-package.mjs',
  'packageManifest.version !== chromeManifest.version',
);
requireIncludes('.github/workflows/release-chrome-extension.yml', "- 'v-ext-*'");
requireIncludes(
  '.github/workflows/release-chrome-extension.yml',
  "grep -Eq '^v-ext-[0-9]+\\.[0-9]+\\.[0-9]+$'",
);
requireIncludes('.github/workflows/release-chrome-extension.yml', 'does not match Chrome versions');
requireIncludes(
  '.github/workflows/release-chrome-extension.yml',
  'pnpm --filter @agiworkforce/extension test',
);
requireIncludes('.github/workflows/release-chrome-extension.yml', 'sha256sum --check');
requireIncludes('.github/workflows/release-chrome-extension.yml', 'name: chrome-web-store');
requireIncludes('.github/workflows/release-chrome-extension.yml', 'id-token: write');
requireIncludes(
  '.github/workflows/release-chrome-extension.yml',
  'google-github-actions/auth@7c6bc770dae815cd3e89ee6cdf493a5fab2cc093 # v3.0.0',
);
requireIncludes(
  '.github/workflows/release-chrome-extension.yml',
  'access_token_scopes: https://www.googleapis.com/auth/chromewebstore',
);
requireIncludes(
  '.github/workflows/release-chrome-extension.yml',
  'publish-chrome-web-store.mjs "$ARCHIVE_PATH"',
);
for (const forbiddenCredential of [
  'credentials_json',
  'SERVICE_ACCOUNT_KEY',
  'CLIENT_SECRET',
  'REFRESH_TOKEN',
]) {
  requireNotIncludes('.github/workflows/release-chrome-extension.yml', forbiddenCredential);
}
requireIncludes(
  'apps/extension/scripts/publish-chrome-web-store.mjs',
  'publication = await publish(true);',
);
// D-2026-12-12-03: only the broad host warning is accepted; widening this set is a reviewed decision.
requireIncludes(
  'apps/extension/scripts/publish-chrome-web-store.mjs',
  "ACCEPTED_STORE_WARNINGS = new Set(['BROAD_HOST_USAGE']);",
);
requireIncludes('apps/extension/scripts/publish-chrome-web-store.mjs', 'skipReview: false');
requireIncludes(
  'apps/extension/scripts/publish-chrome-web-store.mjs',
  '/upload/v2/${itemName}:upload',
);
requireIncludes('apps/extension/scripts/verify-package.mjs', 'validateReleaseManifest');

requireIncludes('.github/workflows/build-windows-release.yml', 'group: release-desktop-windows\n');
requireIncludes(
  '.github/workflows/build-windows-release.yml',
  'ref: ${{ steps.resolve-tag.outputs.tag }}',
);
requireIncludes(
  '.github/workflows/build-windows-release.yml',
  'cargo install artifact-signing-cli --version 0.11.0 --locked',
);
requireIncludes('.github/workflows/build-windows-release.yml', 'AZURE_ARTIFACT_SIGNING_ENDPOINT:');
requireIncludes('.github/workflows/build-windows-release.yml', 'AZURE_CLIENT_ID:');
requireIncludes(
  '.github/workflows/build-windows-release.yml',
  'NEON_DATABASE_URL is required before a Windows desktop release',
);
requireIncludes(
  '.github/workflows/build-windows-release.yml',
  'Tauri updater signing credentials are required before a Windows desktop release',
);
requireNotIncludes('.github/workflows/build-windows-release.yml', 'WINDOWS_CERTIFICATE:');
requireNotIncludes('.github/workflows/build-windows-release.yml', 'Import-PfxCertificate');
requireIncludes(
  '.github/workflows/build-windows-release.yml',
  'run: . ./apps/desktop/scripts/verify-windows-release-signatures.ps1',
);
requireIncludes(
  'apps/desktop/scripts/verify-windows-release-signatures.ps1',
  'Get-AuthenticodeSignature',
);
requireIncludes('.github/workflows/build-windows-release.yml', 'gh release upload');
requireIncludes('.github/workflows/build-windows-release.yml', 'PACKAGE_VERSION=');
requireIncludes('.github/workflows/build-windows-release.yml', 'public.upsert_release');
requireNotIncludes('.github/workflows/build-windows-release.yml', 'apps/desktop/src-tauri/target/');
requireIncludes(
  '.github/workflows/build-windows-release.yml',
  'target/release/bundle/nsis/*.exe.sig',
);
requireNotIncludes('.github/workflows/build-windows-release.yml', '.nsis.zip');
requireIncludes('.github/workflows/build-windows-release.yml', 'projectPath: apps/desktop');
requireIncludes(
  '.github/workflows/build-windows-release.yml',
  "workspaces: 'apps/desktop/src-tauri -> target'",
);
requireIncludes('.github/workflows/build-windows-release.yml', '--bundles nsis');
requireNotIncludes(
  '.github/workflows/build-windows-release.yml',
  'releaseId: ${{ steps.get-release.outputs.release_id }}',
);

const tauriConfigPath = 'apps/desktop/src-tauri/tauri.conf.json';
if (!exists(tauriConfigPath)) {
  errors.push(`Missing required desktop config: ${tauriConfigPath}`);
} else {
  const tauriConfig = JSON.parse(readText(tauriConfigPath));
  if (tauriConfig.bundle?.createUpdaterArtifacts !== true) {
    errors.push(`${tauriConfigPath} must set bundle.createUpdaterArtifacts to true`);
  }
  const isolationPattern = tauriConfig.app?.security?.pattern;
  if (isolationPattern?.use !== 'isolation' || isolationPattern?.options?.dir !== 'isolation') {
    errors.push(
      `${tauriConfigPath} must route IPC through the compile-time Tauri isolation pattern`,
    );
  }
  const desktopManifestPath = 'apps/desktop/src-tauri/Cargo.toml';
  if (!exists(desktopManifestPath)) {
    errors.push(`Missing required desktop manifest: ${desktopManifestPath}`);
  } else {
    for (const mismatch of tauriCargoFeatureMismatches(
      readText(desktopManifestPath),
      tauriConfig,
    )) {
      errors.push(
        `${desktopManifestPath}: ${mismatch}; tauri-build's build script rejects a manifest whose features differ from ${tauriConfigPath}`,
      );
    }
  }
}
requireIncludes(
  'apps/desktop/src-tauri/isolation/index.html',
  '<script src="./isolation-hook.js"></script>',
);
requireIncludes(
  'apps/desktop/src-tauri/isolation/isolation-hook.js',
  "window, '__TAURI_ISOLATION_HOOK__'",
);
/**
 * The native lanes run on pull requests that change a native input (decided
 * 2026-12-01), so a pull request proves what main will run. While the
 * repository is private some of them move to main or to releases; that decision
 * lives only in `whenPrivate` in scripts/production-deploy-scope.mjs, never in
 * a condition here.
 */
const NATIVE_LANES = {
  'rust-desktop-cli': 'rust_desktop_cli',
  'clippy-all-features': 'clippy_all_features',
  'macos-smoke': 'macos_smoke',
  'windows-smoke': 'windows_smoke',
  'native-gpui': 'native_gpui',
  'native-gpui-windows': 'native_gpui_windows',
};

function requireNativeLanesAgree() {
  const relativePath = '.github/workflows/ci.yml';
  if (!exists(relativePath)) {
    errors.push(`Missing required CI file: ${relativePath}`);
    return;
  }
  const jobs = parseYaml(readText(relativePath))?.jobs ?? {};
  for (const [job, lane] of Object.entries(NATIVE_LANES)) {
    if (!jobs[job]) {
      errors.push(`${relativePath} no longer defines the native lane ${job}`);
      continue;
    }
    if (jobs[job].if !== `needs.scope.outputs.${lane}_changed == 'true'`) {
      errors.push(
        `${relativePath} ${job} must be gated only on its lane (${lane}); a github.ref condition ` +
          'would take it off pull requests again, which is a CI spend decision',
      );
    }
  }
}

requireNativeLanesAgree();

// The public export is the only path from this repository to a public one. These keep its token
// on the push step behind the protected environment, its checkout without stored credentials, and
// the deny check on both the assembled tree and the tree it commits.
requireIncludes('.github/workflows/public-export.yml', 'environment: public-repos');
requireIncludes('.github/workflows/public-export.yml', 'persist-credentials: false');
requireIncludes(
  '.github/workflows/public-export.yml',
  'node scripts/public-export/publish.mjs prepare --out',
);
requireIncludes(
  '.github/workflows/public-export.yml',
  'node scripts/public-export/publish.mjs push --from',
);
requireIncludes('.github/workflows/public-export.yml', 'title=AGI_PUBLIC_REPOS_TOKEN is missing');
requireNotIncludes('.github/workflows/public-export.yml', 'pnpm install');
requireNotIncludes('.github/workflows/public-export.yml', '--force');
requireIncludes('scripts/public-export/publish.mjs', 'const errors = denyCheck(work, manifest);');

requireNotIncludes('.github/workflows/ci.yml', '--filter web');

// The scanners that cannot run inside the JS test suite. Each one must reach the
// findings gate: a scanner whose report nobody reads is a job that reports green
// over a file it never opened, which is the failure mode AGENTS.md §1 names.
requireIncludes('.github/workflows/security-scanning.yml', '"$TRIVY_IMAGE" config /repo');
requireIncludes('.github/workflows/security-scanning.yml', 'image agiworkforce-signaling-scan');
requireIncludes('.github/workflows/security-scanning.yml', 'image "$SCAN_IMAGE"');
requireIncludes('.github/workflows/security-scanning.yml', 'zap-baseline.py');
for (const report of ['trivy-out/iac.json', 'trivy-out/signaling.json', 'trivy-out/web.json']) {
  requireIncludes(
    '.github/workflows/security-scanning.yml',
    `node scripts/check-scan-findings.mjs --format trivy --min-severity HIGH ${report}`,
  );
}
requireIncludes(
  '.github/workflows/security-scanning.yml',
  'node scripts/check-scan-findings.mjs --format zap --min-severity MEDIUM zap-out/zap.json',
);
// `|| true` on the ZAP step is what lets the gate read the report instead of the
// scanner's own exit code. It must not spread to the gate steps themselves.
requireNotIncludes(
  '.github/workflows/security-scanning.yml',
  'node scripts/check-scan-findings.mjs --format trivy --min-severity HIGH trivy-out/web.json || true',
);

const actionPins = spawnSync('bash', ['scripts/check-action-pins.sh'], {
  cwd: root,
  env: { ...process.env, VERIFY_ACTION_PIN_OBJECTS: '0' },
  stdio: 'inherit',
});
if (actionPins.status !== 0) {
  errors.push('scripts/check-action-pins.sh failed');
}

if (errors.length > 0) {
  console.error('CI guardrail check failed:');
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log('CI guardrail check passed.');
