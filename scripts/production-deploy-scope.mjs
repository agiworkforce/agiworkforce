#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { appendFileSync, readFileSync } from 'node:fs';
import { devNull } from 'node:os';
import process from 'node:process';
import { setTimeout } from 'node:timers';
import { URL, URLSearchParams, pathToFileURL } from 'node:url';

import { readRelayRelease, verifyRelayCommit } from './verify-deployment.mjs';
import { GIT_MAX_BUFFER } from './lib/git-output.mjs';

export const RELEASE_READINESS = JSON.parse(
  readFileSync(new URL('./config/deploy-gates.json', import.meta.url), 'utf8'),
).releaseReadiness;

// The display name of the job that promotes each surface in
// .github/workflows/deploy-production.yml. It is the key the shipped-baseline
// lookup below matches on, so a renamed job would silently strand its surface.
// production-deploy-scope.test.mjs asserts these still name real jobs.
export const SURFACE_DEPLOY_JOBS = {
  web: 'Deploy verified web artifact',
  sandbox: 'Deploy artifact sandbox origin',
  signaling: RELEASE_READINESS.relay.jobName,
};

export const SURFACE_DEPLOY_WORKFLOWS = {
  web: 'deploy-production.yml',
  sandbox: 'deploy-production.yml',
  signaling: RELEASE_READINESS.relay.workflow,
};

export function isAutomaticDeploymentAllowed(parsedTrailers) {
  return !parsedTrailers.split(/\r?\n/).some((trailer) => {
    const separator = trailer.indexOf(':');
    if (separator === -1) return false;
    const name = trailer.slice(0, separator).trim().toLowerCase();
    const directive = trailer.slice(separator + 1).trim();
    return name === 'deployment' && directive !== '';
  });
}

function readAutomaticDeploymentIntent() {
  const message = execFileSync('git', ['log', '-1', '--format=%B', 'HEAD'], {
    encoding: 'utf8',
  });
  const parsedTrailers = execFileSync(
    'git',
    [
      `--git-dir=${devNull}`,
      '-c',
      'trailer.separators=:',
      'interpret-trailers',
      '--parse',
      '--no-divider',
    ],
    {
      input: message,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      // Configured trailer aliases make Git accept keys inside body paragraphs.
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: devNull,
        GIT_CONFIG_COUNT: '0',
        GIT_CONFIG_PARAMETERS: '',
      },
    },
  );
  return isAutomaticDeploymentAllowed(parsedTrailers);
}

const DEPLOY_WORKFLOW_FILE = 'deploy-production.yml';
const RUNS_TO_SCAN = 30;

const NATIVE_EXECUTION_FILES = new Set([
  '.github/workflows/ci.yml',
  'scripts/production-deploy-scope.mjs',
  'scripts/prepare-linux-sandbox.py',
  'scripts/collect-linux-sandbox-metadata.py',
  'apps/desktop/scripts/prepare-windows-native-messaging-sidecar.ps1',
  'apps/desktop/scripts/verify-windows-manifests.ps1',
]);

const NATIVE_BUILD_CONTRACT_FILES = new Set([
  'packages/contracts/cloud-contracts/src/conversation-contract.json',
  'packages/contracts/cloud-contracts/src/project-contract.json',
  'packages/contracts/cloud-contracts/src/upload-contract.json',
  'packages/contracts/types/src/attachment-policy.json',
  'packages/contracts/types/src/workspace-contract.json',
  'packages/contracts/types/src/product-names.ts',
  'packages/contracts/types/src/runtime.ts',
  'packages/contracts/types/src/suite-contracts.ts',
  'packages/contracts/local-runtime/src/developer-sessions.ts',
  'packages/ui/design-tokens/src/index.ts',
  'packages/ui/design-tokens/src/foundation.css',
]);

const SHARED_BUILD_FILES = new Set([
  '.npmrc',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.base.json',
  'turbo.json',
]);

function normalizePath(file) {
  return file
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\.\/+/, '');
}

function isWithin(file, directory) {
  return file === directory || file.startsWith(`${directory}/`);
}

// apps/web/next.config.ts traces these into the web build: the product skill
// catalog ships every skill skills-lock.json marks for the product.
function isWebShippedContent(file) {
  return isWithin(file, '.agents/skills') || file === 'skills-lock.json';
}

export function classifyDeployScope(files, { all = false } = {}) {
  if (all) {
    return {
      web: true,
      signaling: true,
      sandbox: true,
      desktop: true,
      native: true,
      extension: true,
      vscode: true,
      mobile: true,
    };
  }

  const scope = {
    web: false,
    signaling: false,
    sandbox: false,
    desktop: false,
    native: false,
    extension: false,
    vscode: false,
    mobile: false,
  };

  for (const rawFile of files) {
    const file = normalizePath(rawFile);
    if (!file) continue;

    const sharedBuildFile = SHARED_BUILD_FILES.has(file);
    const sharedPackage = isWithin(file, 'packages');
    const developerRuntime =
      file === 'Cargo.lock' ||
      file === 'Cargo.toml' ||
      isWithin(file, 'apps/cli') ||
      isWithin(file, 'crates/agiworkforce-app-server') ||
      isWithin(file, 'crates/agiworkforce-protocol');
    const deployContract =
      file === '.github/workflows/deploy-production.yml' ||
      file === '.github/workflows/deploy-signaling-server.yml' ||
      file === '.github/workflows/ci.yml' ||
      file === 'scripts/production-deploy-scope.mjs' ||
      file === 'scripts/production-deploy-scope.test.mjs' ||
      file === 'scripts/production-deploy-baseline.mjs';
    const webDeployContract =
      file === 'scripts/verify-deployment.mjs' || file === 'scripts/verify-deployment.test.mjs';
    if (
      sharedBuildFile ||
      sharedPackage ||
      deployContract ||
      webDeployContract ||
      isWithin(file, 'apps/web') ||
      isWebShippedContent(file) ||
      file === 'vercel.json' ||
      file === '.vercelignore'
    ) {
      scope.web = true;
    }

    if (
      sharedBuildFile ||
      deployContract ||
      file === '.dockerignore' ||
      isWithin(file, 'services/signaling-server')
    ) {
      scope.signaling = true;
    }

    // infrastructure/sandbox is the cross-origin renderer that isolates every
    // model-generated artifact from the web app's session, and the CSP in its
    // vercel.json IS that boundary. It is a deployable Vercel project that
    // lives outside apps/, so, exactly like the signaling service above, it
    // needs its own scope key rather than riding along with `web`.
    if (sharedBuildFile || deployContract || isWithin(file, 'infrastructure/sandbox')) {
      scope.sandbox = true;
    }

    if (sharedBuildFile || sharedPackage || deployContract || isWithin(file, 'apps/desktop')) {
      scope.desktop = true;
    }

    if (
      NATIVE_EXECUTION_FILES.has(file) ||
      NATIVE_BUILD_CONTRACT_FILES.has(file) ||
      isWithin(file, '.cargo') ||
      file === 'Cargo.lock' ||
      file === 'Cargo.toml' ||
      file === 'deny.toml' ||
      file.startsWith('rust-toolchain') ||
      isWithin(file, 'apps/cli') ||
      isWithin(file, 'apps/desktop/src-tauri') ||
      isWithin(file, 'apps/desktop/gpui') ||
      isWithin(file, 'crates')
    ) {
      scope.native = true;
    }

    if (sharedBuildFile || sharedPackage || deployContract || isWithin(file, 'apps/extension')) {
      scope.extension = true;
    }

    if (
      sharedBuildFile ||
      sharedPackage ||
      deployContract ||
      developerRuntime ||
      isWithin(file, 'apps/extension-vscode')
    ) {
      scope.vscode = true;
    }

    if (sharedBuildFile || sharedPackage || deployContract || isWithin(file, 'apps/mobile')) {
      scope.mobile = true;
    }
  }

  return scope;
}

