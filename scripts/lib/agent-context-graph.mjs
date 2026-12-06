// The whole-repository agent-context indexes (decision E39 in
// docs/decisions/2026-12-04-engineering-decisions.md) are rendered on demand and never
// committed: they describe every tracked file, so any merge would make a committed copy stale.
// A render is current when the key its manifest records names the same HEAD, index, unstaged
// diff and untracked workspace entries as the checkout now has; content, not mtime, because a
// checkout of an older commit or a rebase gives old files new times. The key lives in the
// manifest rather than a file of its own so that it moves with its render in one rename, and so
// that a checkout of a commit from before E39 overwrites it with the tracked manifest instead of
// keeping a stray file that commit's guard would reject.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { GIT_MAX_BUFFER } from './git-output.mjs';

export const GENERATED_DIR = 'docs/agent-context/generated';
export const MANIFEST = 'knowledge-graph/manifest.json';
const GENERATOR = 'scripts/generate-agent-context-indexes.mjs';
// The generator lists directories here from disk (workspace units, contract modules, turbo's
// workspace packages), so a new untracked entry under them changes the render.
const UNTRACKED_INPUT_ROOTS = ['apps', 'crates', 'packages', 'services'];

function git(root, args) {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

/** What a render rests on: the commit, the staged entries, the unstaged edits and new paths. */
export function renderKey(root) {
  let head = 'none';
  try {
    head = git(root, ['rev-parse', 'HEAD']).trim();
  } catch {
    // An unborn branch has no HEAD; the index still describes the tree.
  }
  return {
    head,
    index: sha256(git(root, ['ls-files', '-s', '-z'])),
    worktree: sha256(git(root, ['diff', '--no-ext-diff', '--no-color', '--binary'])),
    untracked: sha256(
      git(root, ['ls-files', '-o', '--exclude-standard', '-z', '--', ...UNTRACKED_INPUT_ROOTS]),
    ),
  };
}

function readRenderKey(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8')).render ?? null;
  } catch {
    return null;
  }
}

/**
 * Why the render under `root` cannot be used as it is, or null when it can. A checkout of a
 * commit from before E39 still tracks the render, and that committed copy is the one its own
 * tree was checked against, so it is used unchanged.
 */
export function staleReason(root) {
  const dir = path.join(root, GENERATED_DIR);
  if (git(root, ['ls-files', '--', `${GENERATED_DIR}/${MANIFEST}`]).trim() !== '') return null;
  if (!fs.existsSync(path.join(dir, MANIFEST))) return 'not rendered in this checkout';
  const stamp = readRenderKey(dir);
  if (!stamp) return 'rendered without a render key';
  const key = renderKey(root);
  if (stamp.head !== key.head) return `rendered at ${String(stamp.head).slice(0, 10)}, HEAD moved`;
  if (stamp.index !== key.index || stamp.worktree !== key.worktree) {
    return 'rendered before the current uncommitted changes';
  }
  if (stamp.untracked !== key.untracked) return 'rendered before the current untracked files';
  return null;
}

/**
 * Writes `files` (relative path to text) as the render under `root`, recording `key` in the
 * manifest. It writes a sibling staging directory and swaps it in, so a reader never sees half a
 * render, and removes the staging copy when anything fails.
 */
export function writeRender(root, files, key) {
  const outDir = path.join(root, GENERATED_DIR);
  const parent = path.dirname(outDir);
  fs.mkdirSync(parent, { recursive: true });
  const manifest = JSON.parse(files[MANIFEST]);
  const stamped = {
    ...files,
    [MANIFEST]: `${JSON.stringify(
      { ...manifest, render: { ...key, renderedAt: new Date().toISOString() } },
      null,
      2,
    )}\n`,
  };

  const staging = fs.mkdtempSync(path.join(parent, `${path.basename(outDir)}.staging-`));
  const retired = `${outDir}.retired-${process.pid}-${Date.now()}`;
  try {
    for (const [relative, content] of Object.entries(stamped)) {
      const target = path.join(staging, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
    try {
      fs.renameSync(outDir, retired);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      fs.renameSync(staging, outDir);
    } catch (error) {
      // A concurrent render swapped its own copy in first; it rests on the same tree or a newer one.
      if (error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') throw error;
    }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
    fs.rmSync(retired, { recursive: true, force: true });
  }
}

/**
 * Renders the indexes under `root` with that checkout's own generator when they are missing or
 * stale. Generator output goes to stderr so a caller's stdout (such as `--json`) stays clean.
 */
export function ensureAgentContextIndexes(
  root,
  { log = (line) => process.stderr.write(`${line}\n`) } = {},
) {
  const reason = staleReason(root);
  if (!reason) return { rendered: false };
  log(`agent-context indexes ${reason}; rendering ${GENERATED_DIR}`);
  execFileSync(process.execPath, [path.join(root, GENERATOR)], {
    cwd: root,
    stdio: ['ignore', 2, 2],
  });
  const after = staleReason(root);
  if (after) log(`agent-context indexes: the tree changed during the render (${after}); using it`);
  return { rendered: true, reason };
}
