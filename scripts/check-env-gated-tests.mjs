#!/usr/bin/env node
/**
 * A test gated on an environment variable that no CI job running it sets is a
 * test that skips in every CI run while the check stays green. It happened
 * twice (the voice cut-off live test and the support conversation live files),
 * so this guard reads every gate from code and every setter from the
 * workflows, and fails on a gate the CI job that runs the file never
 * satisfies, unless scripts/config/env-gated-tests.json declares it.
 *
 * What counts as set for a file: the workflow, job and step env of a step that
 * runs it, names that step's script writes to $GITHUB_ENV or exports, inline
 * `NAME=value cmd` prefixes along the script chain, the runner config's
 * `test.env`, assignments in its setup files, and names the file sets on a
 * child it spawns. Where turbo runs the file, only names turbo's strict env
 * mode passes to that task count; a name dropped there is reported on its own.
 *
 * Static by design: nothing here imports a scanned tree's code or reads its
 * .env files, so it can run against any checkout with --root.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import YAML from 'yaml';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DECLARATIONS_PATH = 'scripts/config/env-gated-tests.json';
export const KNOWN_FLAWS_PATH = 'audit/registers/known-flaws.md';
const WORKFLOW_DIR = '.github/workflows';
const MIN_REASON = 40;
const KINDS = new Set(['local-only', 'pending-ci']);

/**
 * The pending-ci set is closed. These are the exact (variable, file) pairs that
 * were waiting for CI wiring when the guard was written. A pending-ci entry
 * may only cover pairs listed here, so a test written later is wired to CI in
 * the same change or declared local-only with a reason a reviewer can check.
 * Remove pairs as they are wired; never add one.
 */
export const FROZEN_PENDING_CI = {
  AGI_CHAT_FILE_INTAKE_TEST_DATABASE_URL: [
    'apps/web/db/neon/chat-file-intakes-migration.live.test.ts',
    'apps/web/lib/server/chat-file-intake/__tests__/store.live.test.ts',
  ],
  AGI_EARLY_ACCESS_TEST_DATABASE_URL: [
    'apps/web/lib/services/__tests__/free-usage-program.live.test.ts',
  ],
  AGI_FENCE_EDIT_TEST_DATABASE_URL: [
    'apps/web/lib/server/assistant-content-edits.concurrency.live.test.ts',
  ],
  AGI_FIGURE_TEST_PYTHON: [
    'apps/web/lib/e2b/__tests__/python-figure-provenance.integration.test.ts',
  ],
  AGI_LEDGER_0425_TEST_DATABASE_URL: [
    'apps/web/lib/services/__tests__/managed-usage-ledger-service.live.test.ts',
  ],
  AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL: [
    'apps/web/app/api/llm/v1/chat/completions/lib/agent-approval-level.live.test.ts',
    'apps/web/app/api/memory/__tests__/agent-memory-routes.live.test.ts',
    'apps/web/db/neon/agent-bound-runs.live.test.ts',
    'apps/web/db/neon/agent-computer-rules-migration.live.test.ts',
    'apps/web/db/neon/agent-run-task-grants-migration.live.test.ts',
    'apps/web/db/neon/agi-agents-migration.live.test.ts',
    'apps/web/db/neon/cloud-agent-run-superseded-workflow-migration.live.test.ts',
    'apps/web/db/neon/cogs-summary-absorbed-migration.live.test.ts',
    'apps/web/db/neon/cost-event-stopped-outcome-migration.live.test.ts',
    'apps/web/db/neon/github-installation-authority-migration.live.test.ts',
    'apps/web/db/neon/lease-recovery-settles-recorded-spend-migration.live.test.ts',
    'apps/web/db/neon/managed-usage-absorbed-cost-cap-migration.live.test.ts',
    'apps/web/db/neon/managed-usage-concurrent-devices.live.test.ts',
    'apps/web/db/neon/managed-usage-plan-breaker-lock-order.live.test.ts',
    'apps/web/db/neon/managed-usage-queued-shortfall-migration.live.test.ts',
    'apps/web/db/neon/managed-usage-reservations-only-through-admission-migration.live.test.ts',
    'apps/web/db/neon/mandatory-inference-restrictions-migration.live.test.ts',
    'apps/web/db/neon/mobile-push-session-lifetimes.live.test.ts',
    'apps/web/db/neon/provider-cost-events-updated-at-migration.live.test.ts',
    'apps/web/features/admin/services/__tests__/product-metrics.live.test.ts',
    'apps/web/lib/agents/__tests__/agent-stop.live.test.ts',
    'apps/web/lib/agents/__tests__/agent-thread-cards.live.test.ts',
    'apps/web/lib/connectors/__tests__/connect-intent-completed.live.test.ts',
    'apps/web/lib/server/__tests__/rolling-usage-reset.live.test.ts',
    'apps/web/lib/services/__tests__/agent-memory.live.test.ts',
    'apps/web/lib/services/__tests__/agent-notifications.live.test.ts',
    'apps/web/lib/services/__tests__/cloud-agent-approval-claim.live.test.ts',
    'apps/web/lib/services/__tests__/custom-agent-service.live.test.ts',
    'apps/web/lib/services/__tests__/managed-usage-lease-recovery-cost.live.test.ts',
    'apps/web/lib/services/__tests__/managed-usage-ledger-service.live.test.ts',
    'apps/web/lib/services/__tests__/managed-usage-organization-refusal-audit.live.test.ts',
    'apps/web/lib/services/__tests__/seat-funding.live.test.ts',
    'apps/web/lib/services/__tests__/superseded-workflow-spend.live.test.ts',
  ],
  AGI_LEDGER_TEST_DATABASE_URL: [
    'apps/web/db/neon/managed-usage-windows-count-own-spend-migration.live.test.ts',
  ],
  AGI_LIVE_ABSENT_DATABASE_URL: ['apps/web/lib/ads/__tests__/ads-sql.live.test.ts'],
  AGI_ORG_SPEND_TEST_DATABASE_URL: ['apps/web/db/neon/organization-spend-ceiling.live.test.ts'],
  AGI_PLAN_KEYS_TEST_DATABASE_URL: ['apps/web/db/neon/canonical-plan-keys-migration.live.test.ts'],
  AGI_SETTINGS_REGISTRY_TEST_DATABASE_URL: ['apps/web/lib/server/settings-registry.live.test.ts'],
  AGI_STATS_TEST_DATABASE_URL: ['apps/web/features/admin/services/usage-breakdown.db.test.ts'],
  AGI_TEST_LIVE: ['apps/web/lib/connectors/__tests__/directory-connect.live.test.ts'],
  AGI_TEST_LIVE_ACCOUNT_ERASURE: [
    'apps/web/lib/server/__tests__/scheduled-account-erasure.live.test.ts',
  ],
  AGI_TEST_LIVE_ADS: ['apps/web/lib/ads/__tests__/ads-sql.live.test.ts'],
  AGI_TEST_LIVE_MOBILE_IAP: ['apps/web/lib/services/mobile-iap-store-purchases.live.test.ts'],
  AGI_TEST_LIVE_SUPPORT: [
    'apps/web/app/api/stripe-webhook/lib/__tests__/refund-state-events.live.test.ts',
    'apps/web/lib/support/actions/__tests__/conversation-actions.live.test.ts',
    'apps/web/lib/support/actions/__tests__/edge-cases.live.test.ts',
    'apps/web/lib/support/analytics/__tests__/metrics.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/conversation-store.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/edge-cases.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/list-paging.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/retention.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/review.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/service.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/support-erasure.live.test.ts',
    'apps/web/lib/support/tickets/__tests__/case-service.live.test.ts',
    'apps/web/lib/support/tools/__tests__/registry.live.test.ts',
  ],
  AGI_TEST_LIVE_SUPPORT_EXCLUSIVE: ['apps/web/lib/support/tools/__tests__/usage-stop.live.test.ts'],
  AGI_TEST_LIVE_USAGE_PROMOTIONS: [
    'apps/web/lib/services/usage-limit-promotion-service.live.test.ts',
  ],
  AGI_WIPE_TEST_DATABASE_URL: ['scripts/ops/wipe-test-billing.live.test.mjs'],
  CHAT_FILE_PREPARATION_MAX_SIZE_CHECK: [
    'apps/web/lib/server/chat-file-preparation/__tests__/stated-maximum.test.ts',
  ],
  CORPUS_REPORT: ['apps/extension/__tests__/real-control-corpus.test.ts'],
  LIVE_OPENROUTER_CATALOG_CHECK: ['apps/web/lib/services/openrouter-video-catalog.live.test.ts'],
  QA_RENDER_IMAGE_ENVELOPE: [
    'apps/web/features/chat/components/messages/MessageBubble.functionalBlocks.test.tsx',
  ],
};

/**
 * Gates the guard cannot classify (a runtime probe, a value awaited at run time, a variable name
 * chosen at run time, a launcher whose child env it does not read), frozen like FROZEN_PENDING_CI:
 * keyed by file with the number of such sites, closed when the guard was written, and only
 * shrinking. A new unclassified gate fails; rewrite it so its condition reads the environment
 * directly, or make the runtime probe an assertion instead of a skip.
 */
export const FROZEN_UNCLASSIFIED = {
  'apps/desktop/e2e/settings.spec.ts': {
    sites: 4,
    reason: 'test.skip on whether a settings control is visible in the running desktop build',
  },
  'apps/desktop/electron/__tests__/shellSandbox.test.ts': {
    sites: 1,
    reason: 'context.skip when a DNS lookup of example.com fails, a network probe at run time',
  },
  'apps/desktop/wdio/specs/modal-sweep.spec.ts': {
    sites: 2,
    reason: 'returns early when a modal trigger does not exist in the running Tauri window',
  },
  'apps/desktop/wdio/specs/sidebar-navigation.spec.ts': {
    sites: 1,
    reason: 'returns early when the sidebar already shows the project cap, read from the window',
  },
  'apps/desktop/wdio/specs/startup-recovery.spec.ts': {
    sites: 1,
    reason: 'returns early when the normal shell booted, a value read from the window at run time',
  },
  'apps/extension-vscode/src/test/suite/extension.smoke.test.ts': {
    sites: 1,
    reason: 'AGI_VSCODE_E2E_PACKAGED is set by runTests.ts, a launcher whose child env is not read',
  },
  'apps/web/app/api/llm/v1/chat/completions/__tests__/route.openai-compat-dispatch.test.ts': {
    sites: 1,
    reason: 'it.skipIf on hasManagedRoute(model), a route the model registry resolves at run time',
  },
  'apps/web/app/api/llm/v1/chat/completions/lib/request-processor.route-health.test.ts': {
    sites: 1,
    reason: 'describe.skipIf on findAffinityFixture(), a route pair chosen from the route catalog',
  },
  'apps/web/e2e/auth-scene-privacy.spec.ts': {
    sites: 1,
    reason: 'test.skip when the served build does not serve the harness route (routeIsServed)',
  },
  'apps/web/e2e/dev-design-studies.spec.ts': {
    sites: 1,
    reason: 'test.skip when the served build does not serve the study route (routeIsServed)',
  },
  'apps/web/e2e/marketing-mobile-nav.spec.ts': {
    sites: 1,
    reason: 'test.skip when the served build does not serve the marketing route (routeIsServed)',
  },
  'apps/web/e2e/marketing-mount-scroll.spec.ts': {
    sites: 1,
    reason: 'test.skip when the served build does not serve the marketing route (routeIsServed)',
  },
  'apps/web/e2e/marketing-stage-contrast.spec.ts': {
    sites: 1,
    reason: 'test.skip when the served build does not serve the stage route (routeIsServed)',
  },
  'apps/web/e2e/rich-blocks-sticky.spec.ts': {
    sites: 3,
    reason: 'test.skip when the served build does not serve the probe route (openProbe)',
  },
  'apps/web/lib/services/mobile-iap-store-purchases.live.test.ts': {
    sites: 2,
    reason: 'it.skipIf on database constraints read at run time (constraintMentions)',
  },
};

const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const PARSE_HINT =
  /skipIf|runIf|\.skip\b|\bskip\s*:|\.fixme\b|\.each\b|process\.env|import\.meta\.env|node:process/;