export function formatGithubOutputs(scope) {
  return Object.entries(scope)
    .map(([name, enabled]) => `${name}=${enabled ? 'true' : 'false'}`)
    .join('\n');
}

// ---------------------------------------------------------------------------
// CI lane selection.
//
// Each lane is one job (or one matrix) in a workflow the release gate reads.
// The lane runs when one of its inputs changed since the last commit on which
// that same lane succeeded on main, so an untouched lane that is red stays red
// until something it reads changes, and a skipped lane always rests on an
// earlier green run of identical inputs. The workflow itself always starts:
// the scope job runs and succeeds on every push, because a run in which every
// job was skipped concludes `skipped`, which candidateWorkflowState refuses.
//
// Every skip decision is made by decideCiLane, so another kind of evidence can
// be added there without touching the workflows.
// ---------------------------------------------------------------------------

// Changing any of these can change the result of every lane in every
// workflow: the dependency graph, the toolchain pins, the composite actions,
// and this selector. A lane whose turbo selection is incremental runs its
// whole graph when one of them changed.
const CI_FULL_RUN_FILES = new Set([
  ...SHARED_BUILD_FILES,
  '.nvmrc',
  'eslint.config.mjs',
  'vitest.config.ts',
  'scripts/production-deploy-scope.mjs',
  'scripts/verify-deployment.mjs',
  'scripts/config/deploy-gates.json',
  'scripts/lib/git-output.mjs',
]);
const CI_FULL_RUN_DIRECTORIES = ['.github/actions', 'patches'];

export function isCiFullRunInput(file, workflow) {
  return (
    CI_FULL_RUN_FILES.has(file) ||
    file === `.github/workflows/${workflow}` ||
    CI_FULL_RUN_DIRECTORIES.some((directory) => isWithin(file, directory))
  );
}

// Text that no lane executes or reads. Skill Markdown under .agents/ and
// content inside apps/ or packages/ are product inputs, so only these count.
export function isDocumentationOnly(file) {
  return (
    isWithin(file, 'docs') ||
    isWithin(file, 'audit') ||
    isWithin(file, 'knowledge-base') ||
    isWithin(file, '.github/ISSUE_TEMPLATE') ||
    (!file.includes('/') && file.endsWith('.md'))
  );
}

const withinAny = (file, directories) => directories.some((directory) => isWithin(file, directory));

// Every pnpm workspace root (pnpm-workspace.yaml). turbo --affected only
// selects packages inside these, so a JavaScript lane has no input elsewhere.
const JS_WORKSPACE_DIRECTORIES = ['apps', 'packages', 'services', 'infrastructure'];

// Repository files outside a test lane's packages that its tests read or
// import (a test reading .github/CODEOWNERS, a web test importing a root
// script). A lower bound: production-deploy-scope.test.mjs rescans every
// workspace test with scripts/lib/workspace-test-reads.mjs and fails when a
// read is missing here. A directory entry covers everything under it.
export const TEST_EXTERNAL_READS = {
  js_test_web: [
    '.agents/skills',
    '.github/CODEOWNERS',
    '.github/cross-surface-e2e-chain.json',
    '.github/cross-version-matrix.json',
    '.github/workflows',
    'CHANGELOG.md',
    'Cargo.toml',
    'README.md',
    'apps',
    'audit/decisions/founder-actions.md',
    'audit/prior-audits/parity-implementation-matrix.md',
    'crates/agiworkforce-agent-core/src/runaway.rs',
    'docs/architecture/derived-state.md',
    'docs/architecture/desktop.md',
    'docs/architecture/execution-plan-contract.md',
    'docs/architecture/overview.md',
    'docs/compliance',
    'docs/development/connectors-setup.md',
    'docs/runbooks',
    'docs/security',
    'docs/standards/api-rate-limits.md',
    'infrastructure/sandbox',
    'infrastructure/self-host/host.sh',
    'scripts/.route-observability-ratchet.json',
    'scripts/check-config-keys.mjs',
    'scripts/check-neon-migrations.mjs',
    'scripts/check-raw-error-to-user.mjs',
    'scripts/check-trust-claims.mjs',
    'scripts/db-restore-drill.mjs',
    'scripts/key-rotation-drill.mjs',
    'scripts/lib/admin-route-guards.mjs',
    'scripts/lib/policy-archive-extract.mjs',
    'scripts/lib/route-states.mjs',
    'scripts/lib/sql-constant-expansion.mjs',
    'scripts/public-runtime/containers.mjs',
    'scripts/public-runtime/lifecycle.mjs',
    'scripts/public-runtime/proof.mjs',
    'scripts/qa',
    'scripts/reencrypt.mjs',
    'scripts/release/build-desktop-mac-local.sh',
    'scripts/release/publish-desktop-mac-local.sh',
    'scripts/release/verify-desktop-mac-release.sh',
    'scripts/report-unreleased-pairs.test.mjs',
    'scripts/run-cross-surface-chain.test.mjs',
    'services/upload-scanner/__tests__/fixtures/protocol-2.json',
    'services/upload-scanner/src/config.ts',
    'tools/evals',
    'vercel.json',
  ],
  js_test_mobile: [
    'apps/desktop/src-tauri/src/sys/security/dispatch_hmac.rs',
    'apps/web/app',
    'apps/web/content/support',
    'apps/web/lib/embedded-page.ts',
    'apps/web/lib/server/mobile-app-association.ts',
    'docs/decisions/2026-09-15-founder-decisions.md',
    'docs/runbooks/mobile-store-products.md',
    'vercel.json',
  ],
  js_test_rest: [
    '.agents/skills',
    '.github/CODEOWNERS',
    '.github/workflows/ci.yml',
    '.github/workflows/deploy-production.yml',
    '.github/workflows/deploy-signaling-server.yml',
    '.github/workflows/e2e-tests.yml',
    '.github/workflows/release-desktop.yml',
    'AGENTS.md',
    'CLAUDE.md',
    'README.md',
    'apps/mobile',
    'apps/web',
    'crates',
    'docs/architecture/execution-plan-contract.md',
    'docs/runbooks/artifact-sandbox-cloudflare.md',
    'docs/runbooks/desktop-macos-release.md',
    'docs/security/security.md',
    'docs/standards/domain-events.md',
    'scripts/check-secrets.mjs',
    'scripts/config/admin-route-guards-baseline.json',
    'scripts/lib/neon-migrations.mjs',
    'scripts/lib/object-store.mjs',
    'scripts/release/verify-cli-protocol-handshake.mjs',
    'skills-lock.json',
    'tools/skill-vetting',
    'vercel.json',
  ],
};

const readsOutsidePackages = (laneId) => (file) =>
  TEST_EXTERNAL_READS[laneId].some((entry) => isWithin(file, entry));

// The js-verify matrix. The web suite is cut into `shards` equal parts; the
// shard list is generated here so it is always exactly 1..shards.
export const JS_TEST_LANES = [
  {
    id: 'js_test_web',
    lane: 'web',
    shards: 3,
    label: (shard, shards) => `web ${shard} of ${shards}`,
    inputs: (file) =>
      withinAny(file, ['apps/web', 'packages']) ||
      isWebShippedContent(file) ||
      readsOutsidePackages('js_test_web')(file),
  },
  {
    id: 'js_test_mobile',
    lane: 'mobile',
    shards: 1,
    label: () => 'mobile',
    inputs: (file) =>
      withinAny(file, ['apps/mobile', 'packages']) || readsOutsidePackages('js_test_mobile')(file),
  },
  {
    id: 'js_test_rest',
    lane: 'rest',
    shards: 1,
    label: () => 'shared packages and other apps',
    inputs: (file) =>
      (withinAny(file, JS_WORKSPACE_DIRECTORIES) &&
        !withinAny(file, ['apps/web', 'apps/mobile'])) ||
      file === 'scripts/dev-db-ws-proxy.mjs' ||
      readsOutsidePackages('js_test_rest')(file),
  },
];

