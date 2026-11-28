#!/usr/bin/env node
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REGISTRIES = {
  model: ['packages/ai/model-registry/catalog/model-families.json'],
  prompt: ['apps/web/lib/prompts/published-prompt-versions.json'],
  plan: ['packages/contracts/types/src/billing-catalog.ts'],
};

const HOT = new Set([
  'apps/web/features/chat/pages/WebChatPage.tsx',
  'ChatComposerNew.tsx',
  'MessageBubble.tsx',
  'request-processor.ts',
  'tool-loop.ts',
]);

const COLUMNS = [
  'id',
  'feature_id',
  'title',
  'level',
  'status',
  'commit',
  'conditions',
  'depends_on',
  'evidence',
  'limits',
  'last_checked',
];

export function parseCsv(text) {
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      record.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      record.push(field);
      field = '';
      if (record.length > 1 || record[0] !== '') records.push(record);
      record = [];
    } else field += char;
  }
  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  const [header, ...body] = records;
  return body.map((values) => Object.fromEntries(header.map((name, i) => [name, values[i] ?? ''])));
}

export function toCsv(rows) {
  const cell = (value) => (/[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
  return [COLUMNS.join(','), ...rows.map((row) => COLUMNS.map((c) => cell(row[c] ?? '')).join(','))]
    .join('\n')
    .concat('\n');
}

export function globToRegExp(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i];
    if (char === '*' && glob[i + 1] === '*') {
      source += '.*';
      i += 1;
    } else if (char === '*') source += '[^/]*';
    else source += char.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}

const NOT_PRODUCT =
  /(\.test\.|\.spec\.|__tests__\/|\/tests?\/|\/e2e\/|\.snap$|\.md$|^knowledge-base\/|^audit\/|^docs\/|^graphify-out\/|^\.agents\/|^\.claude\/|^skills-lock\.json$)/;

export function isHot(file) {
  return HOT.has(file) || HOT.has(path.posix.basename(file));
}

function dependencyMatches(dependsOn, files) {
  const patterns = dependsOn
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map(globToRegExp);
  return files.filter((file) => patterns.some((pattern) => pattern.test(file)));
}

function conditionFlags(conditions, files) {
  const flags = [];
  const has = (key) => new RegExp(`(?:^|;\\s*)${key}=`).test(conditions);
  if (has('prompt') && files.some((f) => REGISTRIES.prompt.includes(f))) flags.push('prompt version');
  if (has('plan') && files.some((f) => REGISTRIES.plan.includes(f))) flags.push('plan registry');
  if (has('model') && files.some((f) => REGISTRIES.model.includes(f))) flags.push('model family');
  return flags;
}

export function evaluate(rows, { changed, fallbackBase = () => '', baseOverride = '', statuses = ['verified'] }) {
  const results = [];
  for (const row of rows) {
    if (!statuses.includes('all') && !statuses.includes(row.status)) continue;
    let base = baseOverride || row.commit;
    let approximate = false;
    if (!base) {
      base = fallbackBase(row);
      approximate = Boolean(base);
    }
    const changedFiles = base ? changed(base) : null;
    const files = changedFiles && changedFiles.filter((file) => !NOT_PRODUCT.test(file));
    if (!files) {
      results.push({ id: row.id, bucket: 'no_base', flags: [], matched: [], approximate });
      continue;
    }
    const matched = dependencyMatches(row.depends_on, files);
    const flags = conditionFlags(row.conditions, files);
    let bucket = 'fresh';
    if (!row.depends_on.trim()) bucket = 'unscoped';
    else if (matched.some((f) => !isHot(f))) bucket = 'stale';
    else if (matched.length > 0) bucket = 'smoke';
    if (flags.length > 0 && bucket !== 'stale') bucket = bucket === 'smoke' ? 'smoke' : 'conditions';
    results.push({ id: row.id, bucket, flags, matched, approximate });
  }
  return results;
}

export function restamp(rows, from, to) {
  let count = 0;
  const next = rows.map((row) => {
    if (row.commit !== from || !row.conditions.includes('working-tree')) return row;
    count += 1;
    return { ...row, commit: to };
  });
  return { rows: next, count };
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

function parseArgs(argv) {
  const options = { base: '', statuses: ['verified'], worktree: false, counts: false, restamp: null, failOnStale: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base') options.base = argv[(i += 1)];
    else if (argv[i] === '--status') options.statuses = argv[(i += 1)].split(',');
    else if (argv[i] === '--worktree') options.worktree = true;
    else if (argv[i] === '--counts') options.counts = true;
    else if (argv[i] === '--fail-on-stale') options.failOnStale = true;
    else if (argv[i] === '--restamp') {
      options.restamp = [argv[i + 1], argv[i + 2]];
      i += 2;
    } else throw new Error(`unknown argument ${argv[i]}`);
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const csvPath = path.resolve(here, '../results/web/verifications.csv');
  const repo = git('-C', here, 'rev-parse', '--show-toplevel').trim();
  const rows = parseCsv(fs.readFileSync(csvPath, 'utf8'));

  if (options.counts) {
    const byStatus = new Map();
    for (const row of rows) byStatus.set(row.status, (byStatus.get(row.status) ?? 0) + 1);
    console.log(`${rows.length} rows`);
    for (const [status, count] of [...byStatus].sort((a, b) => b[1] - a[1])) console.log(`${status}: ${count}`);
    return;
  }

  if (options.restamp) {
    const [from, to] = options.restamp;
    const { rows: next, count } = restamp(rows, from, to);
    fs.writeFileSync(csvPath, toCsv(next));
    console.log(`restamped ${count} rows from ${from} to ${to}`);
    return;
  }

  const cache = new Map();
  const changed = (commit) => {
    if (!cache.has(commit)) {
      try {
        const range = options.worktree ? [commit] : [`${commit}..HEAD`];
        cache.set(commit, git('-C', repo, 'diff', '--name-only', ...range).split('\n').filter(Boolean));
      } catch {
        cache.set(commit, null);
      }
    }
    return cache.get(commit);
  };
  const fallbackBase = (row) => {
    if (!row.last_checked) return '';
    try {
      return git('-C', repo, 'rev-list', '-1', `--before=${row.last_checked} 23:59:59`, 'HEAD').trim();
    } catch {
      return '';
    }
  };

  const results = evaluate(rows, {
    changed,
    fallbackBase,
    baseOverride: options.base,
    statuses: options.statuses,
  });
  const buckets = ['stale', 'smoke', 'conditions', 'no_base', 'unscoped', 'fresh'];
  console.log(`checked ${results.length} rows (status ${options.statuses.join(',')}), HEAD ${git('-C', repo, 'rev-parse', '--short', 'HEAD').trim()}`);
  for (const bucket of buckets) {
    const ids = results.filter((r) => r.bucket === bucket);
    console.log(`${bucket}: ${ids.length}`);
    if (bucket === 'fresh') continue;
    for (const r of ids) {
      const detail = [...r.flags.map((f) => `changed: ${f}`), ...r.matched.slice(0, 3)];
      const note = r.approximate ? ' (base guessed from last_checked)' : '';
      console.log(`  ${r.id}${detail.length ? `  ${detail.join(', ')}` : ''}${note}`);
    }
  }
  const smoke = results.filter((r) => r.bucket === 'smoke').map((r) => r.id);
  console.log(`smoke pack: ${smoke.join(' ') || 'none'}`);
  console.log('unscoped rows have no depends_on and cannot be invalidated; no_base rows have no usable commit and are not passes.');
  if (options.failOnStale && results.some((r) => r.bucket === 'stale')) process.exitCode = 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
