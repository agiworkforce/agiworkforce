#!/usr/bin/env node
// Purpose: fail when a text file in the tree still cites a path that was moved or deleted.
// Cost: static
// Reads: scripts/config/retired-paths.json and every text file git lists (tracked or untracked, not ignored).
//
// check:reference-integrity builds its matcher from REPO_ROOTS and excludes audit/, so a dangling
// citation of a moved audit/ or knowledge-base/ file passes it. This guard reads an explicit list
// of retired paths instead, so it sees a citation of any path a move retires, wherever it sits.
//
// A citation is one of:
// - the full repository path anywhere in the text, also after ./, ../ or a diff header's a/ or b/;
// - a Markdown link target, resolved from the citing file's folder;
// - a path in a backtick span, resolved from the citing file's folder and from each folder above
//   it up to the repository root, so `registers/a.md` in audit/decisions/x.md cites
//   audit/registers/a.md.
// A bare file name (`a.md`, no slash) is never read as a citation, in backticks or not: it names
// a file without saying which folder, and too many unrelated files share a name. Write the
// folder, or link the file, for the guard to see the citation.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { GIT_MAX_BUFFER } from './lib/git-output.mjs';
import { RETIRED_PATHS_CONFIG } from './lib/repo-paths.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG_PATH = RETIRED_PATHS_CONFIG;
const BATCH = /^B\d+[a-z]?$/;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * An entry ending in / is a folder and matches everything below it; * and ** are globs; anything
 * else is one file.
 */
export function pathMatcher(entry) {
  if (entry.endsWith('/')) return (file) => file.startsWith(entry);
  if (entry.includes('*')) {
    let source = '^';
    for (let index = 0; index < entry.length; index += 1) {
      if (entry[index] === '*' && entry[index + 1] === '*') {
        source += '.*';
        index += 1;
        if (entry[index + 1] === '/') index += 1;
      } else if (entry[index] === '*') {
        source += '[^/]*';
      } else {
        source += escapeRegex(entry[index]);
      }
    }
    const regex = new RegExp(`${source}$`);
    return (file) => regex.test(file);
  }
  return (file) => file === entry;
}

/**
 * A citation is the retired path as a whole path segment: `x/audit/a.md` and `audit/a.md.bak` are
 * other paths, while `../audit/a.md`, `audit/a.md:12` and `audit/a.md#anchor` cite it. A retired
 * folder is cited by any path below it.
 */
export function citationPattern(retired) {
  const folder = retired.endsWith('/');
  const tail = folder ? '' : '(?![A-Za-z0-9_-])(?!\\.[A-Za-z0-9])';
  // A diff header names the file as a/<path> and b/<path>.
  const diffSide = '(?<=(?<![A-Za-z0-9_./-])[ab]/)';
  return new RegExp(
    `(?:(?<![A-Za-z0-9_./-])|(?<=\\./)|${diffSide})${escapeRegex(retired)}${tail}`,
    'g',
  );
}

export function loadConfig(root) {
  return JSON.parse(fs.readFileSync(path.join(root, CONFIG_PATH), 'utf8'));
}

function validateConfig(config) {
  const failures = [];
  for (const key of ['permanentSkips', 'pendingDeletion', 'retired']) {
    if (!Array.isArray(config[key])) failures.push(`${CONFIG_PATH}: ${key} must be an array`);
  }
  if (failures.length > 0) return failures;
  for (const key of ['permanentSkips', 'pendingDeletion']) {
    for (const entry of config[key]) {
      if (typeof entry !== 'string' || entry.length === 0 || entry.startsWith('/')) {
        failures.push(
          `${CONFIG_PATH}: ${key} entry ${JSON.stringify(entry)} is not a repository path`,
        );
      }
    }
  }
  const seen = new Set();
  for (const entry of config.retired) {
    const label = JSON.stringify(entry?.path ?? entry);
    if (typeof entry?.path !== 'string' || entry.path.length === 0 || entry.path.startsWith('/')) {
      failures.push(`${CONFIG_PATH}: retired entry ${label} needs a repository path`);
      continue;
    }
    if (seen.has(entry.path)) failures.push(`${CONFIG_PATH}: ${entry.path} is retired twice`);
    seen.add(entry.path);
    if (typeof entry.replacement !== 'string' || entry.replacement.trim().length === 0) {
      failures.push(
        `${CONFIG_PATH}: ${entry.path} needs a replacement (the new path, or what replaced it)`,
      );
    }
    if (typeof entry.batch !== 'string' || !BATCH.test(entry.batch)) {
      failures.push(`${CONFIG_PATH}: ${entry.path} needs the batch that retired it, such as B3`);
    }
  }
  return failures;
}

function listFiles(root) {
  const result = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  });
  if (result.status !== 0) {
    throw new Error(
      `git ls-files failed: ${(result.stderr || result.error?.message || `exit ${result.status}`).trim()}`,
    );
  }
  return [...new Set(result.stdout.split('\0').filter(Boolean))].sort();
}