export function jsTestShards(lane) {
  return Array.from({ length: lane.shards }, (_, index) => ({
    lane: lane.lane,
    label: lane.label(index + 1, lane.shards),
    shard: index + 1,
    shards: lane.shards,
  }));
}

const deployScopeInput = (key) => (file) => classifyDeployScope([file])[key];

// `job` is the workflow job id, `jobs` the display name of every job it
// expands to. `laptopProof` marks the test lanes the owner accepted the laptop
// as judge for (scripts/ci-lane-proof.mjs); no other lane reads a proof.
// `whenPrivate` moves a lane while the repository is private and its checks run
// on our own machines: 'main' takes it off pull requests, 'release' runs it only
// on a manual CI run, which --release-lanes-ready then demands of a release. A
// public repository ignores it. A lane succeeded on a run only when every one of those names is
// present and concluded success. production-deploy-scope.test.mjs holds both
// against the workflow files.
export const CI_LANES = {
  'ci.yml': [
    {
      id: 'database',
      job: 'database',
      jobs: ['Postgres migrations and RLS'],
      // Migrations and RLS are verified on every main commit whatever changed.
      alwaysOnMain: true,
      inputs: (file) =>
        withinAny(file, ['apps/web', 'packages', 'scripts/lib']) ||
        file.startsWith('scripts/neon-migrate'),
    },
    {
      id: 'js_lint',
      laptopProof: true,
      job: 'js-lint',
      jobs: ['JS lint'],
      turbo: true,
      inputs: (file) => withinAny(file, JS_WORKSPACE_DIRECTORIES),
    },
    {
      id: 'js_typecheck',
      laptopProof: true,
      job: 'js-typecheck',
      jobs: ['JS typecheck'],
      turbo: true,
      inputs: (file) => withinAny(file, JS_WORKSPACE_DIRECTORIES),
    },
    ...JS_TEST_LANES.map((lane) => ({
      id: lane.id,
      job: 'js-verify',
      laptopProof: true,
      jobs: jsTestShards(lane).map((entry) => `JS tests (${entry.label})`),
      turbo: true,
      inputs: lane.inputs,
    })),
    {
      id: 'js_build',
      job: 'js-build',
      jobs: ['JS build and release packaging'],
      turbo: true,
      inputs: (file) =>
        withinAny(file, [
          'apps/web',
          'apps/extension',
          'apps/extension-vscode',
          'services/signaling-server',
          'packages',
        ]) || isWebShippedContent(file),
    },
    {
      // Dependency audit and Semgrep read every source file and manifest.
      id: 'security',
      whenPrivate: 'main',
      job: 'security',
      jobs: ['Security scans'],
      inputs: (file) => !isDocumentationOnly(file),
    },
    {
      // Both halves of every contract replay run together, so a TypeScript-only
      // change still replays the Rust resolver.
      id: 'contracts',
      job: 'contracts',
      jobs: ['Contracts and schemas'],
      // Unconditional on main before lane selection existed; kept that way.
      alwaysOnMain: true,
      inputs: (file) =>
        isWithin(file, 'packages') ||
        readsOutsidePackages('js_test_rest')(file) ||
        isWithin(file, 'crates/agiworkforce-model-registry') ||
        file === 'Cargo.toml' ||
        file === 'Cargo.lock' ||
        file.startsWith('rust-toolchain'),
    },
    {
      id: 'rust_desktop_cli',
      job: 'rust-desktop-cli',
      jobs: ['Rust desktop and CLI (default features)'],
      inputs: deployScopeInput('native'),
    },
    {
      id: 'desktop_e2e',
      job: 'desktop-e2e',
      jobs: ['Desktop E2E (deterministic mocks)'],
      inputs: deployScopeInput('desktop'),
    },
    {
      id: 'browser_extension_e2e',
      job: 'browser-extension-e2e',
      jobs: ['Chrome extension E2E (real Chromium)'],
      inputs: deployScopeInput('extension'),
    },
    {
      id: 'vscode_extension_e2e',
      job: 'vscode-extension-e2e',
      jobs: ['VS Code + CLI clean-profile E2E'],
      inputs: deployScopeInput('vscode'),
    },
    {
      id: 'mobile_e2e',
      whenPrivate: 'main',
      job: 'mobile-e2e',
      jobs: ['Mobile E2E (iOS simulator)'],
      inputs: deployScopeInput('mobile'),
    },
    {
      id: 'web_renderer_e2e',
      job: 'web-renderer-e2e',
      jobs: ['Web renderer fixtures'],
      inputs: deployScopeInput('web'),
    },
    {
      id: 'web_a11y',
      whenPrivate: 'main',
      job: 'web-a11y',
      jobs: [
        'Web E2E and accessibility audit (1 of 2)',
        'Web E2E and accessibility audit (2 of 2)',
      ],
      inputs: deployScopeInput('web'),
    },
    {
      id: 'clippy_all_features',
      whenPrivate: 'main',
      job: 'clippy-all-features',
      jobs: ['Clippy (all features)'],
      inputs: deployScopeInput('native'),
    },
    {
      id: 'macos_smoke',
      whenPrivate: 'main',
      job: 'macos-smoke',
      jobs: ['macOS Rust smoke (cargo check + clippy)'],
      inputs: deployScopeInput('native'),
    },
    {
      id: 'windows_smoke',
      whenPrivate: 'release',
      job: 'windows-smoke',
      jobs: ['Windows Rust smoke (cargo check + tests, --skip linux-only)'],
      inputs: deployScopeInput('native'),
    },
    {
      id: 'native_gpui',
      job: 'native-gpui',
      jobs: ['Native GPUI desktop (ubuntu-24.04)'],
      inputs: deployScopeInput('native'),
    },
    {
      id: 'native_gpui_windows',
      whenPrivate: 'release',
      job: 'native-gpui-windows',
      jobs: ['Native GPUI desktop (windows-latest)'],
      inputs: deployScopeInput('native'),
    },
  ],
  'test-l1.yml': [
    {
      id: 'test_l1',
      whenPrivate: 'main',
      job: 'test-l1',
      jobs: [
        'test-l1 (web 1 of 4)',
        'test-l1 (web 2 of 4)',
        'test-l1 (web 3 of 4)',
        'test-l1 (web 4 of 4)',
        'test-l1 (every other project)',
        'Coverage merge',
      ],
      // Jobs that join the lane job's parts. They need the lane job, not the
      // scope, so the verdict requires each of them whenever the lane ran.
      after: ['coverage-merge'],
      // Runs every workspace suite, so it reads what every test lane reads.
      // Unconditional on main before lane selection existed; kept that way.
      alwaysOnMain: true,
      inputs: (file) =>
        JS_TEST_LANES.some((lane) => lane.inputs(file)) ||
        withinAny(file, ['apps', 'packages', 'crates', 'services', 'tools/evals']) ||
        file.startsWith('scripts/run-coverage') ||
        file.startsWith('scripts/check-coverage-floors') ||
        file.startsWith('scripts/run-priority-tier') ||
        file.startsWith('scripts/check-boundaries') ||
        file.startsWith('scripts/check-llm-failure-guardrails') ||
        file === 'scripts/lib/coverage-floors.mjs',
    },
  ],
  'security-scanning.yml': [
    {
      // Trivy config reads Dockerfiles, Terraform and YAML manifests.
      id: 'iac_scan',
      job: 'iac-scan',
      jobs: ['IaC and Dockerfile configuration scan'],
      inputs: (file) =>
        isWithin(file, 'infrastructure') ||
        /(^|\/)(Dockerfile|Containerfile)[^/]*$/.test(file) ||
        /\.(tf|tfvars|hcl|ya?ml)$/.test(file) ||
        file === '.dockerignore' ||
        file.startsWith('scripts/check-scan-findings') ||
        file === 'scripts/scan-allowlist.json',
    },
    {
      // Exactly what services/signaling-server/Dockerfile copies.
      id: 'signaling_image_scan',
      job: 'signaling-server-image-scan',
      jobs: ['Container scan, signaling server image'],
      inputs: (file) =>
        isWithin(file, 'services/signaling-server') ||
        file === '.dockerignore' ||
        file.startsWith('scripts/check-scan-findings') ||
        file === 'scripts/scan-allowlist.json',
    },
    {
      // apps/web/Dockerfile copies the whole context and builds web with its
      // workspace dependencies; the DAST run also applies the migrations.
      id: 'web_image_scan',
      whenPrivate: 'main',
      job: 'web-image-scan-and-dast',
      jobs: ['Container scan and DAST, web image'],
      inputs: (file) =>
        withinAny(file, ['apps/web', 'packages', 'scripts/lib']) ||
        isWebShippedContent(file) ||
        file.startsWith('scripts/neon-migrate') ||
        file === '.dockerignore' ||
        file === '.github/zap-baseline-rules.tsv' ||
        file.startsWith('scripts/check-scan-findings') ||
        file === 'scripts/scan-allowlist.json',
    },
  ],
  'codeql-analysis.yml': [
    {
      // The interpreted languages are analysed on every run; only the long
      // Rust extraction is scoped.
      id: 'codeql_rust',
      job: 'rust',
      jobs: ['CodeQL (rust)'],
      inputs: (file) => /(^|\/)([^/]+\.rs|Cargo\.(toml|lock))$/.test(file),
    },
  ],
};

