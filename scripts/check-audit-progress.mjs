#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { GIT_MAX_BUFFER } from './lib/git-output.mjs';
import {
  KNOWN_FLAWS_REGISTER as REGISTER,
  RELEASE_BLOCKERS_DIR as BLOCKERS,
  RELEASE_CLASSIFICATION as CLASSIFICATION,
} from './lib/repo-paths.mjs';
const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
const CLASSES = ['demo-blocking', 'release-blocking', 'important', 'post-release', 'optional'];
const BLOCKING = new Set(['release-blocking']);
const MAX_LISTED = 20;
const DEMO = process.argv.includes('--demo');
const JSON_OUTPUT = process.argv.includes('--json');

// Security, privacy, authorization, billing and data-integrity defects block a release at any
// severity (docs/decisions/2026-11-28-founder-decisions.md, D-2026-11-28-31). The match is
// deliberately broad: a false positive is reclassified with a "not-protected:" reason, never
// silently released.
const PROTECTED_SECTIONS = new Set(['Billing']);
const PROTECTED_ID =
  /(?:^|-)(?:SEC|SECURITY|AUTH|AUTHZ|AUTHN|PRIV|PRIVACY|BILL|BILLING|PAY|PAYMENT|STRIPE|CHECKOUT|REFUND|CREDIT|CREDITS|ENTITLE|ENTITLEMENT|QUOTA|RLS|TRUST|EGRESS|CRED|CREDENTIAL|SECRET|TOKEN|LEAK|DLP|PII|ERASURE|PURGE|RETENTION|BACKUP|RESTORE|CORRUPT|APPROVAL|CONSENT|2FA|MFA|IDOR|XSS|CSRF|SSRF|INJECTION|TENANT)(?:-|$)/;
const PROTECTED_TEXT =
  /\b(?:security|secur\w*|privacy|private data|leaks?|exposes|exposed|unauthori[sz]ed|authori[sz]ation|authenticat\w*|bypass\w*|without approval|approval gate|consent|billing|billed|charges?|charged|refund|invoice|entitlement|allowance|payment|data loss|loses (?:the |their )?(?:data|work|chats?|messages?|files?)|silently deletes?|corrupt\w*|credential|secret|api key|access token|plaintext|unencrypted|injection|xss|csrf|ssrf|cross-tenant|another (?:user|account|tenant)|other users|personal data|pii)\b/i;

function isProtected({ id, summary = '', section = '' }) {
  return PROTECTED_SECTIONS.has(section) || PROTECTED_ID.test(id) || PROTECTED_TEXT.test(summary);
}

function defaultClass(row) {
  if (row.severity === 'Critical' || row.severity === 'High' || isProtected(row)) {
    return 'release-blocking';
  }
  return row.severity === 'Medium' ? 'important' : 'post-release';
}

const root = process.cwd();

let markdown;
try {
  markdown = fs.readFileSync(path.join(root, REGISTER), 'utf8');
} catch (error) {
  console.error(
    `Audit progress check failed: cannot read ${path.join(root, REGISTER)} (${error.code ?? error.message}).`,
  );
  console.error('Run this command from the repository root.');
  process.exit(1);
}

// Blockers are listed the way audit-worklist.mjs lists them for waves.md: tracked and untracked
// files git does not ignore. A local-only file the checkout ignores is not a blocker a clone has,
// so the gate gives the same answer in every checkout of one commit.
let blockers = [];
if (fs.existsSync(path.join(root, BLOCKERS))) {
  const listed = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', BLOCKERS], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  });
  if (listed.status !== 0) {
    console.error(
      `Audit progress check failed: cannot list ${BLOCKERS} through git (${(listed.stderr || listed.error?.message || `exit ${listed.status}`).trim()}).`,
    );
    process.exit(1);
  }
  blockers = [...new Set(listed.stdout.split('\0'))]
    .filter(
      (file) =>
        new RegExp(`^${BLOCKERS}/[^/]+\\.md$`).test(file) && fs.existsSync(path.join(root, file)),
    )
    .sort();
}

/** @type {{ char: string, length: number, line: number } | null} */
let fence = null;
let sawTableHeader = false;
const rows = [];
const unparseable = [];
/** @type {Map<string, number[]>} */
const declarations = new Map();

