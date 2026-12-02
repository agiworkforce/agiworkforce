// Builds the tree one public repository should hold, from targets.json. A target is its staging
// folder's tracked files plus the generated files it names. A generator is a fixed function here
// with a fixed input, so the config cannot point an export at an arbitrary path of this repository.
//
// Node built-ins only: the publish job runs it without installing any package.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { sandboxGitEnv } from '../lib/sandbox-git.mjs';

export const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const TARGETS_PATH = 'scripts/public-export/targets.json';
export const STAGING_ROOT = 'public-repos/';

const REPO_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/;
const TARGET_ID = /^[a-z][a-z0-9-]*$/;

const CHANGELOG_SOURCE = 'apps/web/lib/changelog-entries.ts';
const INSTALL_SCRIPT_SOURCE = 'apps/web/public/install.sh';

async function changelog(repoRoot, { siteUrl }) {
  // Node strips the TypeScript types; the module holds only data and two pure helpers.
  const { RELEASES, releasePath } = await import(
    pathToFileURL(path.join(repoRoot, CHANGELOG_SOURCE)).href
  );
  if (!Array.isArray(RELEASES) || RELEASES.length === 0) {
    throw new Error(`${CHANGELOG_SOURCE} exports no RELEASES`);
  }
  const lines = [
    '# Changelog',
    '',
    `What changed in AGI, newest first. The same notes are at ${siteUrl}/release-notes.`,
    '',
    'This file is generated from the release notes on each release. Do not edit it here.',
  ];
  for (const release of RELEASES) {
    lines.push('', `## ${release.date}: ${release.headline}`, '');
    for (const paragraph of release.body) lines.push(`- ${paragraph}`);
    lines.push('', `[Read on the site](${siteUrl}${releasePath(release)})`);
  }
  return { content: `${lines.join('\n')}\n`, mode: 0o644, input: CHANGELOG_SOURCE };
}

async function installScript(repoRoot) {
  const abs = path.join(repoRoot, INSTALL_SCRIPT_SOURCE);
  return {
    content: fs.readFileSync(abs),
    mode: 0o755,
    input: INSTALL_SCRIPT_SOURCE,
  };
}

export const GENERATORS = Object.freeze({ changelog, 'install-sh': installScript });

function cleanRelative(relPath) {
  return (
    typeof relPath === 'string' &&
    relPath.length > 0 &&
    !relPath.startsWith('/') &&
    !relPath.includes('\\') &&
    relPath.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
  );
}

/** Reads targets.json and refuses a shape the export cannot honour. */
export function loadTargets(repoRoot = REPO_ROOT, configPath = TARGETS_PATH) {
  const config = JSON.parse(fs.readFileSync(path.join(repoRoot, configPath), 'utf8'));
  const errors = [];
  if (typeof config.siteUrl !== 'string' || !/^https:\/\/[^/]+$/.test(config.siteUrl)) {
    errors.push('siteUrl must be an https origin with no path');
  }
  if (!Array.isArray(config.targets) || config.targets.length === 0) {
    errors.push('targets must list at least one target');
  }
  const ids = new Set();
  const repos = new Set();
  for (const target of config.targets ?? []) {
    const label = `target ${JSON.stringify(target?.id)}`;
    if (!TARGET_ID.test(String(target?.id))) errors.push(`${label}: id must be lower-case kebab`);
    if (ids.has(target.id)) errors.push(`${label}: id is used twice`);
    ids.add(target.id);
    if (!REPO_NAME.test(String(target.repo))) errors.push(`${label}: repo must be owner/name`);
    if (repos.has(target.repo)) errors.push(`${label}: repo ${target.repo} is used twice`);
    repos.add(target.repo);
    if (typeof target.branch !== 'string' || !/^[A-Za-z0-9._/-]+$/.test(target.branch)) {
      errors.push(`${label}: branch is missing or malformed`);
    }
    if (typeof target.enabled !== 'boolean') errors.push(`${label}: enabled must be true or false`);
    const staging = String(target.staging ?? '');
    if (
      !cleanRelative(staging) ||
      !staging.startsWith(STAGING_ROOT) ||
      staging.split('/').length !== 2
    ) {
      errors.push(`${label}: staging must be a folder directly under ${STAGING_ROOT}`);
    }
    const generated = target.generated ?? {};
    for (const [published, generator] of Object.entries(generated)) {
      if (!Object.hasOwn(GENERATORS, generator)) {
        errors.push(`${label}: ${published} names unknown generator ${generator}`);
      }
      if (!cleanRelative(published)) errors.push(`${label}: ${published} is not a clean path`);
    }
    const allow = target.allow;
    if (!Array.isArray(allow)) {
      errors.push(`${label}: allow must be a list of published paths`);
    } else {
      if (allow.some((entry) => !cleanRelative(entry) || /[*?[\]{}!]/.test(entry))) {
        errors.push(`${label}: every allow entry must be a clean relative path, no patterns`);
      }
      const sorted = [...new Set(allow)].sort();
      if (sorted.join('\n') !== allow.join('\n')) {
        errors.push(
          `${label}: allow must be sorted with no duplicates, so a review sees each change`,
        );
      }
      for (const published of Object.keys(generated)) {
        if (!allow.includes(published))
          errors.push(`${label}: generated ${published} is not in allow`);
      }
      if (target.enabled === true && allow.length === 0) {
        errors.push(`${label}: an enabled target must allow at least one file`);
      }
    }
    if (!Array.isArray(target.pendingOwnerApproval)) {
      errors.push(`${label}: pendingOwnerApproval must be a list, empty once the owner approves`);
    }
  }
  if (errors.length > 0) {
    throw new Error(`${configPath} is invalid:\n- ${errors.join('\n- ')}`);
  }
  return config;
}

/** The staging folder's files as Git sees them: tracked, plus new files not ignored. */
export function stagingFiles(repoRoot, staging) {
  if (!fs.existsSync(path.join(repoRoot, staging))) return [];
  const out = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', `${staging}/`],
    { cwd: repoRoot, env: sandboxGitEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return [...new Set(out.split('\0').filter(Boolean))]
    .filter((rel) => fs.existsSync(path.join(repoRoot, rel)))
    .sort();
}

/**
 * Writes the target's tree into `outDir` and returns its manifest: what the deny check needs to
 * judge the tree, and what publish needs to push it.
 */
export async function assembleTarget(repoRoot, config, target, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const sources = {};
  const write = (published, content, mode) => {
    if (Object.hasOwn(sources, published)) {
      throw new Error(`${target.id}: ${published} is produced twice`);
    }
    const abs = path.join(outDir, published);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, { mode });
    fs.chmodSync(abs, mode);
  };

  for (const from of stagingFiles(repoRoot, target.staging)) {
    const published = from.slice(target.staging.length + 1);
    const stat = fs.lstatSync(path.join(repoRoot, from));
    if (!stat.isFile()) {
      throw new Error(`${target.id}: ${from} is not a plain file and cannot be exported`);
    }
    write(published, fs.readFileSync(path.join(repoRoot, from)), stat.mode & 0o111 ? 0o755 : 0o644);
    sources[published] = { kind: 'copy', from };
  }

  for (const [published, name] of Object.entries(target.generated ?? {})) {
    const { content, mode, input } = await GENERATORS[name](repoRoot, config);
    write(published, content, mode);
    sources[published] = { kind: 'generated', generator: name, input };
  }

  return {
    target: target.id,
    repo: target.repo,
    branch: target.branch,
    staging: target.staging,
    allow: target.allow,
    pendingOwnerApproval: target.pendingOwnerApproval,
    sources,
  };
}
