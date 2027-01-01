import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';

import { parse as parseYaml } from 'yaml';

import { PUBLIC_OR_BY_HAND } from './lib/private-workflows.mjs';
import { workspaceTestReads } from './lib/workspace-test-reads.mjs';

import {
  CI_LANES,
  JS_TEST_LANES,
  TEST_EXTERNAL_READS,
  isCiFullRunInput,
  changedFilesBetween,
  ciCompleteErrors,
  formatCiLaneOutputs as formatLaneOutputs,
  decideCiLane,
  findLaneBaselines,
  formatCiLaneOutputs,
  jsTestShards,
  selectCiLanes,
  RELEASE_READINESS,
  SURFACE_DEPLOY_JOBS,
  SURFACE_DEPLOY_WORKFLOWS,
  githubPages,
  publishRelayVerdict,
  requireReleaseLanes,
  requireReleaseReady,
  requireZeroOpenAlerts,
  classifyDeployScope,
  formatGithubOutputs,
  isAutomaticDeploymentAllowed,
  isEligibleProductionRun,
  selectSurfaceBaseline,
} from './production-deploy-scope.mjs';

test('automatic deployment allows absent or empty directives and denies every nonempty directive', () => {
  for (const trailers of ['', 'Reviewed-By: Deployment: hold\n', 'Deployment: \t\n']) {
    assert.equal(isAutomaticDeploymentAllowed(trailers), true, trailers);
  }
  for (const trailers of [
    'Deployment: hold\n',
    'dEpLoYmEnT: HoLd\n',
    'Deployment: unknown\n',
    'Deployment: allow\n',
    'Deployment: hold\nDeployment: \n',
    'Deployment: \nDeployment: future-directive\n',
  ]) {
    assert.equal(isAutomaticDeploymentAllowed(trailers), false, trailers);
  }
});

test('automatic deployment CLI reads the checked-out HEAD through Git trailer parsing', (t) => {
  const repository = fs.mkdtempSync(join(tmpdir(), 'automatic-deployment-'));
  t.after(() => fs.rmSync(repository, { recursive: true, force: true }));
  const environment = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: devNull,
    GITHUB_SHA: 'f'.repeat(40),
    GITHUB_REPOSITORY: '',
    GITHUB_TOKEN: '',
  };
  const git = (args, input) => {
    const result = spawnSync('git', args, {
      cwd: repository,
      env: environment,
      input,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
  };
  git(['init', '--quiet']);

  const script = fileURLToPath(new URL('./production-deploy-scope.mjs', import.meta.url));
  const invoke = () =>
    spawnSync(process.execPath, [script, '--automatic-deployment'], {
      cwd: repository,
      env: environment,
      encoding: 'utf8',
      timeout: 5000,
    });
  const unreadableHead = invoke();
  assert.equal(unreadableHead.error, undefined);
  assert.notEqual(unreadableHead.status, 0);
  assert.equal(unreadableHead.stdout, 'allowed=false\n');

  for (const [message, allowed] of [
    ['fix: default commit\n\nOrdinary body text.\n', true],
    ['Deployment: hold\n', true],
    ['fix: prose example\n\nThis sentence mentions Deployment: hold as prose.\n', true],
    ['fix: body example\n\nDeployment: hold\n\nAn ordinary conclusion follows.\n', true],
    ['fix: code example\n\n```text\nDeployment: hold\n```\n', true],
    ['fix: unrelated trailer\n\nRelease-Notes: Deployment: hold\n', true],
    ['fix: empty directive\n\nDeployment: \t\n', true],
    ['fix: canonical hold\n\nDeployment: hold\n', false],
    ['fix: normalized hold\n\ndEpLoYmEnT : \tHoLd \t\n', false],
    ['fix: folded hold\n\nDeployment:\n hold\n', false],
    ['fix: separator in body\n\nBody.\n\n---\n\nMore body.\n\nDeployment: hold\n', false],
    ['fix: unknown directive\n\nDeployment: unknown\n', false],
    ['fix: unsupported allow directive\n\nDeployment: allow\n', false],
    ['fix: no trailer override\n\nDeployment: hold\nDeployment: \n', false],
  ]) {
    git(
      [
        '-c',
        'user.name=Deployment fixture',
        '-c',
        'user.email=deployment-fixture@example.invalid',
        'commit',
        '--quiet',
        '--allow-empty',
        '--cleanup=verbatim',
        '--file=-',
      ],
      message,
    );
    const result = invoke();
    assert.equal(result.error, undefined, message);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '', message);
    assert.equal(result.stdout, `allowed=${allowed ? 'true' : 'false'}\n`, message);
  }

  git(['config', 'trailer.separators', '=']);
  git(['config', 'trailer.deployment.key', 'Other']);
  const configuredParser = invoke();
  assert.equal(configuredParser.error, undefined);
  assert.equal(configuredParser.status, 0, configuredParser.stderr);
  assert.equal(configuredParser.stderr, '');
  assert.equal(configuredParser.stdout, 'allowed=false\n');
});

test('web-only changes do not spend unrelated expensive runners', () => {
  assert.deepEqual(classifyDeployScope(['apps/web/app/page.tsx']), {
    web: true,
    signaling: false,
    sandbox: false,
    desktop: false,
    native: false,
    extension: false,
    vscode: false,
    mobile: false,
  });
});

test('service and native paths select only their owning expensive lanes', () => {
  assert.deepEqual(classifyDeployScope(['services/signaling-server/src/index.ts']), {
    web: false,
    signaling: true,
    sandbox: false,
    desktop: false,
    native: false,
    extension: false,
    vscode: false,
    mobile: false,
  });
  assert.deepEqual(classifyDeployScope(['apps/desktop/src-tauri/src/lib.rs']), {
    web: false,
    signaling: false,
    sandbox: false,
    desktop: true,
    native: true,
    extension: false,
    vscode: false,
    mobile: false,
  });
});

test('the image-build contract selects only the containerized signaling lane', () => {
  assert.deepEqual(classifyDeployScope(['.dockerignore']), {
    web: false,
    signaling: true,
    sandbox: false,
    desktop: false,
    native: false,
    extension: false,
    vscode: false,
    mobile: false,
  });
});

test('the artifact sandbox origin is its own deployable surface', () => {
  const untouched = {
    web: false,
    signaling: false,
    desktop: false,
    native: false,
    extension: false,
    vscode: false,
    mobile: false,
  };

  // The CSP in this vercel.json IS the isolation boundary for every
  // model-generated artifact, so a change to it has to reach production through
  // the pipeline rather than from whoever last ran the CLI on a laptop.
  for (const file of [
    'infrastructure/sandbox/vercel.json',
    'infrastructure/sandbox/index.html',
    'infrastructure/sandbox/package.json',
    'infrastructure/sandbox/wrangler.json',
  ]) {
    assert.deepEqual(classifyDeployScope([file]), { ...untouched, sandbox: true }, file);
  }

  // And it does not ride along with unrelated surfaces.
  for (const file of [
    'apps/web/app/page.tsx',
    'services/signaling-server/src/index.ts',
    'apps/mobile/app/index.tsx',
    'docs/development/ci-and-deploys.md',
  ]) {
    assert.equal(classifyDeployScope([file]).sandbox, false, file);
  }
});

test('the sandbox origin has a CI deploy path gated on the CI-verified commit', () => {
  const workflow = fs.readFileSync('.github/workflows/deploy-production.yml', 'utf8');

  // The scope key has to be published as a job output and consumed by the job,
  // or the deploy silently never fires.
  assert.match(workflow, /sandbox: \$\{\{ steps\.sandbox\.outputs\.sandbox \}\}/);
  assert.match(workflow, /node scripts\/production-deploy-scope\.mjs --shipped sandbox/);
  assert.match(workflow, /if: needs\.scope\.outputs\.sandbox == 'true'/);
  assert.match(workflow, /needs: scope/);

  // Deploying from anywhere inside the checkout attaches git metadata, which
  // lands the deployment in state BLOCKED. The job must stage the tree out of
  // the worktree and prove it did.
  assert.match(workflow, /cp -R infrastructure\/sandbox\/\. "\$staging\/"/);
  assert.match(workflow, /git -C "\$staging" rev-parse --git-dir/);

  // Same pinned CLI as the web promotion; an unpinned global dies at packaging.
  assert.match(workflow, /npm install --global vercel@58\.4\.0/);

  // The deploy target is read from a TRACKED file in the repo, never inherited
  // from the web environment's VERCEL_PROJECT_ID, a sandbox deploy carrying
  // that one publishes these files into the web project.
  const link = JSON.parse(fs.readFileSync('infrastructure/sandbox/deploy-target.json', 'utf8'));
  assert.equal(link.projectName, 'agiworkforce-sandbox');
  assert.match(link.projectId, /^prj_/);
  assert.match(link.orgId, /^team_/);
  assert.match(workflow, /infrastructure\/sandbox\/deploy-target\.json/);
  assert.match(workflow, /link\.projectName !== 'agiworkforce-sandbox'/);

  // outputDirectory is "." for this project, so the staged tree is what the
  // public origin serves. The deploy target is build input, not an asset.
  assert.match(workflow, /rm -f "\$staging\/deploy-target\.json"/);
  assert.match(workflow, /CWS_EXTENSION_ID: \$\{\{ vars\.CWS_EXTENSION_ID \}\}/);
  assert.match(workflow, /node infrastructure\/sandbox\/configure\.mjs "\$staging"/);
  assert.match(
    workflow,
    /node --test --test-concurrency=1 infrastructure\/sandbox\/configure\.test\.mjs/,
  );
  assert.match(workflow, /\$\{process\.env\.RUNNER_TEMP\}\/sandbox-origin\/vercel\.json/);
});