function readText(root, file) {
  const absolute = path.join(root, file);
  let stat;
  try {
    stat = fs.lstatSync(absolute);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;
  const bytes = fs.readFileSync(absolute);
  if (bytes.includes(0)) return null;
  return bytes.toString('utf8');
}

// A Markdown link target is written relative to the file that holds it, so `[x](registers/a.md)`
// in audit/README.md cites audit/registers/a.md without spelling it out.
const MARKDOWN_LINK = /\]\(\s*<?([^)\s>#?]+)/g;

function linkTargets(file, text) {
  const targets = [];
  for (const match of text.matchAll(MARKDOWN_LINK)) {
    const target = match[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('/')) continue;
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
    if (resolved.startsWith('../')) continue;
    targets.push({ resolved, index: match.index });
  }
  return targets;
}

// A backtick span holds a path written relative to the citing file or to a folder above it, as
// audit/ documents write `registers/a.md`. Only a token with a slash is a path here.
const BACKTICK_SPAN = /`([^`\n]+)`/g;

function backtickTargets(file, text) {
  const folders = [];
  for (let folder = path.posix.dirname(file); ; folder = path.posix.dirname(folder)) {
    folders.push(folder === '.' ? '' : folder);
    if (folder === '.') break;
  }
  const targets = [];
  for (const match of text.matchAll(BACKTICK_SPAN)) {
    for (const raw of match[1].split(/\s+/)) {
      const token = raw
        .replace(/^["'(<[]+|["')>\],;.]+$/g, '')
        .replace(/[#?].*$/, '')
        .replace(/:\d[\d,-]*$/, '');
      if (!token.includes('/') || /[$*{}]/.test(token)) continue;
      if (/^[a-z][a-z0-9+.-]*:/i.test(token) || token.startsWith('/') || token.startsWith('~')) {
        continue;
      }
      for (const folder of folders) {
        const resolved = path.posix.normalize(path.posix.join(folder, token));
        if (resolved.startsWith('../')) continue;
        targets.push({ resolved, index: match.index });
      }
    }
  }
  return targets;
}

function cites(resolved, retired) {
  const base = retired.replace(/\/$/, '');
  return resolved === base || resolved.startsWith(`${base}/`);
}

function lastSegment(retired) {
  return retired.path.replace(/\/$/, '').split('/').pop();
}

function citationsIn(file, text, patterns) {
  const found = new Map();
  const lineOf = (index) => text.slice(0, index).split('\n').length;
  for (const { retired, pattern } of patterns) {
    if (!text.includes(retired.path)) continue;
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const line = lineOf(match.index);
      found.set(`${retired.path}:${line}`, { retired, line });
    }
  }
  const targets = text.includes('](') ? linkTargets(file, text) : [];
  // The last segment of a retired path is in any relative citation of it, so a file without one
  // has no backtick span worth resolving.
  if (text.includes('`') && patterns.some(({ retired }) => text.includes(lastSegment(retired)))) {
    targets.push(...backtickTargets(file, text));
  }
  for (const { resolved, index } of targets) {
    for (const { retired } of patterns) {
      if (!cites(resolved, retired.path)) continue;
      const line = lineOf(index);
      found.set(`${retired.path}:${line}`, { retired, line });
    }
  }
  return [...found.values()];
}

export function checkRetiredPaths(root = REPO_ROOT) {
  const config = loadConfig(root);
  const failures = validateConfig(config);
  if (failures.length > 0) return { failures, scanned: 0 };

  for (const { path: retired } of config.retired) {
    if (fs.existsSync(path.join(root, retired))) {
      failures.push(`${retired} is listed as retired in ${CONFIG_PATH} but still exists`);
    }
  }
  for (const entry of config.pendingDeletion) {
    if (!fs.existsSync(path.join(root, entry))) {
      failures.push(
        `${CONFIG_PATH}: pendingDeletion entry ${entry} no longer exists; delete the entry so the list only shrinks`,
      );
    }
  }

  const patterns = config.retired.map((retired) => ({
    retired,
    pattern: citationPattern(retired.path),
  }));
  // The list names every retired path, so it is never read as a citation of one.
  const skipped = [CONFIG_PATH, ...config.permanentSkips].map(pathMatcher);
  const pending = config.pendingDeletion.map((entry) => ({
    entry,
    matches: pathMatcher(entry),
    read: false,
    cites: false,
  }));

  let scanned = 0;
  // Nothing is retired yet, so no file can cite a retired path and the tree need not be read.
  const files = patterns.length === 0 && pending.length === 0 ? [] : listFiles(root);
  for (const file of files) {
    // A pending file is read even when a permanent skip also covers it, so the claim that it
    // cites nothing is only ever made about text the guard has read.
    const owners = pending.filter((candidate) => candidate.matches(file));
    if (owners.length === 0 && skipped.some((matches) => matches(file))) continue;
    const text = readText(root, file);
    if (text === null) continue;
    scanned += 1;
    const found = citationsIn(file, text, patterns);
    if (owners.length > 0) {
      for (const owner of owners) {
        owner.read = true;
        if (found.length > 0) owner.cites = true;
      }
      continue;
    }
    for (const { retired, line } of found) {
      failures.push(
        `${file}:${line} cites ${retired.path}, retired in ${retired.batch}; cite ${retired.replacement}`,
      );
    }
  }
  // A binary or unreadable pending file is not judged: the guard cannot see what it cites.
  for (const owner of pending) {
    if (owner.read && !owner.cites && fs.existsSync(path.join(root, owner.entry))) {
      failures.push(
        `${CONFIG_PATH}: pendingDeletion entry ${owner.entry} cites no retired path; delete the entry`,
      );
    }
  }
  return { failures, scanned, retired: config.retired.length };
}

function main() {
  const { failures, scanned, retired } = checkRetiredPaths(REPO_ROOT);
  if (failures.length > 0) {
    console.error('Citations of retired paths:\n');
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(`\n${failures.length} finding(s).`);
    process.exit(1);
  }
  console.log(
    `check-retired-paths: ${retired} retired path(s), ${scanned} file(s) read, none cite one.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
