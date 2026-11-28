import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const RECORDS = 'audit/ledger/verification-records.jsonl';
export const SURFACES = ['web', 'desktop', 'mobile', 'cli', 'vscode', 'chrome', 'api', 'platform'];
export const METHODS = ['runtime', 'automated', 'static', 'provider-api'];
export const OUTCOMES = ['pass', 'fail', 'partial', 'blocked', 'inconclusive'];
const REQUIRED = [
  'id',
  'surface',
  'tested_on',
  'build_tested',
  'worktree_clean',
  'method',
  'outcome',
  'inputs',
  'evidence',
  'recorded_by',
];

export function seedsFor(record, ledgerCells) {
  const seeds = new Set(record.dependencies ?? []);
  if (record.id.startsWith('test:')) seeds.add(record.id.slice('test:'.length));
  for (const file of ledgerCells.get(`${record.id}/${record.surface}`) ?? []) seeds.add(file);
  return [...seeds].sort();
}

export function dependencyClosure(graphFiles, seeds) {
  const seen = new Set(seeds);
  const queue = [...seeds];
  while (queue.length > 0) {
    for (const target of graphFiles.get(queue.pop())?.imports ?? []) {
      if (!seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  return [...seen].sort();
}

export function fingerprint(root, files) {
  const combined = crypto.createHash('sha256');
  for (const file of files) {
    let content;
    try {
      content = fs.readFileSync(path.join(root, file));
    } catch {
      content = Buffer.from('<missing>');
    }
    combined.update(file);
    combined.update('\0');
    combined.update(crypto.createHash('sha256').update(content).digest('hex'));
    combined.update('\n');
  }
  return { files: files.length, sha256: combined.digest('hex') };
}

export function recordProblems(record, { ledgerIds, fileExists, commitExists }) {
  const problems = [];
  for (const field of REQUIRED) {
    if (record[field] === undefined || record[field] === '') problems.push(`missing ${field}`);
  }
  if (problems.length > 0) return problems;
  if (record.id.startsWith('test:')) {
    if (!fileExists(record.id.slice('test:'.length)))
      problems.push(`test ${record.id} does not exist`);
  } else if (!ledgerIds.has(record.id)) {
    problems.push(`${record.id} is neither a ledger item nor a test:<path>`);
  }
  if (!SURFACES.includes(record.surface)) problems.push(`surface ${record.surface} is unknown`);
  if (!METHODS.includes(record.method)) problems.push(`method ${record.method} is unknown`);
  if (!OUTCOMES.includes(record.outcome)) problems.push(`outcome ${record.outcome} is unknown`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.tested_on)) problems.push('tested_on is not YYYY-MM-DD');
  if (!/^[0-9a-f]{7,40}$/.test(record.build_tested) || !commitExists(record.build_tested)) {
    problems.push(`build_tested ${record.build_tested} is not a commit in this repository`);
  }
  if (typeof record.worktree_clean !== 'boolean')
    problems.push('worktree_clean is not true or false');
  if (
    !Number.isInteger(record.inputs?.files) ||
    !/^[0-9a-f]{64}$/.test(record.inputs?.sha256 ?? '')
  ) {
    problems.push('inputs must hold the file count and sha256 of the dependency closure');
  }
  for (const test of record.regression_tests ?? []) {
    if (!fileExists(test)) problems.push(`regression test ${test} does not exist`);
  }
  return problems;
}

export function loadRecords(root) {
  const file = path.join(root, RECORDS);
  if (!fs.existsSync(file)) return { records: [], parseErrors: [] };
  const records = [];
  const parseErrors = [];
  fs.readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (!line.trim()) return;
      try {
        records.push({ line: index + 1, ...JSON.parse(line) });
      } catch {
        parseErrors.push(`line ${index + 1} is not JSON`);
      }
    });
  return { records, parseErrors };
}

export function assessRecord(record, { root, graphFiles, ledgerCells, now, maxAgeDays }) {
  const age = (now - Date.parse(`${record.tested_on}T00:00:00Z`)) / 86_400_000;
  if (!Number.isFinite(age) || age > maxAgeDays) return 'expired';
  const current = fingerprint(root, dependencyClosure(graphFiles, seedsFor(record, ledgerCells)));
  return current.sha256 === record.inputs.sha256 ? 'valid' : 'stale';
}