test('the sandbox Cloudflare path is opt-in, pinned and checked against the deployed headers', () => {
  const workflow = fs.readFileSync('.github/workflows/deploy-production.yml', 'utf8');
  const job = workflow.slice(
    workflow.indexOf('  deploy-sandbox:'),
    workflow.indexOf('  rollback-web:'),
  );

  // Merging changes nothing: the unset default is the Vercel deploy.
  assert.match(job, /SANDBOX_DEPLOY_TARGET: \$\{\{ vars\.SANDBOX_DEPLOY_TARGET \|\| 'vercel' \}\}/);
  assert.match(job, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(job, /CLOUDFLARE_ACCOUNT_ID: \$\{\{ secrets\.CLOUDFLARE_ACCOUNT_ID \}\}/);
  assert.match(job, /\$name is required in the production-web environment/);

  // Every Vercel-only step stays behind the Vercel target.
  for (const name of [
    'Require the protected Vercel deployment contract',
    'Resolve the sandbox project link',
    'Install pinned Vercel CLI',
    'Stage the sandbox origin outside the git worktree',
    'Pull production project settings',
    'Build the production artifact',
    'Deploy the prebuilt artifact',
  ]) {
    const at = job.indexOf(`- name: ${name}`);
    assert(at >= 0, name);
    assert.match(job.slice(at, at + 160), /if: env\.SANDBOX_DEPLOY_TARGET == 'vercel'/, name);
  }

  // The release gate runs once, ahead of both deploy paths.
  const gate = job.indexOf('Require release readiness before sandbox deployment');
  assert(gate >= 0);
  assert(gate < job.indexOf('- name: Stage the Cloudflare Worker bundle'));
  assert(gate < job.indexOf('- name: Deploy the Cloudflare Worker'));
  assert(gate < job.indexOf('- name: Deploy the prebuilt artifact'));
  assert.equal(job.split('--release-ready').length, 2);

  // The Worker is deployed from the generated bundle and verified against it.
  assert.match(job, /configure\.mjs --cloudflare "\$bundle" \$flag/);
  assert.match(job, /npm install --global wrangler@\d+\.\d+\.\d+/);
  assert.match(job, /sandbox-cloudflare\/public\/_headers/);
  assert.match(job, /SANDBOX_VERIFY_URL/);
});

test('no CI-executed path reads the git-ignored Vercel link directory', () => {
  // .gitignore matches `.vercel`, so that directory exists only in the working
  // tree of whoever last ran `vercel link`. A fresh CI checkout ENOENTs on it.
  // and because this very file is the `scope` job's self-test, and deploy-web
  // declares `needs: scope`, such a read takes the WEB promotion down with it.
  // Split so this assertion cannot match itself.
  const ignoredLinkDir = `.${'vercel'}/`;

  for (const path of [
    '.github/workflows/deploy-production.yml',
    'scripts/production-deploy-scope.mjs',
    'scripts/production-deploy-scope.test.mjs',
  ]) {
    assert.equal(fs.readFileSync(path, 'utf8').includes(ignoredLinkDir), false, path);
  }
});

test('every surface baseline names a deploy job that actually exists', () => {
  // selectSurfaceBaseline matches on the job's display name, so a renamed job
  // reads as "never shipped". That fails open to deploying, but it also means
  // the surface is never again measured from what it shipped.
  for (const [surface, jobName] of Object.entries(SURFACE_DEPLOY_JOBS)) {
    const workflow = fs.readFileSync(
      `.github/workflows/${SURFACE_DEPLOY_WORKFLOWS[surface]}`,
      'utf8',
    );
    const jobNames = new Set(
      [...workflow.matchAll(/^ {4}name: (.+)$/gm)].map((match) => match[1].trim()),
    );
    assert.equal(jobNames.has(jobName), true, `${surface} -> ${jobName}`);
  }
});

test('shared JavaScript build inputs do not rebuild native binaries', () => {
  const scope = classifyDeployScope(['pnpm-lock.yaml']);
  assert.deepEqual(scope, {
    web: true,
    signaling: true,
    sandbox: true,
    desktop: true,
    native: false,
    extension: true,
    vscode: true,
    mobile: true,
  });
  assert.match(formatGithubOutputs(scope), /^web=true$/m);
  assert.match(formatGithubOutputs(scope), /^native=false$/m);
});

test('Rust builds cover native execution inputs', () => {
  for (const file of [
    '.github/workflows/ci.yml',
    '.cargo/audit.toml',
    'Cargo.lock',
    'Cargo.toml',
    'deny.toml',
    'rust-toolchain.toml',
    'apps/cli/src/main.rs',
    'apps/desktop/src-tauri/src/lib.rs',
    'apps/desktop/gpui/src/ui/mod.rs',
    'packages/contracts/cloud-contracts/src/conversation-contract.json',
    'packages/contracts/cloud-contracts/src/project-contract.json',
    'packages/contracts/cloud-contracts/src/upload-contract.json',
    'packages/contracts/types/src/attachment-policy.json',
    'packages/contracts/types/src/workspace-contract.json',
    'packages/ui/design-tokens/src/foundation.css',
    'crates/agiworkforce-protocol/src/lib.rs',
  ]) {
    assert.equal(classifyDeployScope([file]).native, true, file);
  }

  for (const file of [
    '.github/workflows/deploy-signaling-server.yml',
    'package.json',
    'pnpm-lock.yaml',
    'packages/ai/model-registry/catalog/models.curation.json',
    'packages/ai/routing/src/index.ts',
    'packages/client/sync/src/cursor.ts',
  ]) {
    assert.equal(classifyDeployScope([file]).native, false, file);
  }
});

test('the GPUI contract bridge inputs select native validation', () => {
  const bridge = new URL('../apps/desktop/gpui/scripts/contracts.mjs', import.meta.url);
  const source = fs.readFileSync(bridge, 'utf8');
  const inputs = [...source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((match) =>
    relative(process.cwd(), fileURLToPath(new URL(match[1], bridge))),
  );
  assert.ok(inputs.length > 0, 'the bridge inputs were not read');
  for (const file of inputs) {
    assert.equal(fs.existsSync(file), true, file);
    assert.equal(classifyDeployScope([file]).native, true, file);
  }
});

test('native prerequisite changes select their owning expensive lanes', () => {
  const unselected = {
    web: false,
    signaling: false,
    sandbox: false,
    desktop: false,
    native: false,
    extension: false,
    vscode: false,
    mobile: false,
  };

  for (const file of [
    '.cargo/audit.toml',
    'scripts/prepare-linux-sandbox.py',
    'scripts/collect-linux-sandbox-metadata.py',
  ]) {
    assert.equal(fs.existsSync(file), true, file);
    assert.deepEqual(classifyDeployScope([file]), { ...unselected, native: true }, file);
  }

  for (const file of [
    'apps/desktop/gpui/src/ui/mod.rs',
    'apps/desktop/scripts/prepare-windows-native-messaging-sidecar.ps1',
    'apps/desktop/scripts/verify-windows-manifests.ps1',
  ]) {
    assert.equal(fs.existsSync(file), true, file);
    assert.deepEqual(
      classifyDeployScope([file]),
      { ...unselected, desktop: true, native: true },
      file,
    );
  }

  assert.equal(classifyDeployScope(['scripts/production-deploy-scope.mjs']).native, true);
});

test('the CI scope command emits native selection for its execution and configuration owners', () => {
  for (const file of [
    '.github/workflows/ci.yml',
    '.cargo/audit.toml',
    'apps/desktop/gpui/src/ui/mod.rs',
    'packages/ui/design-tokens/src/index.ts',
    'scripts/prepare-linux-sandbox.py',
    'apps/desktop/scripts/verify-windows-manifests.ps1',
  ]) {
    const result = spawnSync(process.execPath, ['scripts/production-deploy-scope.mjs'], {
      input: `${file}\n`,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(result.error, undefined, file);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^native=true$/m, file);
  }
});

test('documentation-only changes do not allocate deploy or native work', () => {
  assert.deepEqual(classifyDeployScope(['docs/development/ci-and-deploys.md']), {
    web: false,
    signaling: false,
    sandbox: false,
    desktop: false,
    native: false,
    extension: false,
    vscode: false,
    mobile: false,
  });
});

test('product-shell paths select their real E2E lane', () => {
  const expectedBase = {
    web: false,
    signaling: false,
    sandbox: false,
    desktop: false,
    native: false,
    extension: false,
    vscode: false,
    mobile: false,
  };

  assert.deepEqual(classifyDeployScope(['apps/extension/src/background.ts']), {
    ...expectedBase,
    extension: true,
  });
  assert.deepEqual(classifyDeployScope(['apps/extension-vscode/src/extension.ts']), {
    ...expectedBase,
    vscode: true,
  });
  assert.deepEqual(classifyDeployScope(['apps/cli/src/app_server/developer_host.rs']), {
    ...expectedBase,
    native: true,
    vscode: true,
  });
  assert.deepEqual(classifyDeployScope(['crates/agiworkforce-protocol/src/developer_session.rs']), {
    ...expectedBase,
    native: true,
    vscode: true,
  });
  assert.deepEqual(classifyDeployScope(['Cargo.lock']), {
    ...expectedBase,
    native: true,
    vscode: true,
  });
  assert.deepEqual(classifyDeployScope(['apps/mobile/app/index.tsx']), {
    ...expectedBase,
    mobile: true,
  });
});

test('the production workflows fail closed unless the upstream CI run succeeded', () => {
  const webWorkflow = fs.readFileSync('.github/workflows/deploy-production.yml', 'utf8');
  const signalingWorkflow = fs.readFileSync(
    '.github/workflows/deploy-signaling-server.yml',
    'utf8',
  );
  const stagingWorkflow = fs.readFileSync('.github/workflows/deploy-staging.yml', 'utf8');

  for (const workflow of [webWorkflow, signalingWorkflow, stagingWorkflow]) {
    assert.match(workflow, /workflow_run:/);
    assert.match(workflow, /github\.event\.workflow_run\.conclusion == 'success'/);
    assert.match(workflow, /github\.event\.workflow_run\.event == 'push'/);
    assert.match(workflow, /github\.event\.workflow_run\.head_branch == 'main'/);
    assert.match(workflow, /head_repository\.full_name == github\.repository/);
  }
});

test('a red or foreign CI completion is ineligible for production', () => {
  const successfulRun = {
    conclusion: 'success',
    event: 'push',
    head_branch: 'main',
    head_repository: { full_name: 'owner/repository' },
  };

  assert.equal(isEligibleProductionRun(successfulRun, 'owner/repository'), true);
  assert.equal(
    isEligibleProductionRun({ ...successfulRun, conclusion: 'failure' }, 'owner/repository'),
    false,
  );
  assert.equal(
    isEligibleProductionRun({ ...successfulRun, conclusion: 'cancelled' }, 'owner/repository'),
    false,
  );
  assert.equal(isEligibleProductionRun(successfulRun, 'attacker/fork'), false);
});

test('the baseline is the commit a surface last SHIPPED from, not the last green run', () => {
  const WEB = 'Deploy verified web artifact';
  const base = {
    conclusion: 'success',
    event: 'push',
    head_branch: 'main',
    head_repository: { full_name: 'owner/repository' },
  };

  const runs = [
    { ...base, head_sha: 'newest', jobs: [{ name: WEB, conclusion: 'skipped' }] },
    { ...base, head_sha: 'shipped', jobs: [{ name: WEB, conclusion: 'success' }] },
    { ...base, head_sha: 'older', jobs: [{ name: WEB, conclusion: 'success' }] },
  ];

  assert.equal(selectSurfaceBaseline(runs, 'owner/repository', WEB), 'shipped');
});

test('a failed deploy job is not a baseline, and neither is a foreign run', () => {
  const WEB = 'Deploy verified web artifact';
  const base = {
    conclusion: 'success',
    event: 'push',
    head_branch: 'main',
    head_repository: { full_name: 'owner/repository' },
  };

  assert.equal(
    selectSurfaceBaseline(
      [{ ...base, head_sha: 'failed', jobs: [{ name: WEB, conclusion: 'failure' }] }],
      'owner/repository',
      WEB,
    ),
    null,
  );

  assert.equal(
    selectSurfaceBaseline(
      [
        {
          ...base,
          head_sha: 'fork',
          head_repository: { full_name: 'attacker/fork' },
          jobs: [{ name: WEB, conclusion: 'success' }],
        },
      ],
      'owner/repository',
      WEB,
    ),
    null,
  );
});

test('surfaces are tracked independently', () => {
  const WEB = 'Deploy verified web artifact';
  const OTHER = 'Deploy signaling server';
  const base = {
    conclusion: 'success',
    event: 'push',
    head_branch: 'main',
    head_repository: { full_name: 'owner/repository' },
  };

  const runs = [
    { ...base, head_sha: 'web-only', jobs: [{ name: WEB, conclusion: 'success' }] },
    { ...base, head_sha: 'other-only', jobs: [{ name: OTHER, conclusion: 'success' }] },
  ];

  assert.equal(selectSurfaceBaseline(runs, 'owner/repository', WEB), 'web-only');
  assert.equal(selectSurfaceBaseline(runs, 'owner/repository', OTHER), 'other-only');
});

test('never deployed reads as null, which the caller must treat as deploy-everything', () => {
  const WEB = 'Deploy verified web artifact';
  assert.equal(selectSurfaceBaseline([], 'owner/repository', WEB), null);
  assert.equal(selectSurfaceBaseline(undefined, 'owner/repository', WEB), null);
});

test('Vercel Git integration cannot race the CI-owned main promotion', () => {
  const config = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  const gitDeploymentsOff =
    config.git.deploymentEnabled === false || config.git.deploymentEnabled.main === false;
  assert.equal(gitDeploymentsOff, true);

  const workflow = fs.readFileSync('.github/workflows/deploy-production.yml', 'utf8');
  assert.match(workflow, /vercel deploy --prebuilt --prod/);
});

test('the web promotion verifies the schema ledger before it deploys', () => {
  const workflow = fs.readFileSync('.github/workflows/deploy-production.yml', 'utf8');
  assert.match(workflow, /pnpm db:migrate -- verify/);
  assert.doesNotMatch(workflow, /api-gateway/);
});

const candidateSha = 'a'.repeat(40);
const releaseEnvironment = {
  GITHUB_REPOSITORY: 'fixture/repository',
  GITHUB_TOKEN: 'fixture',
  GITHUB_SHA: candidateSha,
  GITHUB_RUN_ID: '42',
  GITHUB_SERVER_URL: 'https://github.com',
  SIGNALING_DEPLOY_URL: 'https://relay.fixture.invalid',
};

function releaseApi(replace = () => undefined) {
  const calls = [];
  const fetchImpl = async (rawUrl, request) => {
    const url = new URL(rawUrl);
    calls.push({ url, request });
    const workflow = RELEASE_READINESS.workflows.find((name) =>
      url.pathname.includes(`/workflows/${name}/runs`),
    );
    let body;
    if (workflow) {
      assert.equal(url.searchParams.get('head_sha'), candidateSha);
      assert.equal(url.searchParams.get('event'), 'push');
      assert.equal(url.searchParams.get('branch'), 'main');
      body = {
        workflow_runs: [
          {
            id: 1,
            event: 'push',
            status: 'completed',
            conclusion: 'success',
            head_sha: candidateSha,
            head_branch: 'main',
            head_repository: { full_name: releaseEnvironment.GITHUB_REPOSITORY },
            path: `.github/workflows/${workflow}`,
          },
        ],
      };
    } else if (url.pathname === '/health') {
      body = {
        status: 'healthy',
        deployment: { target: 'fly', version: candidateSha },
        dependencies: { database: { status: 'ok' } },
      };
    } else if (url.pathname.endsWith('/code-scanning/alerts')) {
      assert.equal(url.searchParams.get('state'), 'open');
      body = [];
    } else if (url.pathname.endsWith('/status')) {
      assert.ok(url.pathname.endsWith(`/commits/${candidateSha}/status`));
      body = {
        sha: candidateSha,
        statuses: [
          {
            id: 10,
            context: RELEASE_READINESS.relay.context,
            state: 'success',
            target_url: `https://github.com/${releaseEnvironment.GITHUB_REPOSITORY}/actions/runs/42`,
          },
        ],
      };
    } else if (url.pathname.endsWith('/actions/runs/42')) {
      body = {
        id: 42,
        event: 'workflow_dispatch',
        head_branch: 'main',
        head_sha: 'b'.repeat(40),
        head_repository: { full_name: releaseEnvironment.GITHUB_REPOSITORY },
        path: `.github/workflows/${RELEASE_READINESS.relay.workflow}`,
      };
    } else if (url.pathname.endsWith('/actions/runs/42/jobs')) {
      body = {
        jobs: [
          {
            name: RELEASE_READINESS.relay.jobName,
            status: 'completed',
            conclusion: 'success',
            steps: [
              {
                name: `${RELEASE_READINESS.relay.verificationStepPrefix}${candidateSha}`,
                status: 'completed',
                conclusion: 'success',
              },
            ],
          },
        ],
      };
    } else if (url.pathname.endsWith(`/statuses/${candidateSha}`)) {
      body = { id: 11 };
    } else if (url.pathname === `/repos/${releaseEnvironment.GITHUB_REPOSITORY}`) {
      body = { full_name: releaseEnvironment.GITHUB_REPOSITORY, private: false };
    } else {
      assert.fail(`Unexpected fixture API path ${url.pathname}`);
    }
    const replacement = replace(url, body, request) ?? {};
    return new globalThis.Response(JSON.stringify(replacement.body ?? body), {
      status: replacement.status ?? 200,
      headers: replacement.link ? { link: replacement.link } : {},
    });
  };
  return { fetchImpl, calls };
}

function boundedReleaseOptions(api, extra = {}) {
  let now = 0;
  return {
    fetchImpl: api.fetchImpl,
    timeoutMs: 1000,
    now: () => now,
    sleep: async (milliseconds) => {
      now += milliseconds;
    },
    ...extra,
  };
}

test('release admission reads candidate CI, processed scanning, open alerts and the actual relay receipt', async () => {
  const api = releaseApi();
  await requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api, { requireRelay: true }));
  assert.equal(
    api.calls.filter((call) => call.url.pathname.includes('/workflows/')).length,
    RELEASE_READINESS.workflows.length,
  );
  assert.equal(
    api.calls.filter((call) => call.url.pathname.endsWith('/code-scanning/alerts')).length,
    2,
  );
  assert.ok(api.calls.some((call) => call.url.pathname.endsWith('/actions/runs/42/jobs')));
  assert.ok(
    api.calls
      .filter((call) => call.url.origin === 'https://api.github.com')
      .every((call) => call.request.redirect === 'error'),
  );
  const health = api.calls.find((call) => call.url.pathname === '/health');
  assert.ok(health);
  assert.equal(health.request.headers.authorization, undefined);
});

test('manual relay admission requires CI too and does not consume an unrelated relay verdict', async () => {
  const api = releaseApi();
  await requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api));
  assert.ok(api.calls.some((call) => call.url.pathname.includes('/workflows/ci.yml/runs')));
  assert.ok(
    api.calls.some((call) => call.url.pathname.includes('/workflows/codeql-analysis.yml/runs')),
  );
  assert.equal(
    api.calls.some((call) => call.url.pathname.endsWith('/status')),
    false,
  );
});

