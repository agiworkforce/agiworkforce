#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { GIT_MAX_BUFFER } from './lib/git-output.mjs';

/**
 * The manifests of this checkout: tracked plus untracked-but-not-ignored files. Git stops at the
 * checkout boundary, so an ignored `.worktrees/` copy or a nested repository never lends its
 * package names to a filter this workspace cannot resolve.
 */
export function checkoutManifests(root) {
  let listing;
  try {
    listing = execFileSync('git', ['ls-files', '-z', '-c', '-o', '--exclude-standard'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: GIT_MAX_BUFFER,
    });
  } catch (error) {
    throw new Error(`git ls-files failed in ${root} (${error.status ?? error.code ?? 'unknown'})`);
  }
  return [
    ...new Set(
      listing
        .split('\0')
        .filter((file) => file && path.posix.basename(file) === 'package.json')
        .map((file) => path.join(root, file))
        .filter((file) => fs.existsSync(file)),
    ),
  ].sort();
}

function pnpmFilters(script) {
  const filters = [];
  const filterPattern = /--filter(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s]+))/g;
  for (const match of script.matchAll(filterPattern)) {
    filters.push(match[1] ?? match[2] ?? match[3]);
  }
  return filters;
}

function shouldValidateFilter(filter) {
  return (
    filter &&
    !filter.startsWith('.') &&
    !filter.includes('*') &&
    !filter.includes('{') &&
    !filter.includes('}')
  );
}

export function checkWorkspaceScripts(root) {
  const errors = [];
  const manifests = new Map();
  for (const filePath of checkoutManifests(root)) {
    try {
      manifests.set(filePath, JSON.parse(fs.readFileSync(filePath, 'utf8')));
    } catch (error) {
      errors.push(`${path.relative(root, filePath)} is not valid JSON: ${error.message}`);
    }
  }

  const packageNames = new Set(
    [...manifests.values()].map((json) => json?.name).filter((name) => typeof name === 'string'),
  );

  for (const [filePath, json] of manifests) {
    if (!json?.scripts) continue;
    const relativePath = path.relative(root, filePath);
    for (const [scriptName, script] of Object.entries(json.scripts)) {
      if (typeof script !== 'string') continue;
      for (const rawFilter of pnpmFilters(script)) {
        const filter = rawFilter.startsWith('!') ? rawFilter.slice(1) : rawFilter;
        if (shouldValidateFilter(filter) && !packageNames.has(filter)) {
          errors.push(
            `${relativePath} script ${scriptName} references missing pnpm filter ${rawFilter}`,
          );
        }
      }
    }
  }
  return errors;
}

function main() {
  const errors = checkWorkspaceScripts(process.cwd());
  if (errors.length > 0) {
    console.error('Workspace script check failed:');
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exit(1);
  }
  console.log('Workspace script check passed.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