// How a CI lane is judged. `context.mode` is:
//   'main'         a push to main; `baseline` is the newest ancestor commit on
//                  which this lane succeeded on main (null when none is known)
//   'pull_request' `baseline` is the merge base with the target branch
//   'merge_group'  a merge queue group; `baseline` is merge_group.base_sha,
//                  an ancestor of the group head. A lane runs when the group
//                  changed one of its inputs since then, as on a pull request,
//                  and the lanes that run on every main commit run too. A lane
//                  that is red on main runs on the next main push, not here
//   'full'         anything else, or a failed lookup: every lane runs whole
// `files` are the paths changed from `baseline` to HEAD (null when unknown).
// `proof` is a matching laptop proof ({ at }) or absent.
// The result's `base` is the commit an incremental turbo selection measures
// from, or 'all' when the lane must run its whole graph.
export function decideCiLane(lane, workflow, context) {
  if (context.manual === true) {
    if (context.laneSet === 'windows' && lane.whenPrivate !== 'release') {
      return {
        run: false,
        base: 'all',
        reason: 'this manual run asked for the Windows lanes only',
      };
    }
  } else if (context.private === true) {
    const moved = decideWhilePrivate(lane, context);
    if (moved) return moved;
  }
  const decision = decideFromChanges(lane, workflow, context);
  // A laptop proof stands in for a run only for an eligible lane, only on a
  // main push or pull request, and only when it was recorded for the exact
  // commit being tested with a key equal to the one computed from the checked
  // out tree (provenLanes in scripts/ci-lane-proof.mjs). So a lane that is red
  // on main is skipped only by a proof of this very commit.
  if (
    decision.run &&
    lane.laptopProof === true &&
    (context.mode === 'main' || context.mode === 'pull_request') &&
    typeof context.proof?.at === 'string'
  ) {
    return {
      run: false,
      base: decision.base,
      reason: `verified on the laptop at ${context.proof.at}`,
    };
  }
  return decision;
}

function decideWhilePrivate(lane, context) {
  if (lane.whenPrivate === 'release') {
    return {
      run: false,
      base: 'all',
      reason: 'runs before a release while the repository is private',
    };
  }
  if (lane.whenPrivate === 'main' && context.mode === 'pull_request') {
    return { run: false, base: 'all', reason: 'runs on main while the repository is private' };
  }
  return null;
}

function decideFromChanges(lane, workflow, context) {
  if (!['main', 'pull_request', 'merge_group'].includes(context.mode)) {
    return { run: true, base: 'all', reason: context.reason ?? 'not a main push or pull request' };
  }
  if (!context.baseline || !Array.isArray(context.files)) {
    return {
      run: true,
      base: 'all',
      reason:
        context.mode === 'main'
          ? 'no earlier green run of this lane on main'
          : `the ${context.mode === 'merge_group' ? 'merge group' : 'pull request'} base is unknown`,
    };
  }
  const files = context.files.map(normalizePath).filter(Boolean);
  const fullRunInput = files.find((file) => isCiFullRunInput(file, workflow));
  const laneInput = files.find((file) => lane.inputs(file));
  const base = fullRunInput ? 'all' : context.baseline;
  if (fullRunInput) return { run: true, base, reason: `${fullRunInput} changes every lane` };
  if (laneInput) return { run: true, base, reason: `${laneInput} changed` };
  if ((context.mode === 'main' || context.mode === 'merge_group') && lane.alwaysOnMain) {
    return { run: true, base, reason: 'runs on every main commit' };
  }
  return {
    run: false,
    base,
    reason:
      context.mode === 'main'
        ? `no input changed since it passed at ${context.baseline.slice(0, 12)}`
        : `no input changed in this ${context.mode === 'merge_group' ? 'merge group' : 'pull request'}`,
  };
}

const CI_BASELINE_RUNS = 50;
const CI_BASELINE_JOB_LOOKUPS = 25;
const FULL_SHA = /^[0-9a-f]{40}$/;

function validBaselineRun(run, workflow, repository) {
  return (
    Number.isSafeInteger(run?.id) &&
    run.id > 0 &&
    FULL_SHA.test(run.head_sha ?? '') &&
    run.head_branch === 'main' &&
    run.event === 'push' &&
    run.head_repository?.full_name === repository &&
    run.path?.split('@')[0] === `.github/workflows/${workflow}`
  );
}

export function laneSucceeded(lane, jobs) {
  return lane.jobs.every((name) => {
    const matching = jobs.filter((job) => job?.name === name);
    return (
      matching.length === 1 &&
      matching[0].status === 'completed' &&
      matching[0].conclusion === 'success'
    );
  });
}

// One pass over the newest completed main push runs of `workflow`, newest
// first, judging each lane by its own jobs (the runs themselves are mostly red
// at run level). A run is a baseline only when its commit is an ancestor of
// HEAD that this checkout holds. Any malformed answer throws, and the caller
// then runs every lane.
export async function findLaneBaselines({
  workflow,
  lanes,
  repository,
  token,
  runId,
  isUsableBaseline,
  options = {},
}) {
  const query = new URLSearchParams({
    branch: 'main',
    event: 'push',
    status: 'completed',
    per_page: String(CI_BASELINE_RUNS),
  });
  const listed = await githubJson(
    `/repos/${repository}/actions/workflows/${workflow}/runs?${query}`,
    token,
    options,
  );
  if (!Array.isArray(listed?.workflow_runs)) {
    throw new Error('GitHub returned an invalid run collection');
  }
  const baselines = new Map();
  let lookups = 0;
  for (const run of listed.workflow_runs) {
    if (baselines.size === lanes.length) break;
    if (!validBaselineRun(run, workflow, repository)) {
      throw new Error('GitHub returned an invalid baseline run');
    }
    if (String(run.id) === String(runId)) continue;
    if (!isUsableBaseline(run.head_sha)) continue;
    if (lookups >= CI_BASELINE_JOB_LOOKUPS) break;
    lookups += 1;
    const jobs = await githubPages(
      `/repos/${repository}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`,
      token,
      'jobs',
      options,
    );
    for (const lane of lanes) {
      if (!baselines.has(lane.id) && laneSucceeded(lane, jobs)) {
        baselines.set(lane.id, run.head_sha);
      }
    }
  }
  return baselines;
}

