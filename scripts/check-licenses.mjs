#!/usr/bin/env node

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NOTICES = join(ROOT, 'THIRD_PARTY_LICENSES.md');

const ALLOWED = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'Unlicense',
  'CC0-1.0',
  'Zlib',
  'Python-2.0',
  'BlueOak-1.0.0',
  'OFL-1.1',
]);

const DENIED = new Set([
  'AGPL-1.0',
  'AGPL-3.0',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
  'GPL-2.0',
  'GPL-3.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'SSPL-1.0',
  'BUSL-1.1',
  'FSL-1.1',
  'FSL-1.1-MIT',
  'FSL-1.1-ALv2',
  'SONAR',
  'Commons-Clause',
  'NONE',
  'UNLICENSED',
  'PROPRIETARY',
]);

const REVIEW = new Set([
  'LGPL-2.1',
  'LGPL-3.0',
  'MPL-2.0',
  'LicenseRef-Pexels',
  'EPL-2.0',
  'CC-BY-NC-4.0',
  'PolyForm-Free-Trial-1.0.0',
  'PolyForm-Noncommercial-1.0.0',
  'NOASSERTION',
]);

const DENIED_UPSTREAMS = [
  'claude-code',
  'anthropics/claude-code',
  'crush',
  'auto-code-rover',
  'devon',
  'ultralytics',
  'litellm/enterprise',
];

const GIT_REF_PATH_SEGMENT = /\/(?:tree|blob)\/[^/]+\//g;

function normalizeUpstream(rawUpstream) {
  return rawUpstream.toLowerCase().replace(GIT_REF_PATH_SEGMENT, '/');
}

const VERDICT_RANK = { allowed: 0, review: 1, unknown: 2, denied: 3 };
const LICENSE_ID = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;
const EXPRESSION_TOKEN = /\s*(\(|\)|[A-Za-z0-9][A-Za-z0-9.+-]*|\S)/y;

function verdictOf(id) {
  if (DENIED.has(id)) return 'denied';
  if (ALLOWED.has(id)) return 'allowed';
  if (REVIEW.has(id)) return 'review';
  return 'unknown';
}

function tokenize(text) {
  const tokens = [];
  EXPRESSION_TOKEN.lastIndex = 0;
  let match;
  while (EXPRESSION_TOKEN.lastIndex < text.length && (match = EXPRESSION_TOKEN.exec(text))) {
    tokens.push({ value: match[1], end: EXPRESSION_TOKEN.lastIndex });
  }
  return tokens;
}

/**
 * Reads the longest SPDX expression (`id`, `id WITH exception`, `a AND b`, `a OR b`, parentheses)
 * at the start of the token list. Returns the license ids it names and where it stopped, or null
 * when the value does not start with a well-formed expression.
 */
function readExpression(tokens) {
  let at = 0;
  const ids = [];
  const term = () => {
    const token = tokens[at];
    if (!token) return false;
    if (token.value === '(') {
      at += 1;
      if (!expression() || tokens[at]?.value !== ')') return false;
      at += 1;
      return true;
    }
    if (!LICENSE_ID.test(token.value) || ['AND', 'OR', 'WITH'].includes(token.value)) return false;
    ids.push(token.value);
    at += 1;
    if (tokens[at]?.value === 'WITH') {
      if (!LICENSE_ID.test(tokens[at + 1]?.value ?? '')) return false;
      at += 2;
    }
    return true;
  };
  const expression = () => {
    if (!term()) return false;
    while (tokens[at]?.value === 'AND' || tokens[at]?.value === 'OR') {
      at += 1;
      if (!term()) return false;
    }
    return true;
  };
  return expression() ? { ids, next: at } : null;
}

/**
 * Classifies the whole declared value, not its first token. Every license the expression names is
 * judged and the worst verdict wins, whichever operator joins them: a dual license is recorded as
 * the one this repository takes, so `MIT OR GPL-3.0` is refused like `MIT AND GPL-3.0`. After the
 * expression only a parenthesised note may follow, and a denied or review id named anywhere in the
 * value, the note included, still decides the verdict.
 */
