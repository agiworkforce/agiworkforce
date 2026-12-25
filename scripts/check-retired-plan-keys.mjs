#!/usr/bin/env node

// A retired plan spelling is not a plan. The billing catalog's own keys are the
// only plan keys (`parseBillingPlanTier` in billing-catalog.ts); every stored
// row was rewritten to them by migration 0442, and a payment provider names its
// plan through price metadata or a store product key. A retired spelling as a
// string literal in product code is how an alias creeps back in, and how
// `pro_plus` came to be read as Free. This guard fails on one.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const RETIRED_PLAN_KEYS = Object.freeze([
  'hobby',
  'pro_plus',
  'pro+',
  'max_plus',
  'max+',
  'max-plus',
  'max15x',
  'max-15x',
  'max_20x',
  'max-20x',
  'max_5x',
  'max_15x',
]);

// Plans removed from the product whose key is an ordinary word (an auth scheme,
// a notification type, a quality level). A literal counts only where it is used
// as a plan: its line names a plan or tier, or it sits among other plan keys.
export const REMOVED_PLAN_WORDS = Object.freeze(['basic']);

const PLAN_KEYS_IN_LISTS = 'free|premium|max|ultra|team|team_premium|enterprise|byok';
const PLAN_CONTEXT = /plan|tier|subscri/i;

export const SCAN_ROOTS = Object.freeze(['apps', 'packages', 'crates', 'scripts']);

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.rs',
  '.swift',
  '.kt',
]);

// Each exemption names why it may still spell a retired key.
export const EXEMPT_PATHS = Object.freeze([
  {
    prefix: 'apps/web/db/neon/',
    why: 'the append-only migration chain; 0442 is the migration that rewrites the retired keys',
  },
  {
    prefix: 'packages/contracts/types/src/renamed-plan-keys.ts',
    why: 'the read alias for values written before Ultra took its own key',
  },
  {
    prefix: 'crates/agiworkforce-model-registry/src/renamed_plan_keys.rs',
    why: 'the same read alias for the Rust readers, including the CLI tier cache on disk',
  },
  {
    prefix: 'scripts/check-retired-plan-keys',
    why: 'this guard and its test name the retired keys',
  },
  {
    prefix: 'scripts/billing/stripe-catalog-plan.mjs',
    why: 'names the Stripe prices of the removed Basic plan so the sync can archive them',
  },
  {
    prefix: 'scripts/check-plan-tier-predicates.mjs',
    why: 'catches a raw comparison with the removed plan',
  },
  {
    prefix: 'scripts/lib/client-trusted-authz.mjs',
    why: 'a client that sends the removed plan is refused like one that sends a plan on sale',
  },
  {
    prefix: 'scripts/research/',
    why: 'dated research inputs, computed over the plans of their date',
  },
  {
    prefix: 'apps/desktop/src-tauri/src/core/llm/llm_router.rs',
    why: 'the unshipped Tauri build reads plan names from its own local sqlite rows, which no server migration reaches',
  },
]);

function isTestPath(relativePath) {
  return (
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(relativePath) ||
    /_test\.rs$/.test(relativePath) ||
    /(^|\/)(__tests__|__mocks__|__fixtures__|tests|test|fixtures|e2e)\//.test(relativePath)
  );
}

function literalPattern() {
  const escaped = RETIRED_PLAN_KEYS.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(['"\`])(${escaped.join('|')})\\1`, 'g');
}

// A comment may name a retired key to say it is gone, and an assertion may
// prove a reader refuses one; neither reads it as a plan.
function isCommentOrAssertion(line) {
  const trimmed = line.trim();
  return /^(\/\/|\/\*|\*|#)/.test(trimmed) || /\bassert(_eq|_ne)?!?\(|\bexpect\(/.test(trimmed);
}

const REMOVED_WORD = new RegExp(
  `(['"\`])(${REMOVED_PLAN_WORDS.join('|')})\\1|(?<![\\w.$'"\`-])(${REMOVED_PLAN_WORDS.join('|')}):(?!:)`,
  'g',
);
const OTHER_PLAN_KEY = new RegExp(
  `(['"\`])(?:${PLAN_KEYS_IN_LISTS})\\1|(?<![\\w.$-])(?:${PLAN_KEYS_IN_LISTS}):(?!:)`,
);

function removedPlanWords(lines, index) {
  const line = lines[index];
  const words = [...line.matchAll(REMOVED_WORD)].map((match) => match[2] ?? match[3]);
  if (words.length === 0) return [];
  const amongPlans = [lines[index - 1], line, lines[index + 1]].some(
    (near) => near !== undefined && OTHER_PLAN_KEY.test(near),
  );
  return amongPlans || PLAN_CONTEXT.test(line) ? words : [];
}

export function findRetiredPlanKeys(text) {
  const pattern = literalPattern();
  const hits = [];
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    if (isCommentOrAssertion(line)) return;
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(line)) !== null) hits.push({ line: index + 1, key: match[2] });
    for (const key of removedPlanWords(lines, index)) hits.push({ line: index + 1, key });
  });
  return hits;
}

export function scanFiles({ repoRoot = REPO_ROOT, files }) {
  const violations = [];
  for (const relativePath of files) {
    if (!SCAN_ROOTS.some((root) => relativePath.startsWith(`${root}/`))) continue;
    if (!SOURCE_EXTENSIONS.has(path.extname(relativePath))) continue;
    if (isTestPath(relativePath)) continue;
    if (relativePath.split('/').includes('node_modules')) continue;
    if (EXEMPT_PATHS.some((entry) => relativePath.startsWith(entry.prefix))) continue;
    let text;
    try {
      text = readFileSync(path.join(repoRoot, relativePath), 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      throw error;
    }
    for (const hit of findRetiredPlanKeys(text)) violations.push({ file: relativePath, ...hit });
  }
  return violations;
}

function trackedFiles(repoRoot) {
  return execFileSync(
    'git',
    ['-C', repoRoot, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 },
  )
    .split('\0')
    .filter(Boolean);
}

function main() {
  const violations = scanFiles({ files: trackedFiles(REPO_ROOT) });
  if (violations.length > 0) {
    console.error('Retired plan keys are spelled in product code:\n');
    for (const violation of violations) {
      console.error(`  ${violation.file}:${violation.line}  "${violation.key}"`);
    }
    console.error(
      '\nRead a plan through parseBillingPlanTier or requireBillingPlanTier in ' +
        'packages/contracts/types/src/billing-catalog.ts; a retired spelling is not a plan.',
    );
    process.exitCode = 1;
    return;
  }
  console.log('check-retired-plan-keys: no retired plan key in product code');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
