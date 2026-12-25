#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import {
  BASE_PATH,
  FORMULA_PATH,
  INSTALLER_PATH,
  REPO_ROOT,
  downloadsBaseErrors,
  downloadsBaseUrl,
  normalizeBaseUrl,
  withBaseUrl,
} from '../lib/release-downloads.mjs';

function set(value) {
  const baseUrl = normalizeBaseUrl(value);
  const changed = [INSTALLER_PATH, FORMULA_PATH].map((file) => [
    file,
    withBaseUrl(readFileSync(path.join(REPO_ROOT, file), 'utf8'), baseUrl, file),
  ]);
  changed.push([BASE_PATH, `${JSON.stringify({ baseUrl }, null, 2)}\n`]);
  for (const [file, content] of changed) writeFileSync(path.join(REPO_ROOT, file), content);
  console.log(`Downloads now come from ${baseUrl}. Changed: ${changed.map(([f]) => f).join(', ')}`);
}

const [command, value] = process.argv.slice(2);
if (command === 'show') {
  console.log(downloadsBaseUrl());
} else if (command === 'check') {
  const errors = downloadsBaseErrors();
  for (const error of errors) console.error(error);
  process.exitCode = errors.length ? 1 : 0;
} else if (command === 'set' && value) {
  set(value);
} else {
  console.error('usage: downloads-base.mjs show | check | set <https address>');
  process.exitCode = 2;
}
