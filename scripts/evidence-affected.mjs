#!/usr/bin/env node
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { ensureAgentContextIndexes } from './lib/agent-context-graph.mjs';
import { assessRecord, loadRecords } from './lib/verification-records.mjs';

const GRAPH_DIR = 'docs/agent-context/generated/knowledge-graph/files';
const LEDGER = 'audit/ledger/ecosystem-capability-ledger.jsonl';
const RESULTS_DIR = 'knowledge-base/70-qa/results';
const APPS = ['web', 'desktop', 'mobile', 'cli', 'vscode', 'chrome'];
const NOT_COVERED =
  'Changes are found through import edges, dependency versions, model catalog entries and prompt ' +
  'digests; HTTP, IPC, SQL, configuration and cross-surface API coupling are not seen, and ' +
  "unversioned provider or service behaviour is covered only by each record's recheck age.";

function git(args, root) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function lines(text) {
  return text.split('\n').filter(Boolean);
}

export function loadGraph(root) {
  const files = new Map();
  const dir = path.join(root, GRAPH_DIR);
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.jsonl'))) {
    for (const line of lines(fs.readFileSync(path.join(dir, name), 'utf8'))) {
      const record = JSON.parse(line);
      if (!record.path) continue;
      const imports = (record.imports ?? []).filter((target) => !target.startsWith('spec:'));
      files.set(record.path, { role: record.role, imports });
    }
  }
  return files;
}

export function importersOf(files) {
  const importers = new Map();
  for (const [file, { imports }] of files) {
    for (const target of imports) {
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(file);
    }
  }
  return importers;
}

export function affectedClosure(changed, importers) {
  const seen = new Set(changed);
  const queue = [...changed];
  while (queue.length > 0) {
    for (const importer of importers.get(queue.pop()) ?? []) {
      if (!seen.has(importer)) {
        seen.add(importer);
        queue.push(importer);
      }
    }
  }
  return seen;
}

export function loadLedgerCells(root) {
  const cells = [];
  for (const line of lines(fs.readFileSync(path.join(root, LEDGER), 'utf8'))) {
    const item = JSON.parse(line);
    for (const [surface, cell] of Object.entries(item.cells ?? {})) {
      const evidence = (cell.ev ?? []).map((entry) => entry.p).filter(Boolean);
      if (evidence.length > 0) {
        cells.push({ id: item.id, surface, status: cell.s, live: cell.live?.result, evidence });
      }
    }
  }
  return cells;
}

function parseCsvLine(line) {
  const out = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      out.push(field);
      field = '';
    } else field += char;
  }
  out.push(field);
  return out;
}

export function loadRecordedResults(root) {
  const rows = [];
  for (const app of APPS) {
    const file = path.join(root, RESULTS_DIR, app, 'results.csv');
    if (!fs.existsSync(file)) continue;
    const [header, ...body] = lines(fs.readFileSync(file, 'utf8'));
    const columns = parseCsvLine(header);
    for (const line of body) {
      const values = parseCsvLine(line);
      const row = Object.fromEntries(columns.map((column, i) => [column, values[i] ?? '']));
      if (row.result && row.build_tested) rows.push({ app, ...row });
    }
  }
  return rows;
}

function defaultBase(root) {
  for (const ref of ['origin/main', 'main']) {
    try {
      return git(['merge-base', 'HEAD', ref], root);
    } catch {
      continue;
    }
  }
  return '';
}

function changedSince(base, root) {
  const committed = base ? lines(git(['diff', '--name-only', `${base}...HEAD`], root)) : [];
  const working = lines(git(['diff', '--name-only', 'HEAD'], root));
  const untracked = lines(git(['ls-files', '--others', '--exclude-standard'], root));
  return new Set([...committed, ...working, ...untracked]);
}

export function assess({ changed, files, importers, cells, results, changedFor, now, maxAgeDays }) {
  const closure = affectedClosure(changed, importers);
  const tests = [...closure].filter((file) => files.get(file)?.role === 'test').sort();
  const items = cells.filter((cell) => cell.evidence.some((file) => closure.has(file)));
  const cellsById = new Map();
  for (const cell of cells) cellsById.set(`${cell.id}/${cell.surface}`, cell);
  const recorded = results.map((row) => {
    const cell = cellsById.get(`${row.id}/${row.app}`);
    const age = (now - Date.parse(row.tested_on)) / 86_400_000;
    if (!Number.isFinite(age) || age > maxAgeDays) return { ...row, state: 'expired' };
    if (!cell) return { ...row, state: 'unknown-inputs' };
    const changedSinceBuild = changedFor(row.build_tested);
    if (!changedSinceBuild) return { ...row, state: 'unknown-build' };
    const since = affectedClosure(changedSinceBuild, importers);
    return { ...row, state: cell.evidence.some((file) => since.has(file)) ? 'stale' : 'valid' };
  });
  return {
    changed: [...changed].sort(),
    outsideGraph: [...changed].filter((file) => !files.has(file)).sort(),
    affectedFiles: closure.size,
    tests,
    items,
    recorded,
  };
}

