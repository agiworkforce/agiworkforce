#!/usr/bin/env node
/**
 * Makes the log for one run of one spec: every step with its number, what to do
 * and what to see, and empty places for the result.
 *
 *   node scripts/qa/new-run.mjs chat/composer-new-chat.md --tester "Your name" [--folder <path>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { SPEC_ROOT, parseSpec } from './lib/specs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cell = (text) => text.replaceAll('|', '\\|');

export function runLog({ file, text, tester, commit, changed, date }) {
  const { flows, problems } = parseSpec(text);
  if (problems.length > 0)
    throw new Error(`The spec is not ready to run:\n  ${problems.join('\n  ')}`);
  const rows = flows.map((flow) =>
    [
      `## ${flow.name}: ${flow.title}`,
      '',
      'Result: ',
      '',
      '| Step | Do | Expected | Seen | Result | Screenshot |',
      '| --- | --- | --- | --- | --- | --- |',
      ...flow.steps.map(
        ({ id, action, see }) => `| ${id} | ${cell(action)} | ${cell(see)} |  |  |  |`,
      ),
      '',
    ].join('\n'),
  );
  return [
    `# Run of ${file}`,
    '',
    `- Tester: ${tester}`,
    `- Date: ${date}`,
    `- Build: ${commit}${changed ? ' with uncommitted changes' : ''}`,
    '- Machine, system and browser versions: ',
    '- Account: ',
    '- Window size and theme: ',
    '',
    'Result is PASS, FAIL or BLOCKED. A FAIL or BLOCKED step needs what was seen, word for word, and a screenshot.',
    '',
    ...rows,
  ].join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      tester: { type: 'string' },
      folder: { type: 'string', default: path.join(os.homedir(), 'agi-qa-runs') },
    },
  });
  const [file] = positionals;
  if (!file || !values.tester) {
    console.error(
      'Say which spec and who runs it, for example: node scripts/qa/new-run.mjs chat/composer-new-chat.md --tester "Asha"',
    );
    process.exit(1);
  }
  const git = (...rest) => execFileSync('git', ['-C', root, ...rest], { encoding: 'utf8' }).trim();
  const date = new Date();
  const stamp = date.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const log = runLog({
    file: `${SPEC_ROOT}/${file}`,
    text: fs.readFileSync(path.join(root, SPEC_ROOT, file), 'utf8'),
    tester: values.tester,
    commit: git('rev-parse', 'HEAD'),
    changed: git('status', '--porcelain') !== '',
    date: date.toISOString(),
  });
  const folder = path.join(
    values.folder,
    `${stamp}-${file.replace(/\.md$/, '').replaceAll('/', '-')}`,
  );
  fs.mkdirSync(path.join(folder, 'screenshots'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'run.md'), log);
  console.log(path.join(folder, 'run.md'));
}
