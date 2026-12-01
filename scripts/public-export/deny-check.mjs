#!/usr/bin/env node
// The last gate before anything leaves this repository for a public one. It reads the exact tree
// that will be committed and fails on any file that is not on the target's allowlist, that matches
// the never-export list, that the secret scanner reports, or that the scanner could not read.
//
// The never-export list lives here, in code, and not in targets.json: the publish list must not be
// able to loosen it. It is matched against the published path and, for a copied file, against the
// path it was copied from, so a file cannot be laundered through an innocent published name.
//
// Node built-ins only: the publish job runs it without installing any package.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { initSandboxRepository, sandboxGit, sandboxGitEnv } from '../lib/sandbox-git.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SECRET_SCANNER = path.join(HERE, '..', 'check-secrets.mjs');

export const MAX_FILE_BYTES = 2 * 1024 * 1024;

// Root-anchored prefixes, matched case-insensitively. Source prefixes apply to the repository path
// a file was copied from; published prefixes apply to where it lands in the public repository.
const SOURCE_PREFIXES = [
  {
    category: 'application source',
    prefixes: ['apps/', 'packages/', 'crates/', 'services/', 'infrastructure/', 'tools/'],
  },
  {
    category: 'internal records',
    prefixes: ['audit/', 'docs/research/', 'docs/work/', 'knowledge-base/'],
  },
  { category: 'internal scripts', prefixes: ['scripts/'] },
  { category: 'code repository workflows', prefixes: ['.github/'] },
];

const PUBLISHED_PREFIXES = [
  {
    category: 'application source',
    prefixes: ['apps/', 'packages/', 'crates/', 'services/', 'infrastructure/'],
  },
  {
    category: 'internal records',
    prefixes: ['audit/', 'docs/research/', 'docs/work/', 'knowledge-base/'],
  },
];

// Files the site already serves to anyone. A copy may come from here although `apps/` is source.
const PUBLIC_ASSET_SOURCE = 'apps/web/public/';

// Matched against every path segment, at any depth, on both paths.
const SEGMENT_RULES = [
  {
    category: 'agent configuration',
    test: (s) => ['.claude', '.agents', '.codex', '.cursor'].includes(s),
  },
  { category: 'internal records', test: (s) => ['audit', 'knowledge-base'].includes(s) },
  { category: 'founder scripts', test: (s) => s === 'founder' },
  { category: 'repository internals', test: (s) => s === '.git' || s === 'node_modules' },
  { category: 'prices and costs', test: (s) => /pric|billing|cost|economic|margin/.test(s) },
];

// Matched against the file name, at any depth, on both paths.
const NAME_RULES = [
  { category: 'agent rules', test: (n) => n === 'agents.md' || n === 'claude.md' },
  { category: 'internal plans', test: (n) => n === 'plan.md' || n === 'dpdp_progress.md' },
  { category: 'environment files', test: (n) => n.startsWith('.env') },
  {
    category: 'model catalog curation',
    test: (n) => ['models.curation.json', 'model-families.json', 'models.json'].includes(n),
  },
  {
    category: 'key material',
    test: (n) =>
      /\.(pem|key|p8|p12|pfx|jks|keystore|mobileprovision)$/.test(n) ||
      /^id_(rsa|dsa|ecdsa|ed25519)/.test(n),
  },
  {
    category: 'deploy or provisioning script',
    test: (n) => /deploy|provision/.test(n) && /\.(sh|bash|zsh|mjs|cjs|js|ts|py|ps1|rb)$/.test(n),
  },
];

// The scanner skips its own source and reads its exemptions from this path in the tree it scans,
// so a published file at either path would blind it.
const SCANNER_BLIND_SPOTS = ['scripts/check-secrets.mjs', 'scripts/secret-scan-allowlist.json'];

// A developer's home directory names the machine and the person, and nothing public needs it.
const DEVELOPER_PATH = /(?:\/Users\/|\/home\/)[A-Za-z0-9._-]+\//;

function prefixHit(lower, table) {
  for (const { category, prefixes } of table) {
    if (prefixes.some((prefix) => lower.startsWith(prefix))) return category;
  }
  return null;
}

/** The never-export categories a path falls into, empty when it is exportable. */
export function neverExportCategories(relPath, { source = false } = {}) {
  const lower = relPath.toLowerCase();
  const hits = new Set();
  const prefix = prefixHit(lower, source ? SOURCE_PREFIXES : PUBLISHED_PREFIXES);
  if (prefix && !(source && lower.startsWith(PUBLIC_ASSET_SOURCE))) hits.add(prefix);
  const segments = lower.split('/');
  for (const segment of segments) {
    for (const rule of SEGMENT_RULES) if (rule.test(segment)) hits.add(rule.category);
  }
  const name = segments[segments.length - 1];
  for (const rule of NAME_RULES) if (rule.test(name)) hits.add(rule.category);
  return [...hits].sort();
}