test('release admission cannot reuse a green run from another source or an older failed rerun', async () => {
  for (const mutate of [
    (run) => {
      run.head_repository.full_name = 'foreign/repository';
    },
    (run) => {
      run.head_sha = 'b'.repeat(40);
    },
    (run) => {
      run.head_branch = 'develop';
    },
    (run) => {
      run.event = 'pull_request';
    },
    (run) => {
      run.path = '.github/workflows/another.yml';
    },
    (run) => {
      run.conclusion = 'failure';
    },
  ]) {
    const api = releaseApi((url, body) => {
      if (url.pathname.includes('/workflows/ci.yml/')) mutate(body.workflow_runs[0]);
    });
    await assert.rejects(requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api)));
    assert.ok(api.calls.some((call) => call.url.pathname.includes('/workflows/ci.yml/runs')));
    assert.equal(
      api.calls.some((call) => call.url.pathname.endsWith('/code-scanning/alerts')),
      false,
    );
  }
  const api = releaseApi((url, body) => {
    if (url.pathname.includes('/workflows/ci.yml/'))
      body.workflow_runs.push({ ...body.workflow_runs[0], id: 2, conclusion: 'failure' });
  });
  await assert.rejects(
    requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api)),
    /did not accept/,
  );
});

test('missing and pending candidate scans reach a bounded timeout', async () => {
  for (const pending of [[], [{ status: 'in_progress', conclusion: null }]]) {
    const api = releaseApi((url, body) => {
      if (url.pathname.includes('/workflows/codeql-analysis.yml/')) {
        body.workflow_runs = pending.map((run) => ({ ...body.workflow_runs[0], ...run }));
      }
    });
    await assert.rejects(
      requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api)),
      /deadline/,
    );
    assert.equal(
      api.calls.some((call) => call.url.pathname.endsWith('/code-scanning/alerts')),
      false,
    );
    assert.ok(
      api.calls.filter((call) => call.url.pathname.includes('/workflows/codeql-analysis.yml/'))
        .length >= 2,
    );
  }
});