function gitText(args, cwd = undefined) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function isAncestorOfHead(sha) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', sha, 'HEAD'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// Renames are listed as a deletion plus an addition, so a file moved out of a
// lane still selects it. -z keeps paths verbatim: without it Git C-quotes any
// path with a space, quote or non-ASCII byte, and the quoted form matches no
// lane input.
export function changedFilesBetween(base, cwd = undefined) {
  return gitText(['diff', '-z', '--no-renames', '--name-only', base, 'HEAD'], cwd)
    .split('\0')
    .filter(Boolean);
}

// The lanes any earlier attempt of this run finished without success. Throws
// when it cannot tell, and the caller then accepts no proof.
export async function lanesFailedInEarlierAttempts(workflow, lanes, environment, options = {}) {
  const attempt = Number(environment.GITHUB_RUN_ATTEMPT ?? '1');
  if (!Number.isSafeInteger(attempt) || attempt < 1) throw new Error('Invalid run attempt');
  const failed = new Set();
  if (attempt === 1) return failed;
  const runId = environment.GITHUB_RUN_ID;
  if (!/^[1-9][0-9]*$/.test(runId ?? '') || !environment.GITHUB_REPOSITORY) {
    throw new Error('The run is unknown');
  }
  for (let earlier = 1; earlier < attempt; earlier += 1) {
    const jobs = await githubPages(
      `/repos/${environment.GITHUB_REPOSITORY}/actions/runs/${runId}/attempts/${earlier}/jobs?per_page=100`,
      environment.GITHUB_TOKEN,
      'jobs',
      options,
    );
    for (const lane of lanes) {
      if (
        jobs.some(
          (job) =>
            lane.jobs.includes(job?.name) &&
            job.conclusion !== null &&
            job.conclusion !== undefined &&
            job.conclusion !== 'success' &&
            job.conclusion !== 'skipped',
        )
      ) {
        failed.add(lane.id);
      }
    }
  }
  return failed;
}

export async function selectCiLanes(workflow, environment = process.env, options = {}) {
  const lanes = CI_LANES[workflow];
  if (!lanes) throw new Error(`No CI lanes are declared for ${workflow}`);
  const git = {
    changedFiles: options.changedFiles ?? changedFilesBetween,
    isUsableBaseline: options.isUsableBaseline ?? isAncestorOfHead,
    mergeBase:
      options.mergeBase ?? ((ref) => gitText(['merge-base', `origin/${ref}`, 'HEAD']).trim()),
    head: options.head ?? (() => gitText(['rev-parse', 'HEAD']).trim()),
  };
  const event = environment.GITHUB_EVENT_NAME;
  const isPrivate = environment.REPOSITORY_PRIVATE === 'true';
  const visibility = {
    private: isPrivate,
    manual: event === 'workflow_dispatch',
    laneSet: environment.CI_LANE_SET || 'all',
  };
  const contexts = new Map();
  const filesFor = new Map();
  const changedSince = (base) => {
    if (!filesFor.has(base)) {
      try {
        filesFor.set(base, git.changedFiles(base));
      } catch {
        filesFor.set(base, null);
      }
    }
    return filesFor.get(base);
  };

  if (event === 'pull_request') {
    let baseline = null;
    try {
      const sha = git.mergeBase(environment.BASE_REF);
      if (FULL_SHA.test(sha)) baseline = sha;
    } catch {
      baseline = null;
    }
    for (const lane of lanes) {
      contexts.set(lane.id, {
        mode: 'pull_request',
        baseline,
        files: baseline ? changedSince(baseline) : null,
      });
    }
  } else if (event === 'merge_group') {
    // The group's base and head come from the event payload. Anything that
    // does not prove the checkout is that head, built on that base, runs
    // every lane whole.
    const base = environment.MERGE_GROUP_BASE_SHA ?? '';
    const head = environment.MERGE_GROUP_HEAD_SHA ?? '';
    let reason = null;
    if (!FULL_SHA.test(base) || !FULL_SHA.test(head)) {
      reason = 'the merge group base or head is unknown';
    } else {
      let checkedOut = null;
      try {
        checkedOut = git.head();
      } catch {
        checkedOut = null;
      }
      if (head !== environment.GITHUB_SHA || head !== checkedOut) {
        reason = 'the checkout is not the merge group head';
      } else if (!git.isUsableBaseline(base)) {
        reason = 'the merge group base is not an ancestor of its head';
      }
    }
    for (const lane of lanes) {
      contexts.set(
        lane.id,
        reason
          ? { mode: 'full', reason }
          : { mode: 'merge_group', baseline: base, files: changedSince(base) },
      );
    }
  } else if (event === 'push' && environment.GITHUB_REF === 'refs/heads/main') {
    let baselines = null;
    let reason = null;
    try {
      if (!environment.GITHUB_REPOSITORY || !environment.GITHUB_TOKEN) {
        throw new Error('no repository or token is available');
      }
      baselines = await findLaneBaselines({
        workflow,
        lanes: isPrivate ? lanes.filter((lane) => lane.whenPrivate !== 'release') : lanes,
        repository: environment.GITHUB_REPOSITORY,
        token: environment.GITHUB_TOKEN,
        runId: environment.GITHUB_RUN_ID,
        isUsableBaseline: git.isUsableBaseline,
        options,
      });
    } catch (error) {
      reason = `the baseline lookup failed (${error instanceof Error ? error.message : String(error)})`;
    }
    for (const lane of lanes) {
      if (!baselines) {
        contexts.set(lane.id, { mode: 'full', reason });
        continue;
      }
      const baseline = baselines.get(lane.id) ?? null;
      contexts.set(lane.id, {
        mode: 'main',
        baseline,
        files: baseline ? changedSince(baseline) : null,
      });
    }
  } else {
    for (const lane of lanes) contexts.set(lane.id, { mode: 'full' });
  }

  // Laptop proofs are read only for a main push or a pull request, for the
  // commit the developer pushed. Any failure reading them means no proof. A
  // merge group is never proven: its commit was built by GitHub, and its tree
  // holds the pull request that would otherwise vouch for its own signer.
  let proven = new Map();
  const provenFor = event === 'pull_request' ? environment.PR_HEAD_SHA : environment.GITHUB_SHA;
  const provable =
    event === 'pull_request' || (event === 'push' && environment.GITHUB_REF === 'refs/heads/main');
  if (
    provable &&
    options.readLaneProofs &&
    lanes.some((lane) => lane.laptopProof) &&
    FULL_SHA.test(provenFor ?? '')
  ) {
    try {
      proven = await options.readLaneProofs({
        workflow,
        lanes: lanes.filter((lane) => lane.laptopProof),
        commit: provenFor,
        // A pull request cannot vouch for its own signer.
        trustedRef: event === 'pull_request' ? `origin/${environment.BASE_REF}` : 'HEAD',
      });
      // "Re-run all jobs" re-runs this scope job. A proof pushed after an
      // earlier attempt failed must not turn that lane green.
      if (proven.size) {
        const failed = await lanesFailedInEarlierAttempts(workflow, lanes, environment, options);
        for (const laneId of failed) proven.delete(laneId);
      }
    } catch {
      proven = new Map();
    }
  }

  const decisions = new Map();
  for (const lane of lanes) {
    const context = contexts.get(lane.id);
    const proof = lane.laptopProof ? proven.get(lane.id) : undefined;
    decisions.set(
      lane.id,
      decideCiLane(lane, workflow, { ...context, ...visibility, ...(proof ? { proof } : {}) }),
    );
  }
  return decisions;
}

// The scope job output each lane's job condition reads.
export function laneOutputName(workflow, lane) {
  return workflow === 'codeql-analysis.yml' ? 'rust' : `${lane.id}_changed`;
}