function validRelative(relPath) {
  if (typeof relPath !== 'string' || relPath.length === 0) return false;
  if (relPath.startsWith('/') || relPath.includes('\\')) return false;
  return relPath
    .split('/')
    .every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/**
 * Every entry under `dir` except a top-level `.git` directory, as POSIX relative paths. A symbolic
 * link or anything else that is not a plain file or directory is returned as a problem rather than
 * followed: it could point anywhere on the machine.
 */
export function walkTree(dir) {
  const files = [];
  const problems = [];
  const visit = (absDir, relDir) => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (rel === '.git') continue;
      const stat = fs.lstatSync(path.join(absDir, entry.name));
      if (stat.isSymbolicLink())
        problems.push(`${rel}: is a symbolic link; publish only plain files`);
      else if (stat.isDirectory()) visit(path.join(absDir, entry.name), rel);
      else if (stat.isFile()) files.push(rel);
      else problems.push(`${rel}: is not a plain file`);
    }
  };
  visit(dir, '');
  return { files: files.sort(), problems };
}

const UTF8 = new TextDecoder('utf-8', { fatal: true });

function readText(absPath) {
  try {
    return UTF8.decode(fs.readFileSync(absPath));
  } catch {
    return null;
  }
}

/**
 * Runs scripts/check-secrets.mjs over a throwaway Git copy of the tree with every file tracked, so
 * nothing is hidden by a .gitignore or by the scanner's untracked-build-output rule, and no
 * reviewed exemption from this repository applies. The scanner must report having read exactly as
 * many files as the tree holds: a file it skipped is a file nobody checked.
 */
export function scanSecrets(dir, fileCount) {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'public-export-scan-'));
  try {
    fs.cpSync(dir, sandbox, {
      recursive: true,
      filter: (src) => path.relative(dir, src).split(path.sep)[0] !== '.git',
    });
    initSandboxRepository(sandbox, { stdio: 'ignore' });
    sandboxGit(sandbox, ['add', '--all', '--force', '.'], { stdio: 'ignore' });
    const run = spawnSync(process.execPath, [SECRET_SCANNER], {
      cwd: sandbox,
      encoding: 'utf8',
      env: sandboxGitEnv(),
    });
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim();
    if (run.status !== 0) return [`secret scan failed:\n${output}`];
    const scanned = /Secret scan passed \((\d+) working-tree files/.exec(output);
    if (!scanned)
      return [`secret scan printed no file count, so its result cannot be trusted:\n${output}`];
    if (Number(scanned[1]) !== fileCount) {
      return [
        `secret scan read ${scanned[1]} of ${fileCount} files; a file the scanner skips cannot be published`,
      ];
    }
    return [];
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}

/**
 * Checks the tree at `dir` against one target.
 * - `allow`: the exact published paths permitted, all of which must be present.
 * - `sources`: published path to `{ kind: 'copy', from }` or `{ kind: 'generated', generator }`.
 * - `staging`: the folder every copied file must come from.
 * Returns a list of problems; empty means the tree may be published.
 */
export function denyCheck(dir, { allow, sources, staging }) {
  const errors = [];
  const allowed = new Set(allow);
  const { files, problems } = walkTree(dir);
  errors.push(...problems);

  for (const rel of files) {
    if (!validRelative(rel)) {
      errors.push(`${rel}: is not a clean relative path`);
      continue;
    }
    if (!allowed.has(rel)) errors.push(`${rel}: is not on the allowlist`);
    for (const category of neverExportCategories(rel)) {
      errors.push(`${rel}: is on the never-export list (${category})`);
    }
    if (SCANNER_BLIND_SPOTS.includes(rel.toLowerCase())) {
      errors.push(`${rel}: would blind the secret scanner`);
    }

    const origin = sources?.[rel];
    if (!origin) {
      errors.push(`${rel}: has no recorded origin, so it did not come from the export`);
    } else if (origin.kind === 'copy') {
      const from = String(origin.from ?? '');
      if (!validRelative(from) || !from.startsWith(`${staging}/`)) {
        errors.push(`${rel}: was copied from ${from}, outside the staging folder ${staging}`);
      }
      for (const category of neverExportCategories(from, { source: true })) {
        errors.push(
          `${rel}: was copied from ${from}, which is on the never-export list (${category})`,
        );
      }
    } else if (origin.kind !== 'generated') {
      errors.push(`${rel}: has an unknown origin kind ${JSON.stringify(origin.kind)}`);
    }

    const abs = path.join(dir, rel);
    const size = fs.statSync(abs).size;
    if (size > MAX_FILE_BYTES) {
      errors.push(
        `${rel}: is ${size} bytes, over the ${MAX_FILE_BYTES} byte limit the scanner reads`,
      );
      continue;
    }
    const text = readText(abs);
    if (text === null) {
      errors.push(`${rel}: is not UTF-8 text, so the secret scanner cannot read it`);
      continue;
    }
    if (DEVELOPER_PATH.test(text)) errors.push(`${rel}: names a developer's home directory`);
  }

  const present = new Set(files);
  for (const rel of allowed) {
    if (!present.has(rel)) errors.push(`${rel}: is on the allowlist but was not produced`);
  }

  if (files.length > 0) errors.push(...scanSecrets(dir, files.length));
  return errors;
}

function main(argv) {
  const [dir, manifestPath] = argv;
  if (!dir || !manifestPath) {
    console.error('Usage: node scripts/public-export/deny-check.mjs <tree> <manifest.json>');
    process.exit(2);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const errors = denyCheck(dir, manifest);
  if (errors.length > 0) {
    console.error(`Public export deny check FAILED for ${manifest.target}:`);
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log(
    `Public export deny check passed for ${manifest.target} (${manifest.allow.length} files).`,
  );
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