test('scan API failures and malformed collections block deployment', async () => {
  for (const response of [{ status: 403 }, { status: 500 }, { body: {} }]) {
    const api = releaseApi((url) =>
      url.pathname.endsWith('/code-scanning/alerts') ? response : undefined,
    );
    await assert.rejects(requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api)));
    assert.ok(api.calls.some((call) => call.url.pathname.endsWith('/code-scanning/alerts')));
  }
});

const privateRepository = (url, body) =>
  url.pathname === `/repos/${releaseEnvironment.GITHUB_REPOSITORY}`
    ? { body: { ...body, private: true } }
    : undefined;

test('a private repository deploys only the commit its owner named', async () => {
  const run = (approved) => {
    const api = releaseApi((url, body) =>
      url.pathname.endsWith('/code-scanning/alerts')
        ? { status: 403 }
        : privateRepository(url, body),
    );
    return requireReleaseReady(
      { ...releaseEnvironment, DEPLOY_APPROVED_SHA: approved },
      boundedReleaseOptions(api),
    );
  };
  for (const approved of [undefined, '', 'b'.repeat(40), candidateSha.slice(0, 12), 'main']) {
    await assert.rejects(run(approved), /has not approved/, String(approved));
  }
  await run(candidateSha);
});

test('an unreadable visibility blocks deployment', async () => {
  for (const response of [{ status: 500 }, { body: {} }, { body: { private: false } }]) {
    const api = releaseApi((url) =>
      url.pathname === `/repos/${releaseEnvironment.GITHUB_REPOSITORY}` ? response : undefined,
    );
    await assert.rejects(requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api)));
  }
});

test('open alerts still block a private repository that has code scanning', async () => {
  const api = releaseApi((url, body) =>
    url.pathname.endsWith('/code-scanning/alerts')
      ? { body: [{ state: 'open', number: 1 }] }
      : privateRepository(url, body),
  );
  await assert.rejects(
    requireReleaseReady(
      { ...releaseEnvironment, DEPLOY_APPROVED_SHA: candidateSha },
      boundedReleaseOptions(api),
    ),
    /Open code scanning alerts/,
  );
});

test('a private release needs the Windows lanes green on its own commit', async () => {
  const windows = CI_LANES['ci.yml']
    .filter((entry) => entry.whenPrivate === 'release')
    .flatMap((entry) => entry.jobs);
  assert.equal(windows.length, 2);
  const run = (jobs, { isPrivate = true, head = candidateSha } = {}) =>
    requireReleaseLanes(releaseEnvironment, {
      fetchImpl: async (rawUrl) => {
        const url = new URL(rawUrl);
        let body = { full_name: releaseEnvironment.GITHUB_REPOSITORY, private: isPrivate };
        if (url.pathname.endsWith('/workflows/ci.yml/runs')) {
          assert.equal(url.searchParams.get('event'), 'workflow_dispatch');
          assert.equal(url.searchParams.get('head_sha'), candidateSha);
          body = {
            workflow_runs: [
              {
                id: 7,
                event: 'workflow_dispatch',
                head_sha: head,
                head_repository: { full_name: releaseEnvironment.GITHUB_REPOSITORY },
                path: '.github/workflows/ci.yml',
              },
            ],
          };
        } else if (url.pathname.endsWith('/actions/runs/7/jobs')) body = { jobs };
        return new globalThis.Response(JSON.stringify(body));
      },
    });
  const done = (names, conclusion = 'success') =>
    names.map((name) => ({ name, status: 'completed', conclusion }));
  assert.equal(await run(done(windows)), true);
  assert.equal(await run([], { isPrivate: false }), false);
  await assert.rejects(run(done(windows.slice(0, 1))), /No manual CI run passed/);
  await assert.rejects(run(done(windows, 'failure')), /No manual CI run passed/);
  await assert.rejects(run(done(windows), { head: 'b'.repeat(40) }), /invalid release lane run/);
});

test('open alerts on a later page block release without printing their details', async () => {
  const marker = 'private finding detail';
  const api = releaseApi((url) => {
    if (!url.pathname.endsWith('/code-scanning/alerts')) return;
    return url.searchParams.has('page')
      ? { body: [{ state: 'open', number: 1, detail: marker }] }
      : { body: [], link: `<${url.href}&page=2>; rel="next"` };
  });
  await assert.rejects(
    requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api)),
    (error) => /Open code scanning alerts/.test(error.message) && !error.message.includes(marker),
  );
  assert.ok(api.calls.some((call) => call.url.searchParams.get('page') === '2'));
});

test('pagination cannot change origins, selectors or loop indefinitely', async () => {
  for (const link of [
    'https://foreign.invalid/repos/fixture/repository/code-scanning/alerts?state=open&per_page=100&page=2',
    'https://api.github.com/repos/fixture/repository/code-scanning/alerts?state=closed&per_page=100&page=2',
    'https://api.github.com/repos/fixture/repository/code-scanning/alerts?state=open&state=closed&per_page=100&page=2',
    'https://api.github.com/repos/fixture/repository/code-scanning/alerts?state=open&per_page=100&page=1',
  ]) {
    const api = releaseApi((url) =>
      url.pathname.endsWith('/code-scanning/alerts')
        ? { link: `<${link}>; rel="next"` }
        : undefined,
    );
    await assert.rejects(
      requireZeroOpenAlerts(
        { repository: releaseEnvironment.GITHUB_REPOSITORY, token: 'fixture' },
        { fetchImpl: api.fetchImpl },
      ),
    );
    assert.equal(
      api.calls.some((call) => call.url.origin === 'https://foreign.invalid'),
      false,
    );
  }
  const api = releaseApi(() => ({ link: 'invalid pagination' }));
  await assert.rejects(
    githubPages(
      '/repos/fixture/repository/code-scanning/alerts?state=open&per_page=100',
      'fixture',
      null,
      { fetchImpl: api.fetchImpl },
    ),
    /pagination/,
  );
});

test('relay acceptance rejects a different candidate, foreign receipt and failed actual deploy', async () => {
  for (const mutate of [
    (url, body) => {
      if (url.pathname.endsWith('/status')) body.sha = 'b'.repeat(40);
    },
    (url, body) => {
      if (url.pathname.endsWith('/status'))
        body.statuses[0].target_url = 'https://github.com/foreign/repository/actions/runs/42';
    },
    (url, body) => {
      if (url.pathname.endsWith('/status')) body.statuses[0].state = 'failure';
    },
    (url, body) => {
      if (url.pathname.endsWith('/actions/runs/42'))
        body.head_repository.full_name = 'foreign/repository';
    },
    (url, body) => {
      if (url.pathname.endsWith('/actions/runs/42')) body.path = '.github/workflows/ci.yml';
    },
    (url, body) => {
      if (url.pathname.endsWith('/actions/runs/42/jobs')) body.jobs[0].conclusion = 'skipped';
    },
  ]) {
    const api = releaseApi((url, body) => {
      mutate(url, body);
    });
    await assert.rejects(
      requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api, { requireRelay: true })),
    );
    assert.ok(
      api.calls.some((call) => call.url.pathname.endsWith(`/commits/${candidateSha}/status`)),
    );
  }
});

