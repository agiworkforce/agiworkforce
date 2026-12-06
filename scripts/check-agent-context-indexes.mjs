#!/usr/bin/env node

// The agent-context indexes describe every tracked file, so they are rendered on demand and
// never committed (decision E39 in docs/decisions/2026-12-04-engineering-decisions.md). This
// guard proves the generator still runs on this tree and that what it renders is usable: every
// file the manifest lists is rendered and parses, every tracked path is in exactly one shard
// record or its directory's folded count, imports resolve, and no copy of the render has been
// committed again.

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import {
  renderIndexes,
  renderKnowledgeGraphIndexes,
  repoRoot,
} from './generate-agent-context-indexes.mjs';
import { GIT_MAX_BUFFER } from './lib/git-output.mjs';
import { GENERATED_DIR } from './lib/agent-context-graph.mjs';

const MANIFEST = 'knowledge-graph/manifest.json';

function parseJson(text, name, problems) {
  try {
    return JSON.parse(text);
  } catch (error) {
    problems.push(`${name} does not parse: ${error.message}`);
    return null;
  }
}

function hasBanner(value) {
  return value !== null && typeof value === 'object' && typeof value.$generated === 'string';
}

const LISTED_LIMIT = 10;

function listed(paths) {
  const shown = paths.slice(0, LISTED_LIMIT).join(', ');
  return paths.length > LISTED_LIMIT ? `${shown} and ${paths.length - LISTED_LIMIT} more` : shown;
}

/**
 * Problems with one render: `indexes` are the top-level index objects, `graphFiles` the rendered
 * knowledge graph text by relative path, `tracked` the paths `git ls-files` lists, and
 * `committed` the paths under the generated directory that git tracks. Every tracked path must
 * be one shard record, or be counted by the folded record for its directory.
 */
export function validateRender({ indexes, graphFiles, tracked, committed = [] }) {
  const problems = committed.map(
    (file) => `${file} is tracked; the render is not committed (E39): git rm --cached it`,
  );

  for (const [name, value] of Object.entries(indexes)) {
    if (!hasBanner(value)) problems.push(`${name} has no $generated banner`);
    if (Object.keys(value ?? {}).length < 2) problems.push(`${name} is empty`);
  }

  const manifestText = graphFiles[MANIFEST];
  if (manifestText === undefined) return [...problems, `${MANIFEST} was not rendered`];
  const manifest = parseJson(manifestText, MANIFEST, problems);
  if (!hasBanner(manifest)) return [...problems, `${MANIFEST} has no $generated banner`];

  const rendered = Object.keys(graphFiles).sort((a, b) => a.localeCompare(b));
  const manifestFiles = [...(manifest.files ?? [])].sort((a, b) => a.localeCompare(b));
  for (const file of rendered.filter((name) => !manifestFiles.includes(name))) {
    problems.push(`${file} is rendered but the manifest does not list it`);
  }
  for (const file of manifestFiles.filter((name) => !rendered.includes(name))) {
    problems.push(`${file} is listed in the manifest but not rendered`);
  }
  for (const shard of (manifest.shards ?? []).filter((name) => !rendered.includes(name))) {
    problems.push(`shard ${shard} is listed in the manifest but not rendered`);
  }

  const trackedSet = new Set(tracked);
  const seen = new Set();
  const folded = new Map();
  const untrackedRecords = [];
  let withImports = 0;
  for (const [file, text] of Object.entries(graphFiles)) {
    if (file.endsWith('.json')) {
      if (!hasBanner(parseJson(text, file, problems))) problems.push(`${file} has no banner`);
      continue;
    }
    if (!(manifest.shards ?? []).includes(file)) continue;
    const lines = text.split('\n').filter(Boolean);
    if (!hasBanner(parseJson(lines[0] ?? '', `${file} line 1`, problems))) {
      problems.push(`${file} does not start with the $generated banner`);
    }
    for (const [offset, line] of lines.slice(1).entries()) {
      const record = parseJson(line, `${file} line ${offset + 2}`, problems);
      if (!record) continue;
      if (typeof record.path !== 'string' || record.path === '') {
        problems.push(`${file} line ${offset + 2} has no path`);
        continue;
      }
      if (seen.has(record.path)) problems.push(`${record.path} appears in more than one record`);
      seen.add(record.path);
      if (Number.isInteger(record.folded)) folded.set(record.path, record.folded);
      else if (!trackedSet.has(record.path)) untrackedRecords.push(record.path);
      if (Array.isArray(record.imports) && record.imports.length > 0) withImports += 1;
    }
  }

  if (untrackedRecords.length > 0) {
    problems.push(`shard records name paths git does not track: ${listed(untrackedRecords)}`);
  }
  const uncovered = new Map();
  for (const file of tracked) {
    if (seen.has(file)) continue;
    const directory = `${path.posix.dirname(file)}/`;
    uncovered.set(directory, [...(uncovered.get(directory) ?? []), file]);
  }
  const missing = [];
  for (const [directory, files] of uncovered) {
    if (!folded.has(directory)) missing.push(...files);
    else if (folded.get(directory) !== files.length) {
      problems.push(
        `${directory} folds ${folded.get(directory)} files, git lists ${files.length} there outside other records`,
      );
    }
  }
  for (const directory of [...folded.keys()].filter((name) => !uncovered.has(name))) {
    problems.push(`${directory} folds ${folded.get(directory)} files, git lists none there`);
  }
  if (missing.length > 0) {
    problems.push(`tracked files are in no shard record: ${listed(missing)}`);
  }

  if (manifest.trackedFiles !== tracked.length) {
    problems.push(
      `manifest counts ${manifest.trackedFiles} tracked files, git lists ${tracked.length}`,
    );
  }
  if (tracked.length > 0 && withImports === 0) {
    problems.push('no shard record resolves an import; the source parser or resolver is broken');
  }
  return problems;
}

function gitFiles(args) {
  return execFileSync('git', ['-C', repoRoot, 'ls-files', '-z', ...args], {
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  })
    .split('\0')
    .filter(Boolean);
}

async function main() {
  const indexes = renderIndexes();
  const graphFiles = await renderKnowledgeGraphIndexes(indexes);
  const problems = validateRender({
    indexes,
    graphFiles,
    tracked: gitFiles([]),
    committed: gitFiles(['--', GENERATED_DIR]),
  });

  if (problems.length > 0) {
    console.error('agent-context indexes are not usable:');
    for (const problem of problems) console.error(`- ${problem}`);
    process.exitCode = 1;
  } else {
    console.log(
      `Rendered ${Object.keys(indexes).length} agent-context indexes and ${Object.keys(graphFiles).length} knowledge graph files; every tracked file is covered and none of the render is committed.`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
