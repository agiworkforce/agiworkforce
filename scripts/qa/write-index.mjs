#!/usr/bin/env node
/**
 * Writes docs/qa/INDEX.md from scripts/qa/modules.json and the inventory.
 *
 *   node scripts/qa/write-index.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { buildInventory } from './lib/inventory.mjs';
import { assignModules, readModules } from './lib/modules.mjs';
import { SPEC_ROOT, parseSpec } from './lib/specs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const INDEX = `${SPEC_ROOT}/INDEX.md`;
const RISK = { 1: 'first', 2: 'second', 3: 'last' };
const RUN = {
  container: 'here',
  'signed-in': 'needs sign-in',
  mac: 'Mac',
  phone: 'simulator',
  'agi-code': 'AGI Code server',
};

/** The folders and files a part's own source sits in, shortest useful list first. */
function sources(parts) {
  const folders = new Map();
  for (const { source } of parts) {
    const folder = path.posix.dirname(source);
    folders.set(folder, (folders.get(folder) ?? 0) + 1);
  }
  const top = [...folders].sort((a, b) => b[1] - a[1]).map(([folder]) => folder);
  // The AGI Code checkout is not in this repository, so its folders are not written as paths of it.
  const isAgiCode = parts[0].surface === 'agi-code';
  const named = (folder) => (isAgiCode ? folder : `\`${folder}\``);
  return `${isAgiCode ? 'AGI Code checkout: ' : ''}${top
    .slice(0, 2)
    .map(named)
    .join(', ')}${top.length > 2 ? ` and ${top.length - 2} more` : ''}`;
}

function status(file) {
  const full = path.join(root, SPEC_ROOT, file);
  if (!fs.existsSync(full)) return { text: file, state: 'to write' };
  const { flows } = parseSpec(fs.readFileSync(full, 'utf8'));
  const confirmed = flows.filter((flow) => flow.confirmed).length;
  return { text: `[${file}](${file})`, state: `${flows.length} flows, ${confirmed} confirmed` };
}

export async function renderIndex(date) {
  const { entries } = await buildInventory(root, { withRoutes: false });
  const { modules, smoke } = readModules(root);
  const { byModule } = assignModules(entries, { modules });
  const slots = new Map();
  for (const module of modules) {
    const parts = byModule.get(module.file);
    const labels = new Set(parts.flatMap((part) => part.labels)).size;
    slots.set(module.slot, [...(slots.get(module.slot) ?? []), { ...module, parts, labels }]);
  }
  const lines = [
    '# QA index: the files, the order and who writes them',
    '',
    'Status: Current',
    '',
    'Owner: Repository maintainers',
    '',
    `Last updated: ${date}`,
    '',
    'Written by `node scripts/qa/write-index.mjs` from `scripts/qa/modules.json` and the code. Change those, not this file.',
    'How to run a file is in [README.md](README.md), how to write one in [TEMPLATE.md](TEMPLATE.md).',
    '',
    `${modules.length} files cover ${entries.length} parts: pages, dialogs, menus, panels, settings, shortcuts, commands and messages.`,
    '`node scripts/qa/inventory.mjs --module <file>` lists the parts of one, with their words and their source.',
    '',
    '## Smoke path, 20 minutes',
    '',
    'Before every release and after every change of the machine. Stop at the first FAIL.',
    '',
    '| Minutes | Do | File |',
    '| --- | --- | --- |',
    ...smoke.map(({ minutes, does, file }) => `| ${minutes} | ${does} | \`${file}\` |`),
    '',
    '## Full run',
    '',
    'One app at a time, one tester for each account.',
    '',
    '1. All files with risk "first", in the order below, once in light at 1280 by 800.',
    '2. The files of risk "second", then "last".',
    '3. Files of the web app again in dark at 390 by 844: steps and anchors only, without the edge cases.',
    '4. Every FAIL again on a fresh account. Then the smoke path in Safari and in Firefox.',
    '',
    'A new version needs the smoke path, every file whose parts the change touched (`node scripts/qa/inventory.mjs --find <source file>`',
    'names them), and every file about money or signing in. The full run is for a new machine, a new framework version and a first launch.',
    '',
    '## What can be seen where',
    '',
    '- **here**: public pages, sign-in and its errors, and `/dev` pages can be watched in a cloud container on `http://localhost:3000`.',
    '- **needs sign-in**: the page exists there but redirects, because a container has no Clerk key. Take the words from the inventory',
    '  and the string catalogs (`packages/ui/i18n/locales/en/`), the places from the layout code, and leave "First run: to confirm".',
    '- **Mac**, **simulator**, **AGI Code server**: only on a machine with the app. The CLI and the AGI Code agent also run in a container',
    '  with the test model.',
    '',
    'The first run on the Mac goes through every "to confirm" flow, corrects words and places, and sets the date.',
    '',
  ];
  for (const slot of [...slots.keys()].sort((a, b) => a - b)) {
    const list = slots.get(slot).sort((a, b) => a.risk - b.risk);
    const total = (key) =>
      list.reduce(
        (sum, module) => sum + (key === 'parts' ? module.parts.length : module.labels),
        0,
      );
    lines.push(
      `## Writer ${slot}: ${list.length} files, ${total('parts')} parts, ${total('labels')} labels`,
      '',
      '| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      ...list.map((module) => {
        const { text, state } = status(module.file);
        return `| ${text} | ${module.title} | ${RISK[module.risk]} | ${module.accounts.map((name) => `\`${name}\``).join(', ')} | ${RUN[module.run]} | ${module.parts.length} | ${module.labels} | ${sources(module.parts)} | ${state} |`;
      }),
      '',
    );
  }
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // An option it does not know stops it here, before the file is touched.
  const { values } = parseArgs({ options: { help: { type: 'boolean', short: 'h' } } });
  if (values.help) {
    console.log(`node scripts/qa/write-index.mjs writes ${INDEX}. It takes no options.`);
    process.exit(0);
  }
  const target = path.join(root, INDEX);
  const today = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(target, await renderIndex(today));
  console.log(`${INDEX} written`);
}