const lines = markdown.split('\n');
let section = '';
for (let index = 0; index < lines.length; index += 1) {
  const line = lines[index];
  const lineNumber = index + 1;
  if (!fence && line.startsWith('## ')) section = line.slice(3).trim();

  const fenceMatch = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
  if (fenceMatch) {
    const marker = fenceMatch[1];
    if (fence === null) {
      fence = { char: marker[0], length: marker.length, line: lineNumber };
    } else if (
      marker[0] === fence.char &&
      marker.length >= fence.length &&
      fenceMatch[2].trim() === ''
    ) {
      fence = null;
    }
    continue;
  }
  if (fence) continue;
  if (!line.startsWith('|')) continue;

  const cells = line
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
  if (cells.length < 2) continue;
  if (cells[0] === 'id' && cells[1] === 'severity') {
    sawTableHeader = true;
    continue;
  }
  if (cells.every((cell) => /^:?-{3,}:?$/.test(cell))) continue;

  const [id, severity] = cells;
  if (!id || !SEVERITIES.includes(severity)) {
    unparseable.push(lineNumber);
    continue;
  }
  rows.push({ id, severity, summary: cells[2] ?? '', section });
  const at = declarations.get(id);
  if (at) at.push(lineNumber);
  else declarations.set(id, [lineNumber]);
}

const integrity = [];

if (fence !== null) {
  integrity.push(
    `unclosed ${fence.char.repeat(fence.length)} code fence opened at line ${fence.line}, ` +
      'every row after it was invisible to this check',
  );
}

if (!sawTableHeader) {
  integrity.push(`${REGISTER} has no "| id | severity |" table header, so no row can be read`);
}

if (unparseable.length > 0) {
  integrity.push(
    `${unparseable.length} table row${unparseable.length === 1 ? '' : 's'} with no id or a severity ` +
      `outside ${SEVERITIES.join(', ')} (line${unparseable.length === 1 ? '' : 's'} ` +
      `${unparseable.slice(0, 5).join(', ')}${unparseable.length > 5 ? ', …' : ''})`,
  );
}

const duplicated = [...declarations].filter(([, at]) => at.length > 1);
if (duplicated.length > 0) {
  const sample = duplicated
    .slice(0, 5)
    .map(([id, at]) => `${id} (lines ${at.join(', ')})`)
    .join('; ');
  integrity.push(
    `${duplicated.length} flaw ID${duplicated.length === 1 ? ' is' : 's are'} listed more than ` +
      `once, so every count below is inflated: ${sample}` +
      (duplicated.length > 5 ? `; …and ${duplicated.length - 5} more` : ''),
  );
}

if (integrity.length > 0) {
  console.error(
    `Audit progress check failed: ${REGISTER} is not in a state this gate can measure.`,
  );
  for (const problem of integrity) console.error(`- ${problem}`);
  console.error('The register is the release stop gate; repair it before completing a release.');
  process.exit(1);
}

function parseCsv(text) {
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
    } else if (char === '\n') {
      record.push(field);
      records.push(record);
      record = [];
      field = '';
    } else if (char !== '\r') field += char;
  }
  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records.filter((fields) => fields.some((value) => value.trim() !== ''));
}

const overrides = new Map();
const overrideErrors = [];
if (fs.existsSync(path.join(root, CLASSIFICATION))) {
  const [header = [], ...records] = parseCsv(
    fs.readFileSync(path.join(root, CLASSIFICATION), 'utf8'),
  );
  const column = Object.fromEntries(header.map((name, index) => [name.trim(), index]));
  for (const name of ['id', 'class', 'reason', 'approved_by', 'decided_on']) {
    if (!(name in column)) overrideErrors.push(`${CLASSIFICATION} has no "${name}" column`);
  }
  for (const fields of overrideErrors.length ? [] : records) {
    const entry = Object.fromEntries(
      Object.entries(column).map(([name, index]) => [name, (fields[index] ?? '').trim()]),
    );
    if (overrides.has(entry.id)) overrideErrors.push(`${entry.id} is classified twice`);
    overrides.set(entry.id, entry);
  }
}