export function classify(rawLicense) {
  const text = rawLicense.replace(/[`*[\]]/g, '').trim();
  const tokens = tokenize(text);
  const parsed = readExpression(tokens);
  const rest = parsed ? tokens.slice(parsed.next) : tokens;
  const wellFormed =
    parsed !== null &&
    (rest.length === 0 || (rest[0].value === '(' && rest[rest.length - 1].value === ')'));

  let worst = { spdx: text, verdict: wellFormed ? 'allowed' : 'unknown' };
  const judge = (id, verdict) => {
    if (VERDICT_RANK[verdict] > VERDICT_RANK[worst.verdict]) worst = { spdx: id, verdict };
  };
  for (const id of parsed?.ids ?? []) judge(id, verdictOf(id));
  for (const { value } of tokens) {
    if (DENIED.has(value)) judge(value, 'denied');
    else if (REVIEW.has(value)) judge(value, 'review');
  }
  if (worst.verdict === 'unknown') worst.spdx = text;
  return worst;
}

export function scanNotices(text) {
  const violations = [];
  const warnings = [];
  const blocks = text.split(/\n## /).slice(1);
  for (const block of blocks) {
    const name = block.split('\n')[0].trim();
    const licenseMatch = block.match(/^\s*-\s*\*\*License\*\*:\s*([^\n]+)/im);
    if (!licenseMatch) continue;
    const upstream = normalizeUpstream(
      (block.match(/^\s*-\s*\*\*Upstream\*\*:\s*([^\n]+)/im) || ['', ''])[1],
    );
    const { spdx, verdict } = classify(licenseMatch[1]);
    if (verdict === 'denied') {
      violations.push(`"${name}": forbidden license ${spdx}`);
    } else if (verdict === 'unknown') {
      violations.push(
        `"${name}": unrecognized license "${licenseMatch[1].trim()}", classify it in scripts/check-licenses.mjs`,
      );
    } else if (verdict === 'review') {
      warnings.push(`"${name}": ${spdx} requires manual legal review`);
    }
    const badUpstream = DENIED_UPSTREAMS.find((bad) => upstream.includes(bad));
    if (badUpstream) {
      violations.push(
        `"${name}": upstream "${badUpstream}" is study-only and must never be ported`,
      );
    }
  }
  return { violations, warnings };
}

function selftest() {
  const fixture = [
    '# fixture',
    '## BadLicense',
    '- **Upstream**: [foo/bar](https://example.com)',
    '- **License**: AGPL-3.0',
    '## ProprietaryUpstream',
    '- **Upstream**: anthropics/claude-code',
    '- **License**: MIT',
    '## SubtreeBehindGitRef',
    '- **Upstream**: [BerriAI/litellm](https://github.com/BerriAI/litellm/tree/main/enterprise)',
    '- **License**: MIT',
    '## PermittedRootFile',
    '- **Upstream**: [BerriAI/litellm](https://github.com/BerriAI/litellm)',
    '- **License**: MIT',
    '## DocSection',
    'A table or note with no license line must be ignored.',
  ].join('\n');
  const { violations } = scanNotices(fixture);
  const caughtLicense = violations.some((m) => m.includes('AGPL-3.0'));
  const caughtUpstream = violations.some((m) => m.includes('claude-code'));
  const caughtSubtree = violations.some((m) => m.includes('litellm/enterprise'));
  const allowedRoot = !violations.some((m) => m.includes('PermittedRootFile'));
  if (caughtLicense && caughtUpstream && caughtSubtree && allowedRoot && violations.length === 3) {
    console.log(
      '✓ selftest passed: gate catches forbidden license + upstream + ref-masked subtree',
    );
    process.exit(0);
  }
  console.error('✗ selftest FAILED:', JSON.stringify(violations));
  process.exit(1);
}

function main() {
  if (process.argv.slice(2).includes('--selftest')) selftest();
  if (!existsSync(NOTICES)) {
    console.error('✗ license-gate: THIRD_PARTY_LICENSES.md not found');
    process.exit(1);
  }
  const { violations, warnings } = scanNotices(readFileSync(NOTICES, 'utf8'));
  for (const w of warnings) console.warn(`⚠ ${w}`);
  if (violations.length) {
    console.error(`\n✗ license-gate: ${violations.length} violation(s)\n`);
    for (const v of violations) console.error(`  - ${v}`);
    console.error('\nPolicy: the ALLOWED and DENIED lists in scripts/check-licenses.mjs\n');
    process.exit(1);
  }
  console.log('✓ license-gate: all attributed ports carry an allowed license');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