function summary(report, limit) {
  const out = [`Range: ${report.range}`];
  const list = (title, values) => {
    out.push(`${title}: ${values.length}`);
    for (const value of values.slice(0, limit)) out.push(`  ${value}`);
    if (values.length > limit) out.push(`  ... ${values.length - limit} more (--json for all)`);
  };
  out.push(
    `Changed files: ${report.changed.length} (${report.outsideGraph.length} not in the import graph: ` +
      'deleted, or untracked until `git add`, so their importers are unknown)',
  );
  list('Tests that import the change', report.tests);
  const bySurface = {};
  for (const item of report.items) bySurface[item.surface] = (bySurface[item.surface] ?? 0) + 1;
  out.push(
    `Ledger items whose evidence files depend on the change: ${report.items.length}` +
      (report.items.length ? ` (${JSON.stringify(bySurface)})` : ''),
  );
  list(
    'Of those, with a recorded live result to recheck',
    report.items
      .filter((item) => item.live)
      .map((item) => `${item.id} ${item.surface}: ${item.live}`),
  );
  const states = {};
  for (const row of report.recorded) states[row.state] = (states[row.state] ?? 0) + 1;
  out.push(`Recorded results: ${report.recorded.length} ${JSON.stringify(states)}`);
  const verification = {};
  for (const record of report.verification ?? []) {
    verification[record.state] = (verification[record.state] ?? 0) + 1;
  }
  out.push(
    `Verification records: ${(report.verification ?? []).length} ${JSON.stringify(verification)}`,
  );
  list(
    'Records to re-verify',
    (report.verification ?? [])
      .filter((record) => record.state !== 'valid')
      .map(
        (record) =>
          `${record.id} ${record.surface}: ${record.state} (${record.reasons.join(', ')})`,
      ),
  );
  out.push(NOT_COVERED);
  return out.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const index = args.indexOf(name);
    return index === -1 ? fallback : args[index + 1];
  };
  const root = git(['rev-parse', '--show-toplevel'], process.cwd());
  ensureAgentContextIndexes(root);
  const files = loadGraph(root);
  const importers = importersOf(files);
  const memo = new Map();
  const changedFor = (commit) => {
    if (!memo.has(commit)) {
      try {
        memo.set(commit, changedSince(commit, root));
      } catch {
        memo.set(commit, null);
      }
    }
    return memo.get(commit);
  };
  const base = option('--base', '') || defaultBase(root);
  const changed = changedFor(base);
  if (!changed) {
    console.error(`evidence-affected: --base ${base} is not a commit this checkout has`);
    process.exit(2);
  }
  const report = {
    range: base ? `${base.slice(0, 10)}..HEAD plus uncommitted changes` : 'uncommitted changes',
  };
  Object.assign(
    report,
    assess({
      changed,
      files,
      importers,
      cells: loadLedgerCells(root),
      results: loadRecordedResults(root),
      changedFor,
      now: Date.now(),
      maxAgeDays: Number(option('--max-age-days', '30')),
    }),
  );
  const ledgerCells = new Map(
    loadLedgerCells(root).map((cell) => [`${cell.id}/${cell.surface}`, cell.evidence]),
  );
  const ageOverride = option('--max-age-days', '');
  const latest = new Map();
  for (const record of loadRecords(root).records)
    latest.set(`${record.id}/${record.surface}`, record);
  report.verification = [...latest.values()].map((record) => ({
    id: record.id,
    surface: record.surface,
    outcome: record.outcome,
    tested_on: record.tested_on,
    ...assessRecord(record, {
      root,
      graphFiles: files,
      ledgerCells,
      now: Date.now(),
      maxAgeDays: ageOverride ? Number(ageOverride) : undefined,
    }),
  }));
  if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else console.log(summary(report, Number(option('--limit', '25'))));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