const known = new Map(rows.map((row) => [row.id, row]));
for (const [id, entry] of overrides) {
  const row = known.get(id);
  if (!row) {
    overrideErrors.push(`${id} is classified but is not an open row; delete its line`);
    continue;
  }
  if (!CLASSES.includes(entry.class)) {
    overrideErrors.push(`${id} has class "${entry.class}", not one of ${CLASSES.join(', ')}`);
    continue;
  }
  if (!entry.reason || !/^\d{4}-\d{2}-\d{2}$/.test(entry.decided_on)) {
    overrideErrors.push(`${id} needs a reason and a decided_on date (YYYY-MM-DD)`);
    continue;
  }
  if (defaultClass(row) !== 'release-blocking' || BLOCKING.has(entry.class)) continue;
  if ((row.severity === 'Critical' || row.severity === 'High') && entry.approved_by !== 'founder') {
    overrideErrors.push(
      `${id} is ${row.severity}; only the founder can waive it (approved_by: founder, reason: the accepted risk)`,
    );
  }
  if (isProtected(row) && !entry.reason.startsWith('not-protected:')) {
    overrideErrors.push(
      `${id} touches security, privacy, authorization, billing or data integrity and cannot be ` +
        'waived; fix it, or show it does not with a reason starting "not-protected:"',
    );
  }
}

if (overrideErrors.length > 0) {
  console.error(`Audit progress check failed: ${CLASSIFICATION} is not valid.`);
  for (const problem of overrideErrors) console.error(`- ${problem}`);
  process.exit(1);
}

const classified = rows.map((row) => ({
  ...row,
  release: overrides.get(row.id)?.class ?? defaultClass(row),
}));
const count = (release) => classified.filter((row) => row.release === release).length;
const summaryLine =
  `${rows.length} open row${rows.length === 1 ? '' : 's'} in ${REGISTER} (` +
  SEVERITIES.map(
    (severity) => `${rows.filter((row) => row.severity === severity).length} ${severity}`,
  ).join(', ') +
  '); by release class: ' +
  CLASSES.map((release) => `${count(release)} ${release}`).join(', ') +
  `; ${blockers.length} release blocker file${blockers.length === 1 ? '' : 's'} in ${BLOCKERS}/.`;

if (JSON_OUTPUT) {
  console.log(
    JSON.stringify(
      {
        blockers,
        rows: classified.map((row) => ({
          ...row,
          protected: isProtected(row),
          classification: overrides.get(row.id) ?? null,
        })),
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

const failing = classified.filter((row) =>
  DEMO ? row.release === 'demo-blocking' : BLOCKING.has(row.release),
);
const filesBlock = !DEMO && blockers.length > 0;

if (failing.length === 0 && !filesBlock) {
  console.log(
    rows.length === 0 && blockers.length === 0
      ? `Audit progress check passed: ${REGISTER} has no open rows and ${BLOCKERS}/ is empty, all closed.`
      : `Audit progress check passed: nothing ${DEMO ? 'demo' : 'release'}-blocking. ${summaryLine}`,
  );
  process.exit(0);
}

console.error(`Audit progress check failed: ${summaryLine}`);
if (filesBlock) {
  for (const file of blockers.slice(0, MAX_LISTED)) console.error(`- ${file}`);
  if (blockers.length > MAX_LISTED) {
    console.error(`- ...and ${blockers.length - MAX_LISTED} more blocker files.`);
  }
}
for (const row of failing.slice(0, MAX_LISTED)) {
  const why = overrides.has(row.id)
    ? 'classified'
    : row.severity === 'Critical' || row.severity === 'High'
      ? 'severity'
      : 'security, privacy, authorization, billing or data integrity';
  console.error(`- ${row.id} (${row.severity}, ${why})`);
}
if (failing.length > MAX_LISTED) {
  console.error(
    `- ...and ${failing.length - MAX_LISTED} more ${DEMO ? 'demo' : 'release'}-blocking rows.`,
  );
}
console.error(
  DEMO
    ? 'Fix each demo-blocking flaw before recording a demo.'
    : `Fix each release-blocking flaw and blocker file before completing a release; ${CLASSIFICATION} records reviewed classifications and founder waivers.`,
);
process.exit(1);