// A registration through a custom name (`dbDescribe('...'`, `itIf(flag)('...'`) carries no hint text.
const ALIAS_CALL_HINT =
  /^\s*(?!(?:describe|it|test|suite|bench|expect|vi|console|assert|await|return)\b)[A-Za-z_$][\w$]*(?:\([^()]*\))?\s*\(\s*(?:'[^'\n]*'|"[^"\n]*"|`[^`\n]*`)\s*,\s*(?:async\s*)?(?:\([^()]*\)\s*=>|function\b|\w+\s*=>)/m;
// A spec that only calls a sign-in helper carries no env text of its own.
const HELPER_IMPORT =
  /\bfrom\s+['"][^'"]*(?:harness|helpers?|fixtures?|support|setup|e2e|wdio|__tests__|testing|-env|live)[^'"]*['"]/;
const TEST_BASES = new Set(['describe', 'it', 'test', 'suite', 'bench', 'context']);
const SKIP_CONTEXTS = new Set(['ctx', 't', 'context', 'this', 'task']);
// Every pending-ci entry cites this row, so the frozen pairs cannot outlive it under another row.
export const PENDING_CI_ROW = 'WEB-ENV-GATED-TESTS-UNSET-IN-CI-01';
// The only keys a declaration may carry. An entry holds no date because no key can hold one: an
// expiry, target or revisit key fails here, so no entry turns into a check that fails on a
// calendar day whatever anyone changed. The guard reads no clock and scans no prose for dates.
const ENTRY_KEYS = new Set(['kind', 'row', 'variables', 'files', 'reason']);
const TOP_KEYS = new Set(['_description', 'entries']);
const FRAMEWORK_PREFIXES = [
  ['next', 'NEXT_PUBLIC_*'],
  ['vite', 'VITE_*'],
  ['expo', 'EXPO_PUBLIC_*'],
  ['react-scripts', 'REACT_APP_*'],
];
// Set by the GitHub runner in every job (docs: "Default environment variables").
const RUNNER_DEFAULTS = [
  'CI',
  'GITHUB_ACTIONS',
  'GITHUB_ACTION',
  'GITHUB_ACTOR',
  'GITHUB_BASE_REF',
  'GITHUB_EVENT_NAME',
  'GITHUB_EVENT_PATH',
  'GITHUB_HEAD_REF',
  'GITHUB_JOB',
  'GITHUB_REF',
  'GITHUB_REF_NAME',
  'GITHUB_REPOSITORY',
  'GITHUB_RUN_ID',
  'GITHUB_RUN_NUMBER',
  'GITHUB_SERVER_URL',
  'GITHUB_SHA',
  'GITHUB_WORKFLOW',
  'GITHUB_WORKSPACE',
  'RUNNER_ARCH',
  'RUNNER_OS',
  'RUNNER_TEMP',
  'RUNNER_TOOL_CACHE',
  'HOME',
  'PATH',
];
const VITEST_DEFAULT_INCLUDE = ['**/*.{test,spec}.?(c|m)[jt]s?(x)'];
const VITEST_DEFAULT_EXCLUDE = ['**/node_modules/**', '**/.git/**'];
const PLAYWRIGHT_DEFAULT_MATCH = ['**/*.@(spec|test).?(c|m)[jt]s?(x)'];
const JEST_DEFAULT_MATCH = [
  '**/__tests__/**/*.?([mc])[jt]s?(x)',
  '**/?(*.)+(spec|test).?([mc])[jt]s?(x)',
];
const NODE_TEST_DEFAULT = ['**/*.test.{cjs,mjs,js}', '**/test/**/*.{cjs,mjs,js}'];

// ---------------------------------------------------------------------------
// Files

function posix(p) {
  return p.split(path.sep).join('/');
}

export function listFiles(root) {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '-c', '-o', '--exclude-standard'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 256 * 1024 * 1024,
    });
    return [...new Set(out.split('\0').filter(Boolean))]
      .filter((file) => !/(^|\/)node_modules\//.test(file))
      .filter((file) => fs.existsSync(path.join(root, file)))
      .sort();
  } catch {
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        const rel = dir ? `${dir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(rel);
        else files.push(rel);
      }
    };
    walk('');
    return files.sort();
  }
}

function readText(root, rel) {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf8');
  } catch {
    return null;
  }
}

function readJson(root, rel) {
  const text = readText(root, rel);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function globMatch(rel, pattern) {
  let normal = pattern.replace(/^\.\//, '');
  if (normal.endsWith('/')) normal += '**';
  if (!normal.includes('/') && !normal.startsWith('**')) {
    return path.posix.matchesGlob(rel, normal) || path.posix.matchesGlob(rel, `**/${normal}`);
  }
  return path.posix.matchesGlob(rel, normal);
}

function underDir(file, dir) {
  return dir === '' || dir === '.' ? true : file.startsWith(`${dir}/`);
}

function relTo(file, dir) {
  return dir === '' || dir === '.' ? file : file.slice(dir.length + 1);
}

// ---------------------------------------------------------------------------
// TypeScript modules and the abstract evaluator for gate conditions

const UNDEF = Object.freeze({ k: 'undef' });
const UNKNOWN = Object.freeze({ k: 'unknown' });
const TRUTHY = Object.freeze({ k: 'truthy' });
const FALSY = Object.freeze({ k: 'falsy' });
const THROWS = Object.freeze({ k: 'throws' });
const TESTFN = Object.freeze({ k: 'testfn' });
const SKIPFN = Object.freeze({ k: 'skipfn' });
const MAYBESKIP = Object.freeze({ k: 'maybeskip' });
const str = (v) => ({ k: 'str', v });
const bool = (v) => ({ k: 'bool', v });
const num = (v) => ({ k: 'num', v });

function truth(value) {
  switch (value.k) {
    case 'undef':
    case 'falsy':
      return false;
    case 'truthy':
    case 'fn':
    case 'testfn':
    case 'skipfn':
      return true;
    case 'str':
      return value.v === null ? true : value.v !== '';
    case 'bool':
      return value.v;
    case 'num':
      return value.v === null ? null : value.v !== 0;
    default:
      return null;
  }
}

function primitive(value) {
  if (value.k === 'undef') return { ok: true, v: undefined };
  if ((value.k === 'str' || value.k === 'num') && value.v !== null) return { ok: true, v: value.v };
  if (value.k === 'bool') return { ok: true, v: value.v };
  return { ok: false };
}

function scriptKind(file) {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (file.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (/\.[cm]?js$/.test(file)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

const RESOLVE_EXTENSIONS = ['', '.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx'];

class ModuleGraph {
  constructor(root, packages = new Map()) {
    this.root = root;
    this.modules = new Map();
    this.tsconfigs = new Map();
    this.byName = new Map();
    for (const [dir, manifest] of packages)
      if (manifest.name && dir !== '') this.byName.set(manifest.name, { dir, manifest });
  }

  /** A workspace package import resolved to its source entry, or null. */
  workspaceCandidates(specifier) {
    const parts = specifier.split('/');
    const name = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
    const pkg = this.byName.get(name);
    if (!pkg) return null;
    const sub = specifier.slice(name.length);
    const key = sub === '' ? '.' : `.${sub}`;
    const out = [];
    const pick = (value) => {
      if (typeof value === 'string') out.push(value);
      else if (value && typeof value === 'object') {
        for (const k of ['source', 'types', 'import', 'default', 'require', 'node']) pick(value[k]);
      }
    };
    const exportsField = pkg.manifest.exports;
    if (typeof exportsField === 'string' && key === '.') pick(exportsField);
    else if (exportsField && typeof exportsField === 'object') pick(exportsField[key]);
    if (key === '.') {
      pick(pkg.manifest.types);
      pick(pkg.manifest.main);
      out.push('src/index.ts', 'index.ts');
    } else out.push(`src${sub}`, sub.slice(1));
    return out.flatMap((target) => {
      const joined = path.posix.normalize(path.posix.join(pkg.dir, target));
      return [joined, joined.replace('/dist/', '/src/').replace(/\.d\.ts$/, '.ts')];
    });
  }

  /** True when a specifier names something outside this checkout (a builtin or a registry package). */
  isExternal(fromRel, specifier) {
    if (specifier.startsWith('.')) return false;
    if (this.workspaceCandidates(specifier)) return false;
    const { paths } = this.tsPaths(fromRel);
    return !Object.keys(paths).some((pattern) => {
      const star = pattern.indexOf('*');
      return star === -1 ? specifier === pattern : specifier.startsWith(pattern.slice(0, star));
    });
  }

  load(rel) {
    if (this.modules.has(rel)) return this.modules.get(rel);
    const text = readText(this.root, rel);
    if (text === null) {
      this.modules.set(rel, null);
      return null;
    }
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, scriptKind(rel));
    const assigned = new Set();
    const visit = (node) => {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
        ts.isIdentifier(node.left)
      ) {
        assigned.add(node.left.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    const mod = { rel, sf, text, assigned };
    this.modules.set(rel, mod);
    return mod;
  }

  tsPaths(fromRel) {
    let dir = path.posix.dirname(fromRel);
    for (;;) {
      const candidate = dir === '.' ? 'tsconfig.json' : `${dir}/tsconfig.json`;
      if (this.tsconfigs.has(candidate)) return this.tsconfigs.get(candidate);
      const text = readText(this.root, candidate);
      if (text !== null) {
        const parsed = ts.parseConfigFileTextToJson(candidate, text).config ?? {};
        const options = parsed.compilerOptions ?? {};
        const base = path.posix.join(dir === '.' ? '' : dir, options.baseUrl ?? '.');
        const info = { base, paths: options.paths ?? {} };
        this.tsconfigs.set(candidate, info);
        return info;
      }
      if (dir === '.' || dir === '') return { base: '', paths: {} };
      dir = path.posix.dirname(dir);
    }
  }

  resolve(fromRel, specifier) {
    const key = `${path.posix.dirname(fromRel)}\u0000${specifier}`;
    if (!this.resolved) this.resolved = new Map();
    if (!this.resolved.has(key)) this.resolved.set(key, this.resolveUncached(fromRel, specifier));
    return this.resolved.get(key);
  }

  resolveUncached(fromRel, specifier) {
    const candidates = [];
    if (specifier.startsWith('.')) {
      candidates.push(
        path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), specifier)),
      );
    } else if (this.workspaceCandidates(specifier)) {
      candidates.push(...this.workspaceCandidates(specifier));
    } else {
      const { base, paths } = this.tsPaths(fromRel);
      for (const [pattern, targets] of Object.entries(paths)) {
        const star = pattern.indexOf('*');
        if (star === -1 ? specifier !== pattern : !specifier.startsWith(pattern.slice(0, star)))
          continue;
        const rest = star === -1 ? '' : specifier.slice(star);
        for (const target of targets) {
          candidates.push(path.posix.normalize(path.posix.join(base, target.replace('*', rest))));
        }
      }
    }
    for (const candidate of candidates) {
      const stripped = candidate.replace(/\.(?:[cm]?js|jsx)$/, '');
      for (const stem of [candidate, stripped]) {
        for (const ext of RESOLVE_EXTENSIONS) {
          const file = `${stem}${ext}`;
          if (
            fs.existsSync(path.join(this.root, file)) &&
            fs.statSync(path.join(this.root, file)).isFile()
          ) {
            return file;
          }
        }
        for (const ext of RESOLVE_EXTENSIONS.slice(1)) {
          const file = `${stem}/index${ext}`;
          if (fs.existsSync(path.join(this.root, file))) return file;
        }
      }
    }
    return null;
  }
}

function stripWrappers(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isAwaitExpression(current) ||
      (ts.isSatisfiesExpression && ts.isSatisfiesExpression(current)))
  ) {
    current = current.expression;
  }
  return current;
}

const ENV_ALIAS = new WeakMap();

/**
 * An identifier that names process.env: `import { env } from 'node:process'`,
 * `const e = process.env` or `const { env } = process`.
 */
function isEnvAlias(id) {
  if (ENV_ALIAS.has(id)) return ENV_ALIAS.get(id);
  ENV_ALIAS.set(id, false);
  let result = false;
  const found = findDeclaration(id, id.text);
  if (found?.kind === 'import')
    result =
      (found.spec === 'node:process' || found.spec === 'process') && found.exportName === 'env';
  else if (found?.kind === 'var' && found.declaration.initializer) {
    const init = stripWrappers(found.declaration.initializer);
    if (ts.isIdentifier(found.declaration.name)) result = isProcessEnv(init);
    else if (ts.isObjectBindingPattern(found.declaration.name)) {
      const element = found.id.parent;
      const prop =
        element.propertyName && ts.isIdentifier(element.propertyName)
          ? element.propertyName.text
          : found.id.text;
      result = prop === 'env' && ts.isIdentifier(init) && init.text === 'process';
    }
  }
  ENV_ALIAS.set(id, result);
  return result;
}

function isProcessEnv(node) {
  const n = stripWrappers(node);
  if (n && ts.isIdentifier(n) && n.text !== 'process' && n.text !== 'undefined')
    return isEnvAlias(n);
  if (ts.isPropertyAccessExpression(n) && n.name.text === 'env') {
    const base = stripWrappers(n.expression);
    if (ts.isIdentifier(base) && base.text === 'process') return true;
    if (ts.isMetaProperty(base)) return true;
    if (ts.isPropertyAccessExpression(base) && base.name.text === 'process') {
      const g = stripWrappers(base.expression);
      return ts.isIdentifier(g) && (g.text === 'globalThis' || g.text === 'global');
    }
  }
  return false;
}

function isAsync(node) {
  return Boolean(
    node &&
    ts.isFunctionLike(node) &&
    node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword),
  );
}

function bindingNames(name, out = []) {
  if (ts.isIdentifier(name)) out.push(name);
  else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) bindingNames(element.name, out);
    }
  }
  return out;
}

/** Nearest declaration of `name` visible from `node`, or null. */
function findDeclaration(node, name) {
  let current = node;
  while (current) {
    const statements =
      ts.isSourceFile(current) ||
      ts.isBlock(current) ||
      ts.isModuleBlock(current) ||
      ts.isCaseClause(current)
        ? current.statements
        : null;
    if (statements) {
      for (const statement of statements) {
        if (ts.isVariableStatement(statement)) {
          for (const declaration of statement.declarationList.declarations) {
            for (const id of bindingNames(declaration.name)) {
              if (id.text === name) return { kind: 'var', declaration, id, statement };
            }
          }
        } else if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) {
          return { kind: 'function', node: statement };
        } else if (ts.isClassDeclaration(statement) && statement.name?.text === name) {
          return { kind: 'class', node: statement };
        } else if (ts.isImportDeclaration(statement) && statement.importClause) {
          const clause = statement.importClause;
          const spec = statement.moduleSpecifier.text;
          if (clause.name?.text === name) return { kind: 'import', spec, exportName: 'default' };
          const bindings = clause.namedBindings;
          if (bindings && ts.isNamespaceImport(bindings) && bindings.name.text === name) {
            return { kind: 'import', spec, exportName: '*' };
          }
          if (bindings && ts.isNamedImports(bindings)) {
            for (const element of bindings.elements) {
              if (element.name.text === name) {
                return {
                  kind: 'import',
                  spec,
                  exportName: (element.propertyName ?? element.name).text,
                };
              }
            }
          }
        }
      }
    }
    if (ts.isFunctionLike(current) && current.parameters) {
      for (const parameter of current.parameters) {
        for (const id of bindingNames(parameter.name)) {
          if (id.text === name) return { kind: 'param', parameter, fn: current };
        }
      }
    }
    if ((ts.isForOfStatement(current) || ts.isForInStatement(current)) && current.initializer) {
      const init = current.initializer;
      if (ts.isVariableDeclarationList(init)) {
        for (const declaration of init.declarations) {
          for (const id of bindingNames(declaration.name)) {
            if (id.text === name) return { kind: 'loop' };
          }
        }
      }
    }
    current = current.parent;
  }
  return null;
}

/** Top-level export of a module by name: a declaration result as findDeclaration returns. */
function findExport(mod, exportName) {
  for (const statement of mod.sf.statements) {
    if (ts.isExportDeclaration(statement)) {
      if (!statement.exportClause && statement.moduleSpecifier) {
        continue;
      }
      if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          if (element.name.text !== exportName) continue;
          const local = (element.propertyName ?? element.name).text;
          if (statement.moduleSpecifier) {
            return { kind: 'import', spec: statement.moduleSpecifier.text, exportName: local };
          }
          return findDeclaration(mod.sf, local);
        }
      }
    }
    if (ts.isExportAssignment(statement) && exportName === 'default') {
      return { kind: 'expr', node: statement.expression };
    }
  }
  const local = findDeclaration(mod.sf, exportName);
  if (local) return local;
  const specs = mod.sf.statements
    .filter((s) => ts.isExportDeclaration(s) && !s.exportClause && s.moduleSpecifier)
    .map((s) => s.moduleSpecifier.text);
  return specs.length > 0 ? { kind: 'star', specs, exportName } : null;
}

class Analyzer {
  constructor(graph) {
    this.graph = graph;
  }

  /**
   * Follow an import or a star re-export to the declaration it names:
   * { found, mod } or { external } or { missing }.
   */
  resolveImport(found, mod, depth = 0) {
    if (depth > 12) return { missing: true };
    const specs = found.kind === 'star' ? found.specs : [found.spec];
    let missing = false;
    for (const spec of specs) {
      const target = this.graph.resolve(mod.rel, spec);
      const targetMod = target ? this.graph.load(target) : null;
      if (!targetMod) {
        if (!this.graph.isExternal(mod.rel, spec)) missing = true;
        continue;
      }
      if (found.exportName === '*') return { namespace: true };
      const exported = findExport(targetMod, found.exportName);
      if (!exported) continue;
      if (exported.kind === 'import' || exported.kind === 'star') {
        const inner = this.resolveImport(exported, targetMod, depth + 1);
        if (inner.found || inner.namespace) return inner;
        if (inner.missing) missing = true;
        continue;
      }
      return { found: exported, mod: targetMod };
    }
    return missing ? { missing: true } : { external: true };
  }

  /**
   * Every environment name an expression can read, following local bindings,
   * function bodies and imports from modules in this checkout. `unresolved`
   * collects what the walk could not follow; `dynamic` is set when a name is
   * chosen at run time.
   */
  deps(
    node,
    mod,
    acc = {
      names: new Set(),
      unresolved: new Set(),
      dynamic: false,
      truncated: false,
      seen: new Set(),
    },
  ) {
    const walk = (n, m) => {
      if (!n) return;
      if (ts.isPropertyAccessExpression(n) && isProcessEnv(n.expression)) {
        acc.names.add(n.name.text);
        return;
      }
      if (ts.isElementAccessExpression(n) && isProcessEnv(n.expression)) {
        const arg = stripWrappers(n.argumentExpression);
        if (ts.isStringLiteralLike(arg)) acc.names.add(arg.text);
        else {
          const value = this.evaluate(arg, m, new Map(), {
            env: new Map(),
            depth: 0,
            memo: new Map(),
          });
          if (value.k === 'str' && value.v !== null) acc.names.add(value.v);
          else acc.dynamic = true;
        }
        return;
      }
      if (ts.isIdentifier(n)) {
        const parent = n.parent;
        if (parent && ts.isPropertyAccessExpression(parent) && parent.name === n) return;
        if (parent && ts.isPropertyAssignment(parent) && parent.name === n) return;
        this.followIdentifier(n, m, acc, walk);
        return;
      }
      // A value awaited at run time is the code under test, not a gate on the environment.
      if (ts.isAwaitExpression(n)) {
        acc.truncated = true;
        return;
      }
      if (ts.isFunctionLike(n) && n !== node) {
        ts.forEachChild(n, (child) => walk(child, m));
        return;
      }
      ts.forEachChild(n, (child) => walk(child, m));
    };
    walk(node, mod);
    return acc;
  }

  followIdentifier(id, mod, acc, walk) {
    const name = id.text;
    if (name === 'undefined' || name === 'process') return;
    const key = `${mod.rel}:${name}:${id.pos}`;
    const found = findDeclaration(id, name);
    this.followDeclaration(found, mod, acc, walk, key, name);
  }

  followDeclaration(found, mod, acc, walk, key, name) {
    if (!found) return;
    const seenKey = `${mod.rel}:${found.kind}:${found.declaration?.pos ?? found.node?.pos ?? found.spec ?? name}:${found.exportName ?? ''}`;
    if (acc.seen.has(seenKey)) return;
    acc.seen.add(seenKey);
    if (found.kind === 'var') {
      const { declaration, id } = found;
      if (
        !ts.isIdentifier(declaration.name) &&
        declaration.initializer &&
        isProcessEnv(declaration.initializer)
      ) {
        const element = id.parent;
        const prop =
          element.propertyName && ts.isIdentifier(element.propertyName)
            ? element.propertyName.text
            : id.text;
        acc.names.add(prop);
        if (element.initializer) walk(element.initializer, mod);
        return;
      }
      if (declaration.initializer && isAsync(stripWrappers(declaration.initializer)))
        acc.truncated = true;
      else if (declaration.initializer) {
        walk(declaration.initializer, mod);
      }
      return;
    }
    if (found.kind === 'function') {
      if (!isAsync(found.node)) walk(found.node.body, mod);
      else acc.truncated = true;
      return;
    }
    if (found.kind === 'expr') {
      walk(found.node, mod);
      return;
    }
    if (found.kind === 'class') {
      // A static field read as Class.field: its initializer is what a gate reads.
      for (const member of found.node.members) {
        if (
          ts.isPropertyDeclaration(member) &&
          member.initializer &&
          member.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)
        )
          walk(member.initializer, mod);
      }
      return;
    }
    if (found.kind === 'import' || found.kind === 'star') {
      const resolved = this.resolveImport(found, mod);
      if (resolved.missing)
        acc.unresolved.add(`${name} from '${found.spec ?? found.specs.join("', '")}'`);
      if (resolved.found)
        this.followDeclaration(resolved.found, resolved.mod, acc, walk, key, found.exportName);
    }
  }

  /** Abstract value of an expression under `env` (name -> value or undefined). */
  evaluate(node, mod, bindings, ctx) {
    const n = stripWrappers(node);
    if (!n) return UNKNOWN;
    if (ctx.depth > 40) return UNKNOWN;
    ctx.depth += 1;
    try {
      return this.evaluateInner(n, mod, bindings, ctx);
    } finally {
      ctx.depth -= 1;
    }
  }

  envValue(name, ctx) {
    ctx.read?.add(name);
    if (!ctx.env.has(name)) return UNDEF;
    const value = ctx.env.get(name);
    return value === null ? str(null) : str(value);
  }

  evaluateInner(n, mod, bindings, ctx) {
    if (ts.isStringLiteralLike(n)) return str(n.text);
    if (ts.isNumericLiteral(n)) return num(Number(n.text));
    if (n.kind === ts.SyntaxKind.TrueKeyword) return bool(true);
    if (n.kind === ts.SyntaxKind.FalseKeyword) return bool(false);
    if (n.kind === ts.SyntaxKind.NullKeyword) return UNDEF;
    if (ts.isTemplateExpression(n)) {
      let out = n.head.text;
      for (const span of n.templateSpans) {
        const value = primitive(this.evaluate(span.expression, mod, bindings, ctx));
        if (!value.ok)
          return n.head.text || n.templateSpans.some((s) => s.literal.text) ? TRUTHY : UNKNOWN;
        out += String(value.v) + span.literal.text;
      }
      return str(out);
    }
    if (ts.isPropertyAccessExpression(n) && isProcessEnv(n.expression))
      return this.envValue(n.name.text, ctx);
    if (ts.isElementAccessExpression(n) && isProcessEnv(n.expression)) {
      const key = this.evaluate(n.argumentExpression, mod, bindings, ctx);
      return key.k === 'str' && key.v !== null ? this.envValue(key.v, ctx) : UNKNOWN;
    }
    if (ts.isPrefixUnaryExpression(n)) {
      const operand = this.evaluate(n.operand, mod, bindings, ctx);
      if (n.operator === ts.SyntaxKind.ExclamationToken) {
        if (operand.k === 'throws') return THROWS;
        const t = truth(operand);
        return t === null ? UNKNOWN : bool(!t);
      }
      return UNKNOWN;
    }
    if (ts.isTypeOfExpression(n)) {
      const operand = this.evaluate(n.expression, mod, bindings, ctx);
      if (operand.k === 'undef') return str('undefined');
      if (operand.k === 'str') return str('string');
      if (operand.k === 'bool') return str('boolean');
      if (operand.k === 'num') return str('number');
      return UNKNOWN;
    }
    if (ts.isConditionalExpression(n)) {
      const t = truth(this.evaluate(n.condition, mod, bindings, ctx));
      if (t === true) return this.evaluate(n.whenTrue, mod, bindings, ctx);
      if (t === false) return this.evaluate(n.whenFalse, mod, bindings, ctx);
      // An undecided choice between a test function and its skip is still a skip gate.
      const kinds = new Set(
        [n.whenTrue, n.whenFalse].map((b) => this.evaluate(b, mod, bindings, ctx).k),
      );
      if (kinds.has('testfn') && kinds.has('skipfn')) return MAYBESKIP;
      return UNKNOWN;
    }
    if (ts.isBinaryExpression(n)) return this.evaluateBinary(n, mod, bindings, ctx);
    if (ts.isIdentifier(n)) return this.evaluateIdentifier(n, mod, bindings, ctx);
    if (ts.isPropertyAccessExpression(n)) {
      const base = this.evaluate(n.expression, mod, bindings, ctx);
      const name = n.name.text;
      if (base.k === 'undef') return n.questionDotToken ? UNDEF : THROWS;
      if (base.k === 'class') {
        const member = base.node.members.find(
          (m) =>
            ts.isPropertyDeclaration(m) &&
            m.name &&
            ts.isIdentifier(m.name) &&
            m.name.text === name &&
            m.modifiers?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword),
        );
        return member?.initializer
          ? this.evaluate(member.initializer, base.mod, new Map(), ctx)
          : UNKNOWN;
      }
      if (base.k === 'testfn') {
        if (['skip', 'todo', 'fixme'].includes(name)) return SKIPFN;
        if (['only', 'concurrent', 'sequential', 'serial', 'parallel', 'fails'].includes(name))
          return TESTFN;
        return UNKNOWN;
      }
      if (name === 'length' && base.k === 'str') return num(base.v === null ? null : base.v.length);
      if (name === 'length' && base.k === 'arr') return num(base.items.length);
      if (base.k === 'str' || base.k === 'arr' || base.k === 'regex')
        return { k: 'method', base, name };
      return UNKNOWN;
    }
    if (ts.isCallExpression(n)) return this.evaluateCall(n, mod, bindings, ctx);
    if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) return { k: 'fn', node: n, mod };
    if (ts.isRegularExpressionLiteral(n)) return { k: 'regex', regex: regexFrom(n.text) };
    if (ts.isArrayLiteralExpression(n) && n.elements.length <= 32) {
      const items = [];
      for (const element of n.elements) {
        if (!ts.isSpreadElement(element)) {
          items.push(this.evaluate(element, mod, bindings, ctx));
          continue;
        }
        const spread = this.evaluate(element.expression, mod, bindings, ctx);
        if (spread.k !== 'arr') return UNKNOWN;
        items.push(...spread.items);
      }
      return { k: 'arr', items };
    }
    return UNKNOWN;
  }

  evaluateBinary(n, mod, bindings, ctx) {
    const op = n.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
      const left = this.evaluate(n.left, mod, bindings, ctx);
      if (left.k === 'throws') return THROWS;
      const t = truth(left);
      if (t === false) return left;
      const right = this.evaluate(n.right, mod, bindings, ctx);
      if (t === true) return right;
      return truth(right) === false ? FALSY : UNKNOWN;
    }
    if (op === ts.SyntaxKind.BarBarToken) {
      const left = this.evaluate(n.left, mod, bindings, ctx);
      if (left.k === 'throws') return THROWS;
      const t = truth(left);
      if (t === true) return left;
      const right = this.evaluate(n.right, mod, bindings, ctx);
      if (t === false) return right;
      return truth(right) === true ? TRUTHY : UNKNOWN;
    }
    const ordering = {
      [ts.SyntaxKind.GreaterThanToken]: (a, b) => a > b,
      [ts.SyntaxKind.GreaterThanEqualsToken]: (a, b) => a >= b,
      [ts.SyntaxKind.LessThanToken]: (a, b) => a < b,
      [ts.SyntaxKind.LessThanEqualsToken]: (a, b) => a <= b,
    }[op];
    if (ordering) {
      const a = primitive(this.evaluate(n.left, mod, bindings, ctx));
      const b = primitive(this.evaluate(n.right, mod, bindings, ctx));
      return a.ok && b.ok && typeof a.v === 'number' && typeof b.v === 'number'
        ? bool(ordering(a.v, b.v))
        : UNKNOWN;
    }
    if (op === ts.SyntaxKind.QuestionQuestionToken) {
      const left = this.evaluate(n.left, mod, bindings, ctx);
      if (left.k === 'undef') return this.evaluate(n.right, mod, bindings, ctx);
      if (left.k === 'str' || left.k === 'bool' || left.k === 'num') return left;
      return UNKNOWN;
    }
    const equality = {
      [ts.SyntaxKind.EqualsEqualsEqualsToken]: [true, true],
      [ts.SyntaxKind.ExclamationEqualsEqualsToken]: [false, true],
      [ts.SyntaxKind.EqualsEqualsToken]: [true, false],
      [ts.SyntaxKind.ExclamationEqualsToken]: [false, false],
    }[op];
    if (equality) {
      const [positive, strict] = equality;
      const left = this.evaluate(n.left, mod, bindings, ctx);
      const right = this.evaluate(n.right, mod, bindings, ctx);
      const a = primitive(left);
      const b = primitive(right);
      let result = null;
      if (a.ok && b.ok) {
        // eslint-disable-next-line eqeqeq
        result = strict ? a.v === b.v : a.v == b.v;
      } else if (
        (left.k === 'str' && left.v === null && b.ok && b.v === undefined) ||
        (right.k === 'str' && right.v === null && a.ok && a.v === undefined)
      ) {
        result = false;
      }
      if (result === null) return UNKNOWN;
      return bool(positive ? result : !result);
    }
    return UNKNOWN;
  }

  evaluateIdentifier(n, mod, bindings, ctx) {
    if (n.text === 'undefined') return UNDEF;
    const found = findDeclaration(n, n.text);
    // describe/it/test as a value: a global, or imported from the runner or a fixtures module.
    if (TEST_BASES.has(n.text) && (!found || found.kind === 'import' || found.kind === 'star'))
      return TESTFN;
    return this.evaluateDeclaration(found, mod, bindings, ctx);
  }

  evaluateDeclaration(found, mod, bindings, ctx) {
    if (!found) return UNKNOWN;
    if (found.kind === 'param') {
      return bindings.has(found.parameter) ? bindings.get(found.parameter) : UNKNOWN;
    }
    if (found.kind === 'function') return { k: 'fn', node: found.node, mod };
    if (found.kind === 'class') return { k: 'class', node: found.node, mod };
    if (found.kind === 'expr') return this.evaluate(found.node, mod, bindings, ctx);
    if (found.kind === 'var') {
      const { declaration, id, statement } = found;
      const isLet = statement && !(statement.declarationList.flags & ts.NodeFlags.Const);
      if (isLet && mod.assigned.has(id.text)) return UNKNOWN;
      if (!declaration.initializer) return UNKNOWN;
      if (!ts.isIdentifier(declaration.name)) {
        if (isProcessEnv(declaration.initializer)) {
          const element = id.parent;
          const prop =
            element.propertyName && ts.isIdentifier(element.propertyName)
              ? element.propertyName.text
              : id.text;
          const value = this.envValue(prop, ctx);
          if (value.k === 'undef' && element.initializer)
            return this.evaluate(element.initializer, mod, bindings, ctx);
          return value;
        }
        return UNKNOWN;
      }
      const memoKey = declaration;
      if (ctx.memo.has(memoKey) && bindings.size === 0) return ctx.memo.get(memoKey);
      ctx.memo.set(memoKey, UNKNOWN);
      const value = this.evaluate(declaration.initializer, mod, bindings, ctx);
      if (bindings.size === 0) ctx.memo.set(memoKey, value);
      return value;
    }
    if (found.kind === 'import' || found.kind === 'star') {
      const resolved = this.resolveImport(found, mod);
      // Following a helper's calls stays inside test trees; product code is what the test checks.
      if (
        ctx.followCalls &&
        resolved.found &&
        !HELPER_TREE.test(resolved.mod.rel) &&
        !TEST_FILE.test(resolved.mod.rel)
      ) {
        return UNKNOWN;
      }
      return resolved.found
        ? this.evaluateDeclaration(resolved.found, resolved.mod, new Map(), ctx)
        : UNKNOWN;
    }
    return UNKNOWN;
  }

  evaluateCall(n, mod, bindings, ctx) {
    const callee = stripWrappers(n.expression);
    const args = n.arguments.map((arg) => this.evaluate(arg, mod, bindings, ctx));
    if (args.some((arg) => arg.k === 'throws')) return THROWS;
    if (ts.isIdentifier(callee)) {
      if (callee.text === 'Boolean') {
        const t = args[0] ? truth(args[0]) : false;
        return t === null ? UNKNOWN : bool(t);
      }
      if (callee.text === 'String') {
        const p = args[0] ? primitive(args[0]) : { ok: true, v: '' };
        return p.ok ? str(String(p.v)) : args[0]?.k === 'str' ? args[0] : UNKNOWN;
      }
      if (callee.text === 'Number') return num(null);
    }
    if (
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === 'test' &&
      ts.isRegularExpressionLiteral(stripWrappers(callee.expression))
    ) {
      const literal = stripWrappers(callee.expression).text;
      const p = args[0] ? primitive(args[0]) : { ok: true, v: undefined };
      if (!p.ok) return args[0]?.k === 'str' ? UNKNOWN : UNKNOWN;
      const match = /^\/(.*)\/([a-z]*)$/s.exec(literal);
      try {
        return bool(new RegExp(match[1], match[2]).test(String(p.v)));
      } catch {
        return UNKNOWN;
      }
    }
    const target = this.evaluate(callee, mod, bindings, ctx);
    if (target.k === 'throws') return THROWS;
    if (target.k === 'undef') return n.questionDotToken ? UNDEF : THROWS;
    if (target.k === 'method' && target.base.k === 'regex') {
      if (target.name !== 'test' || !target.base.regex) return UNKNOWN;
      const p = args[0] ? primitive(args[0]) : { ok: true, v: undefined };
      if (!p.ok) return UNKNOWN;
      target.base.regex.lastIndex = 0;
      return bool(target.base.regex.test(String(p.v)));
    }
    if (target.k === 'method' && target.base.k === 'arr') {
      const { items } = target.base;
      if ((target.name === 'some' || target.name === 'every') && args[0]?.k === 'fn') {
        const results = items.map((item) => truth(this.invoke(args[0], [item], ctx)));
        if (target.name === 'some') {
          if (results.includes(true)) return bool(true);
          return results.every((r) => r === false) ? bool(false) : UNKNOWN;
        }
        if (results.includes(false)) return bool(false);
        return results.every((r) => r === true) ? bool(true) : UNKNOWN;
      }
      if (target.name === 'includes' && args[0]) {
        const needle = primitive(args[0]);
        const values = items.map(primitive);
        if (!needle.ok || values.some((v) => !v.ok)) return UNKNOWN;
        return bool(values.some((v) => v.v === needle.v));
      }
      return UNKNOWN;
    }
    if (target.k === 'method') {
      const base = target.base;
      const arg = args[0] ? primitive(args[0]) : { ok: true, v: undefined };
      if (['trim', 'toLowerCase', 'toUpperCase', 'trimStart', 'trimEnd'].includes(target.name)) {
        return base.v === null ? str(null) : str(base.v[target.name]());
      }
      if (['startsWith', 'endsWith', 'includes'].includes(target.name)) {
        if (base.v === null || !arg.ok) return UNKNOWN;
        return bool(base.v[target.name](String(arg.v)));
      }
      return UNKNOWN;
    }
    if (target.k === 'fn') return this.invoke(target, args, ctx);
    return UNKNOWN;
  }

  invoke(fnValue, args, ctx) {
    if (ctx.calls === undefined) ctx.calls = 0;
    if (ctx.calls > 200) return UNKNOWN;
    ctx.calls += 1;
    const { node, mod } = fnValue;
    const bindings = new Map();
    node.parameters.forEach((parameter, index) => {
      let value = args[index] ?? UNDEF;
      if (value.k === 'undef' && parameter.initializer)
        value = this.evaluate(parameter.initializer, mod, bindings, ctx);
      bindings.set(parameter, value);
    });
    if (!node.body) return UNKNOWN;
    if (!ts.isBlock(node.body)) return this.evaluate(node.body, mod, bindings, ctx);
    return this.runStatements(node.body.statements, mod, bindings, ctx) ?? UNDEF;
  }

  /** Returns the function's result, or undefined when the block falls through. */
  runStatements(statements, mod, bindings, ctx) {
    for (const statement of statements) {
      if (ts.isReturnStatement(statement)) {
        return statement.expression
          ? this.evaluate(statement.expression, mod, bindings, ctx)
          : UNDEF;
      }
      if (ts.isThrowStatement(statement)) return THROWS;
      if (ts.isIfStatement(statement)) {
        const t = truth(this.evaluate(statement.expression, mod, bindings, ctx));
        if (t === null) return UNKNOWN;
        const branch = t ? statement.thenStatement : statement.elseStatement;
        if (!branch) continue;
        const result = this.runStatements(
          ts.isBlock(branch) ? branch.statements : [branch],
          mod,
          bindings,
          ctx,
        );
        if (result !== undefined) return result;
        continue;
      }
      // A helper that calls another helper which throws on an unset variable throws too.
      if (ts.isVariableStatement(statement) && ctx.followCalls) {
        for (const declaration of statement.declarationList.declarations) {
          const init = stripWrappers(declaration.initializer);
          if (
            init &&
            ts.isCallExpression(init) &&
            this.evaluate(init, mod, bindings, ctx).k === 'throws'
          ) {
            return THROWS;
          }
        }
        continue;
      }
      if (ts.isVariableStatement(statement)) continue;
      if (ts.isExpressionStatement(statement) && ctx.followCalls) {
        const expr = stripWrappers(statement.expression);
        if (ts.isCallExpression(expr) && this.evaluate(expr, mod, bindings, ctx).k === 'throws')
          return THROWS;
        continue;
      }
      if (ts.isEmptyStatement(statement) || ts.isExpressionStatement(statement)) continue;
      return UNKNOWN;
    }
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Gate sites in a test file

function testBase(node) {
  let current = stripWrappers(node);
  while (current && ts.isPropertyAccessExpression(current))
    current = stripWrappers(current.expression);
  if (!current || !ts.isIdentifier(current) || !TEST_BASES.has(current.text)) return null;
  // `context` is mocha's describe alias, and far more often a parameter or a local object.
  if (current.text === 'context') {
    const found = findDeclaration(current, 'context');
    if (found && found.kind !== 'import') return null;
  }
  return current.text;
}

const REGISTRARS = new Set(['describe', 'it', 'test', 'suite']);
const REGISTRAR_MODIFIERS = new Set([
  'describe',
  'only',
  'concurrent',
  'sequential',
  'serial',
  'parallel',
  'fails',
  'each',
  'for',
]);

/** A call that declares a test or a suite (not a hook, a step or a configuration call). */
function declaresTest(call) {
  let current = stripWrappers(call.expression);
  if (ts.isCallExpression(current)) current = stripWrappers(current.expression);
  while (ts.isPropertyAccessExpression(current)) {
    if (!REGISTRAR_MODIFIERS.has(current.name.text)) return false;
    current = stripWrappers(current.expression);
  }
  return ts.isIdentifier(current) && REGISTRARS.has(current.text);
}

function isSkipAlias(node) {
  const n = stripWrappers(node);
  return (
    ts.isPropertyAccessExpression(n) &&
    ['skip', 'todo'].includes(n.name.text) &&
    testBase(n) !== null
  );
}

function isTestCallee(node) {
  const n = stripWrappers(node);
  if (ts.isIdentifier(n)) return TEST_BASES.has(n.text);
  return (
    ts.isPropertyAccessExpression(n) &&
    testBase(n) !== null &&
    !['skip', 'todo', 'skipIf', 'runIf', 'fixme'].includes(n.name.text)
  );
}

function registersTests(node) {
  let found = false;
  const visit = (n) => {
    if (found) return;
    if (ts.isCallExpression(n) && isTestCallee(n.expression)) found = true;
    else ts.forEachChild(n, visit);
  };
  if (node) visit(node);
  return found;
}

/**
 * `if (UPDATE) { it('regenerates'); return; } ...tests` or an if/else that registers tests on
 * both branches: a mode switch, where tests run whatever the variable holds.
 */
function isModeSwitch(statement) {
  if (registersTests(statement.thenStatement) && registersTests(statement.elseStatement))
    return true;
  const then = statement.thenStatement;
  const last = ts.isBlock(then) ? then.statements[then.statements.length - 1] : then;
  if (!last || !ts.isReturnStatement(last)) return false;
  const siblings =
    statement.parent && 'statements' in statement.parent ? statement.parent.statements : [];
  const after = siblings.slice(siblings.indexOf(statement) + 1);
  return after.some((s) => registersTests(s));
}

/** A branch that calls a local function whose body declares tests. */
function callsRegisteringFunction(branch) {
  let found = false;
  const visit = (n) => {
    if (found || !n) return;
    if (ts.isCallExpression(n) && ts.isIdentifier(stripWrappers(n.expression))) {
      const decl = findDeclaration(n, stripWrappers(n.expression).text);
      let body = null;
      if (decl?.kind === 'function') body = decl.node.body;
      else if (decl?.kind === 'var' && decl.declaration.initializer) {
        const init = stripWrappers(decl.declaration.initializer);
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) body = init.body;
      }
      let declares = false;
      const scan = (m) => {
        if (declares || !m) return;
        if (ts.isCallExpression(m) && declaresTest(m)) declares = true;
        else ts.forEachChild(m, scan);
      };
      scan(body);
      if (declares) {
        found = true;
        return;
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(branch);
  return found;
}

function lineOf(sf, node) {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function enclosingTestCallback(node) {
  let current = node.parent;
  while (current) {
    if (ts.isArrowFunction(current) || ts.isFunctionExpression(current)) {
      const call = current.parent;
      if (
        call &&
        ts.isCallExpression(call) &&
        call.arguments.includes(current) &&
        (isTestCallee(call.expression) || testBase(call.expression))
      ) {
        return current;
      }
      return null;
    }
    current = current.parent;
  }
  return null;
}

/**
 * Every place a test file decides at run time whether a test runs. Each gate is
 * { cond, skipWhen: true|false, kind, line }: the test is skipped when `cond`
 * is truthy (skipWhen true) or falsy (skipWhen false).
 */
export function gateSites(sf) {
  const gates = [];
  const add = (cond, skipWhen, kind, node) =>
    gates.push({ cond, skipWhen, kind, line: lineOf(sf, node) });
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = stripWrappers(node.expression);
      if (ts.isPropertyAccessExpression(callee) && testBase(callee) && node.arguments.length > 0) {
        const name = callee.name.text;
        if (name === 'skipIf') add(node.arguments[0], true, 'skipIf', node);
        else if (name === 'runIf') add(node.arguments[0], false, 'runIf', node);
        else if (name === 'skip' || name === 'fixme') {
          const first = stripWrappers(node.arguments[0]);
          if (ts.isArrowFunction(first) || ts.isFunctionExpression(first)) {
            // Playwright's test.skip(({ browserName }) => condition, description).
            const body = ts.isBlock(first.body)
              ? first.body.statements.length === 1 && ts.isReturnStatement(first.body.statements[0])
                ? first.body.statements[0].expression
                : null
              : first.body;
            if (body && node.arguments.length <= 2 && !isAsync(first))
              add(body, true, `${name}(callback)`, node);
          } else if (
            !ts.isStringLiteralLike(first) &&
            !ts.isTemplateExpression(first) &&
            !ts.isFunctionLike(first)
          ) {
            add(node.arguments[0], true, `${name}(condition)`, node);
          }
        } else if (name === 'each' || name === 'for') {
          // describe.each(flag ? cases : []) registers nothing when the list comes out empty.
          add(node.arguments[0], true, 'each(cases)', node);
        }
      }
      // A registration through a name that may resolve to a skip: an alias exported from a
      // helper, or a higher-order `itIf(flag)('name', fn)`.
      if (
        (ts.isIdentifier(callee) && !TEST_BASES.has(callee.text)) ||
        ts.isCallExpression(callee)
      ) {
        const [first] = node.arguments;
        const named =
          first &&
          (ts.isStringLiteralLike(stripWrappers(first)) ||
            ts.isTemplateExpression(stripWrappers(first)));
        if (named && node.arguments.some((arg) => ts.isFunctionLike(stripWrappers(arg))))
          add(callee, true, 'alias call', node);
      }
      const skipCall =
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === 'skip' &&
        ((ts.isIdentifier(stripWrappers(callee.expression)) &&
          SKIP_CONTEXTS.has(stripWrappers(callee.expression).text)) ||
          stripWrappers(callee.expression).kind === ts.SyntaxKind.ThisKeyword ||
          (testBase(callee) && node.arguments.length === 0));
      if (
        skipCall ||
        (ts.isPropertyAccessExpression(callee) &&
          callee.name.text === 'skip' &&
          testBase(callee) &&
          ts.isBooleanLiteral?.(node.arguments[0]))
      ) {
        let current = node.parent;
        let child = node;
        while (current && !ts.isFunctionLike(current)) {
          if (ts.isIfStatement(current) && child !== current.expression) {
            add(current.expression, child === current.thenStatement, 'if-skip', current);
            break;
          }
          child = current;
          current = current.parent;
        }
      }
      if (isTestCallee(callee)) {
        for (const arg of node.arguments) {
          const a = stripWrappers(arg);
          if (ts.isObjectLiteralExpression(a)) {
            for (const prop of a.properties) {
              if (
                ts.isPropertyAssignment(prop) &&
                ts.isIdentifier(prop.name) &&
                prop.name.text === 'skip'
              ) {
                const value = stripWrappers(prop.initializer);
                if (!ts.isStringLiteralLike(value) && value.kind !== ts.SyntaxKind.TrueKeyword) {
                  add(prop.initializer, true, 'skip option', prop);
                }
              }
            }
          }
        }
        let current = node.parent;
        let child = node;
        while (current && !ts.isSourceFile(current)) {
          if (ts.isIfStatement(current) && child !== current.expression && !isModeSwitch(current)) {
            add(current.expression, child !== current.thenStatement, 'if-registers', current);
          }
          if (
            (ts.isArrowFunction(current) || ts.isFunctionExpression(current)) &&
            current.parent &&
            ts.isCallExpression(current.parent) &&
            !isTestCallee(current.parent.expression) &&
            !testBase(current.parent.expression)
          ) {
            if (
              !ts.isCallExpression(current.parent) ||
              !ts.isPropertyAccessExpression(stripWrappers(current.parent.expression))
            )
              break;
          }
          if (ts.isFunctionDeclaration(current)) break;
          child = current;
          current = current.parent;
        }
      }
    }
    if (ts.isConditionalExpression(node)) {
      const t = stripWrappers(node.whenTrue);
      const f = stripWrappers(node.whenFalse);
      if (isSkipAlias(f) && (isTestCallee(t) || isSkipAlias(t) === false) && testBase(t))
        add(node.condition, false, 'alias', node);
      else if (isSkipAlias(t) && testBase(f) && !isSkipAlias(f))
        add(node.condition, true, 'alias', node);
    }
    if (ts.isIfStatement(node)) {
      // `if (flag) register()` where register() declares the tests.
      const direct = (branch) => registersTests(branch);
      const viaCall = (branch) => !direct(branch) && callsRegisteringFunction(branch);
      const thenRegisters = direct(node.thenStatement) || viaCall(node.thenStatement);
      const elseRegisters = direct(node.elseStatement) || viaCall(node.elseStatement);
      if (!(thenRegisters && elseRegisters) && !isModeSwitch(node)) {
        if (viaCall(node.thenStatement)) add(node.expression, false, 'if-registers', node);
        else if (viaCall(node.elseStatement)) add(node.expression, true, 'if-registers', node);
      }
      const then = node.thenStatement;
      const onlyReturn =
        ts.isReturnStatement(then) ||
        (ts.isBlock(then) &&
          then.statements.length === 1 &&
          ts.isReturnStatement(then.statements[0]));
      if (onlyReturn && enclosingTestCallback(node))
        add(node.expression, true, 'early return', node);
      const onlyThrow =
        ts.isThrowStatement(then) ||
        (ts.isBlock(then) &&
          then.statements.length > 0 &&
          then.statements.every((s) => ts.isThrowStatement(s)));
      if (onlyThrow && ts.isSourceFile(node.parent))
        add(node.expression, true, 'module throw', node);
      else if (onlyThrow && enclosingTestCallback(node))
        add(node.expression, true, 'throw in test', node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return gates;
}

// Calls that start a child process; an `env` option handed to one sets names for that child.
const CHILD_SPAWNERS = new Set([
  'spawn',
  'spawnSync',
  'exec',
  'execSync',
  'execFile',
  'execFileSync',
  'fork',
  'execa',
  'execaSync',
  'execaNode',
  'execaCommand',
  'execaCommandSync',
]);

function insideFunction(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current) || ts.isClassLike(current)) return true;
  }
  return false;
}

/** `process.env.X = v` or `process.env['X'] = v`: { name, value, node }, or null. */
function envAssignment(node) {
  if (
    !ts.isBinaryExpression(node) ||
    node.operatorToken.kind < ts.SyntaxKind.FirstAssignment ||
    node.operatorToken.kind > ts.SyntaxKind.LastAssignment
  )
    return null;
  const left = stripWrappers(node.left);
  let name = null;
  if (ts.isPropertyAccessExpression(left) && isProcessEnv(left.expression)) name = left.name.text;
  else if (
    ts.isElementAccessExpression(left) &&
    isProcessEnv(left.expression) &&
    ts.isStringLiteralLike(stripWrappers(left.argumentExpression))
  )
    name = stripWrappers(left.argumentExpression).text;
  if (name === null) return null;
  const right = stripWrappers(node.right);
  const sets =
    node.operatorToken.kind === ts.SyntaxKind.EqualsToken ||
    node.operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken;
  return {
    name,
    value: ts.isStringLiteralLike(right) ? right.text : null,
    valueNode: sets ? right : null,
    node,
  };
}

/** The names an `env: { ... }` object literal sets, skipping empty and undefined values. */
function envLiteralNames(value, out) {
  for (const prop of value.properties) {
    if (
      ts.isPropertyAssignment(prop) &&
      (ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name))
    ) {
      const v = stripWrappers(prop.initializer);
      if (ts.isStringLiteralLike(v) && v.text === '') continue;
      if (
        v.kind === ts.SyntaxKind.UndefinedKeyword ||
        (ts.isIdentifier(v) && v.text === 'undefined')
      )
        continue;
      out.set(prop.name.text, ts.isStringLiteralLike(v) ? v.text : null);
    }
  }
  return out;
}

function calleeName(call) {
  const callee = stripWrappers(call.expression);
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

/** The `const` initializer a module-level name is bound to in this file, or null. */
function constInitializer(sf, name) {
  for (const statement of sf.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (!(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const decl of statement.declarationList.declarations)
      if (ts.isIdentifier(decl.name) && decl.name.text === name && decl.initializer)
        return decl.initializer;
  }
  return null;
}

/**
 * The value a self-set hands a variable when it certainly sets it: a non-empty string literal, or
 * a module-level `const` bound to one. Anything else (an empty string, another variable, a saved
 * copy, a call) may leave the variable unset, so it sets nothing.
 */
function settingValue(sf, expr, depth = 0) {
  const v = stripWrappers(expr);
  if (!v) return null;
  if (ts.isStringLiteralLike(v)) return v.text === '' ? null : v.text;
  if (ts.isIdentifier(v) && depth < 4) {
    const init = constInitializer(sf, v.text);
    return init ? settingValue(sf, init, depth + 1) : null;
  }
  return null;
}

/**
 * Where `node` runs unconditionally: the source file or the function whose body holds it as a
 * whole statement (or as an arrow's expression body). Null inside an if, a try, a loop, a
 * condition or any other expression.
 */
function unconditionalContainer(node) {
  let expr = node;
  while (expr.parent && ts.isParenthesizedExpression(expr.parent)) expr = expr.parent;
  const parent = expr.parent;
  if (!parent) return null;
  if (ts.isArrowFunction(parent) && parent.body === expr) return parent;
  if (!ts.isExpressionStatement(parent)) return null;
  const holder = parent.parent;
  if (ts.isSourceFile(holder)) return holder;
  if (ts.isBlock(holder) && holder.parent && ts.isFunctionLike(holder.parent)) return holder.parent;
  return null;
}

/**
 * A setup hook (beforeEach, beforeAll) whose callback is `fn` and whose call itself runs
 * unconditionally, in the file or directly in a describe callback: the scope whose tests it runs
 * before. Null otherwise.
 */
function unconditionalHookScope(fn) {
  if (!fn || !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) return null;
  const names = callbackOf(fn);
  if (!names || !names.some((n) => SETUP_HOOKS.has(n))) return null;
  const scope = unconditionalContainer(fn.parent);
  return scope && (ts.isSourceFile(scope) || ts.isFunctionLike(scope)) ? scope : null;
}

/** The scope a binding identifier declares its name in. */
function bindingScope(sf, id) {
  let decl = id.parent;
  while (decl && ts.isBindingElement(decl)) decl = decl.parent.parent;
  if (!decl) return sf;
  if (ts.isParameter(decl)) return decl.parent;
  if (ts.isFunctionExpression(decl) || ts.isClassExpression(decl)) return decl;
  if (ts.isVariableDeclaration(decl)) {
    const list = decl.parent;
    if (ts.isCatchClause(list)) return list;
    if (!(list.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const))) {
      for (let current = list.parent; current; current = current.parent)
        if (ts.isFunctionLike(current) || ts.isSourceFile(current)) return current;
      return sf;
    }
    const holder = ts.isVariableStatement(list.parent) ? list.parent.parent : list.parent;
    return holder && (ts.isCaseClause(holder) || ts.isDefaultClause(holder))
      ? holder.parent
      : (holder ?? sf);
  }
  if (ts.isImportClause(decl) || ts.isImportSpecifier(decl) || ts.isNamespaceImport(decl))
    return sf;
  return decl.parent ?? sf;
}

const BINDINGS = new WeakMap();

/**
 * Every identifier in the file that declares `name`, as a let, var, const, parameter, catch
 * variable, import, function, class, enum or namespace, each with the scope it declares it in.
 */
function bindingsOf(sf, name) {
  if (!BINDINGS.has(sf)) {
    const all = new Map();
    const add = (id) => {
      if (!id || !ts.isIdentifier(id)) return;
      if (!all.has(id.text)) all.set(id.text, []);
      all.get(id.text).push({ id, scope: bindingScope(sf, id) });
    };
    const visit = (node) => {
      if (ts.isVariableDeclaration(node) || ts.isParameter(node))
        for (const id of bindingNames(node.name)) add(id);
      else if (
        ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isClassDeclaration(node) ||
        ts.isClassExpression(node) ||
        ts.isEnumDeclaration(node) ||
        ts.isModuleDeclaration(node) ||
        ts.isImportClause(node) ||
        ts.isImportSpecifier(node) ||
        ts.isNamespaceImport(node) ||
        ts.isImportEqualsDeclaration(node)
      )
        add(node.name);
      ts.forEachChild(node, visit);
    };
    visit(sf);
    BINDINGS.set(sf, all);
  }
  return BINDINGS.get(sf).get(name) ?? [];
}

/** Whether a binding of `name` in a scope that encloses `use`, below the module, hides it. */
function shadowedAt(sf, name, use) {
  const at = use.getStart(sf);
  return bindingsOf(sf, name).some(
    ({ scope }) => !ts.isSourceFile(scope) && scope.getStart(sf) <= at && use.end <= scope.end,
  );
}

/** `import.meta.url` or `import.meta.filename`. */
function isImportMetaPath(node) {
  return (
    !!node &&
    ts.isPropertyAccessExpression(node) &&
    ts.isMetaProperty(stripWrappers(node.expression)) &&
    (node.name.text === 'url' || node.name.text === 'filename')
  );
}

/**
 * Whether `node` is exactly this test file's own path: import.meta.url, import.meta.filename,
 * fileURLToPath of either import.meta form, a module const bound directly to one of those that no
 * local in a scope enclosing `node` shadows, a bare __filename in a file that declares no binding
 * of that name anywhere, or a string literal equal to the repo-relative path. A path built from them
 * (path.dirname(...), new URL('./other.mjs', import.meta.url), path.join(...)) names another file.
 */
function isSelfPath(sf, node, viaConst = false) {
  const n = stripWrappers(node);
  if (!n) return false;
  if (isImportMetaPath(n)) return true;
  if (
    ts.isCallExpression(n) &&
    calleeName(n) === 'fileURLToPath' &&
    n.arguments.length === 1 &&
    isImportMetaPath(stripWrappers(n.arguments[0]))
  )
    return true;
  if (ts.isIdentifier(n)) {
    const init = viaConst ? null : constInitializer(sf, n.text);
    if (init) return !shadowedAt(sf, n.text, n) && isSelfPath(sf, init, true);
    return n.text === '__filename' && bindingsOf(sf, '__filename').length === 0;
  }
  if (!viaConst && ts.isStringLiteralLike(n))
    return n.text.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '') === sf.fileName.replace(/\\/g, '/');
  return false;
}

/** Whether a call argument, or an element of an array argument, is this file's own path. */
function referencesSelf(sf, arg) {
  const n = stripWrappers(arg);
  if (n && ts.isArrayLiteralExpression(n)) return n.elements.some((el) => isSelfPath(sf, el));
  return isSelfPath(sf, n);
}

/**
 * What a test file sets for itself, narrowed to what the rule is for: an `env` option handed to a
 * child process that re-runs this same file (a self re-exec marker), and unconditional
 * `process.env.X = 'v'` or `vi.stubEnv('X', 'v')` statements. At module top level they count only
 * for gates evaluated after them (see selfSetAt); directly in an unconditional beforeEach or
 * beforeAll they count for the gates evaluated when that scope's tests run. The value must be a
 * non-empty literal (or a const bound to one). An assignment inside an if, a try or another
 * function, an afterEach restore, a stub in a later test, an `env` literal handed to code under
 * test and a spawn of another command set nothing for a gate.
 */
export function fileSelfSet(sf) {
  const top = [];
  const hooks = [];
  const child = new Map();
  const visit = (node) => {
    const assignment = envAssignment(node) ?? stubEnv(node);
    const value = assignment ? settingValue(sf, assignment.valueNode) : null;
    const container = value !== null ? unconditionalContainer(node) : null;
    if (container && ts.isSourceFile(container))
      top.push({ name: assignment.name, value, pos: node.getStart(sf) });
    else if (container) {
      const scope = unconditionalHookScope(container);
      if (scope) hooks.push({ name: assignment.name, value, scope });
    }
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'env' &&
      ts.isObjectLiteralExpression(stripWrappers(node.initializer))
    ) {
      const options = node.parent;
      const call = options?.parent;
      if (
        call &&
        ts.isCallExpression(call) &&
        call.arguments.some((arg) => stripWrappers(arg) === options) &&
        CHILD_SPAWNERS.has(calleeName(call)) &&
        call.arguments.some((arg) => stripWrappers(arg) !== options && referencesSelf(sf, arg))
      )
        envLiteralNames(stripWrappers(node.initializer), child);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { top, hooks, child };
}

/** `vi.stubEnv('X', v)`, as an assignment; settingValue decides whether `v` sets it. */
function stubEnv(node) {
  if (!ts.isCallExpression(node)) return null;
  const callee = stripWrappers(node.expression);
  if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'stubEnv') return null;
  const [name, value] = node.arguments.map((arg) => stripWrappers(arg));
  if (!name || !ts.isStringLiteralLike(name) || !value) return null;
  return {
    name: name.text,
    value: ts.isStringLiteralLike(value) ? value.text : null,
    valueNode: value,
    node,
  };
}

const SETUP_HOOKS = new Set(['beforeEach', 'beforeAll', 'before']);
const RUNTIME_CALLEES = new Set(['it', 'test', 'bench', ...SETUP_HOOKS, 'afterEach', 'afterAll']);

/** The callee name when `fn` is the callback argument of a call, else null. */
function callbackOf(fn) {
  const call = fn.parent;
  if (!call || !ts.isCallExpression(call) || !call.arguments.includes(fn)) return null;
  let callee = stripWrappers(call.expression);
  if (ts.isCallExpression(callee)) callee = stripWrappers(callee.expression);
  const names = [];
  while (ts.isPropertyAccessExpression(callee)) {
    names.push(callee.name.text);
    callee = stripWrappers(callee.expression);
  }
  if (ts.isIdentifier(callee)) names.push(callee.text);
  return names;
}

/**
 * A gate evaluated when a test runs, not when it is collected: inside a test or hook callback, or
 * inside a named function that a test calls. A gate at module level or directly in a describe
 * callback is evaluated at collection, before any hook.
 */
function runTimeGate(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isArrowFunction(current) || ts.isFunctionExpression(current)) {
      const names = callbackOf(current);
      if (!names) return true;
      if (names.some((n) => RUNTIME_CALLEES.has(n))) return true;
    } else if (ts.isFunctionLike(current)) return true;
  }
  return false;
}

/**
 * The names set for a gate at `node`: child markers, top-level assignments evaluated before it,
 * and, for a gate evaluated when a test runs, what a beforeEach or beforeAll sets.
 */
export function selfSetAt(info, node) {
  const out = new Map(info.child);
  const late = insideFunction(node);
  const at = node.getStart();
  for (const assignment of info.top)
    if (late || assignment.pos < at) out.set(assignment.name, assignment.value);
  if (runTimeGate(node)) {
    const at0 = node.getStart();
    for (const hook of info.hooks)
      if (hook.scope.getStart() <= at0 && node.getEnd() <= hook.scope.getEnd())
        out.set(hook.name, hook.value);
  }
  return out;
}

/** Names a setup file sets before the tests run: top-level `process.env.X = v` statements. */
export function setupFileEnv(sf) {
  const names = new Map();
  for (const { name, value } of fileSelfSet(sf).top) names.set(name, value);
  return names;
}

/** Names a launcher script hands the child it spawns: any assignment or `env: { ... }` literal. */
function launcherChildEnv(sf) {
  const names = new Map();
  const visit = (node) => {
    const assignment = envAssignment(node);
    if (assignment) names.set(assignment.name, assignment.value);
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'env') {
      const value = stripWrappers(node.initializer);
      if (ts.isObjectLiteralExpression(value)) envLiteralNames(value, names);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return names;
}

// ---------------------------------------------------------------------------
// Workspace, runner configs

export function workspaceDirs(root, files) {
  const doc = readText(root, 'pnpm-workspace.yaml');
  const globs = doc ? (YAML.parse(doc)?.packages ?? []) : [];
  const dirs = new Map();
  for (const file of files) {
    if (!file.endsWith('package.json')) continue;
    const dir = path.posix.dirname(file);
    const isRoot = file === 'package.json';
    if (!isRoot && !globs.some((glob) => path.posix.matchesGlob(dir, glob))) continue;
    const manifest = readJson(root, file);
    if (!manifest) continue;
    dirs.set(isRoot ? '' : dir, manifest);
  }
  return dirs;
}

function nearestPackageDir(dir, packages) {
  let current = dir;
  for (;;) {
    if (packages.has(current)) return current;
    if (current === '' || current === '.') return '';
    const parent = path.posix.dirname(current);
    current = parent === '.' ? '' : parent;
  }
}

function objectProp(obj, name) {
  if (!obj || !ts.isObjectLiteralExpression(obj)) return null;
  for (const prop of obj.properties) {
    if (
      ts.isPropertyAssignment(prop) &&
      (ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name)) &&
      prop.name.text === name
    ) {
      return stripWrappers(prop.initializer);
    }
  }
  return null;
}

function resolveConst(node, sf) {
  const n = stripWrappers(node);
  if (n && ts.isIdentifier(n)) {
    const found = findDeclaration(n, n.text);
    if (found?.kind === 'var' && found.declaration.initializer)
      return stripWrappers(found.declaration.initializer);
  }
  return n;
}

function stringList(node, sf) {
  const n = resolveConst(node, sf);
  if (!n) return null;
  if (ts.isStringLiteralLike(n)) return [n.text];
  if (ts.isRegularExpressionLiteral(n)) return [{ regex: n.text }];
  if (ts.isArrayLiteralExpression(n)) {
    const out = [];
    for (const element of n.elements) {
      const e = stripWrappers(element);
      if (ts.isStringLiteralLike(e)) out.push(e.text);
      else if (ts.isRegularExpressionLiteral(e)) out.push({ regex: e.text });
      else if (ts.isSpreadElement(e)) {
        const inner = stringList(e.expression, sf);
        if (!inner) return null;
        out.push(...inner);
      } else return null;
    }
    return out;
  }
  return null;
}

/** The object literal passed to defineConfig/defineProject/mergeConfig, or the default export. */
function configObject(sf) {
  for (const statement of sf.statements) {
    if (ts.isExportAssignment(statement)) {
      let expr = stripWrappers(statement.expression);
      if (ts.isIdentifier(expr)) expr = resolveConst(expr, sf);
      while (expr && ts.isCallExpression(expr)) {
        const objectArg = expr.arguments
          .map((a) => resolveConst(a, sf))
          .find((a) => a && ts.isObjectLiteralExpression(a));
        if (objectArg) return objectArg;
        const fnArg = expr.arguments
          .map(stripWrappers)
          .find((a) => a && (ts.isArrowFunction(a) || ts.isFunctionExpression(a)));
        if (fnArg && fnArg.body) {
          if (ts.isBlock(fnArg.body)) {
            const ret = fnArg.body.statements.find(ts.isReturnStatement);
            expr = ret?.expression ? stripWrappers(ret.expression) : null;
          } else expr = stripWrappers(fnArg.body);
          continue;
        }
        expr = null;
      }
      if (expr && ts.isObjectLiteralExpression(expr)) return expr;
    }
  }
  return null;
}

export class Runners {
  constructor(root, files, packages) {
    this.root = root;
    this.files = files;
    this.fileSet = new Set(files);
    this.testFiles = files.filter(
      (file) => TEST_FILE.test(file) || /\.(?:test|spec)\.[cm]?js$/.test(file),
    );
    this.packages = packages;
    this.cache = new Map();
  }

  findUp(dir, names) {
    let current = dir;
    for (;;) {
      for (const name of names) {
        const candidate = current ? `${current}/${name}` : name;
        if (this.fileSet.has(candidate)) return candidate;
      }
      if (current === '') return null;
      const parent = path.posix.dirname(current);
      current = parent === '.' ? '' : parent;
    }
  }

  parse(rel) {
    const text = readText(this.root, rel);
    if (text === null) return null;
    return ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, scriptKind(rel));
  }

  /** { files, env: Map, notes } for `vitest run` with cwd `dir`. */
  /**
   * An include or exclude list chosen by an environment variable, evaluated under `env`:
   * { list, names }, with list null when the guard cannot tell (callers then run nothing, so the
   * file is reported instead of passed). Null when the list does not read the environment.
   */
  envList(node, config, env) {
    if (!node || !this.analyzer) return null;
    const mod = this.analyzer.graph.load(config);
    if (!mod) return null;
    const deps = this.analyzer.deps(node, mod);
    if (deps.names.size === 0) return null;
    const value = this.analyzer.evaluate(node, mod, new Map(), {
      env,
      depth: 0,
      memo: new Map(),
    });
    const list =
      value.k === 'arr' &&
      value.items.every((item) => (item.k === 'str' && item.v !== null) || item.k === 'regex')
        ? value.items.map((item) => (item.k === 'regex' ? { regex: String(item.regex) } : item.v))
        : value.k === 'str' && value.v !== null
          ? [value.v]
          : value.k === 'regex'
            ? [{ regex: String(value.regex) }]
            : null;
    return { list, names: [...deps.names] };
  }

  vitest(dir, configOverride = null, runEnv = null) {
    const key = `vitest:${dir}:${configOverride ?? ''}`;
    if (this.cache.has(key)) return this.cache.get(key);
    return this.vitestUncached(dir, configOverride, runEnv, key);
  }

  vitestUncached(dir, configOverride, runEnv, key) {
    const names = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs'].flatMap((ext) => [
      `vitest.config.${ext}`,
    ]);
    const viteNames = ['ts', 'mts', 'js', 'mjs'].map((ext) => `vite.config.${ext}`);
    let config = configOverride;
    if (!config) {
      for (const name of [...names, ...viteNames]) {
        const candidate = dir ? `${dir}/${name}` : name;
        if (this.fileSet.has(candidate)) {
          config = candidate;
          break;
        }
      }
    }
    if (!config) config = this.findUp(dir, names);
    const result = { files: [], env: new Map(), notes: [] };
    let testObj = null;
    let sf = null;
    if (config) {
      sf = this.parse(config);
      const obj = sf ? configObject(sf) : null;
      let test = objectProp(obj, 'test');
      if (test && ts.isConditionalExpression(test)) {
        const configDir = path.posix.dirname(config) === '.' ? '' : path.posix.dirname(config);
        // The pattern in use: `test: isRootInvocation ? {...} : {}` chooses by whether cwd is the config's directory.
        test = stripWrappers(configDir === dir ? test.whenTrue : test.whenFalse);
      }
      test = resolveConst(test, sf);
      if (test && ts.isObjectLiteralExpression(test)) testObj = test;
      else if (test) result.notes.push(`${config}: test options are not a literal object`);
    }
    const projects = testObj ? stringList(objectProp(testObj, 'projects'), sf) : null;
    if (projects && projects.length > 0) {
      for (const project of projects) {
        if (typeof project !== 'string') continue;
        const dirs = [
          ...this.packages.keys(),
          ...new Set(this.files.map((f) => path.posix.dirname(f))),
        ].filter((d) => path.posix.matchesGlob(d, project.replace(/^\.\//, '').replace(/\/$/, '')));
        for (const projectDir of new Set(dirs)) {
          const sub = this.vitest(projectDir, null, runEnv);
          for (const file of sub.files)
            result.files.push({ file, env: sub.envFor.get(file) ?? new Map() });
        }
      }
      result.envFor = new Map(result.files.map((entry) => [entry.file, entry.env]));
      result.files = result.files.map((entry) => entry.file);
      this.cache.set(key, result);
      return result;
    }
    const includeRaw = testObj ? objectProp(testObj, 'include') : null;
    const excludeRaw = testObj ? objectProp(testObj, 'exclude') : null;
    // A list chosen by an environment variable is evaluated under the run's env, and the files it
    // selects only when its names are set are gated on them at the config level.
    const envInclude =
      includeRaw && !stringList(includeRaw, sf)
        ? this.envList(includeRaw, config, runEnv ?? new Map())
        : null;
    const envExclude =
      excludeRaw && !stringList(excludeRaw, sf)
        ? this.envList(excludeRaw, config, runEnv ?? new Map())
        : null;
    if (envInclude || envExclude) {
      if (!this.envDependent) this.envDependent = new Set();
      this.envDependent.add(key);
      const names = [...new Set([...(envInclude?.names ?? []), ...(envExclude?.names ?? [])])];
      const select = (env) => {
        const inc = includeRaw ? this.envList(includeRaw, config, env) : null;
        const exc = excludeRaw ? this.envList(excludeRaw, config, env) : null;
        const includeList = inc
          ? inc.list
          : (includeRaw && stringList(includeRaw, sf)) || VITEST_DEFAULT_INCLUDE;
        const excludeList = exc
          ? exc.list
          : (excludeRaw && stringList(excludeRaw, sf)) || VITEST_DEFAULT_EXCLUDE;
        if (!includeList || !excludeList) return [];
        return this.testFiles.filter((file) => {
          if (!underDir(file, dir)) return false;
          const rel = relTo(file, dir);
          if (!includeList.some((p) => typeof p === 'string' && globMatch(rel, p))) return false;
          return !excludeList.some((p) => typeof p === 'string' && globMatch(rel, p));
        });
      };
      const unset = new Set(select(new Map()));
      if (!this.configGates) this.configGates = new Map();
      for (const file of select(new Map(names.map((n) => [n, null]))))
        if (!unset.has(file)) this.configGates.set(file, { names, config });
      const result = { files: select(runEnv ?? new Map()), env: new Map(), notes: [] };
      const env = this.configEnv(testObj, sf, dir);
      result.env = env;
      result.envFor = new Map(result.files.map((file) => [file, env]));
      return result;
    }
    const include = (includeRaw && stringList(includeRaw, sf)) || VITEST_DEFAULT_INCLUDE;
    let exclude = VITEST_DEFAULT_EXCLUDE;
    if (excludeRaw) {
      const list = stringList(excludeRaw, sf);
      if (list) exclude = list;
      else if (ts.isArrayLiteralExpression(excludeRaw)) {
        exclude = [...VITEST_DEFAULT_EXCLUDE];
        for (const element of excludeRaw.elements) {
          const e = stripWrappers(element);
          if (ts.isStringLiteralLike(e)) exclude.push(e.text);
        }
      }
    }
    const env = this.configEnv(testObj, sf, dir);
    result.files = this.testFiles.filter((file) => {
      if (!underDir(file, dir)) return false;
      const rel = relTo(file, dir);
      if (!include.some((p) => typeof p === 'string' && globMatch(rel, p))) return false;
      return !exclude.some((p) => typeof p === 'string' && globMatch(rel, p));
    });
    result.env = env;
    result.envFor = new Map(result.files.map((file) => [file, env]));
    this.cache.set(key, result);
    return result;
  }

  /** The env a vitest config gives its tests: test.env and its setup files' assignments. */
  configEnv(testObj, sf, dir) {
    const env = new Map();
    const envObj = testObj ? resolveConst(objectProp(testObj, 'env'), sf) : null;
    if (envObj && ts.isObjectLiteralExpression(envObj)) {
      for (const prop of envObj.properties) {
        if (
          ts.isPropertyAssignment(prop) &&
          (ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name))
        ) {
          const value = stripWrappers(prop.initializer);
          if (ts.isStringLiteralLike(value)) {
            if (value.text !== '') env.set(prop.name.text, value.text);
          } else env.set(prop.name.text, null);
        }
      }
    }
    const setupFiles = testObj ? (stringList(objectProp(testObj, 'setupFiles'), sf) ?? []) : [];
    for (const setup of setupFiles) {
      if (typeof setup !== 'string') continue;
      const rel = path.posix.normalize(path.posix.join(dir, setup));
      const candidates = [rel, `${rel}.ts`, `${rel}.js`];
      const found = candidates.find((c) => this.fileSet.has(c));
      if (!found) continue;
      const setupSf = this.parse(found);
      if (!setupSf) continue;
      for (const [name, value] of setupFileEnv(setupSf)) env.set(name, value);
    }
    return env;
  }

  playwright(dir, configOverride, projectNames, runEnv = null) {
    const config =
      configOverride ??
      ['playwright.config.ts', 'playwright.config.js', 'playwright.config.mjs']
        .map((n) => (dir ? `${dir}/${n}` : n))
        .find((c) => this.fileSet.has(c));
    const result = { files: [], notes: [] };
    let testDir = dir;
    let match = PLAYWRIGHT_DEFAULT_MATCH;
    let ignore = [];
    let projects = [];
    let envLists = null;
    if (config) {
      const sf = this.parse(config);
      const obj = sf ? configObject(sf) : null;
      const configDir = path.posix.dirname(config) === '.' ? '' : path.posix.dirname(config);
      const td = objectProp(obj, 'testDir');
      if (td && ts.isStringLiteralLike(td))
        testDir = path.posix.normalize(path.posix.join(configDir, td.text));
      else testDir = configDir;
      const matchRaw = objectProp(obj, 'testMatch');
      const ignoreRaw = objectProp(obj, 'testIgnore');
      match = stringList(matchRaw, sf) ?? match;
      ignore = stringList(ignoreRaw, sf) ?? [];
      // testMatch or testIgnore chosen by an environment variable, as for vitest include/exclude.
      const envMatch =
        matchRaw && !stringList(matchRaw, sf) ? this.envList(matchRaw, config, new Map()) : null;
      const envIgnore =
        ignoreRaw && !stringList(ignoreRaw, sf) ? this.envList(ignoreRaw, config, new Map()) : null;
      if (envMatch || envIgnore) {
        const fixedMatch = match;
        const fixedIgnore = ignore;
        envLists = {
          config,
          names: [...new Set([...(envMatch?.names ?? []), ...(envIgnore?.names ?? [])])],
          at: (env) => [
            envMatch ? (this.envList(matchRaw, config, env).list ?? []) : fixedMatch,
            envIgnore ? (this.envList(ignoreRaw, config, env).list ?? ['**']) : fixedIgnore,
          ],
        };
      }
      const list = objectProp(obj, 'projects');
      if (list && ts.isArrayLiteralExpression(list)) {
        for (const element of list.elements) {
          const p = stripWrappers(element);
          if (!ts.isObjectLiteralExpression(p)) continue;
          const name = objectProp(p, 'name');
          const ptd = objectProp(p, 'testDir');
          projects.push({
            name: name && ts.isStringLiteralLike(name) ? name.text : null,
            testDir:
              ptd && ts.isStringLiteralLike(ptd)
                ? path.posix.normalize(path.posix.join(configDir, ptd.text))
                : null,
            match: stringList(objectProp(p, 'testMatch'), sf),
            ignore: stringList(objectProp(p, 'testIgnore'), sf),
          });
        }
      }
    }
    const matches = (file, d, m, ig) => {
      if (!underDir(file, d === '.' ? '' : d)) return false;
      const rel = relTo(file, d === '.' ? '' : d);
      const hit = (p) =>
        typeof p === 'string' ? globMatch(rel, p) : regexFrom(p.regex)?.test(`/${file}`);
      return m.some(hit) && !ig.some(hit);
    };
    const selected =
      projectNames.length > 0 ? projects.filter((p) => projectNames.includes(p.name)) : projects;
    const select = ([m0, ig0]) => {
      const specs =
        selected.length > 0
          ? selected.map((p) => ({
              d: p.testDir ?? testDir,
              m: p.match ?? m0,
              ig: p.ignore ?? ig0,
            }))
          : [{ d: testDir, m: m0, ig: ig0 }];
      return this.files.filter(
        (file) => /\.[cm]?[jt]sx?$/.test(file) && specs.some((s) => matches(file, s.d, s.m, s.ig)),
      );
    };
    if (!envLists) {
      result.files = select([match, ignore]);
      return result;
    }
    const unset = new Set(select(envLists.at(new Map())));
    if (!this.configGates) this.configGates = new Map();
    for (const file of select(envLists.at(new Map(envLists.names.map((n) => [n, null])))))
      if (!unset.has(file))
        this.configGates.set(file, { names: envLists.names, config: envLists.config });
    result.files = select(envLists.at(runEnv ?? new Map()));
    return result;
  }

  jest(dir) {
    const config = ['jest.config.js', 'jest.config.ts', 'jest.config.cjs', 'jest.config.mjs']
      .map((n) => (dir ? `${dir}/${n}` : n))
      .find((c) => this.fileSet.has(c));
    let match = JEST_DEFAULT_MATCH;
    let ignore = ['/node_modules/'];
    if (config) {
      const sf = this.parse(config);
      let obj = null;
      if (sf) {
        obj = configObject(sf);
        if (!obj) {
          const visit = (node) => {
            if (
              !obj &&
              ts.isBinaryExpression(node) &&
              ts.isPropertyAccessExpression(node.left) &&
              node.left.getText(sf) === 'module.exports'
            ) {
              const right = resolveConst(node.right, sf);
              if (right && ts.isObjectLiteralExpression(right)) obj = right;
            }
            ts.forEachChild(node, visit);
          };
          visit(sf);
        }
      }
      match = stringList(objectProp(obj, 'testMatch'), sf) ?? match;
      ignore = stringList(objectProp(obj, 'testPathIgnorePatterns'), sf) ?? ignore;
    }
    const files = this.files.filter((file) => {
      if (!underDir(file, dir) || !/\.[cm]?[jt]sx?$/.test(file)) return false;
      const rel = relTo(file, dir);
      if (!match.some((p) => typeof p === 'string' && globMatch(rel, p))) return false;
      return !ignore.some(
        (p) => typeof p === 'string' && regexFrom(`/${p.replace(/\//g, '\\/')}/`)?.test(`/${rel}`),
      );
    });
    return { files };
  }
}

