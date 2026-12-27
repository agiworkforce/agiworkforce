#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { workspaceFiles } from './lib/comment-scan.mjs';

const root = process.cwd();
const errors = [];

const ledgerPath = 'docs/agent-context/non-md-artifact-status.json';

function absolute(relativePath) {
  return path.join(root, relativePath);
}

function exists(relativePath) {
  return fs.existsSync(absolute(relativePath));
}

function readJson(relativePath) {
  try {
    return JSON.parse(fs.readFileSync(absolute(relativePath), 'utf8'));
  } catch (error) {
    errors.push(`${relativePath} is not valid JSON: ${error.message}`);
    return null;
  }
}

// What the repository holds or could commit: tracked files and untracked files git does not
// ignore. Folders the checkout excludes on purpose (.git/info/exclude) are local data, not
// repository artifacts, as every guard that reads `git ls-files -co` already treats them.
const repositoryFiles = workspaceFiles();

function listFilesRecursive(relativeDir) {
  const prefix = `${relativeDir.replace(/\/$/, '')}/`;
  return repositoryFiles.filter((file) => file.startsWith(prefix));
}

function hasFiles(relativeDir) {
  return listFilesRecursive(relativeDir).length > 0;
}

const ledger = readJson(ledgerPath);
if (ledger) {
  for (const key of [
    'version',
    'lastUpdated',
    'keepActive',
    'rebuildRequired',
    'archivedHistorical',
  ]) {
    if (!ledger[key]) {
      errors.push(`${ledgerPath} missing ${key}`);
    }
  }

  const apiEntry = (ledger.rebuildRequired ?? []).find((entry) => entry.path === 'docs/api/**');
  if (!apiEntry || apiEntry.status !== 'rebuild-required') {
    errors.push(`${ledgerPath} must mark docs/api/** as rebuild-required`);
  }
}

const blockedLiveDirs = [
  'docs/audit',
  'docs/screenshots',
  'docs/design/brand-mark-proposals',
  'docs/design/mobile-wireframes-2026-05-18',
  'audit/repo-organization/reference-index',
];

for (const dir of blockedLiveDirs) {
  if (exists(dir) && hasFiles(dir)) {
    errors.push(`${dir} is historical evidence; delete it, git history is the archive`);
  }
}

const blockedLiveFiles = [
  'docs/design/pitch-deck-verified-numbers-2026-05-17.md',
  'tasks/research/_evidence.csv',
  'tasks/research/_risk_register.csv',
  'tasks/research/_search_log.csv',
];

for (const file of blockedLiveFiles) {
  if (exists(file)) {
    errors.push(`${file} is historical evidence; delete it, git history is the archive`);
  }
}

for (const file of listFilesRecursive('tasks/team-status')) {
  if (file.endsWith('.txt')) {
    errors.push(`${file} is raw historical output; delete it, git history is the archive`);
  }
}

const allowedLiveNonMarkdownPrefixes = [
  'audit/ledger/',
  'audit/prior-audits/evidence/',
  'audit/prior-audits/website-launch/',
  'docs/agent-context/',
  'docs/research/evidence/',
  'apps/desktop/docs/qa/',
  'apps/extension-vscode/docs/preview/',
  'docs/remediation/',
  'docs/generated/',
  'docs/specs/',
  'docs/work/',
];
const allowedLiveNonMarkdownFiles = new Set([
  'audit/registers/code-reachability-inventory.json',
  'audit/registers/capability-gaps.csv',
  'audit/registers/release-classification.csv',
  'audit/baselines/ui-gaps-baseline.json',
  'audit/registers/ui-gaps.csv',
  'audit/baselines/theme-only-text-colours.json',
  'audit/baselines/raw-error-to-user.json',
  'audit/baselines/seo-ai-visibility-2026-11-07.json',
  'audit/baselines/seo-content-2026-11-07.json',
  // The page notes that check:web-frontend-docs reads, one file for each area.
  'docs/architecture/web-frontend/routes/account.json',
  'docs/architecture/web-frontend/routes/chat.json',
  'docs/architecture/web-frontend/routes/public.json',
  'docs/compliance/policy-versions.json',
  'docs/compliance/soc2-controls.json',
  'docs/compliance/trust-claims.json',
  'docs/marketing/seo/keyword-map.csv',
  'docs/marketing/seo/page-disposition.csv',
  'docs/marketing/seo/redirect-map.csv',
  'docs/security/security-claims.json',
  'docs/product/surface-feature-matrix.json',
  'docs/research/mobile-layout-2026-11-12/features.jsonl',
  'docs/research/mobile-layout-2026-11-12/screens.jsonl',
]);

const SCAN_ROOTS = [
  'docs',
  'audit',
  'apps/cli/docs',
  'apps/desktop/docs',
  'apps/extension/docs',
  'apps/extension-vscode/docs',
  'apps/mobile/docs',
  'apps/web/docs',
];

for (const scanRoot of SCAN_ROOTS) {
  for (const file of listFilesRecursive(scanRoot)) {
    if (file.endsWith('.md')) continue;

    if (file.endsWith('/.DS_Store') || path.basename(file) === '.DS_Store') {
      errors.push(
        `${file} is local filesystem junk and must not be tracked or left in docs/audit/tasks`,
      );
      continue;
    }

    if (
      !allowedLiveNonMarkdownFiles.has(file) &&
      !allowedLiveNonMarkdownPrefixes.some((prefix) => file.startsWith(prefix))
    ) {
      errors.push(`${file} is an unclassified live non-Markdown artifact`);
    }
  }
}

if (errors.length > 0) {
  console.error('Non-Markdown artifact check failed:');
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log('Non-Markdown artifact check passed.');
