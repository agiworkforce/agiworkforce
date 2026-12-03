// A lower bound of the repository files workspace tests read from outside
// their own package: relative imports and URLs that leave the package, and
// string literals naming an existing repository path (a whole relative path,
// or a top-level directory followed by more segments). Only paths that exist
// in the checkout count, so fixture strings that name nothing are ignored.
// production-deploy-scope.test.mjs uses it to fail when a JavaScript test
// lane's inputs omit a file its tests read.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { GIT_MAX_BUFFER } from './git-output.mjs';

const TEST_FILE = /(\.test|\.spec)\.[cm]?[jt]sx?$|\/__tests__\/.*\.[cm]?[jt]sx?$/;
const TOP_LEVEL =
  /^(\.github|\.agents|docs|audit|scripts|knowledge-base|crates|tools|cookbook|apps|packages|services|infrastructure)\//;
const ROOT_FILE = /^[A-Za-z][\w.-]*\.(json|md|toml|ya?ml|ts|mjs)$/;
const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '.mts', '.mjs', '.js', '/index.ts', '/index.js'];

function packageRoot(root, file) {
  let directory = path.posix.dirname(file);
  while (directory !== '.' && !fs.existsSync(path.join(root, directory, 'package.json'))) {
    directory = path.posix.dirname(directory);
  }
  return directory;
}

// Tracked paths and every directory above them, compared case-exactly (a
// case-insensitive file system would otherwise match PLAN.md for plan.md).
function trackedPaths(root) {
  const paths = new Set();
  const files = execFileSync('git', ['ls-files', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  })
    .split('\0')
    .filter(Boolean);
  for (const file of files) {
    paths.add(file);
    for (let at = file.indexOf('/'); at !== -1; at = file.indexOf('/', at + 1)) {
      paths.add(file.slice(0, at));
    }
  }
  return paths;
}

function existing(tracked, candidate) {
  const normalized = path.posix.normalize(candidate).replace(/\/$/, '');
  if (!normalized || normalized === '.' || normalized.startsWith('..')) return null;
  if (normalized.split('/').includes('node_modules')) return null;
  for (const suffix of RESOLVE_SUFFIXES) {
    if (tracked.has(normalized + suffix)) return normalized + suffix;
  }
  return null;
}

export function workspaceTestFiles(root) {
  return execFileSync(
    'git',
    ['ls-files', '-z', '--', 'apps', 'packages', 'services', 'infrastructure'],
    { cwd: root, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER },
  )
    .split('\0')
    .filter((file) => TEST_FILE.test(file));
}

// Returns [{ test, path }] for every repository path a test reads outside its
// package directory.
export function workspaceTestReads(root, files = workspaceTestFiles(root)) {
  const tracked = trackedPaths(root);
  const reads = [];
  for (const test of files) {
    let text;
    try {
      text = fs.readFileSync(path.join(root, test), 'utf8');
    } catch {
      continue;
    }
    const directory = path.posix.dirname(test);
    const own = packageRoot(root, test);
    const local = (literal) =>
      tracked.has(path.posix.normalize(path.posix.join(own, literal)).replace(/\/$/, '')) ||
      tracked.has(path.posix.normalize(path.posix.join(directory, literal)).replace(/\/$/, ''));
    const candidates = new Set();
    for (const match of text.matchAll(
      /(?:from\s+|import\s*\(\s*|require\s*\(\s*|new URL\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g,
    )) {
      candidates.add(path.posix.join(directory, match[1]));
    }
    for (const match of text.matchAll(/['"`](\.\.\/[\w.\-/]+)['"`]/g)) {
      candidates.add(path.posix.join(directory, match[1]));
    }
    for (const match of text.matchAll(/['"`]([.A-Za-z][\w.\-/]*)['"`]/g)) {
      const literal = match[1];
      if ((TOP_LEVEL.test(literal) || ROOT_FILE.test(literal)) && !local(literal)) {
        candidates.add(literal);
      }
    }
    for (const match of text.matchAll(
      /['"](\.github|\.agents|docs|audit|scripts|knowledge-base|crates|tools)['"]\s*,\s*['"]([\w.\-/]+)['"]/g,
    )) {
      if (!local(match[1])) candidates.add(`${match[1]}/${match[2]}`);
    }
    for (const candidate of candidates) {
      const file = existing(tracked, candidate);
      if (file && !(file === own || file.startsWith(`${own}/`))) reads.push({ test, path: file });
    }
  }
  return reads;
}