// The aggregate verdict of a workflow run, from `toJSON(needs)`. A job's `if:`
// fails open: a missing or garbled scope output skips the lane, and a skipped
// job is not a failure. So every lane output must be exactly 'true' or
// 'false', and every lane the scope job selected must have succeeded.
export function ciCompleteErrors(workflow, needs) {
  const errors = [];
  for (const [job, entry] of Object.entries(needs ?? {})) {
    if (entry?.result === 'failure' || entry?.result === 'cancelled') {
      errors.push(`${job} ${entry.result}`);
    }
  }
  const scope = needs?.scope;
  if (scope?.result !== 'success') {
    errors.push(`scope did not succeed (${scope?.result ?? 'missing'})`);
    return errors;
  }
  const outputs = scope.outputs ?? {};
  for (const lane of CI_LANES[workflow] ?? []) {
    const name = laneOutputName(workflow, lane);
    const value = outputs[name];
    if (value !== 'true' && value !== 'false') {
      errors.push(`scope output ${name} is ${JSON.stringify(value ?? null)}, not true or false`);
      continue;
    }
    if (value !== 'true') continue;
    for (const job of [lane.job, ...(lane.after ?? [])]) {
      if (needs[job]?.result !== 'success') {
        errors.push(
          `${job} was selected for ${lane.id} but ended ${needs[job]?.result ?? 'missing'}`,
        );
      }
    }
  }
  if (workflow === 'ci.yml') {
    let matrix;
    try {
      matrix = JSON.parse(outputs.js_test_matrix ?? '');
    } catch {
      matrix = null;
    }
    if (!Array.isArray(matrix)) {
      errors.push('scope output js_test_matrix is not a JSON array');
    } else {
      const selected = JS_TEST_LANES.filter((lane) => outputs[`${lane.id}_changed`] === 'true');
      const expected = selected.flatMap((lane) => jsTestShards(lane).map((entry) => entry.label));
      const actual = matrix.map((entry) => entry?.label);
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        errors.push('scope output js_test_matrix does not match the selected test lanes');
      }
    }
  }
  return errors;
}

export function formatCiLaneOutputs(workflow, decisions) {
  const lines = [];
  for (const lane of CI_LANES[workflow]) {
    const decision = decisions.get(lane.id);
    lines.push(`${lane.id}=${decision.run ? 'true' : 'false'}`);
    lines.push(`${lane.id}_base=${decision.base}`);
  }
  if (workflow === 'ci.yml') {
    const matrix = JS_TEST_LANES.filter((lane) => decisions.get(lane.id).run).flatMap((lane) =>
      jsTestShards(lane).map((entry) => ({ ...entry, base: decisions.get(lane.id).base })),
    );
    lines.push(`js_test_matrix=${JSON.stringify(matrix)}`);
  }
  return lines.join('\n');
}

export function isEligibleProductionRun(run, repository) {
  return (
    run?.conclusion === 'success' &&
    run?.event === 'push' &&
    run?.head_branch === 'main' &&
    run?.head_repository?.full_name === repository
  );
}

export function selectSurfaceBaseline(runs, repository, jobName) {
  for (const run of runs ?? []) {
    if (!isEligibleProductionRun(run, repository)) continue;
    const deployed = (run.jobs ?? []).some(
      (job) => job?.name === jobName && job?.conclusion === 'success',
    );
    if (deployed && run.head_sha) return run.head_sha;
  }
  return null;
}

function log(message) {
  process.stderr.write(`${message}\n`);
}

export async function githubJson(pathAndQuery, token, options = {}) {
  const apiUrl = options.apiUrl ?? process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const response = await (options.fetchImpl ?? globalThis.fetch)(new URL(pathAndQuery, apiUrl), {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      'content-type': 'application/json',
    },
    redirect: 'error',
    signal: options.signal
      ? globalThis.AbortSignal.any([
          options.signal,
          globalThis.AbortSignal.timeout(RELEASE_READINESS.requestTimeoutSeconds * 1000),
        ])
      : globalThis.AbortSignal.timeout(RELEASE_READINESS.requestTimeoutSeconds * 1000),
    ...options.request,
  });
  if (!response.ok) {
    throw Object.assign(new Error(`GitHub API ${pathAndQuery} returned ${response.status}`), {
      status: response.status,
    });
  }
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error('GitHub returned invalid JSON');
  }
  return options.withHeaders ? { body, headers: response.headers } : body;
}

export async function githubPages(pathAndQuery, token, field, options = {}) {
  const apiUrl = options.apiUrl ?? process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const initial = new URL(pathAndQuery, apiUrl);
  const seen = new Set();
  const entries = [];
  let next = initial;
  while (next) {
    if (seen.has(next.href) || seen.size >= RELEASE_READINESS.maxPages) {
      throw new Error('GitHub pagination did not finish within its bound');
    }
    seen.add(next.href);
    const { body, headers } = await githubJson(next.pathname + next.search, token, {
      ...options,
      withHeaders: true,
    });
    if (options.expectedSha && body?.sha !== options.expectedSha) {
      throw new Error('GitHub returned a verdict for another candidate');
    }
    const page = field ? body?.[field] : body;
    if (!Array.isArray(page)) throw new Error('GitHub returned an invalid collection');
    entries.push(...page);
    const link = headers.get('link');
    if (!link) break;
    const links = link
      .split(',')
      .map((entry) => entry.match(/^\s*<([^>]+)>;\s*rel="(next|prev|first|last)"\s*$/));
    if (links.some((entry) => !entry)) throw new Error('GitHub returned invalid pagination');
    const targets = links.filter((match) => match[2] === 'next');
    if (targets.length > 1) throw new Error('GitHub returned duplicate next pages');
    const target = targets[0]?.[1];
    if (!target) break;
    next = new URL(target, initial);
    if (
      next.origin !== initial.origin ||
      next.pathname !== initial.pathname ||
      next.username ||
      next.password
    ) {
      throw new Error('GitHub pagination changed its source');
    }
    for (const key of initial.searchParams.keys()) {
      if (
        key !== 'page' &&
        JSON.stringify(next.searchParams.getAll(key)) !==
          JSON.stringify(initial.searchParams.getAll(key))
      ) {
        throw new Error('GitHub pagination changed its selection');
      }
    }
    for (const key of next.searchParams.keys()) {
      if (key !== 'page' && !initial.searchParams.has(key)) {
        throw new Error('GitHub pagination added another selection');
      }
    }
    if (!/^[1-9][0-9]*$/.test(next.searchParams.get('page') ?? '')) {
      throw new Error('GitHub returned an invalid page');
    }
  }
  return entries;
}

function requireCandidate(environment) {
  const repository = environment.GITHUB_REPOSITORY;
  const token = environment.GITHUB_TOKEN;
  const sha = environment.GITHUB_SHA;
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository ?? '') || !token) {
    throw new Error('GitHub repository and authentication are required');
  }
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) {
    throw new Error('A full candidate commit is required');
  }
  return { repository, token, sha };
}

async function candidateWorkflowState(workflow, candidate, options) {
  const query = new URLSearchParams({
    branch: 'main',
    event: 'push',
    head_sha: candidate.sha,
    per_page: '100',
  });
  const runs = await githubPages(
    `/repos/${candidate.repository}/actions/workflows/${workflow}/runs?${query}`,
    candidate.token,
    'workflow_runs',
    options,
  );
  for (const run of runs) {
    if (
      !Number.isSafeInteger(run?.id) ||
      run.id < 1 ||
      run.head_sha !== candidate.sha ||
      run.head_branch !== 'main' ||
      run.event !== 'push' ||
      run.path?.split('@')[0] !== `.github/workflows/${workflow}` ||
      run.head_repository?.full_name !== candidate.repository ||
      !['queued', 'in_progress', 'completed', 'waiting', 'pending', 'requested'].includes(
        run.status,
      )
    ) {
      throw new Error('GitHub returned an invalid candidate workflow run');
    }
  }
  const latest = runs.toSorted((left, right) => right.id - left.id)[0];
  if (!latest || latest.status !== 'completed') return false;
  if (latest.conclusion !== 'success') {
    throw new Error(`${workflow} did not accept the candidate`);
  }
  return true;
}