test('a relay that never reports cannot unlock web promotion', async () => {
  const api = releaseApi((url, body) => {
    if (url.pathname.endsWith('/status')) body.statuses = [];
  });
  await assert.rejects(
    requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api, { requireRelay: true })),
    /deadline/,
  );
  assert.ok(api.calls.filter((call) => call.url.pathname.endsWith('/status')).length >= 2);
});

test('receipt publication binds both successful and unsuccessful outcomes to the resolved full candidate', async () => {
  for (const outcome of ['success', 'failure', 'cancelled', 'skipped']) {
    const api = releaseApi();
    await publishRelayVerdict(
      { ...releaseEnvironment, RELAY_DEPLOY_RESULT: outcome },
      { fetchImpl: api.fetchImpl },
    );
    assert.equal(api.calls.length, 1);
    const call = api.calls[0];
    assert.equal(call.url.pathname, `/repos/fixture/repository/statuses/${candidateSha}`);
    assert.equal(call.request.method, 'POST');
    const receipt = JSON.parse(call.request.body);
    assert.equal(receipt.state, outcome === 'success' ? 'success' : 'failure');
    assert.equal(receipt.context, RELEASE_READINESS.relay.context);
    assert.equal(receipt.target_url, 'https://github.com/fixture/repository/actions/runs/42');
  }
  const api = releaseApi();
  await assert.rejects(
    publishRelayVerdict(
      { ...releaseEnvironment, GITHUB_SHA: candidateSha.slice(0, 7) },
      { fetchImpl: api.fetchImpl },
    ),
    /full candidate/,
  );
  assert.equal(api.calls.length, 0);
});

test('a later workflow page cannot smuggle a foreign candidate past a clean first page', async () => {
  const api = releaseApi((url, body) => {
    if (!url.pathname.includes('/workflows/ci.yml/')) return;
    if (!url.searchParams.has('page')) return { link: `<${url.href}&page=2>; rel="next"` };
    body.workflow_runs[0].head_sha = 'b'.repeat(40);
  });
  await assert.rejects(
    requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api)),
    /invalid candidate workflow/,
  );
  assert.ok(
    api.calls.some(
      (call) =>
        call.url.pathname.includes('/workflows/ci.yml/') &&
        call.url.searchParams.get('page') === '2',
    ),
  );
});

test('a stale successful receipt cannot unlock web when the live relay has changed', async () => {
  const api = releaseApi((url, body) => {
    if (url.pathname === '/health') body.deployment.version = 'b'.repeat(40);
  });
  await assert.rejects(
    requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api, { requireRelay: true })),
    /another candidate/,
  );
  assert.ok(api.calls.some((call) => call.url.pathname.endsWith('/actions/runs/42/jobs')));
  assert.ok(api.calls.some((call) => call.url.pathname === '/health'));
});

test('the check at a production write fails immediately instead of waiting on pending scans', async () => {
  const api = releaseApi((url, body) => {
    if (url.pathname.includes('/workflows/codeql-analysis.yml/'))
      body.workflow_runs[0].status = 'in_progress';
  });
  let slept = false;
  await assert.rejects(
    requireReleaseReady(releaseEnvironment, {
      fetchImpl: api.fetchImpl,
      noWait: true,
      sleep: async () => {
        slept = true;
      },
    }),
    /deadline/,
  );
  assert.equal(slept, false);
});

test('relay receipts from an unreviewed workflow branch cannot authorize production', async () => {
  const api = releaseApi((url, body) => {
    if (url.pathname.endsWith('/actions/runs/42')) body.head_branch = 'unreviewed';
  });
  await assert.rejects(
    requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api, { requireRelay: true })),
    /another deployment/,
  );
  assert.equal(
    api.calls.some((call) => call.url.pathname === '/health'),
    false,
  );
});

test('a genuine successful deploy of another candidate cannot serve as this candidate receipt', async () => {
  const api = releaseApi((url, body) => {
    if (url.pathname.endsWith('/actions/runs/42/jobs'))
      body.jobs[0].steps[0].name = `${RELEASE_READINESS.relay.verificationStepPrefix}${'b'.repeat(40)}`;
  });
  await assert.rejects(
    requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api, { requireRelay: true })),
    /did not verify this candidate/,
  );
  assert.ok(api.calls.some((call) => call.url.pathname.endsWith('/actions/runs/42/jobs')));
  assert.equal(
    api.calls.some((call) => call.url.pathname === '/health'),
    false,
  );
});

for (const workflow of ['test-l1.yml', 'security-scanning.yml']) {
  test(`release admission rejects failed, cancelled or absent ${workflow} candidate evidence`, async () => {
    for (const verdict of ['failure', 'cancelled', 'in_progress', 'absent']) {
      const api = releaseApi((url, body) => {
        if (!url.pathname.includes(`/workflows/${workflow}/`)) return;
        if (verdict === 'absent') body.workflow_runs = [];
        else if (verdict === 'in_progress') {
          body.workflow_runs[0].status = 'in_progress';
          body.workflow_runs[0].conclusion = null;
        } else body.workflow_runs[0].conclusion = verdict;
      });
      await assert.rejects(
        requireReleaseReady(releaseEnvironment, boundedReleaseOptions(api, { noWait: true })),
        /did not accept the candidate|did not become release ready/,
      );
      assert.ok(
        api.calls.some((call) => call.url.pathname.includes(`/workflows/${workflow}/runs`)),
      );
      assert.equal(
        api.calls.some((call) => call.url.pathname.endsWith('/code-scanning/alerts')),
        false,
      );
    }
  });
}

// ---------------------------------------------------------------------------
// CI lane selection
// ---------------------------------------------------------------------------

const REPOSITORY = 'owner/repo';
const sha = (character) => character.repeat(40);

function expandedJobNames(job) {
  const template = job.name;
  if (!template) return null;
  const matrix = job.strategy?.matrix;
  if (!matrix || typeof matrix.include === 'string') return [template];
  const axes = Object.entries(matrix).filter(([key]) => key !== 'include');
  if (axes.length === 0 && Array.isArray(matrix.include)) {
    return matrix.include.map((row) =>
      template.replace(/\$\{\{ matrix\.(\w+) \}\}/g, (_, key) => String(row[key])),
    );
  }
  const rows = axes.reduce(
    (combinations, [key, values]) =>
      combinations.flatMap((row) => values.map((value) => ({ ...row, [key]: value }))),
    [{}],
  );
  return rows.map((row) =>
    template
      .replace(/\$\{\{ matrix\.(\w+) \}\}/g, (_, key) => String(row[key]))
      .replace('${{ strategy.job-total }}', String(rows.length)),
  );
}

test('every CI lane names the real jobs of its workflow, and every gated job has a lane', () => {
  for (const [workflow, lanes] of Object.entries(CI_LANES)) {
    const { jobs } = parseYaml(fs.readFileSync(`.github/workflows/${workflow}`, 'utf8'));
    for (const lane of lanes) {
      const job = jobs[lane.job];
      assert.ok(job, `${workflow} ${lane.job}`);
      if (lane.job === 'js-verify') {
        const shards = JS_TEST_LANES.find((entry) => entry.id === lane.id);
        assert.deepEqual(
          lane.jobs,
          jsTestShards(shards).map((entry) => job.name.replace('${{ matrix.label }}', entry.label)),
        );
        continue;
      }
      assert.deepEqual(
        lane.jobs,
        [
          ...(expandedJobNames(job) ?? [lane.job]),
          ...(lane.after ?? []).map((name) => jobs[name]?.name ?? name),
        ],
        `${workflow} ${lane.job}`,
      );
    }
    const laneJobs = new Set(lanes.map((lane) => lane.job));
    for (const [id, job] of Object.entries(jobs)) {
      if (typeof job.if === 'string' && /needs\.scope\.outputs/.test(job.if)) {
        assert.ok(laneJobs.has(id), `${workflow} ${id} is gated but has no lane`);
      }
    }
  }
});

test('every release-gate workflow starts on each main push and keeps a job that always runs', () => {
  for (const workflow of RELEASE_READINESS.workflows) {
    const document = parseYaml(fs.readFileSync(`.github/workflows/${workflow}`, 'utf8'));
    assert.deepEqual(Object.keys(document.on.push).sort(), ['branches'], workflow);
    assert.ok(document.on.push.branches.includes('main'), workflow);
    assert.ok(
      Object.values(document.jobs).some((job) => job.if === PUBLIC_OR_BY_HAND),
      `${workflow}: a run whose jobs all skip concludes skipped and blocks release`,
    );
  }
});

const lane = (workflow, id) => CI_LANES[workflow].find((entry) => entry.id === id);

