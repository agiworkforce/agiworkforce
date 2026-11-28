#!/usr/bin/env node
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { RECORDS, loadRecords, recordProblems } from './lib/verification-records.mjs';

const root = process.cwd();
const ledgerIds = new Set(
  fs
    .readFileSync(path.join(root, 'audit/ledger/ecosystem-capability-ledger.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line).id),
);
const commitExists = (sha) => {
  try {
    execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const fileExists = (file) => fs.existsSync(path.join(root, file));

const { records, parseErrors } = loadRecords(root);
const errors = [...parseErrors];
for (const record of records) {
  for (const problem of recordProblems(record, { ledgerIds, fileExists, commitExists })) {
    errors.push(`line ${record.line} (${record.id ?? 'no id'}): ${problem}`);
  }
}

if (errors.length > 0) {
  console.error(`Verification record check failed: ${RECORDS}`);
  for (const error of errors.slice(0, 40)) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Verification record check passed: ${records.length} record(s) in ${RECORDS}.`);