function regexFrom(literal) {
  const match = /^\/(.*)\/([a-z]*)$/s.exec(literal);
  if (!match) return null;
  try {
    return new RegExp(match[1], match[2]);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Shell reading

/** Lines of a `run:` script with comment lines, continuations and blank lines removed. */
export function shellLines(script) {
  const joined = String(script ?? '').replace(/\\\r?\n/g, ' ');
  return joined
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

export function tokenize(segment) {
  const tokens = [];
  let current = '';
  let quote = null;
  let any = false;
  for (let i = 0; i < segment.length; i += 1) {
    const ch = segment[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\\' && quote === '"' && i + 1 < segment.length) current += segment[++i];
      else current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      any = true;
      continue;
    }
    if (ch === '#' && !any && current === '') break;
    if (/\s/.test(ch)) {
      if (current !== '' || any) tokens.push(current);
      current = '';
      any = false;
      continue;
    }
    current += ch;
  }
  if (current !== '' || any) tokens.push(current);
  return tokens;
}

/** Split a line on && || ; | & outside quotes. */
function segments(line) {
  const out = [];
  let current = '';
  let quote = null;
  let depth = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '$' && line[i + 1] === '(') depth += 1;
    if (ch === ')' && depth > 0) depth -= 1;
    if (depth === 0 && (ch === ';' || ch === '|' || ch === '&')) {
      out.push(current);
      current = '';
      while (line[i + 1] === '&' || line[i + 1] === '|') i += 1;
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out.map((s) => s.trim()).filter(Boolean);
}

const ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s;

function valueOf(raw) {
  if (raw === undefined) return undefined;
  const v = String(raw);
  if (v === '') return undefined;
  return /[$`]/.test(v) ? null : v;
}

/** Names a step script writes to $GITHUB_ENV, with values (null when computed). */
export function githubEnvWrites(script) {
  const writes = new Map();
  const lines = shellLines(script);
  const record = (text) => {
    const tokens = tokenize(text);
    for (const token of tokens) {
      const m = ASSIGN.exec(token);
      if (m) {
        const value = valueOf(m[2]);
        if (value !== undefined) writes.set(m[1], value);
        return;
      }
    }
  };
  const target = /(?:>>|>)\s*"?\$\{?GITHUB_ENV\}?"?/;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (target.test(line)) {
      const heredoc = /<<-?\s*'?"?(\w+)'?"?/.exec(line);
      if (heredoc) {
        for (let j = i + 1; j < lines.length && lines[j] !== heredoc[1]; j += 1) {
          const m = ASSIGN.exec(lines[j]);
          if (m && valueOf(m[2]) !== undefined) writes.set(m[1], valueOf(m[2]));
          i = j;
        }
        continue;
      }
      if (/^\}/.test(line)) {
        for (let j = i - 1; j >= 0; j -= 1) {
          if (lines[j] === '{') break;
          const body = lines[j].replace(/^(?:echo|printf)\s+(?:'%s\\n'\s+)?/, '');
          if (/^(?:echo|printf)\b/.test(lines[j])) record(body);
        }
        continue;
      }
      const before = line.split(target)[0];
      const echo = /^(?:echo|printf)\s+(?:-[a-z]+\s+)?(?:'%s\\n'\s+)?(.*)$/.exec(before.trim());
      if (echo) record(echo[1]);
    }
  }
  return writes;
}

/** One-line shell functions: name() { body; } */
function shellFunctions(lines) {
  const fns = new Map();
  for (const line of lines) {
    for (const m of line.matchAll(/([A-Za-z_][\w-]*)\s*\(\)\s*\{\s*(.*?)\s*;?\s*\}/g)) {
      if (!fns.has(m[1])) fns.set(m[1], []);
      fns.get(m[1]).push(m[2]);
    }
  }
  return fns;
}

// ---------------------------------------------------------------------------
// Step expansion: which files a CI step runs, with which env

class StepModel {
  constructor(root, runners, packages, turbo) {
    this.root = root;
    this.runners = runners;
    this.packages = packages;
    this.turbo = turbo;
    this.byName = new Map();
    for (const [dir, manifest] of packages) if (manifest.name) this.byName.set(manifest.name, dir);
  }

  turboAllow(task, pkgDir) {
    const manifest = this.packages.get(pkgDir) ?? {};
    const tasks = this.turbo?.tasks ?? this.turbo?.pipeline ?? {};
    const def = tasks[`${manifest.name}#${task}`] ?? tasks[task] ?? {};
    const patterns = [
      ...(def.env ?? []),
      ...(def.passThroughEnv ?? []),
      ...(this.turbo?.globalEnv ?? []),
      ...(this.turbo?.globalPassThroughEnv ?? []),
    ];
    const allow = patterns.filter((n) => !n.startsWith('!'));
    // A leading ! negates the whole pattern (turborepo configuration reference), so it denies.
    const deny = patterns.filter((n) => n.startsWith('!')).map((n) => n.slice(1));
    const deps = { ...(manifest.dependencies ?? {}), ...(manifest.devDependencies ?? {}) };
    for (const [dep, prefix] of FRAMEWORK_PREFIXES) if (deps[dep]) allow.push(prefix);
    return { allow, deny };
  }

  allowed(name, { allow, deny }) {
    const hit = (pattern) =>
      pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : pattern === name;
    return allow.some(hit) && !deny.some(hit);
  }

  filterPackages(filters, withScript) {
    const all = [...this.packages.keys()].filter(
      (dir) => dir !== '' && (!withScript || this.packages.get(dir).scripts?.[withScript]),
    );
    const include = [];
    const exclude = [];
    for (const raw of filters) {
      const f = raw
        .replace(/^\.\.\./, '')
        .replace(/\.\.\.$/, '')
        .replace(/^\{(.*)\}$/, '$1');
      const negative = f.startsWith('!');
      const body = negative ? f.slice(1) : f;
      const dirs =
        body.startsWith('./') || body.startsWith('{')
          ? all.filter((d) =>
              path.posix.matchesGlob(d, body.replace(/^\.\//, '').replace(/[{}]/g, '')),
            )
          : all.filter((d) => path.posix.matchesGlob(this.packages.get(d).name ?? '', body));
      (negative ? exclude : include).push(...dirs);
    }
    const base = include.length > 0 ? include : all;
    return [...new Set(base)].filter((d) => !exclude.includes(d));
  }

  /**
   * Expand a command line. `ctx`: { cwd, env: Map, turbo: null | { dropped: Set }, depth, out, launchers, fns }.
   */
  run(tokens, ctx) {
    if (ctx.depth > 12 || tokens.length === 0) return;
    let t = [...tokens];
    const env = new Map(ctx.env);
    while (t.length > 0) {
      const head = t[0];
      if (
        [
          'then',
          'else',
          'do',
          'if',
          'elif',
          '!',
          'time',
          'exec',
          'nohup',
          'command',
          '{',
          '(',
          'while',
          'until',
        ].includes(head)
      ) {
        t.shift();
        continue;
      }
      if (/^[\w*|.'"-]+\)$/.test(head)) {
        t.shift();
        continue;
      }
      const m = ASSIGN.exec(head);
      if (m) {
        const value = valueOf(m[2]);
        if (value === undefined) env.delete(m[1]);
        else env.set(m[1], value);
        t.shift();
        continue;
      }
      if (head === 'env') {
        // `env -u NAME cmd`, `env --unset=NAME cmd` and `env -i cmd` remove names for the command.
        t.shift();
        while (t.length > 0 && t[0].startsWith('-')) {
          const option = t.shift();
          if (option === '-u' || option === '--unset') env.delete(t.shift());
          else if (option.startsWith('--unset=')) env.delete(option.slice(8));
          else if (/^-u./.test(option)) env.delete(option.slice(2));
          else if (option === '-i' || option === '--ignore-environment' || option === '-')
            env.clear();
          else if (option === '--') break;
        }
        continue;
      }
      if (head === 'xvfb-run' || head === 'timeout' || head === 'npx' || head === 'dotenv') {
        t.shift();
        while (t.length > 0 && (t[0].startsWith('-') || /^\d+[smh]?$/.test(t[0]))) t.shift();
        if (t[0] === '--') t.shift();
        continue;
      }
      if (head === 'cross-env') {
        t.shift();
        continue;
      }
      break;
    }
    if (t.length === 0) return;
    const next = { ...ctx, env, depth: ctx.depth + 1 };
    const cmd = path.posix.basename(t[0]);
    if (ctx.fns?.has(t[0])) {
      for (const body of ctx.fns.get(t[0])) {
        const expanded = body.replace(
          /"\$@"|\$@/g,
          t
            .slice(1)
            .map((a) => (/\s/.test(a) ? `'${a}'` : a))
            .join(' '),
        );
        for (const segment of segments(expanded))
          this.run(tokenize(segment), { ...next, fns: null });
      }
      return;
    }
    if (cmd === 'unset') {
      for (const token of t.slice(1)) if (!token.startsWith('-')) ctx.env.delete(token);
      return;
    }
    if (cmd === 'export') {
      for (const token of t.slice(1)) {
        const m = ASSIGN.exec(token);
        if (m) {
          const value = valueOf(m[2]);
          if (value === undefined) ctx.env.delete(m[1]);
          else ctx.env.set(m[1], value);
        }
      }
      return;
    }
    if (cmd === 'cd' && t[1]) {
      ctx.cwd = path.posix.normalize(path.posix.join(ctx.cwd, t[1])).replace(/^\.$/, '');
      return;
    }
    if (cmd === 'pnpm' || cmd === 'npm' || cmd === 'yarn') return this.pnpm(t, next);
    if (cmd === 'turbo') return this.turboRun(t.slice(1), next);
    if (cmd === 'vitest') return this.vitest(t.slice(1), next);
    if (cmd === 'playwright' && t[1] === 'test') return this.playwright(t.slice(2), next);
    if (cmd === 'jest') return this.emit(this.runners.jest(next.cwd).files, next, 'jest');
    if (cmd === 'node' || cmd === 'tsx' || cmd === 'bun') {
      const rest = t.slice(1);
      if (rest.includes('--test')) {
        const args = rest.filter((a) => !a.startsWith('-'));
        const patterns = args.length > 0 ? args : NODE_TEST_DEFAULT;
        const files = this.runners.testFiles
          .concat(this.runners.files.filter((f) => /\.(?:test|spec)\.[cm]?js$/.test(f)))
          .filter((file) =>
            patterns.some((p) => {
              const target = path.posix.normalize(path.posix.join(next.cwd, p));
              return file === target || (/[*?{]/.test(p) && path.posix.matchesGlob(file, target));
            }),
          );
        return this.emit([...new Set(files)], next, 'node:test');
      }
      let script = null;
      for (let i = 0; i < rest.length; i += 1) {
        if (
          ['--import', '--require', '-r', '--loader', '--conditions', '-C', '--env-file'].includes(
            rest[i],
          )
        )
          i += 1;
        else if (!rest[i].startsWith('-')) {
          script = rest[i];
          break;
        }
      }
      if (script) {
        const scriptRel = path.posix.normalize(path.posix.join(next.cwd, script));
        const text = readText(this.root, scriptRel) ?? '';
        if (/\bjest\b/.test(text) && /spawn|exec/.test(text))
          return this.emit(this.runners.jest(next.cwd).files, next, 'jest');
        if (this.spawnsVitest(scriptRel, text, next)) return;
        ctx.launchers.push({ script: scriptRel, command: t.join(' '), text });
      }
      return;
    }
    if (
      cmd === 'cargo' ||
      cmd === 'bash' ||
      cmd === 'sh' ||
      cmd === 'python' ||
      cmd === 'python3' ||
      cmd === 'k6' ||
      cmd === 'wdio'
    ) {
      if (cmd === 'cargo' && !t.includes('test')) return;
      if ((cmd === 'bash' || cmd === 'sh') && !t[1]) return;
      ctx.launchers.push({ script: null, command: t.join(' '), text: '' });
    }
  }

  /**
   * A launcher that spawns vitest with literal arguments (run-live-evals.mjs) runs those files
   * with the env it hands the child. Anything less literal stays a launcher.
   */
  spawnsVitest(scriptRel, text, ctx) {
    if (!/\bvitest\b/.test(text) || !/spawn|exec/.test(text)) return false;
    const sf = ts.createSourceFile(
      scriptRel,
      text,
      ts.ScriptTarget.Latest,
      true,
      scriptKind(scriptRel),
    );
    let argv = null;
    const visit = (node) => {
      if (argv) return;
      if (
        ts.isArrayLiteralExpression(node) &&
        node.elements.every((e) => ts.isStringLiteralLike(e))
      ) {
        const list = node.elements.map((e) => e.text);
        const at = list.indexOf('vitest');
        if (at !== -1) argv = list.slice(at);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    if (!argv) return false;
    const env = new Map(ctx.env);
    for (const [name, value] of launcherChildEnv(sf)) env.set(name, value);
    this.run(argv, { ...ctx, env, fns: null });
    return true;
  }

  emit(files, ctx, runner, runnerEnv = null) {
    for (const file of files) {
      const env = new Map(ctx.env);
      if (runnerEnv?.get(file)) for (const [k, v] of runnerEnv.get(file)) env.set(k, v);
      ctx.out.push({
        file,
        env,
        dropped: ctx.turbo ? new Set(ctx.turbo.dropped) : new Set(),
        runner,
        step: ctx.step,
      });
    }
  }

  pnpm(t, ctx) {
    let i = 1;
    const filters = [];
    let dir = null;
    let recursive = false;
    while (i < t.length && t[i].startsWith('-')) {
      const a = t[i];
      if (a === '--filter' || a === '-F') {
        filters.push(t[i + 1]);
        i += 2;
        continue;
      }
      if (a.startsWith('--filter=')) {
        filters.push(a.slice(9));
        i += 1;
        continue;
      }
      if (a === '-C' || a === '--dir' || a === '--prefix') {
        dir = t[i + 1];
        i += 2;
        continue;
      }
      if (a === '-r' || a === '--recursive') recursive = true;
      i += 1;
    }
    let command = t[i];
    if (command === undefined) return;
    let rest = t.slice(i + 1);
    const cwd = dir
      ? path.posix.normalize(path.posix.join(ctx.cwd, dir)).replace(/^\.$/, '')
      : ctx.cwd;
    if (
      [
        'install',
        'i',
        'add',
        'remove',
        'dlx',
        'create',
        'store',
        'fetch',
        'audit',
        'outdated',
        'why',
        'list',
        'ls',
      ].includes(command)
    )
      return;
    if (command === 'exec') {
      const targets =
        filters.length > 0 || recursive
          ? this.filterPackages(filters, null)
          : [nearestPackageDir(cwd, this.packages) === cwd ? cwd : cwd];
      for (const target of targets) this.run(rest, { ...ctx, cwd: target });
      return;
    }
    if (command === 'run' || command === 'run-script') {
      command = rest[0];
      rest = rest.slice(1);
    }
    const targets =
      filters.length > 0 || recursive
        ? this.filterPackages(filters, command)
        : [nearestPackageDir(cwd, this.packages)];
    for (const target of targets) {
      const body = this.packages.get(target)?.scripts?.[command];
      if (body === undefined) {
        if (filters.length === 0) this.run([command, ...rest], { ...ctx, cwd });
        continue;
      }
      const args = rest.map((a) => (/\s/.test(a) ? `'${a}'` : a)).join(' ');
      const lines = shellLines(body);
      const fns = shellFunctions(lines);
      lines.forEach((line, index) => {
        const parts = segments(line);
        parts.forEach((segment, partIndex) => {
          const last = index === lines.length - 1 && partIndex === parts.length - 1;
          this.run(tokenize(last && args ? `${segment} ${args}` : segment), {
            ...ctx,
            cwd: target,
            fns,
            env: ctx.env,
          });
        });
      });
    }
  }

  turboRun(args, ctx) {
    let rest = args;
    if (rest[0] === 'run') rest = rest.slice(1);
    const dashdash = rest.indexOf('--');
    const passthrough = dashdash === -1 ? [] : rest.slice(dashdash + 1);
    const own = dashdash === -1 ? rest : rest.slice(0, dashdash);
    const tasks = [];
    const filters = [];
    let cliMode = null;
    for (let i = 0; i < own.length; i += 1) {
      const a = own[i];
      if (a === '--filter' || a === '-F') filters.push(own[++i]);
      else if (a.startsWith('--filter=')) filters.push(a.slice(9));
      else if (a.startsWith('--env-mode=')) cliMode = a.slice(11);
      else if (a === '--env-mode') cliMode = own[++i];
      else if (/^--(?:dry|dry-run|graph)(?:=.*)?$/.test(a)) return;
      else if (!a.startsWith('-')) tasks.push(a);
    }
    // The command line wins over turbo.json; strict is turbo's default.
    const loose = (cliMode ?? this.turbo?.envMode ?? 'strict') === 'loose';
    for (const task of tasks) {
      for (const pkg of this.filterPackages(filters, task)) {
        const allow = this.turboAllow(task, pkg);
        const env = new Map();
        const dropped = new Set();
        for (const [k, v] of ctx.env) {
          if (loose || this.allowed(k, allow)) env.set(k, v);
          else dropped.add(k);
        }
        const body = this.packages.get(pkg).scripts[task];
        const extra = passthrough.map((a) => (/\s/.test(a) ? `'${a}'` : a)).join(' ');
        const lines = shellLines(body);
        lines.forEach((line, index) => {
          const parts = segments(line);
          parts.forEach((segment, partIndex) => {
            const last = index === lines.length - 1 && partIndex === parts.length - 1;
            this.run(tokenize(last && extra ? `${segment} ${extra}` : segment), {
              ...ctx,
              cwd: pkg,
              env,
              turbo: { dropped },
              fns: null,
            });
          });
        });
      }
    }
  }

  vitest(args, ctx) {
    let rest = args;
    if (['run', 'watch', 'related'].includes(rest[0])) rest = rest.slice(1);
    let config = null;
    const filters = [];
    const valued = new Set([
      '--project',
      '--shard',
      '--reporter',
      '-t',
      '--testNamePattern',
      '--pool',
      '--maxWorkers',
      '--environment',
      '--outputFile',
      '--root',
      '-r',
      '--dir',
      '--mode',
    ]);
    for (let i = 0; i < rest.length; i += 1) {
      const a = rest[i];
      if (a === '--config' || a === '-c')
        config = path.posix.normalize(path.posix.join(ctx.cwd, rest[++i]));
      else if (a.startsWith('--config='))
        config = path.posix.normalize(path.posix.join(ctx.cwd, a.slice(9)));
      else if (valued.has(a)) i += 1;
      else if (!a.startsWith('-')) filters.push(a);
    }
    const collected = this.runners.vitest(ctx.cwd, config, ctx.env);
    const files = collected.files.filter(
      (file) => filters.length === 0 || filters.some((f) => file.includes(f.replace(/^\.\//, ''))),
    );
    this.emit(files, ctx, 'vitest', collected.envFor);
  }

  playwright(args, ctx) {
    let config = null;
    const projects = [];
    const filters = [];
    const valued = new Set([
      '--reporter',
      '--workers',
      '-j',
      '--retries',
      '--timeout',
      '--global-timeout',
      '--output',
      '--shard',
      '--grep',
      '-g',
      '--grep-invert',
      '--max-failures',
      '--repeat-each',
    ]);
    for (let i = 0; i < args.length; i += 1) {
      const a = args[i];
      if (a === '--config' || a === '-c')
        config = path.posix.normalize(path.posix.join(ctx.cwd, args[++i]));
      else if (a.startsWith('--config='))
        config = path.posix.normalize(path.posix.join(ctx.cwd, a.slice(9)));
      else if (a === '--project') projects.push(args[++i]);
      else if (a.startsWith('--project=')) projects.push(a.slice(10));
      else if (valued.has(a)) i += 1;
      else if (!a.startsWith('-')) filters.push(a);
    }
    const collected = this.runners.playwright(ctx.cwd, config, projects, ctx.env);
    const files = collected.files.filter(
      (file) =>
        filters.length === 0 ||
        filters.some((f) => {
          const re = (() => {
            try {
              return new RegExp(f);
            } catch {
              return null;
            }
          })();
          return re ? re.test(`/${file}`) : file.includes(f);
        }),
    );
    this.emit(files, ctx, 'playwright');
  }
}

/**
 * True when a job or step `if:` can never hold: the literal false, or an expression made only of
 * literals that evaluates to false (`${{ false }}`, `!true`, `false && x`, `'a' == 'b'`). Anything
 * that reads a context or calls a function may hold, so the job or step counts as running.
 */
export function neverRuns(condition) {
  if (condition === false || condition === 0) return true;
  if (typeof condition !== 'string') return false;
  let expr = condition.trim();
  const wrapped = /^\$\{\{([\s\S]*)\}\}$/.exec(expr);
  if (wrapped) expr = wrapped[1].trim();
  // A left operand that is a falsy literal decides `&&` whatever follows it.
  const left = /^(false|0|''|null)\s*&&/.exec(expr);
  if (left && !expr.includes('||')) return true;
  if (
    !/^[\s()!=&|'"\w.-]*$/.test(expr) ||
    /[A-Za-z_][\w-]*\s*\(|[A-Za-z_][\w-]*\.[A-Za-z_]/.test(expr)
  )
    return false;
  const tokens =
    expr.match(/'[^']*'|&&|\|\||==|!=|[()!]|-?\d+(?:\.\d+)?|true|false|null|\S/g) ?? [];
  let index = 0;
  const literal = (token) => {
    if (token === 'true') return true;
    if (token === 'false') return false;
    if (token === 'null') return null;
    if (/^'.*'$/.test(token)) return token.slice(1, -1);
    if (/^-?\d/.test(token)) return Number(token);
    throw new Error('not a literal');
  };
  const truthy = (v) => !(v === false || v === null || v === 0 || v === '' || Number.isNaN(v));
  const primary = () => {
    const token = tokens[index++];
    if (token === '!') return !truthy(primary());
    if (token === '(') {
      const value = or();
      if (tokens[index++] !== ')') throw new Error('unbalanced');
      return value;
    }
    return literal(token);
  };
  const equality = () => {
    let value = primary();
    while (tokens[index] === '==' || tokens[index] === '!=') {
      const op = tokens[index++];
      const right = primary();
      const same =
        typeof value === 'string' && typeof right === 'string'
          ? value.toLowerCase() === right.toLowerCase()
          : value === right;
      value = op === '==' ? same : !same;
    }
    return value;
  };
  const and = () => {
    let value = equality();
    while (tokens[index] === '&&') {
      index += 1;
      const right = equality();
      value = truthy(value) ? right : value;
    }
    return value;
  };
  const or = () => {
    let value = and();
    while (tokens[index] === '||') {
      index += 1;
      const right = and();
      value = truthy(value) ? value : right;
    }
    return value;
  };
  try {
    const value = or();
    return index === tokens.length && !truthy(value);
  } catch {
    return false;
  }
}

function envFromYaml(map) {
  const out = new Map();
  if (!map || typeof map !== 'object') return out;
  for (const [key, raw] of Object.entries(map)) {
    if (raw === null || raw === undefined) continue;
    const text = String(raw);
    if (text === '') continue;
    out.set(key, /\$\{\{|\$/.test(text) ? null : text);
  }
  return out;
}

/** Every run of a test file in CI: { file, env, dropped, runner, step }. Plus setters seen anywhere and launchers. */
export function ciRuns(root, files, runners, packages) {
  const turbo = readJson(root, 'turbo.json');
  const model = new StepModel(root, runners, packages, turbo);
  const out = [];
  const launchers = [];
  const setAnywhere = new Map();
  const note = (name, where) => {
    if (!setAnywhere.has(name)) setAnywhere.set(name, where);
  };
  const workflowFiles = files.filter((f) => f.startsWith(`${WORKFLOW_DIR}/`) && /\.ya?ml$/.test(f));
  for (const wf of workflowFiles) {
    let doc;
    try {
      doc = YAML.parse(readText(root, wf));
    } catch {
      continue;
    }
    if (!doc || typeof doc !== 'object') continue;
    const wfEnv = envFromYaml(doc.env);
    for (const [k] of wfEnv) note(k, `${wf} env`);
    for (const [jobId, job] of Object.entries(doc.jobs ?? {})) {
      if (!job || typeof job !== 'object') continue;
      if (neverRuns(job.if)) continue;
      const jobEnv = new Map([
        ...RUNNER_DEFAULTS.map((n) => [n, null]),
        ...wfEnv,
        ...envFromYaml(job.env),
      ]);
      for (const [k] of envFromYaml(job.env)) note(k, `${wf} ${jobId}`);
      const githubEnv = new Map();
      const defaultsDir =
        job.defaults?.run?.['working-directory'] ?? doc.defaults?.run?.['working-directory'] ?? '';
      (job.steps ?? []).forEach((step, index) => {
        if (!step || typeof step !== 'object') return;
        if (neverRuns(step.if)) return;
        const stepEnv = envFromYaml(step.env);
        for (const [k] of stepEnv) note(k, `${wf} ${jobId}`);
        if (typeof step.run !== 'string') return;
        const label = `${wf} ${jobId} "${step.name ?? `step ${index + 1}`}"`;
        const env = new Map([...jobEnv, ...githubEnv, ...stepEnv]);
        const lines = shellLines(step.run);
        const fns = shellFunctions(lines);
        const ctx = {
          cwd: String(step['working-directory'] ?? defaultsDir)
            .replace(/\$\{\{\s*env\.([A-Za-z_]\w*)\s*\}\}/g, (_, name) => jobEnv.get(name) ?? '')
            .replace(/^\.\/?/, '')
            .replace(/\/$/, ''),
          env,
          turbo: null,
          depth: 0,
          out,
          launchers,
          fns,
          step: label,
        };
        for (const line of lines) {
          if (/\(\)\s*\{/.test(line)) continue;
          if (/^(?:case|esac|fi|done|;;|\}|\{)\b/.test(line) || line === ';;') continue;
          for (const segment of segments(line)) {
            const tokens = tokenize(segment);
            for (const token of tokens) {
              const m = ASSIGN.exec(token);
              if (m && valueOf(m[2]) !== undefined) note(m[1], label);
              else break;
            }
            if (tokens[0] === 'export')
              for (const token of tokens.slice(1)) {
                const m = ASSIGN.exec(token);
                if (m && valueOf(m[2]) !== undefined) note(m[1], label);
              }
            model.run(tokens, ctx);
          }
        }
        for (const [k, v] of githubEnvWrites(step.run)) {
          githubEnv.set(k, v);
          note(k, `${label} (GITHUB_ENV)`);
        }
      });
    }
  }
  return { runs: out, launchers, setAnywhere };
}

// ---------------------------------------------------------------------------
// Declarations

export function loadDeclarations(root, explicit) {
  const rel = explicit ?? DECLARATIONS_PATH;
  const absolute = path.isAbsolute(rel) ? rel : path.join(root, rel);
  if (!fs.existsSync(absolute)) return { entries: [], missing: true, raw: '' };
  const raw = fs.readFileSync(absolute, 'utf8');
  const parsed = JSON.parse(raw);
  return { entries: parsed.entries ?? [], missing: false, raw };
}

function fileMatches(file, pattern) {
  return pattern === file || (/[*?{[]/.test(pattern) && path.posix.matchesGlob(file, pattern));
}

/** A row is a table line whose first cell is the id, as audit/registers/known-flaws.md writes them. */
export function registerHasRow(text, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^\\|\\s*${escaped}\\s*\\|`, 'm').test(text);
}

export function validateDeclarations(decl, { knownFlaws, frozen, failures, fileSet, gatedFiles }) {
  const problems = [];
  const badKey = (k, allowed) =>
    `${DECLARATIONS_PATH}: key "${k}" is not one of ${[...allowed].join(', ')}; an entry carries no expiry, target or other date, so remove it`;
  let top = null;
  try {
    top = JSON.parse(decl.raw);
  } catch {
    top = null;
  }
  if (top && typeof top === 'object' && !Array.isArray(top))
    for (const k of Object.keys(top)) if (!TOP_KEYS.has(k)) problems.push(badKey(k, TOP_KEYS));
  for (const entry of decl.entries) {
    if (!entry || typeof entry !== 'object') continue;
    for (const k of Object.keys(entry))
      if (!ENTRY_KEYS.has(k)) problems.push(badKey(k, ENTRY_KEYS));
  }
  const frozenPairs = new Set(
    Object.entries(frozen).flatMap(([name, list]) => list.map((file) => `${name}\u0000${file}`)),
  );
  const suppressed = new Set();
  const byPending = new Set();
  decl.entries.forEach((entry, index) => {
    const id = `${DECLARATIONS_PATH} entry ${index + 1} (${(entry.variables ?? []).join(', ')})`;
    const variables = Array.isArray(entry.variables) ? entry.variables : [];
    const patterns = Array.isArray(entry.files) ? entry.files : [];
    if (variables.length === 0) problems.push(`${id}: names no variable`);
    if (patterns.length === 0) problems.push(`${id}: names no file`);
    if (!KINDS.has(entry.kind)) problems.push(`${id}: kind must be local-only or pending-ci`);
    if (
      typeof entry.reason !== 'string' ||
      entry.reason.replace(/\s+/g, ' ').trim().length < MIN_REASON
    )
      problems.push(`${id}: needs a reason a reviewer can check, not a label`);
    if (entry.kind === 'pending-ci') {
      if (typeof entry.row !== 'string' || entry.row === '')
        problems.push(
          `${id}: a pending-ci entry names row ${PENDING_CI_ROW} in ${KNOWN_FLAWS_PATH}`,
        );
      else if (entry.row !== PENDING_CI_ROW)
        problems.push(
          `${id}: a pending-ci entry must cite row ${PENDING_CI_ROW}, not ${entry.row}; the frozen pairs close with that row`,
        );
      else if (!registerHasRow(knownFlaws, entry.row))
        problems.push(
          `${id}: row ${entry.row} is not in ${KNOWN_FLAWS_PATH}; wire the tests or restore the row`,
        );
      for (const variable of variables) {
        if (!(variable in frozen))
          problems.push(
            `${id}: pending-ci is closed and ${variable} was not pending when the guard was written; wire it to CI in this change or declare it local-only with a checkable reason`,
          );
      }
    }
    for (const pattern of patterns) {
      if (!/[*?{[]/.test(pattern) && !fileSet.has(pattern))
        problems.push(`${id}: ${pattern} no longer exists`);
    }
    const usedVars = new Set();
    const usedPatterns = new Set();
    // A pair refused as new still matches the entry, so it does not make the entry stale.
    const rejectedVars = new Set();
    const rejectedPatterns = new Set();
    for (const failure of failures) {
      const key = `${failure.name}\u0000${failure.file}`;
      if (suppressed.has(key)) continue;
      if (!variables.includes(failure.name)) continue;
      const pattern = patterns.find((p) => fileMatches(failure.file, p));
      if (!pattern) continue;
      if (entry.kind === 'pending-ci' && !frozenPairs.has(key)) {
        problems.push(
          `${id}: pending-ci is closed; ${failure.file} (${failure.name}) is a new pair. Wire it to CI in this change or declare it local-only with a checkable reason`,
        );
        rejectedVars.add(failure.name);
        rejectedPatterns.add(pattern);
        continue;
      }
      suppressed.add(key);
      if (entry.kind === 'pending-ci') byPending.add(key);
      usedVars.add(failure.name);
      usedPatterns.add(pattern);
    }
    for (const variable of variables) {
      if (!usedVars.has(variable) && !rejectedVars.has(variable))
        problems.push(
          `${id}: stale, no file it names is still gated on ${variable} without CI setting it; remove the variable`,
        );
    }
    for (const pattern of patterns) {
      if (usedPatterns.has(pattern) || rejectedPatterns.has(pattern)) continue;
      if (!/[*?{[]/.test(pattern) && !fileSet.has(pattern)) continue;
      const gated = !/[*?{[]/.test(pattern) ? gatedFiles.has(pattern) : true;
      problems.push(
        `${id}: stale, ${pattern} ${gated ? 'is now satisfied by the CI job that runs it' : 'is no longer gated'}; remove it`,
      );
    }
  });
  // The frozen set only shrinks: a pair CI now satisfies, or one moved to local-only, leaves it,
  // so it can never be declared pending again.
  const failing = new Set(failures.map((f) => `${f.name}\u0000${f.file}`));
  for (const pair of frozenPairs) {
    const [name, file] = pair.split('\u0000');
    if (!failing.has(pair))
      problems.push(
        `FROZEN_PENDING_CI: stale, ${file} (${name}) is no longer an unset gate (wired, moved or gone); delete the pair from the guard`,
      );
    else if (suppressed.has(pair) && !byPending.has(pair))
      problems.push(
        `FROZEN_PENDING_CI: stale, ${file} (${name}) is declared local-only now; delete the pair from the guard`,
      );
  }
  return { problems, suppressed };
}

// ---------------------------------------------------------------------------
// The check

const HELPER_TREE = /(^|\/)(?:e2e|__tests__|wdio|test|tests|fixtures|testing)\//;
// Idioms that are a gate only when the unset environment provably takes them, and never print as
// unclassified: an early return or throw may be the test checking a value, and an alias call or
// an each() list may be any helper.
const WEAK_KINDS = ['early return', 'module throw', 'throw in test', 'alias call', 'each(cases)'];

/**
 * Calls from a test file to a helper (local, or imported from a test tree) that throws when the
 * environment lacks a variable: the Clerk sign-in harness is the case in point. One gate per
 * helper name; the names are the variables the helper read before it threw.
 */
function throwingHelperCalls(analyzer, mod, selfInfo) {
  const out = [];
  const seen = new Set();
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(stripWrappers(node.expression))) {
      const callee = stripWrappers(node.expression);
      const name = callee.text;
      if (!seen.has(name) && !TEST_BASES.has(name)) {
        seen.add(name);
        const selfSet = selfSetAt(selfInfo, node);
        const found = findDeclaration(callee, name);
        const mentionsEnv = (fn) => /process\.env|throw\b/.test(fn.getText(mod.sf));
        let eligible = found?.kind === 'function' && mentionsEnv(found.node);
        if (found?.kind === 'var' && found.declaration.initializer) {
          const init = stripWrappers(found.declaration.initializer);
          eligible =
            (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && mentionsEnv(init);
        }
        if (found?.kind === 'import') {
          const target = analyzer.graph.resolve(mod.rel, found.spec);
          eligible = Boolean(target && (HELPER_TREE.test(target) || TEST_FILE.test(target)));
        }
        if (eligible) {
          const read = new Set();
          const gate = {
            cond: node,
            skipWhen: true,
            kind: 'throwing helper',
            line: lineOf(mod.sf, node),
          };
          const outcome = gateOutcome(analyzer, mod, gate, new Map(selfSet), read);
          // Every name the helper reads on any path it takes once earlier names are present.
          const all = new Set([...read].filter((n) => !selfSet.has(n)));
          for (let round = 0; round < 6; round += 1) {
            const more = new Set();
            gateOutcome(
              analyzer,
              mod,
              gate,
              new Map([...selfSet, ...[...all].map((m) => [m, null])]),
              more,
            );
            const before = all.size;
            for (const n of more) if (!selfSet.has(n)) all.add(n);
            if (all.size === before) break;
          }
          const readNames = [...all];
          const present = (names) => new Map([...selfSet, ...names.map((m) => [m, null])]);
          const passesWithAll = gateOutcome(analyzer, mod, gate, present(readNames)) !== 'skips';
          // A name is a cause when the helper throws without it and does not with every name present.
          const causes = passesWithAll
            ? readNames.filter(
                (n) =>
                  gateOutcome(analyzer, mod, gate, present(readNames.filter((m) => m !== n))) ===
                  'skips',
              )
            : [];
          const names = causes.length > 0 ? causes : readNames;
          if (outcome === 'skips' && names.length > 0)
            out.push({ ...gate, kind: `throws in ${name}()`, names, polarity: 'skips', selfSet });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(mod.sf);
  return out;
}

function gateOutcome(analyzer, mod, gate, env, read = null) {
  const followCalls = gate.kind === 'throwing helper' || gate.kind.startsWith('throws in ');
  const value = analyzer.evaluate(gate.cond, mod, new Map(), {
    env,
    depth: 0,
    memo: new Map(),
    read,
    followCalls,
  });
  if (value.k === 'throws') return 'skips';
  if (gate.kind === 'throwing helper' || gate.kind.startsWith('throws in ')) return 'unknown';
  if (gate.kind === 'alias call')
    return value.k === 'skipfn'
      ? 'skips'
      : value.k === 'testfn'
        ? 'runs'
        : value.k === 'maybeskip'
          ? 'maybe'
          : 'unknown';
  if (gate.kind === 'each(cases)')
    return value.k === 'arr' ? (value.items.length === 0 ? 'skips' : 'runs') : 'unknown';
  const t = truth(value);
  if (t === null) return 'unknown';
  return t === gate.skipWhen ? 'skips' : 'runs';
}

export function checkEnvGatedTests(root = REPO_ROOT, options = {}) {
  const files = options.files ?? listFiles(root);
  const fileSet = new Set(files);
  const packages = workspaceDirs(root, files);
  const runners = new Runners(root, files, packages);
  const graph = new ModuleGraph(root, packages);
  const analyzer = new Analyzer(graph);
  runners.analyzer = analyzer;
  const unclassified = [];
  const gated = new Map();

  for (const file of runners.testFiles) {
    const text = readText(root, file);
    if (text === null) continue;
    if (
      !PARSE_HINT.test(text) &&
      !(HELPER_TREE.test(file) && /\/(?:e2e|wdio)\//.test(file)) &&
      !HELPER_IMPORT.test(text) &&
      !ALIAS_CALL_HINT.test(text)
    )
      continue;
    const mod = graph.load(file);
    if (!mod) continue;
    const selfInfo = fileSelfSet(mod.sf);
    const sites = [];
    for (const gate of gateSites(mod.sf)) {
      const selfSet = selfSetAt(selfInfo, gate.cond);
      const deps = analyzer.deps(gate.cond, mod);
      const names = [...deps.names].filter((n) => !selfSet.has(n));
      if (names.length === 0) {
        if (
          (deps.dynamic || deps.unresolved.size > 0 || deps.truncated) &&
          !WEAK_KINDS.includes(gate.kind)
        ) {
          const env = new Map(selfSet);
          if (gateOutcome(analyzer, mod, gate, env) !== 'runs') {
            unclassified.push({
              file,
              line: gate.line,
              why: deps.dynamic
                ? 'reads a variable whose name is chosen at run time'
                : deps.unresolved.size > 0
                  ? `depends on ${[...deps.unresolved].join(', ')}, which the guard cannot read`
                  : 'depends on a value awaited at run time, which the guard does not follow',
            });
          }
        }
        continue;
      }
      const unsetEnv = new Map(selfSet);
      const polarity = gateOutcome(analyzer, mod, gate, unsetEnv);
      if (polarity === 'runs') continue;
      // An early return or a module-level throw is a gate only when the unset environment
      // definitely takes it; otherwise it is the test checking a value, not choosing to run.
      // An alias whose condition the guard cannot decide ('maybe') is a skip construct like
      // skipIf, so it keeps every name it reads.
      if (WEAK_KINDS.includes(gate.kind) && polarity !== 'skips' && polarity !== 'maybe') continue;
      // An explicit skip construct needs every name it reads unless the test provably runs
      // without it. A weak idiom (early return, throw) is a gate only through the names whose
      // absence alone provably takes it.
      const present = (list) => new Map([...selfSet, ...list.map((m) => [m, null])]);
      const without = (n) =>
        gateOutcome(analyzer, mod, gate, present(names.filter((m) => m !== n)));
      const weak = WEAK_KINDS.includes(gate.kind) && polarity !== 'maybe';
      const kept = weak
        ? names.filter((n) => without(n) === 'skips')
        : names.filter((n) => without(n) !== 'runs');
      sites.push({ ...gate, names, required: kept.length > 0 ? kept : names, polarity, selfSet });
    }
    for (const helper of throwingHelperCalls(analyzer, mod, selfInfo)) sites.push(helper);
    if (sites.length > 0) gated.set(file, { mod, sites });
  }

  const { runs, launchers, setAnywhere } = ciRuns(root, files, runners, packages);
  // A file a vitest config selects only when a variable is set is gated on it there.
  for (const [file, { names, config }] of runners.configGates ?? []) {
    const site = {
      cond: null,
      skipWhen: true,
      kind: `selected by ${config} only when set`,
      line: 1,
      names,
      required: names,
      polarity: 'skips',
      selfSet: new Map(),
      configGate: true,
    };
    if (gated.has(file)) gated.get(file).sites.push(site);
    else {
      const mod = graph.load(file);
      if (mod) gated.set(file, { mod, sites: [site] });
    }
  }
  const runsByFile = new Map();
  for (const run of runs) {
    if (!runsByFile.has(run.file)) runsByFile.set(run.file, []);
    runsByFile.get(run.file).push(run);
  }
  // A launcher covers the directory it lives in (compiled out/ and dist/ map back to src/) and any
  // directory its source names.
  const launcherFor = (file) =>
    launchers.find((l) => {
      if (!l.script) return false;
      const dir = path.posix.dirname(l.script).replace(/\/(?:out|dist)(\/|$)/, '/src$1');
      if (/(^|\/)(?:test|tests|__tests__|e2e)(\/|$)/.test(dir) && file.startsWith(`${dir}/`))
        return true;
      const fileDir = path.posix.dirname(file);
      return fileDir.includes('/') && l.text.includes(fileDir);
    });

  const failures = [];
  for (const [file, { mod, sites }] of gated) {
    const fileRuns = runsByFile.get(file) ?? [];
    if (fileRuns.length === 0) {
      const launcher = launcherFor(file);
      if (launcher) {
        unclassified.push({
          file,
          line: sites[0].line,
          why: `CI runs it through \`${launcher.command}\`, a launcher whose child env the guard does not read`,
        });
        continue;
      }
    }
    for (const site of sites) {
      const { selfSet } = site;
      // A run exists only where the config selected the file, so any run satisfies it.
      if (site.configGate && fileRuns.length > 0) continue;
      let satisfied = false;
      const missingPerRun = [];
      for (const run of fileRuns) {
        const env = new Map([...run.env, ...selfSet]);
        const outcome = gateOutcome(analyzer, mod, site, env);
        const missing = (site.required ?? site.names).filter((n) => !env.has(n));
        if (
          outcome === 'runs' ||
          ((outcome === 'unknown' || outcome === 'maybe') && missing.length === 0)
        ) {
          satisfied = true;
          break;
        }
        // Everything is set and the gate still skips: blame the names whose value decides it.
        const refused =
          missing.length === 0
            ? site.names.filter(
                (n) => gateOutcome(analyzer, mod, site, new Map([...env, [n, null]])) !== 'skips',
              )
            : [];
        missingPerRun.push({
          run,
          missing:
            missing.length > 0
              ? missing
              : refused.length > 0
                ? refused
                : (site.required ?? site.names),
        });
      }
      if (satisfied) continue;
      let names;
      if (missingPerRun.length === 0) names = site.required ?? site.names;
      else {
        names = missingPerRun.reduce(
          (acc, { missing }) => acc.filter((n) => missing.includes(n)),
          [...missingPerRun[0].missing],
        );
        if (names.length === 0) names = [...new Set(missingPerRun.flatMap((m) => m.missing))];
      }
      for (const name of names) {
        let reason;
        let detail = '';
        const droppedRun = fileRuns.find((run) => run.dropped.has(name));
        if (fileRuns.length === 0) reason = 'runs-nowhere';
        else if (droppedRun) {
          reason = 'dropped-by-turbo';
          detail = droppedRun.step;
        } else if (fileRuns.some((run) => run.env.has(name) || selfSet.has(name))) {
          reason = 'value-refused';
          detail = fileRuns.find((run) => run.env.has(name))?.step ?? 'the file itself';
        } else if (setAnywhere.has(name)) {
          reason = 'set-elsewhere';
          detail = setAnywhere.get(name);
        } else reason = 'set-nowhere';
        if (!failures.some((f) => f.file === file && f.name === name)) {
          failures.push({
            file,
            name,
            line: site.line,
            kind: site.kind,
            reason,
            detail,
            steps: [...new Set(fileRuns.map((r) => r.step))],
          });
        }
      }
    }
  }

  const decl = options.declarations ?? loadDeclarations(root, options.declarationsPath);
  const knownFlaws = options.knownFlaws ?? readText(root, KNOWN_FLAWS_PATH) ?? '';
  const frozen = options.frozenPendingCi ?? FROZEN_PENDING_CI;
  const { problems, suppressed } = validateDeclarations(decl, {
    knownFlaws,
    frozen,
    failures,
    fileSet,
    gatedFiles: new Set(gated.keys()),
  });
  const undeclared = failures.filter((f) => !suppressed.has(`${f.name}\u0000${f.file}`));
  problems.push(
    ...checkUnclassified(unclassified, options.frozenUnclassified ?? FROZEN_UNCLASSIFIED),
  );

  const rustUnclassified = files
    .filter((f) => f.endsWith('.rs'))
    .filter((f) => {
      const text = readText(root, f) ?? '';
      return /#\[(?:tokio::)?test\b/.test(text) && /\benv::var(?:_os)?\s*\(|option_env!/.test(text);
    });
  const pythonUnclassified = files
    .filter((f) => /(^|\/)test_[^/]*\.py$|_test\.py$/.test(f))
    .filter((f) => /os\.environ|getenv\(/.test(readText(root, f) ?? ''));

  return {
    gatedFiles: gated.size,
    gatedList: [...gated.keys()].sort(),
    failures,
    undeclared,
    problems,
    unclassified,
    rustUnclassified,
    pythonUnclassified,
    declarationsMissing: decl.missing,
  };
}

/** A new unclassified gate fails; a frozen entry that no longer matches is stale. */
export function checkUnclassified(unclassified, frozen) {
  const problems = [];
  const byFile = new Map();
  for (const item of unclassified) {
    if (!byFile.has(item.file)) byFile.set(item.file, []);
    byFile.get(item.file).push(item);
  }
  for (const [file, items] of byFile) {
    const entry = frozen[file];
    const allowed = entry?.sites ?? 0;
    if (items.length > allowed) {
      const where = items.map((item) => `${file}:${item.line} ${item.why}`).join('; ');
      problems.push(
        `${allowed === 0 ? 'a new gate' : `${items.length - allowed} new gate(s)`} the guard cannot classify (${where}). FROZEN_UNCLASSIFIED is closed: make the condition read the environment directly so the guard can check CI sets it, or make the runtime probe an assertion instead of a skip`,
      );
    } else if (items.length < allowed)
      problems.push(
        `FROZEN_UNCLASSIFIED: stale, ${file} now has ${items.length} unclassified site(s), not ${allowed}; lower the count in the guard`,
      );
  }
  for (const file of Object.keys(frozen)) {
    if (!byFile.has(file))
      problems.push(
        `FROZEN_UNCLASSIFIED: stale, ${file} has no unclassified gate any more; delete it from the guard`,
      );
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Output

const REASON_TITLES = {
  'dropped-by-turbo':
    'Set in the CI step that runs the file, but dropped by turbo strict env mode (add the name to the turbo.json task env):',
  'set-nowhere': 'Set by no workflow at all:',
  'set-elsewhere': 'Set in CI, but not in a job that runs the file:',
  'runs-nowhere': 'Gated files that no CI job runs:',
  'value-refused':
    'Set in the CI step that runs the file, but to a value the gate refuses (a fixture where a real credential is needed):',
};

function groupByDir(list) {
  const groups = new Map();
  for (const file of list) {
    const dir = path.posix.dirname(file);
    if (!groups.has(dir)) groups.set(dir, []);
    groups.get(dir).push(path.posix.basename(file));
  }
  return [...groups].map(([dir, names]) => `  ${dir}/: ${names.join(', ')}`);
}

export function formatReport(result) {
  const lines = [];
  if (result.declarationsMissing)
    lines.push(`note: ${DECLARATIONS_PATH} is absent, so nothing is declared`);
  lines.push(
    `check-env-gated-tests: ${result.gatedFiles} test files gate on an environment variable; ` +
      `${result.undeclared.length} (file, variable) pairs are unset in the CI job that runs the file and undeclared; ` +
      `${result.failures.length - result.undeclared.length} declared.`,
  );
  for (const reason of [
    'dropped-by-turbo',
    'value-refused',
    'set-nowhere',
    'set-elsewhere',
    'runs-nowhere',
  ]) {
    const items = result.undeclared.filter((f) => f.reason === reason);
    if (items.length === 0) continue;
    lines.push('', REASON_TITLES[reason]);
    const byName = new Map();
    for (const item of items) {
      if (!byName.has(item.name)) byName.set(item.name, []);
      byName.get(item.name).push(item);
    }
    for (const [name, list] of [...byName].sort()) {
      const extra = ['dropped-by-turbo', 'set-elsewhere', 'value-refused'].includes(reason)
        ? ` (set in ${list[0].detail})`
        : '';
      lines.push(`  ${name}${extra}`);
      for (const item of list)
        lines.push(
          `    ${item.file}:${item.line} (${item.kind}${item.steps.length > 0 ? `; runs in ${item.steps.join('; ')}` : ''})`,
        );
    }
  }
  if (result.problems.length > 0) {
    lines.push('', 'Declaration problems:');
    for (const problem of result.problems) lines.push(`  ${problem}`);
  }
  if (result.unclassified.length > 0) {
    lines.push(
      '',
      `Not classified (${result.unclassified.length}; listed so they are not passed silently):`,
    );
    for (const item of result.unclassified) lines.push(`  ${item.file}:${item.line} ${item.why}`);
  }
  if (result.rustUnclassified.length > 0) {
    lines.push(
      '',
      `Not classified: ${result.rustUnclassified.length} Rust test files read the environment; this guard reads JavaScript and TypeScript gates only:`,
    );
    lines.push(...groupByDir(result.rustUnclassified));
  }
  if (result.pythonUnclassified.length > 0) {
    lines.push(
      '',
      `Not classified: ${result.pythonUnclassified.length} Python test files read the environment:`,
    );
    lines.push(...groupByDir(result.pythonUnclassified));
  }
  if (result.undeclared.length > 0 || result.problems.length > 0) {
    lines.push(
      '',
      `Wire each variable in the CI job that runs the file (and in turbo.json where turbo runs it), or declare it in ${DECLARATIONS_PATH}: ` +
        'local-only only when the reason names something CI cannot have.',
    );
  }
  return lines.join('\n');
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--root') options.root = path.resolve(argv[++i]);
    else if (a === '--declarations') options.declarationsPath = path.resolve(argv[++i]);
    else if (a === '--json') options.json = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  return options;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const options = parseArgs(process.argv.slice(2));
  const result = checkEnvGatedTests(options.root ?? REPO_ROOT, options);
  if (options.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else process.stdout.write(`${formatReport(result)}\n`);
  process.exitCode = result.undeclared.length > 0 || result.problems.length > 0 ? 1 : 0;
}