test('a pull request runs exactly the lanes whose inputs it changed', () => {
  const context = (files) => ({ mode: 'pull_request', baseline: sha('b'), files });
  assert.equal(
    decideCiLane(lane('ci.yml', 'js_test_web'), 'ci.yml', context(['apps/web/a.ts'])).run,
    true,
  );
  assert.equal(
    decideCiLane(lane('ci.yml', 'js_test_mobile'), 'ci.yml', context(['apps/web/a.ts'])).run,
    false,
  );
  assert.equal(
    decideCiLane(lane('ci.yml', 'database'), 'ci.yml', context(['apps/mobile/a.ts'])).run,
    false,
  );
  // Native lanes run on pull requests too (rule 6), so review proves what main runs.
  for (const id of [
    'rust_desktop_cli',
    'macos_smoke',
    'windows_smoke',
    'native_gpui',
    'native_gpui_windows',
    'clippy_all_features',
  ]) {
    assert.deepEqual(
      decideCiLane(lane('ci.yml', id), 'ci.yml', context(['crates/agiworkforce-llm/src/lib.rs'])),
      {
        run: true,
        base: sha('b'),
        reason: 'crates/agiworkforce-llm/src/lib.rs changed',
      },
    );
  }
  // Root configuration and the lockfile run every lane over its whole graph.
  for (const file of [
    'pnpm-lock.yaml',
    'package.json',
    'turbo.json',
    '.github/workflows/ci.yml',
    '.github/actions/prepare-runner-memory/action.yml',
  ]) {
    for (const entry of CI_LANES['ci.yml']) {
      assert.deepEqual(
        {
          run: decideCiLane(entry, 'ci.yml', context([file])).run,
          base: decideCiLane(entry, 'ci.yml', context([file])).base,
        },
        { run: true, base: 'all' },
        `${file} ${entry.id}`,
      );
    }
  }
});

test('a private repository moves its slow lanes and never drops one', async () => {
  const everything = ['.github/workflows/ci.yml'];
  const context = (mode, extra = {}, workflow = 'ci.yml') => ({
    mode,
    baseline: sha('b'),
    files: [`.github/workflows/${workflow}`],
    private: true,
    ...extra,
  });
  const selected = (workflow, mode, extra) =>
    CI_LANES[workflow]
      .filter((entry) => decideCiLane(entry, workflow, context(mode, extra)).run)
      .map((entry) => entry.id);
  assert.deepEqual(selected('ci.yml', 'pull_request'), [
    'database',
    'js_lint',
    'js_typecheck',
    'js_test_web',
    'js_test_mobile',
    'js_test_rest',
    'js_build',
    'contracts',
    'rust_desktop_cli',
    'desktop_e2e',
    'browser_extension_e2e',
    'vscode_extension_e2e',
    'web_renderer_e2e',
    'native_gpui',
  ]);
  const windows = ['windows_smoke', 'native_gpui_windows'];
  const all = CI_LANES['ci.yml'].map((entry) => entry.id);
  assert.deepEqual(
    selected('ci.yml', 'main'),
    all.filter((id) => !windows.includes(id)),
  );
  assert.deepEqual(selected('ci.yml', 'full', { manual: true, laneSet: 'windows' }), windows);
  assert.deepEqual(selected('ci.yml', 'full', { manual: true, laneSet: 'all' }), all);
  for (const workflow of Object.keys(CI_LANES)) {
    for (const entry of CI_LANES[workflow]) {
      const { private: _private, ...publicContext } = context('pull_request', {}, workflow);
      assert.equal(decideCiLane(entry, workflow, publicContext).run, true, entry.id);
      if (entry.whenPrivate !== 'release') {
        assert.equal(
          decideCiLane(entry, workflow, context('main', {}, workflow)).run,
          true,
          entry.id,
        );
      }
    }
  }
  const decisions = await selectCiLanes(
    'ci.yml',
    {
      GITHUB_EVENT_NAME: 'pull_request',
      BASE_REF: 'main',
      REPOSITORY_PRIVATE: 'true',
    },
    { mergeBase: () => sha('b'), changedFiles: () => everything },
  );
  assert.equal(decisions.get('mobile_e2e').run, false);
  assert.equal(decisions.get('js_test_web').run, true);
});

test('JavaScript lanes map to the packages they test', () => {
  const runs = (id, file) =>
    decideCiLane(lane('ci.yml', id), 'ci.yml', {
      mode: 'pull_request',
      baseline: sha('b'),
      files: [file],
    }).run;
  assert.equal(runs('js_test_web', 'packages/ui/unified-chat/src/a.ts'), true);
  assert.equal(runs('js_test_mobile', 'packages/ui/unified-chat/src/a.ts'), true);
  assert.equal(runs('js_test_rest', 'packages/ui/unified-chat/src/a.ts'), true);
  assert.equal(runs('js_test_rest', 'apps/extension/src/a.ts'), true);
  assert.equal(runs('js_test_rest', 'services/signaling-server/src/a.ts'), true);
  // Shared-package tests read apps/web and apps/mobile (ProviderMark reads the
  // web provider icons, surface-shaping-parity reads the thin clients), so
  // those apps select the lane too; a desktop-only change does not.
  assert.equal(runs('js_test_rest', 'apps/web/a.ts'), true);
  assert.equal(runs('js_test_rest', 'apps/mobile/a.ts'), true);
  assert.equal(runs('js_test_mobile', 'apps/desktop/src/a.ts'), false);
  assert.equal(runs('js_test_web', 'scripts/check-em-dash.mjs'), false);
  assert.equal(runs('contracts', 'crates/agiworkforce-model-registry/src/lib.rs'), true);
  assert.equal(runs('contracts', 'apps/desktop/src/a.ts'), false);
  assert.equal(runs('security', 'scripts/check-em-dash.mjs'), true);
  assert.equal(runs('security', 'docs/development/ci-and-deploys.md'), false);
  assert.equal(runs('security', '.agents/skills/x/SKILL.md'), true);
});

test('CodeQL Rust analysis follows Rust and Cargo files only', () => {
  const runs = (file) =>
    decideCiLane(lane('codeql-analysis.yml', 'codeql_rust'), 'codeql-analysis.yml', {
      mode: 'pull_request',
      baseline: sha('b'),
      files: [file],
    }).run;
  assert.equal(runs('crates/x/src/lib.rs'), true);
  assert.equal(runs('apps/desktop/src-tauri/Cargo.toml'), true);
  assert.equal(runs('Cargo.lock'), true);
  assert.equal(runs('.github/workflows/codeql-analysis.yml'), true);
  assert.equal(runs('apps/web/a.ts'), false);
});

function laneRunsApi(runs, { failList = false } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url.pathname);
    if (failList) return new globalThis.Response('{}', { status: 502 });
    if (url.pathname.endsWith('/runs')) {
      assert.equal(url.searchParams.get('branch'), 'main');
      assert.equal(url.searchParams.get('event'), 'push');
      assert.equal(url.searchParams.get('status'), 'completed');
      return new globalThis.Response(
        JSON.stringify({
          workflow_runs: runs.map((run) => ({
            id: run.id,
            head_sha: run.sha,
            head_branch: 'main',
            event: 'push',
            head_repository: { full_name: REPOSITORY },
            path: `.github/workflows/${run.workflow ?? 'ci.yml'}@refs/heads/main`,
          })),
        }),
      );
    }
    const id = Number(url.pathname.split('/').at(-2));
    assert.equal(url.searchParams.get('filter'), 'latest');
    const run = runs.find((entry) => entry.id === id);
    return new globalThis.Response(JSON.stringify({ jobs: run.jobs }));
  };
  return { fetchImpl, calls };
}

const passed = (...names) =>
  names.map((name) => ({ name, status: 'completed', conclusion: 'success' }));
const failed = (...names) =>
  names.map((name) => ({ name, status: 'completed', conclusion: 'failure' }));
const allCiJobs = () => CI_LANES['ci.yml'].flatMap((entry) => entry.jobs);
const mainEnvironment = {
  GITHUB_EVENT_NAME: 'push',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_REPOSITORY: REPOSITORY,
  GITHUB_TOKEN: 'fixture-token',
  GITHUB_RUN_ID: '900',
};

test('a lane baseline is the newest ancestor run where every one of its jobs passed', async () => {
  const web = lane('ci.yml', 'web_a11y');
  const api = laneRunsApi([
    { id: 900, sha: sha('f'), jobs: passed(...web.jobs) }, // this run: ignored
    { id: 9, sha: sha('9'), jobs: passed(web.jobs[0]) }, // one shard missing
    {
      id: 8,
      sha: sha('8'),
      jobs: [
        ...passed(web.jobs[0]),
        { name: web.jobs[1], status: 'completed', conclusion: 'cancelled' },
      ],
    },
    { id: 7, sha: sha('7'), jobs: passed(...web.jobs) }, // not an ancestor
    { id: 6, sha: sha('6'), jobs: passed(...web.jobs) },
  ]);
  const baselines = await findLaneBaselines({
    workflow: 'ci.yml',
    lanes: [web],
    repository: REPOSITORY,
    token: 'fixture-token',
    runId: '900',
    isUsableBaseline: (commit) => commit !== sha('7'),
    options: { fetchImpl: api.fetchImpl, apiUrl: 'https://api.github.test' },
  });
  assert.equal(baselines.get('web_a11y'), sha('6'));
});

test('a foreign or malformed baseline run fails the lookup instead of being trusted', async () => {
  const web = lane('ci.yml', 'web_renderer_e2e');
  const api = laneRunsApi([
    { id: 5, sha: sha('5'), workflow: 'other.yml', jobs: passed(...web.jobs) },
  ]);
  await assert.rejects(
    findLaneBaselines({
      workflow: 'ci.yml',
      lanes: [web],
      repository: REPOSITORY,
      token: 'fixture-token',
      runId: '900',
      isUsableBaseline: () => true,
      options: { fetchImpl: api.fetchImpl, apiUrl: 'https://api.github.test' },
    }),
    /invalid baseline run/,
  );
});

