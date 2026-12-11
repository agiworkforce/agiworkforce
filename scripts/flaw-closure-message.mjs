#!/usr/bin/env node
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

export const REGISTER = 'audit/registers/known-flaws.md';
const ROW_ID = /^\|\s*([A-Z0-9][A-Z0-9-]*-\d+)\s*\|/;

function rowIds(diff, sign) {
  const ids = new Set();
  for (const line of diff.split('\n')) {
    if (!line.startsWith(sign) || line.startsWith(`${sign}${sign}${sign}`)) continue;
    const match = ROW_ID.exec(line.slice(1));
    if (match) ids.add(match[1]);
  }
  return ids;
}

export function closedFlawIds(diff) {
  const added = rowIds(diff, '+');
  return [...rowIds(diff, '-')].filter((id) => !added.has(id)).sort();
}

export function idsMissingFromMessage(ids, message) {
  const body = message
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .join('\n');
  return ids.filter((id) => !body.includes(id));
}

function main() {
  const messageFile = process.argv[2];
  if (!messageFile) {
    console.error('usage: flaw-closure-message.mjs <commit-message-file>');
    process.exit(2);
  }
  const inMerge = (() => {
    try {
      execFileSync('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();
  if (inMerge) return;
  // A reflow of the register's aligned tables rewrites every row, which is past
  // execFileSync's 1 MB default and would crash the hook instead of checking it.
  const diff = execFileSync('git', ['diff', '--cached', '-U0', '--', REGISTER], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const missing = idsMissingFromMessage(closedFlawIds(diff), fs.readFileSync(messageFile, 'utf8'));
  if (missing.length === 0) return;
  console.error(
    `This commit deletes ${REGISTER} rows without naming them: ${missing.join(', ')}.\n` +
      'Name each closed ID and the evidence of the fix in the commit message so ' +
      '`git log --grep <ID>` finds the closure (AGENTS.md section 12).',
  );
  process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
