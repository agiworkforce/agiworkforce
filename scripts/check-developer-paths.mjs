#!/usr/bin/env node
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

// Product source, tests, builds and current documentation must not depend on one developer's
// machine (docs/decisions/2026-11-28-founder-decisions.md, D-2026-11-28-35). A home-directory
// path may name only a fictional or platform account listed in
// scripts/config/developer-path-placeholders.json, so the result is the same on every machine and
// in CI; the running user's own name is refused even if someone lists it.
const PLACEHOLDERS = 'scripts/config/developer-path-placeholders.json';
const SCOPE = [
  'apps/',
  'packages/',
  'crates/',
  'services/',
  'infrastructure/',
  'scripts/',
  'tools/',
  '.github/',
  '.agents/',
  '.claude/',
  'docs/architecture/',
  'docs/compliance/',
  'docs/decisions/',
  'docs/development/',
  'docs/product/',
  'docs/runbooks/',
  'docs/security/',
  'docs/specs/',
  'docs/standards/',
  'docs/agent-context/',
];
const OUT_OF_SCOPE = ['docs/agent-context/generated/', 'scripts/check-developer-paths.test.mjs'];
const ROOT_FILE = /^[^/]+$/;
const ROOT_FILE_EXCLUDED = new Set(['CHANGELOG.md']);
const TEXT =
  /\.(?:[cm]?[jt]sx?|json|jsonc|md|mdx|rs|toml|ya?ml|sh|py|swift|kt|kts|gradle|plist|xml|html|css|sql|txt|env|example)$/i;
const SHARED_ACCOUNTS = new Set([
  'runner',
  'root',
  'user',
  'nobody',
  'linuxbrew',
  'ubuntu',
  'vscode',
  'node',
  'admin',
  'ci',
  'builder',
]);
const MAX_BYTES = 2 * 1024 * 1024;

export function developerNames(env = process.env) {
  const names = new Set();
  try {
    names.add(os.userInfo().username);
  } catch {
    // A sandbox without a passwd entry still has a home directory.
  }
  names.add(path.basename(os.homedir()));
  for (const name of (env.AGI_DEVELOPER_PATH_NAMES ?? '').split(',')) names.add(name.trim());
  return [...names].filter((name) => name && !SHARED_ACCOUNTS.has(name.toLowerCase()));
}

const HOME_PATH =
  /(?<![A-Za-z0-9._~-])(?:\/Users\/|\/home\/|[A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/))([A-Za-z0-9._-]+)/g;

export function loadPlaceholders(root) {
  const config = JSON.parse(fs.readFileSync(path.join(root, PLACEHOLDERS), 'utf8'));
  return new Set(
    [...Object.keys(config.platformAccounts ?? {}), ...(config.fixtures ?? [])].map((name) =>
      name.toLowerCase(),
    ),
  );
}

export function findDeveloperPaths(files, { placeholders, refused = [] }) {
  const refusedSet = new Set(refused.map((name) => name.toLowerCase()));
  const findings = [];
  for (const [file, text] of files) {
    const lines = text.split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      for (const match of lines[index].matchAll(HOME_PATH)) {
        const name = match[1].toLowerCase().replace(/\.+$/, '');
        if (!name || name.startsWith('.')) continue;
        if (refusedSet.has(name) || !placeholders.has(name)) {
          findings.push({ file, line: index + 1, text: match[0] });
        }
      }
    }
  }
  return findings;
}

export function inScope(file) {
  if (OUT_OF_SCOPE.some((prefix) => file.startsWith(prefix))) return false;
  if (ROOT_FILE.test(file)) return !ROOT_FILE_EXCLUDED.has(file);
  return SCOPE.some((prefix) => file.startsWith(prefix));
}

function main() {
  const root = process.cwd();
  const listed = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  })
    .split('\0')
    .filter((file) => file && inScope(file) && TEXT.test(file));
  const files = new Map();
  for (const file of listed) {
    const full = path.join(root, file);
    try {
      const stat = fs.statSync(full);
      if (stat.isFile() && stat.size <= MAX_BYTES) files.set(file, fs.readFileSync(full, 'utf8'));
    } catch {
      continue;
    }
  }
  const findings = findDeveloperPaths(files, {
    placeholders: loadPlaceholders(root),
    refused: developerNames(),
  });
  if (findings.length === 0) {
    console.log(
      `Developer path check passed: ${files.size} files name only placeholder or platform accounts.`,
    );
    return;
  }
  console.error(
    `Developer path check failed: these home-directory paths name an account that is not in ${PLACEHOLDERS}.`,
  );
  for (const finding of findings.slice(0, 50)) {
    console.error(`- ${finding.file}:${finding.line} (${finding.text})`);
  }
  if (findings.length > 50) console.error(`- ...and ${findings.length - 50} more.`);
  console.error(
    'Use a repository-relative path, a configured test resource, or a listed placeholder such as /Users/someone.',
  );
  process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