function selectWith(runs, changes, extra = {}) {
  const api = laneRunsApi(runs, extra);
  return selectCiLanes('ci.yml', mainEnvironment, {
    fetchImpl: api.fetchImpl,
    apiUrl: 'https://api.github.test',
    isUsableBaseline: () => true,
    changedFiles: (base) => {
      assert.ok(base in changes, `unexpected diff base ${base}`);
      return changes[base];
    },
  });
}

test('worked example: a web-only main push runs the web lanes and the always-on ones', async () => {
  const decisions = await selectWith([{ id: 10, sha: sha('a'), jobs: passed(...allCiJobs()) }], {
    [sha('a')]: ['apps/web/app/page.tsx'],
  });
  const running = [...decisions].filter(([, decision]) => decision.run).map(([id]) => id);
  assert.deepEqual(running, [
    'database',
    'js_lint',
    'js_typecheck',
    'js_test_web',
    // Mobile and shared-package tests read files under apps/web.
    'js_test_mobile',
    'js_test_rest',
    'js_build',
    'security',
    'contracts',
    'web_renderer_e2e',
    'web_a11y',
  ]);
  assert.equal(decisions.get('js_test_web').base, sha('a'));
  assert.equal(decisions.get('rust_desktop_cli').run, false);
});

test('worked example: a documentation-only main push runs only the always-on lanes', async () => {
  const decisions = await selectWith([{ id: 10, sha: sha('a'), jobs: passed(...allCiJobs()) }], {
    [sha('a')]: ['docs/development/ci-and-deploys.md'],
  });
  const running = [...decisions].filter(([, decision]) => decision.run).map(([id]) => id);
  assert.deepEqual(running, ['database', 'contracts']);
  assert.match(decisions.get('security').reason, /no input changed since it passed/);
});

test('worked example: a lane that failed on the previous commit runs even when this push leaves it untouched', async () => {
  const native = CI_LANES['ci.yml'].filter((entry) =>
    entry.inputs('crates/agiworkforce-llm/src/lib.rs'),
  );
  const nativeJobs = new Set(native.flatMap((entry) => entry.jobs));
  const decisions = await selectWith(
    [
      // HEAD^ changed Rust and the Rust lanes failed on it.
      {
        id: 11,
        sha: sha('b'),
        jobs: [
          ...passed(...allCiJobs().filter((name) => !nativeJobs.has(name))),
          ...failed(...nativeJobs),
        ],
      },
      // The commit before that was green everywhere.
      { id: 10, sha: sha('a'), jobs: passed(...allCiJobs()) },
    ],
    {
      [sha('b')]: ['docs/notes.md'],
      [sha('a')]: ['crates/agiworkforce-llm/src/lib.rs', 'docs/notes.md'],
    },
  );
  for (const entry of native) {
    assert.equal(decisions.get(entry.id).run, true, entry.id);
    assert.equal(decisions.get(entry.id).base, sha('a'), entry.id);
  }
  // A one-commit diff would have skipped it and reported green.
  assert.equal(
    decideCiLane(lane('ci.yml', 'rust_desktop_cli'), 'ci.yml', {
      mode: 'main',
      baseline: sha('b'),
      files: ['docs/notes.md'],
    }).run,
    false,
  );
});

test('a lane with no green run on record, or a failed lookup, runs its whole graph', async () => {
  const never = await selectWith([{ id: 10, sha: sha('a'), jobs: failed(...allCiJobs()) }], {});
  for (const [id, decision] of never)
    assert.deepEqual([id, decision.run, decision.base], [id, true, 'all']);
  const broken = await selectWith([], {}, { failList: true });
  for (const [id, decision] of broken) {
    assert.deepEqual([id, decision.run, decision.base], [id, true, 'all']);
    assert.match(decision.reason, /lookup failed/);
  }
  const output = formatCiLaneOutputs('ci.yml', broken);
  assert.match(output, /^js_lint_base=all$/m);
  assert.equal(JSON.parse(output.match(/^js_test_matrix=(.*)$/m)[1]).length, 5);
});

test('a skipped lane on the newest run does not hide an older change', async () => {
  // Run 11 skipped the web lane, so its baseline stays at run 10 and the diff
  // covers both pushes.
  const decisions = await selectWith(
    [
      { id: 11, sha: sha('b'), jobs: passed('JS lint') },
      { id: 10, sha: sha('a'), jobs: passed(...allCiJobs()) },
    ],
    { [sha('b')]: ['docs/x.md'], [sha('a')]: ['apps/web/a.ts', 'docs/x.md'] },
  );
  assert.equal(decisions.get('web_a11y').run, true);
  assert.equal(decisions.get('js_lint').run, false);
});

