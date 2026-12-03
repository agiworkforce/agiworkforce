#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import coverage from 'istanbul-lib-coverage';
import { parseLinesFloor, parseProjects, parseRootFloor } from './lib/coverage-floors.mjs';

const SHARD_RE = /^([1-9][0-9]*)\/([1-9][0-9]*)$/;
const SLICE_FILE = 'slice.json';

function readScope(root) {
  const projects = parseProjects(fs.readFileSync(path.join(root, 'vitest.config.ts'), 'utf8'));
  const floor = parseRootFloor(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (!projects.length || new Set(projects).size !== projects.length || floor === null) {
    throw new Error(
      'Coverage requires a nonempty, unique project list and a repository line floor.',
    );
  }
  return { projects, floor };
}

function clearReports(directory) {
  fs.mkdirSync(directory, { recursive: true });
  for (const name of ['coverage-final.json', 'coverage-summary.json', SLICE_FILE]) {
    fs.rmSync(path.join(directory, name), { force: true });
  }
}

function measure(root, projects, output, shard = null) {
  const runDirectory = fs.mkdtempSync(path.join(output, 'run-'));
  const merged = coverage.createCoverageMap({});
  const failures = [];
  for (const [index, project] of projects.entries()) {
    const cwd = path.resolve(root, project);
    const reportsDirectory = path.join(runDirectory, String(index));
    try {
      const require = createRequire(path.join(cwd, 'package.json'));
      const runner = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
      console.log(`Coverage: ${project}${shard ? ` (shard ${shard})` : ''}`);
      const result = spawnSync(
        process.execPath,
        [
          runner,
          'run',
          '--coverage',
          '--coverage.reporter=json',
          '--coverage.reporter=text-summary',
          '--coverage.reportOnFailure',
          `--coverage.reportsDirectory=${reportsDirectory}`,
          ...(shard ? [`--shard=${shard}`] : []),
        ],
        { cwd, stdio: 'inherit', env: process.env },
      );
      if (result.error || result.status !== 0) {
        failures.push(
          `${project}: ${result.error?.message ?? result.signal ?? `exit ${result.status}`}`,
        );
      }
      const report = coverage.createCoverageMap(
        JSON.parse(fs.readFileSync(path.join(reportsDirectory, 'coverage-final.json'), 'utf8')),
      );
      if (!report.files().length) throw new Error('coverage report contains no files');
      merged.merge(report);
    } catch (error) {
      failures.push(`${project}: ${error.message}`);
    }
  }
  fs.rmSync(runDirectory, { recursive: true, force: true });
  return { merged, failures };
}

function writeAggregate(output, merged, projects, floor, failures) {
  const summary = merged.getCoverageSummary().toJSON();
  if (!summary.lines.total || summary.lines.pct < floor) {
    failures.push(
      `Repository line coverage ${summary.lines.pct}% is below ${floor}% (${summary.lines.total} measured lines).`,
    );
  }
  fs.writeFileSync(path.join(output, 'coverage-final.json'), JSON.stringify(merged.toJSON()));
  fs.writeFileSync(
    path.join(output, 'coverage-summary.json'),
    `${JSON.stringify({ total: summary, projects, failures }, null, 2)}\n`,
  );
  console.log(`Repository line coverage: ${summary.lines.pct}% (required: ${floor}%)`);
  for (const failure of failures) console.error(failure);
  return failures.length ? 1 : 0;
}

export function runCoverage(root) {
  const output = path.join(root, 'coverage');
  clearReports(output);
  const { projects, floor } = readScope(root);
  const { merged, failures } = measure(root, projects, output);
  return writeAggregate(output, merged, projects, floor, failures);
}

// One part of a split run: either one project cut into a vitest shard, or
// every project except the named ones. A project with its own line floor is
// never sharded, because vitest would judge that floor against a fraction of
// the project's tests.
export function runCoverageSlice(root, { project = null, shard = null, except = [], out }) {
  if (!out) throw new Error('A coverage slice needs --out.');
  const output = path.resolve(root, out);
  clearReports(output);
  const { projects } = readScope(root);
  let selected;
  if (project) {
    if (!projects.includes(project)) throw new Error(`${project} is not a coverage project.`);
    const match = SHARD_RE.exec(shard ?? '');
    if (!match || Number(match[1]) > Number(match[2])) {
      throw new Error(`A project slice needs --shard i/n with 1 <= i <= n, not ${shard}.`);
    }
    const config = ['ts', 'mts', 'js', 'mjs']
      .map((extension) => path.join(root, project, `vitest.config.${extension}`))
      .find((file) => fs.existsSync(file));
    if (config && parseLinesFloor(fs.readFileSync(config, 'utf8')) !== null) {
      throw new Error(`${project} has its own line floor, so it cannot be sharded.`);
    }
    selected = [project];
  } else {
    if (shard) throw new Error('--shard applies only to a single --project.');
    for (const name of except) {
      if (!projects.includes(name)) throw new Error(`${name} is not a coverage project.`);
    }
    selected = projects.filter((name) => !except.includes(name));
    if (!selected.length) throw new Error('The slice selects no project.');
  }
  const { merged, failures } = measure(root, selected, output, project ? shard : null);
  fs.writeFileSync(path.join(output, 'coverage-final.json'), JSON.stringify(merged.toJSON()));
  fs.writeFileSync(
    path.join(output, SLICE_FILE),
    `${JSON.stringify({ projects: selected, shard: project ? shard : null, failures }, null, 2)}\n`,
  );
  for (const failure of failures) console.error(failure);
  return failures.length ? 1 : 0;
}

// Joins the slices of a split run. Every project must be measured exactly
// once, whole or as a complete set of shards, so a slice that never ran or
// never uploaded fails the merge instead of shrinking what is measured.
export function mergeCoverageSlices(root, slicesDirectory) {
  const output = path.join(root, 'coverage');
  clearReports(output);
  const { projects, floor } = readScope(root);
  const source = path.resolve(root, slicesDirectory);
  const merged = coverage.createCoverageMap({});
  const failures = [];
  const whole = new Map();
  const shards = new Map();
  const directories = fs.existsSync(source)
    ? fs
        .readdirSync(source, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(source, entry.name))
        .sort()
    : [];
  for (const directory of directories) {
    const label = path.relative(root, directory);
    try {
      const slice = JSON.parse(fs.readFileSync(path.join(directory, SLICE_FILE), 'utf8'));
      if (!Array.isArray(slice.projects) || !Array.isArray(slice.failures)) {
        throw new Error('slice record is malformed');
      }
      failures.push(...slice.failures);
      merged.merge(
        coverage.createCoverageMap(
          JSON.parse(fs.readFileSync(path.join(directory, 'coverage-final.json'), 'utf8')),
        ),
      );
      if (slice.shard) {
        const match = SHARD_RE.exec(slice.shard);
        if (!match || slice.projects.length !== 1) throw new Error('shard record is malformed');
        const [project] = slice.projects;
        const seen = shards.get(project) ?? { total: Number(match[2]), parts: [] };
        if (seen.total !== Number(match[2])) {
          failures.push(`${project} was cut into different shard counts.`);
        }
        seen.parts.push(Number(match[1]));
        shards.set(project, seen);
      } else {
        for (const project of slice.projects) whole.set(project, (whole.get(project) ?? 0) + 1);
      }
    } catch (error) {
      failures.push(`${label}: ${error.message}`);
    }
  }
  for (const project of projects) {
    const counted = whole.get(project) ?? 0;
    const sharded = shards.get(project);
    if (sharded) {
      const expected = Array.from({ length: sharded.total }, (_, index) => index + 1);
      const parts = [...sharded.parts].sort((a, b) => a - b);
      if (counted || parts.join() !== expected.join()) {
        failures.push(
          `${project} was not measured exactly once: shards ${parts.join(', ') || 'none'} of ${sharded.total}${counted ? ', plus a whole run' : ''}.`,
        );
      }
    } else if (counted !== 1) {
      failures.push(`${project} was measured ${counted} times; every project is measured once.`);
    }
  }
  for (const project of [...whole.keys(), ...shards.keys()]) {
    if (!projects.includes(project)) failures.push(`${project} is not a coverage project.`);
  }
  return writeAggregate(output, merged, projects, floor, failures);
}

function option(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? null : (args[index + 1] ?? null);
}

export function runFromArguments(root, args) {
  const mergeFrom = option(args, '--merge');
  if (mergeFrom) return mergeCoverageSlices(root, mergeFrom);
  const out = option(args, '--out');
  const project = option(args, '--project');
  const except = args.flatMap((arg, index) => (args[index - 1] === '--except' ? [arg] : []));
  if (out || project || except.length || args.includes('--shard')) {
    return runCoverageSlice(root, { project, shard: option(args, '--shard'), except, out });
  }
  return runCoverage(root);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = runFromArguments(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
      process.argv.slice(2),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
