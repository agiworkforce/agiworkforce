import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const RECORDS = 'audit/ledger/verification-records.jsonl';
export const SURFACES = ['web', 'desktop', 'mobile', 'cli', 'vscode', 'chrome', 'api', 'platform'];
export const METHODS = ['runtime', 'automated', 'static', 'provider-api'];
export const OUTCOMES = ['pass', 'fail', 'partial', 'blocked', 'inconclusive'];
// Provider behaviour and live services change without a commit, so evidence that exercised them
// ages out sooner than evidence that only ran repository code.
export const DEFAULT_RECHECK_DAYS = { runtime: 14, 'provider-api': 14, automated: 90, static: 90 };
const MODEL_REGISTRY = 'packages/ai/model-registry/generated/registry.json';
const PROMPT_VERSIONS = 'apps/web/lib/prompts/published-prompt-versions.json';
const LOCKFILE = 'pnpm-lock.yaml';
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

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function readOptional(root, file) {
  try {
    return fs.readFileSync(path.join(root, file), 'utf8');
  } catch {
    return null;
  }
}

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

function owningPackages(root, files) {
  const owners = new Set();
  for (const file of files) {
    let dir = path.posix.dirname(file);
    while (dir && dir !== '.') {
      if (fs.existsSync(path.join(root, dir, 'package.json'))) {
        owners.add(dir);
        break;
      }
      dir = path.posix.dirname(dir);
    }
  }
  return [...owners].sort();
}

function lockfileImporter(lockfile, dir) {
  if (!lockfile) return '';
  const start = lockfile.indexOf(`\n  ${dir}:\n`);
  if (start === -1) return '';
  const next = lockfile.slice(start + 1).search(/\n {2}\S/);
  return next === -1 ? lockfile.slice(start) : lockfile.slice(start, start + 1 + next);
}

// What a result rests on besides source files: the resolved dependency versions of the packages
// the code lives in, the catalog entry of the model it ran on, and the system prompt it used.
export function contextFingerprint(root, record, closure) {
  const context = {};
  const packages = owningPackages(root, closure);
  if (packages.length > 0) {
    const lockfile = readOptional(root, LOCKFILE);
    context.packages = sha256(
      packages
        .map(
          (dir) =>
            `${dir}\0${readOptional(root, `${dir}/package.json`)}\0${lockfileImporter(lockfile, dir)}`,
        )
        .join('\n'),
    );
  }
  const model = record.configuration?.model;
  if (model) {
    const registry = JSON.parse(readOptional(root, MODEL_REGISTRY) ?? '{}');
    const entry = registry.models?.[model];
    context.model = entry ? sha256(stable(entry)) : 'not-in-catalog';
  }
  const prompt = record.configuration?.prompt;
  if (prompt) {
    const digests = JSON.parse(readOptional(root, PROMPT_VERSIONS) ?? '{}').digests ?? {};
    context.prompt = digests[prompt] ?? 'not-published';
  }
  return context;
}

export function currentEnvironment(extra = {}) {
  return {
    platform: process.platform,
    arch: process.arch,
    os_release: os.release(),
    node: process.versions.node,
    ...extra,
  };
}

export const EVIDENCE_TAG_PREFIX = 'refs/tags/evidence/';

/**
 * Whether a fresh clone holds a record's build: the commit is in the history of
 * the checked-out commit, or a tag under refs/tags/evidence/ named for it (its
 * first characters) holds it. Asking only whether the object exists is not
 * enough: a commit amended or rebased away stays in the object store every local
 * worktree shares, so such a record passed here and failed in CI (2026-12-20).
 * A tag is the one way to keep a build that is not on the branch, and it holds
 * only once it is pushed; audit/README.md says which tag origin keeps and why.
 */
export function buildInClone(root) {
  const succeeds = (args) => {
    try {
      execFileSync('git', args, { cwd: root, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
  let tags;
  const evidenceTags = () => {
    tags ??= execFileSync(
      'git',
      ['for-each-ref', '--format=%(refname) %(objectname) %(*objectname)', EVIDENCE_TAG_PREFIX],
      { cwd: root, encoding: 'utf8' },
    )
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [ref, object, peeled] = line.split(' ');
        return { name: ref.slice(EVIDENCE_TAG_PREFIX.length), commit: peeled || object };
      });
    return tags;
  };
  const answers = new Map();
  return (sha) => {
    if (!answers.has(sha)) {
      let held = succeeds(['merge-base', '--is-ancestor', sha, 'HEAD']);
      if (!held) {
        let full = '';
        try {
          full = execFileSync('git', ['rev-parse', '--verify', '--quiet', `${sha}^{commit}`], {
            cwd: root,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
          }).trim();
        } catch {
          full = '';
        }
        held =
          full !== '' &&
          evidenceTags().some(
            (tag) =>
              /^[0-9a-f]{7,40}$/.test(tag.name) &&
              full.startsWith(tag.name) &&
              succeeds(['merge-base', '--is-ancestor', full, tag.commit]),
          );
      }
      answers.set(sha, held);
    }
    return answers.get(sha);
  };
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
    problems.push(
      `build_tested ${record.build_tested} is neither in this branch's history nor held by a ` +
        `${EVIDENCE_TAG_PREFIX}<commit> tag, so a fresh clone does not have it`,
    );
  }
  if (typeof record.worktree_clean !== 'boolean')
    problems.push('worktree_clean is not true or false');
  if (
    !Number.isInteger(record.inputs?.files) ||
    !/^[0-9a-f]{64}$/.test(record.inputs?.sha256 ?? '')
  ) {
    problems.push('inputs must hold the file count and sha256 of the dependency closure');
  }
  if ((record.method === 'runtime' || record.method === 'provider-api') && !record.environment) {
    problems.push(`a ${record.method} record needs the environment it ran in`);
  }
  if (record.recheck_after_days !== undefined && !(record.recheck_after_days > 0)) {
    problems.push('recheck_after_days must be a positive number');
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

// valid: nothing the result rests on has changed and it is younger than its recheck age.
// stale: code, dependency versions, the model's catalog entry or the system prompt changed.
// expired: old enough that unversioned provider or service behaviour may have moved.
export function assessRecord(record, { root, graphFiles, ledgerCells, now, maxAgeDays }) {
  const reasons = [];
  const limit =
    record.recheck_after_days ?? maxAgeDays ?? DEFAULT_RECHECK_DAYS[record.method] ?? 30;
  const age = (now - Date.parse(`${record.tested_on}T00:00:00Z`)) / 86_400_000;
  if (!Number.isFinite(age) || age > limit) reasons.push(`older than ${limit} days`);
  const closure = dependencyClosure(graphFiles, seedsFor(record, ledgerCells));
  if (fingerprint(root, closure).sha256 !== record.inputs.sha256) reasons.push('code changed');
  if (record.context) {
    const current = contextFingerprint(root, record, closure);
    for (const key of ['packages', 'model', 'prompt']) {
      if (record.context[key] && record.context[key] !== current[key]) {
        reasons.push(
          {
            packages: 'dependency versions changed',
            model: 'model entry changed',
            prompt: 'system prompt changed',
          }[key],
        );
      }
    }
  }
  const state = reasons.some((reason) => reason.startsWith('older'))
    ? reasons.length > 1
      ? 'stale'
      : 'expired'
    : reasons.length > 0
      ? 'stale'
      : 'valid';
  return { state, reasons };
}