export async function requireZeroOpenAlerts(candidate, options = {}) {
  const alerts = await githubPages(
    `/repos/${candidate.repository}/code-scanning/alerts?state=open&per_page=100`,
    candidate.token,
    null,
    options,
  );
  if (alerts.length) throw new Error('Open code scanning alerts block deployment');
}

// A private repository without a code scanning licence has no alerts to read: GitHub answers 403
// or 404. Only that repository's own API answer may waive the read, and Semgrep, which runs inside
// CI, stays the analysis that gates the candidate.
async function isPrivateRepository(candidate, options) {
  const repository = await githubJson(`/repos/${candidate.repository}`, candidate.token, options);
  if (repository?.full_name !== candidate.repository || typeof repository.private !== 'boolean') {
    throw new Error('GitHub did not state the visibility of the repository');
  }
  return repository.private;
}

async function requireScanningAccepted(candidate, options) {
  try {
    await requireZeroOpenAlerts(candidate, options);
  } catch (error) {
    if (![403, 404].includes(error?.status)) throw error;
    if (!(await isPrivateRepository(candidate, options))) throw error;
  }
}

// Required reviewers and environment branch rules do not apply to a private repository on the
// Free plan, so there the owner names the one commit that may be deployed.
export async function requireDeployApproval(candidate, environment, options = {}) {
  if (!(await isPrivateRepository(candidate, options))) return;
  if (environment.DEPLOY_APPROVED_SHA !== candidate.sha) {
    throw new Error(
      `The owner has not approved ${candidate.sha} for deployment. Set the repository variable ` +
        'AGI_DEPLOY_APPROVED_SHA to that full commit, then run this job again',
    );
  }
}

// The lanes a private repository keeps for releases must have passed on this exact commit, in a
// manual CI run.
export async function requireReleaseLanes(environment = process.env, options = {}) {
  const candidate = requireCandidate(environment);
  if (!(await isPrivateRepository(candidate, options))) return false;
  const query = new URLSearchParams({
    event: 'workflow_dispatch',
    head_sha: candidate.sha,
    per_page: '100',
  });
  const runs = await githubPages(
    `/repos/${candidate.repository}/actions/workflows/ci.yml/runs?${query}`,
    candidate.token,
    'workflow_runs',
    options,
  );
  const missing = new Set(CI_LANES['ci.yml'].filter((lane) => lane.whenPrivate === 'release'));
  for (const run of runs) {
    if (
      run?.head_sha !== candidate.sha ||
      run.event !== 'workflow_dispatch' ||
      run.head_repository?.full_name !== candidate.repository ||
      run.path?.split('@')[0] !== '.github/workflows/ci.yml'
    ) {
      throw new Error('GitHub returned an invalid release lane run');
    }
    const jobs = await githubPages(
      `/repos/${candidate.repository}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`,
      candidate.token,
      'jobs',
      options,
    );
    for (const lane of missing) if (laneSucceeded(lane, jobs)) missing.delete(lane);
    if (!missing.size) return true;
  }
  throw new Error(
    `No manual CI run passed ${[...missing].flatMap((lane) => lane.jobs).join(' and ')} on ` +
      `${candidate.sha}. Run the CI workflow by hand on this commit with lanes set to windows`,
  );
}

async function relayVerdictState(candidate, environment, options) {
  const statuses = await githubPages(
    `/repos/${candidate.repository}/commits/${candidate.sha}/status?per_page=100`,
    candidate.token,
    'statuses',
    { ...options, expectedSha: candidate.sha },
  );
  const matching = statuses.filter((status) => status?.context === RELEASE_READINESS.relay.context);
  if (!matching.length) return false;
  for (const status of matching) {
    if (!Number.isSafeInteger(status.id) || status.id < 1) {
      throw new Error('GitHub returned an invalid relay verdict');
    }
  }
  const verdict = matching.toSorted((left, right) => right.id - left.id)[0];
  if (verdict.state === 'pending') return false;
  if (verdict.state !== 'success') throw new Error('The relay did not verify the candidate');
  const serverUrl = new URL(environment.GITHUB_SERVER_URL ?? 'https://github.com');
  const target = new URL(verdict.target_url);
  const prefix = `/${candidate.repository}/actions/runs/`;
  const runId = target.pathname.startsWith(prefix) ? target.pathname.slice(prefix.length) : '';
  if (
    target.origin !== serverUrl.origin ||
    target.search ||
    target.hash ||
    !/^[1-9][0-9]*$/.test(runId)
  ) {
    throw new Error('The relay verdict has no trusted deployment receipt');
  }
  const run = await githubJson(
    `/repos/${candidate.repository}/actions/runs/${runId}`,
    candidate.token,
    options,
  );
  if (
    run?.head_repository?.full_name !== candidate.repository ||
    run.event !== 'workflow_dispatch' ||
    run.head_branch !== 'main' ||
    run.path?.split('@')[0] !== `.github/workflows/${RELEASE_READINESS.relay.workflow}`
  ) {
    throw new Error('The relay receipt belongs to another deployment');
  }
  const jobs = await githubPages(
    `/repos/${candidate.repository}/actions/runs/${runId}/jobs?filter=latest&per_page=100`,
    candidate.token,
    'jobs',
    options,
  );
  const deployed = jobs.filter((job) => job?.name === RELEASE_READINESS.relay.jobName);
  if (
    deployed.length !== 1 ||
    deployed[0].status !== 'completed' ||
    deployed[0].conclusion !== 'success'
  ) {
    throw new Error('The relay receipt has no successful serving deployment');
  }
  const verification = (deployed[0].steps ?? []).filter(
    (step) => step?.name === `${RELEASE_READINESS.relay.verificationStepPrefix}${candidate.sha}`,
  );
  if (
    verification.length !== 1 ||
    verification[0].status !== 'completed' ||
    verification[0].conclusion !== 'success'
  ) {
    throw new Error('The relay receipt did not verify this candidate');
  }
  return true;
}

export async function requireReleaseReady(environment = process.env, options = {}) {
  const candidate = requireCandidate(environment);
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = options.timeoutMs ?? RELEASE_READINESS.timeoutSeconds * 1000;
  const deadline = now() + timeoutMs;
  await requireDeployApproval(candidate, environment, options);
  options = {
    ...options,
    signal: globalThis.AbortSignal.timeout(
      Math.max(RELEASE_READINESS.requestTimeoutSeconds * 1000, timeoutMs),
    ),
  };
  while (true) {
    const workflows = await Promise.all(
      RELEASE_READINESS.workflows.map((workflow) =>
        candidateWorkflowState(workflow, candidate, options),
      ),
    );
    if (workflows.every(Boolean)) {
      await requireScanningAccepted(candidate, options);
      if (!options.requireRelay || (await relayVerdictState(candidate, environment, options))) {
        if (options.requireRelay) {
          await verifyRelayCommit(environment.SIGNALING_DEPLOY_URL, candidate.sha, {
            expectedTarget: RELEASE_READINESS.relay.target,
            fetchImpl: options.relayFetchImpl ?? options.fetchImpl,
            attempts: 1,
          });
          await requireScanningAccepted(candidate, options);
        }
        return;
      }
    }
    if (options.noWait || now() >= deadline)
      throw new Error('The candidate did not become release ready before the deadline');
    await sleep(Math.min(RELEASE_READINESS.pollSeconds * 1000, deadline - now()));
  }
}