test('changed paths with spaces, quotes or non-ASCII bytes still select their lane', (t) => {
  const directory = fs.mkdtempSync(join(tmpdir(), 'ci-quoted-paths-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const environment = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: devNull,
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  };
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: directory, env: environment, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git('init', '--quiet');
  fs.writeFileSync(join(directory, 'seed.txt'), 'x');
  git('add', '.');
  git('commit', '--quiet', '-m', 'seed');
  const base = git('rev-parse', 'HEAD');
  const files = [
    'apps/mobile/app/caf\u00e9.tsx',
    'apps/web/a "quoted" name.ts',
    'apps/web/tab\tname.ts',
  ];
  for (const file of files) {
    fs.mkdirSync(join(directory, file, '..'), { recursive: true });
    fs.writeFileSync(join(directory, file), 'x');
  }
  git('add', '.');
  git('commit', '--quiet', '-m', 'odd names');
  const previous = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = devNull;
  try {
    assert.deepEqual(changedFilesBetween(base, directory).sort(), [...files].sort());
  } finally {
    if (previous === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = previous;
  }
  const decide = (id, file) =>
    decideCiLane(lane('ci.yml', id), 'ci.yml', {
      mode: 'pull_request',
      baseline: sha('b'),
      files: [file],
    }).run;
  assert.equal(decide('js_test_mobile', files[0]), true);
  assert.equal(decide('js_test_web', files[1]), true);
});

function needsFor(workflow, decide, results = {}) {
  const decisions = new Map(
    CI_LANES[workflow].map((entry) => [entry.id, { run: decide(entry), base: 'all' }]),
  );
  const outputs = {};
  for (const line of formatLaneOutputs(workflow, decisions).split('\n')) {
    const [name, value] = [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)];
    outputs[name.endsWith('_base') || name === 'js_test_matrix' ? name : `${name}_changed`] = value;
  }
  const needs = { scope: { result: 'success', outputs } };
  for (const entry of CI_LANES[workflow]) {
    for (const job of [entry.job, ...(entry.after ?? [])]) {
      needs[job] ??= { result: decide(entry) ? 'success' : 'skipped', outputs: {} };
    }
  }
  for (const [job, result] of Object.entries(results)) needs[job] = { result, outputs: {} };
  return needs;
}

test('a lane whose follow-up job did not succeed fails the verdict', () => {
  assert.deepEqual(
    ciCompleteErrors(
      'test-l1.yml',
      needsFor('test-l1.yml', () => true),
    ),
    [],
  );
  for (const result of ['skipped', 'failure']) {
    assert.match(
      ciCompleteErrors(
        'test-l1.yml',
        needsFor('test-l1.yml', () => true, { 'coverage-merge': result }),
      ).join(),
      new RegExp(`coverage-merge was selected for test_l1 but ended ${result}`),
    );
  }
  assert.deepEqual(
    ciCompleteErrors(
      'test-l1.yml',
      needsFor('test-l1.yml', () => false),
    ),
    [],
  );
});

test('the run verdict fails when a lane output is missing or a selected lane did not succeed', () => {
  const webOnly = (entry) => entry.inputs('apps/web/a.ts');
  assert.deepEqual(ciCompleteErrors('ci.yml', needsFor('ci.yml', webOnly)), []);
  assert.deepEqual(
    ciCompleteErrors(
      'ci.yml',
      needsFor('ci.yml', () => false),
    ),
    [],
  );

  // A garbled or missing output skipped the lane without failing it.
  const missing = needsFor('ci.yml', webOnly);
  delete missing.scope.outputs.web_a11y_changed;
  missing['web-a11y'].result = 'skipped';
  assert.match(ciCompleteErrors('ci.yml', missing).join(), /web_a11y_changed is null/);
  const garbled = needsFor('ci.yml', webOnly);
  garbled.scope.outputs.security_changed = 'True';
  assert.match(ciCompleteErrors('ci.yml', garbled).join(), /security_changed is "True"/);

  // Selected but skipped, for example because a needed job was skipped.
  assert.match(
    ciCompleteErrors('ci.yml', needsFor('ci.yml', webOnly, { 'web-a11y': 'skipped' })).join(),
    /web-a11y was selected for web_a11y but ended skipped/,
  );
  assert.match(
    ciCompleteErrors('ci.yml', needsFor('ci.yml', webOnly, { 'js-verify': 'skipped' })).join(),
    /js-verify was selected for js_test_web/,
  );

  // The emitted matrix has to match the selected test lanes.
  const matrix = needsFor('ci.yml', webOnly);
  matrix.scope.outputs.js_test_matrix = '[]';
  assert.match(ciCompleteErrors('ci.yml', matrix).join(), /does not match/);
  const broken = needsFor('ci.yml', webOnly);
  broken.scope.outputs.js_test_matrix = '';
  assert.match(ciCompleteErrors('ci.yml', broken).join(), /not a JSON array/);

  const scopeFailed = needsFor('ci.yml', webOnly);
  scopeFailed.scope = { result: 'failure', outputs: {} };
  assert.match(ciCompleteErrors('ci.yml', scopeFailed).join(), /scope did not succeed/);

  assert.match(
    ciCompleteErrors(
      'test-l1.yml',
      needsFor('test-l1.yml', () => true, { 'test-l1': 'skipped' }),
    ).join(),
    /test-l1 was selected/,
  );
});

test('each lane workflow runs the verdict as its always() aggregate', () => {
  for (const workflow of ['ci.yml', 'test-l1.yml', 'security-scanning.yml']) {
    const { jobs } = parseYaml(fs.readFileSync(`.github/workflows/${workflow}`, 'utf8'));
    const verdict = Object.values(jobs).find((job) =>
      job.steps?.some(
        (step) => step.run === `node scripts/production-deploy-scope.mjs --ci-complete ${workflow}`,
      ),
    );
    assert.ok(verdict, workflow);
    assert.equal(verdict.if, `always() && (${PUBLIC_OR_BY_HAND})`, workflow);
    for (const entry of CI_LANES[workflow]) assert.ok(verdict.needs.includes(entry.job), entry.job);
  }
});

test('every file a workspace test reads outside its package selects that test lane', () => {
  // A lower bound: scripts/lib/workspace-test-reads.mjs finds relative imports
  // that leave the package and string literals naming an existing repository
  // path. Add an unlisted read to TEST_EXTERNAL_READS in the scope script.
  const laneFor = (testFile) =>
    testFile.startsWith('apps/web/')
      ? 'js_test_web'
      : testFile.startsWith('apps/mobile/')
        ? 'js_test_mobile'
        : 'js_test_rest';
  const reads = workspaceTestReads(process.cwd());
  assert.ok(reads.length > 50, `the scan found only ${reads.length} reads`);
  const missing = reads
    .filter(({ test: testFile, path: file }) => {
      const id = laneFor(testFile);
      return !lane('ci.yml', id).inputs(file) && !isCiFullRunInput(file, 'ci.yml');
    })
    .map(({ test: testFile, path: file }) => `${laneFor(testFile)}: ${file} (read by ${testFile})`);
  assert.deepEqual([...new Set(missing)], []);
  for (const entries of Object.values(TEST_EXTERNAL_READS)) {
    for (const entry of entries) {
      assert.ok(fs.existsSync(entry), `${entry} no longer exists; remove it`);
    }
  }
});

test('files the reviewed tests read select their lanes', () => {
  const runs = (id, file) =>
    decideCiLane(lane(id.endsWith('.yml') ? id : 'ci.yml', id), 'ci.yml', {
      mode: 'pull_request',
      baseline: sha('b'),
      files: [file],
    }).run;
  // packages/contracts/types dependency-registry.test.ts reads .github/CODEOWNERS;
  // cloud-contracts domain-events.test.ts reads docs/standards/domain-events.md.
  for (const file of ['.github/CODEOWNERS', 'docs/standards/domain-events.md']) {
    assert.equal(runs('js_test_rest', file), true, file);
    assert.equal(runs('contracts', file), true, file);
  }
  for (const file of [
    'docs/runbooks/personal-data-breach.md',
    'audit/decisions/founder-actions.md',
    'scripts/check-trust-claims.mjs',
    '.github/workflows/web-public-matrix.yml',
    '.agents/skills/some-skill/SKILL.md',
    'scripts/lib/policy-archive-extract.mjs',
    'scripts/check-config-keys.mjs',
    'scripts/lib/sql-constant-expansion.mjs',
  ]) {
    assert.equal(runs('js_test_web', file), true, file);
  }
  const testL1 = CI_LANES['test-l1.yml'][0];
  assert.equal(
    decideCiLane(testL1, 'test-l1.yml', {
      mode: 'pull_request',
      baseline: sha('b'),
      files: ['docs/standards/domain-events.md'],
    }).run,
    true,
  );
});

test('contracts and Priority Level 1 tests run on every main commit, as before lane selection', () => {
  const docsOnly = { mode: 'main', baseline: sha('a'), files: ['docs/development/x.md'] };
  assert.equal(decideCiLane(lane('ci.yml', 'contracts'), 'ci.yml', docsOnly).run, true);
  assert.equal(decideCiLane(CI_LANES['test-l1.yml'][0], 'test-l1.yml', docsOnly).run, true);
  assert.equal(
    decideCiLane(lane('ci.yml', 'contracts'), 'ci.yml', { ...docsOnly, mode: 'pull_request' }).run,
    false,
  );
});

const mergeGroupEnvironment = {
  GITHUB_EVENT_NAME: 'merge_group',
  GITHUB_REF: 'refs/heads/gh-readonly-queue/main/pr-1-' + sha('b'),
  GITHUB_SHA: sha('c'),
  MERGE_GROUP_BASE_SHA: sha('b'),
  MERGE_GROUP_HEAD_SHA: sha('c'),
};

function selectMergeGroup(
  environment,
  { files = ['docs/x.md'], head = sha('c'), ancestor = true } = {},
) {
  const asked = { diffs: [], proofs: 0 };
  return selectCiLanes('ci.yml', environment, {
    head: () => head,
    isUsableBaseline: (base) => ancestor && base === sha('b'),
    changedFiles: (base) => {
      asked.diffs.push(base);
      return files;
    },
    readLaneProofs: async () => {
      asked.proofs += 1;
      return new Map(CI_LANES['ci.yml'].map((entry) => [entry.id, { at: 'now' }]));
    },
  }).then((decisions) => ({ decisions, asked }));
}

test('a merge group measures every lane from its base on main and runs the always-on lanes', async () => {
  const { decisions, asked } = await selectMergeGroup(mergeGroupEnvironment, {
    files: ['apps/web/app/page.tsx'],
  });
  assert.deepEqual(asked.diffs, [sha('b')]);
  const running = [...decisions].filter(([, decision]) => decision.run).map(([id]) => id);
  assert.deepEqual(running, [
    'database',
    'js_lint',
    'js_typecheck',
    'js_test_web',
    'js_test_mobile',
    'js_test_rest',
    'js_build',
    'security',
    'contracts',
    'web_renderer_e2e',
    'web_a11y',
  ]);
  assert.equal(decisions.get('js_lint').base, sha('b'));
  // A pull request with the same change runs no lane the group skips.
  for (const entry of CI_LANES['ci.yml']) {
    const pullRequest = decideCiLane(entry, 'ci.yml', {
      mode: 'pull_request',
      baseline: sha('b'),
      files: ['apps/web/app/page.tsx'],
    });
    if (pullRequest.run) assert.equal(decisions.get(entry.id).run, true, entry.id);
  }
});

test('a merge group never accepts a laptop proof', async () => {
  const { decisions, asked } = await selectMergeGroup(mergeGroupEnvironment, {
    files: ['apps/web/app/page.tsx'],
  });
  assert.equal(asked.proofs, 0);
  assert.equal(decisions.get('js_test_web').run, true);
  assert.equal(
    decideCiLane(lane('ci.yml', 'js_lint'), 'ci.yml', {
      mode: 'merge_group',
      baseline: sha('b'),
      files: ['apps/web/a.ts'],
      proof: { at: 'now' },
    }).run,
    true,
  );
});

test('a documentation-only merge group still runs the lanes every main commit runs', async () => {
  const { decisions } = await selectMergeGroup(mergeGroupEnvironment);
  const running = [...decisions].filter(([, decision]) => decision.run).map(([id]) => id);
  assert.deepEqual(running, ['database', 'contracts']);
  assert.match(decisions.get('security').reason, /no input changed in this merge group/);
});

test('a merge group whose base or head cannot be proven runs every lane whole', async () => {
  for (const [label, environment, options, reason] of [
    [
      'no base',
      { ...mergeGroupEnvironment, MERGE_GROUP_BASE_SHA: '' },
      {},
      /base or head is unknown/,
    ],
    [
      'short head',
      { ...mergeGroupEnvironment, MERGE_GROUP_HEAD_SHA: 'abc' },
      {},
      /base or head is unknown/,
    ],
    [
      'other sha',
      { ...mergeGroupEnvironment, GITHUB_SHA: sha('d') },
      {},
      /not the merge group head/,
    ],
    ['other checkout', mergeGroupEnvironment, { head: sha('d') }, /not the merge group head/],
    ['base not an ancestor', mergeGroupEnvironment, { ancestor: false }, /not an ancestor/],
  ]) {
    const { decisions, asked } = await selectMergeGroup(environment, options);
    assert.deepEqual(asked.diffs, [], label);
    for (const [id, decision] of decisions) {
      assert.deepEqual([id, decision.run, decision.base], [id, true, 'all'], label);
      assert.match(decision.reason, reason, label);
    }
  }
});

test('the shipped skill catalog selects every web lane and the web deployment', () => {
  for (const file of ['.agents/skills/some-skill/SKILL.md', 'skills-lock.json']) {
    assert.equal(classifyDeployScope([file]).web, true, file);
    for (const [workflow, id] of [
      ['ci.yml', 'js_test_web'],
      ['ci.yml', 'js_build'],
      ['ci.yml', 'web_a11y'],
      ['ci.yml', 'web_renderer_e2e'],
      ['security-scanning.yml', 'web_image_scan'],
    ]) {
      const entry = CI_LANES[workflow].find((candidate) => candidate.id === id);
      assert.equal(
        decideCiLane(entry, workflow, { mode: 'pull_request', baseline: sha('b'), files: [file] })
          .run,
        true,
        `${file} ${id}`,
      );
    }
  }
});