export async function publishRelayVerdict(environment = process.env, options = {}) {
  const candidate = requireCandidate(environment);
  const runId = environment.GITHUB_RUN_ID;
  if (!/^[1-9][0-9]*$/.test(runId ?? '')) throw new Error('The deployment run is required');
  const server = new URL(environment.GITHUB_SERVER_URL ?? 'https://github.com');
  if (server.protocol !== 'https:' || server.username || server.password) {
    throw new Error('The deployment server is invalid');
  }
  const state = environment.RELAY_DEPLOY_RESULT === 'success' ? 'success' : 'failure';
  await githubJson(`/repos/${candidate.repository}/statuses/${candidate.sha}`, candidate.token, {
    ...options,
    request: {
      method: 'POST',
      body: JSON.stringify({
        state,
        context: RELEASE_READINESS.relay.context,
        description:
          state === 'success'
            ? 'the relay served and verified this commit'
            : 'the relay did not verify this commit',
        target_url: `${server.origin}/${candidate.repository}/actions/runs/${runId}`,
      }),
    },
  });
}

async function loadDeployRuns(repository, token, headSha) {
  const query = new URLSearchParams({
    branch: 'main',
    event: 'push',
    status: 'success',
    per_page: String(RUNS_TO_SCAN),
  });
  const listed = await githubJson(
    `/repos/${repository}/actions/workflows/${DEPLOY_WORKFLOW_FILE}/runs?${query}`,
    token,
  );

  const runs = [];
  for (const run of listed.workflow_runs ?? []) {
    if (run.head_sha === headSha) continue;
    const jobs = await githubJson(
      `/repos/${repository}/actions/runs/${run.id}/jobs?per_page=100`,
      token,
    );
    runs.push({ ...run, jobs: jobs.jobs ?? [] });
  }
  return runs;
}

function commitIsPresent(sha) {
  try {
    execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function changedFilesSince(baseline) {
  return execFileSync('git', ['diff', '--name-only', baseline, 'HEAD'], {
    maxBuffer: GIT_MAX_BUFFER,
    encoding: 'utf8',
  }).split(/\r?\n/);
}

// Measures a surface from the commit it last actually SHIPPED from rather than
// from HEAD^. A commit that lands while CI is red never deploys, so a one-commit
// diff strands it permanently: the next green commit's HEAD^..HEAD does not
// mention the stranded paths. Every unknown answers `true`, not deploying is
// the failure mode that hides, so this errs toward a redundant deploy.
export async function selectShippedSurfaceScope(surface, environment = process.env) {
  const jobName = SURFACE_DEPLOY_JOBS[surface];
  if (!jobName) {
    throw new Error(`Unknown deploy surface ${surface}`);
  }

  const repository = environment.GITHUB_REPOSITORY;
  const token = environment.GITHUB_TOKEN;
  const headSha = environment.GITHUB_SHA;

  if (surface === 'signaling') {
    try {
      const baseline = await readRelayRelease(environment.SIGNALING_DEPLOY_URL, {
        expectedTarget: RELEASE_READINESS.relay.target,
      });
      if (!commitIsPresent(baseline)) return true;
      return classifyDeployScope(changedFilesSince(baseline)).signaling;
    } catch {
      return true;
    }
  }

  if (!repository || !token) {
    log(`${surface}: no repository or token available; deploying.`);
    return true;
  }

  const runs = await loadDeployRuns(repository, token, headSha);
  const baseline = selectSurfaceBaseline(runs, repository, jobName);
  if (!baseline) {
    log(`${surface}: no run has ever deployed this surface; deploying.`);
    return true;
  }
  if (!commitIsPresent(baseline)) {
    log(`${surface}: baseline ${baseline} is not in this checkout; deploying.`);
    return true;
  }

  const files = changedFilesSince(baseline);
  const enabled = classifyDeployScope(files)[surface];
  log(
    `${surface}: baseline ${baseline.slice(0, 9)} → HEAD, ` +
      `${files.filter(Boolean).length} file(s) changed, deploy=${enabled}`,
  );
  return enabled;
}

async function main() {
  if (process.argv.includes('--automatic-deployment')) {
    try {
      console.log(`allowed=${readAutomaticDeploymentIntent() ? 'true' : 'false'}`);
    } catch (error) {
      console.log('allowed=false');
      throw error;
    }
    return;
  }
  if (process.argv.includes('--release-ready')) {
    await requireReleaseReady(process.env, {
      requireRelay: process.argv.includes('--require-relay'),
      noWait: process.argv.includes('--no-wait'),
    });
    console.log('The candidate is release ready');
    return;
  }
  if (process.argv.includes('--release-lanes-ready')) {
    const checked = await requireReleaseLanes();
    console.log(
      checked
        ? 'The Windows lanes passed on this commit'
        : 'The repository is public, so CI runs the Windows lanes on main',
    );
    return;
  }
  if (process.argv.includes('--publish-relay-verdict')) {
    await publishRelayVerdict();
    console.log('The relay verdict was recorded');
    return;
  }
  if (process.argv.includes('--verify-relay')) {
    await verifyRelayCommit(process.env.SIGNALING_DEPLOY_URL, process.env.GITHUB_SHA, {
      expectedTarget: RELEASE_READINESS.relay.target,
    });
    console.log('The relay served and verified the candidate');
    return;
  }
  const completeAt = process.argv.indexOf('--ci-complete');
  if (completeAt !== -1) {
    const workflow = process.argv[completeAt + 1];
    if (!CI_LANES[workflow]) {
      throw new Error(`--ci-complete needs one of: ${Object.keys(CI_LANES).join(', ')}`);
    }
    const errors = ciCompleteErrors(workflow, JSON.parse(process.env.CI_NEEDS ?? 'null'));
    for (const error of errors) console.log(`::error::${error}`);
    if (errors.length) {
      process.exitCode = 1;
      return;
    }
    console.log(`Every selected lane of ${workflow} succeeded.`);
    return;
  }
  const lanesAt = process.argv.indexOf('--ci-lanes');
  if (lanesAt !== -1) {
    const workflow = process.argv[lanesAt + 1];
    if (!CI_LANES[workflow]) {
      throw new Error(`--ci-lanes needs one of: ${Object.keys(CI_LANES).join(', ')}`);
    }
    const { readLaneProofs } = await import('./ci-lane-proof.mjs');
    const decisions = await selectCiLanes(workflow, process.env, { readLaneProofs });
    const summary = ['| Lane | Runs | Measured from | Why |', '| --- | --- | --- | --- |'];
    for (const lane of CI_LANES[workflow]) {
      const decision = decisions.get(lane.id);
      log(`${lane.id}: run=${decision.run} base=${decision.base} (${decision.reason})`);
      summary.push(
        `| ${lane.id} | ${decision.run ? 'yes' : 'no'} | ${decision.base} | ${decision.reason} |`,
      );
    }
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary.join('\n')}\n`);
    }
    console.log(formatCiLaneOutputs(workflow, decisions));
    return;
  }
  const shippedAt = process.argv.indexOf('--shipped');
  if (shippedAt !== -1) {
    const surface = process.argv[shippedAt + 1];
    if (!surface || !SURFACE_DEPLOY_JOBS[surface]) {
      throw new Error(`--shipped needs one of: ${Object.keys(SURFACE_DEPLOY_JOBS).join(', ')}`);
    }
    let enabled = true;
    try {
      enabled = await selectShippedSurfaceScope(surface);
    } catch (error) {
      log(
        `${surface}: baseline selection failed ` +
          `(${error instanceof Error ? error.message : String(error)}); deploying.`,
      );
      enabled = true;
    }
    console.log(`${surface}=${enabled ? 'true' : 'false'}`);
    return;
  }

  const all = process.argv.includes('--all');
  const input = all
    ? ''
    : await new Promise((resolve, reject) => {
        let body = '';
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', (chunk) => {
          body += chunk;
        });
        process.stdin.on('end', () => resolve(body));
        process.stdin.on('error', reject);
      });

  const scope = classifyDeployScope(input.split(/\r?\n/), { all });
  console.log(formatGithubOutputs(scope));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
