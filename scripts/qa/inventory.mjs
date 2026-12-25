#!/usr/bin/env node
/**
 * Lists every screen, dialog, menu, panel, shortcut, command, setting and
 * message a person can meet, read from the code each time it runs.
 *
 *   node scripts/qa/inventory.mjs                     counts per surface
 *   node scripts/qa/inventory.mjs --module <file>     what one QA module must cover
 *   node scripts/qa/inventory.mjs --id <id>           one part, with its words
 *   node scripts/qa/inventory.mjs --find <text>       parts by id, file or word
 *   node scripts/qa/inventory.mjs --routes            server addresses and who calls them
 *   node scripts/qa/inventory.mjs --json              everything
 *   node scripts/qa/inventory.mjs --snapshot-agi-code read the AGI Code checkout again
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { SNAPSHOT, agiCodeFolder, collectAgiCode } from './lib/agi-code.mjs';
import { buildInventory, recentInventory } from './lib/inventory.mjs';
import { assignModules, readModules } from './lib/modules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({
  options: {
    module: { type: 'string' },
    id: { type: 'string' },
    find: { type: 'string' },
    routes: { type: 'boolean' },
    json: { type: 'boolean' },
    'snapshot-agi-code': { type: 'boolean' },
  },
});

function show(entry) {
  const facts = [
    entry.title && `title "${entry.title}"`,
    entry.typed && `typed ${entry.typed}`,
    entry.keys && `keys ${entry.keys}`,
    entry.address && `address ${entry.address}, in ${entry.shownIn}`,
    entry.to && `goes to ${entry.to}`,
    entry.about,
    entry.what,
    entry.seenOn?.length > 0 &&
      `on ${entry.seenOn.join(', ')}${entry.seenOnCount > entry.seenOn.length ? ` and ${entry.seenOnCount - entry.seenOn.length} more` : ''}`,
  ].filter(Boolean);
  console.log(
    `\n${entry.id}\n  ${entry.surface === 'agi-code' ? 'AGI Code checkout: ' : ''}${entry.source}${entry.screenSource ? ` -> ${entry.screenSource}` : ''}`,
  );
  if (facts.length > 0) console.log(`  ${facts.join('; ')}`);
  if (entry.labels.length > 0)
    console.log(`  words: ${entry.labels.map((label) => `"${label}"`).join(' | ')}`);
  if (entry.unlabelled.length > 0) {
    console.log(
      `  ${entry.unlabelled.length} more with words made at run time or an icon only, at line ${entry.unlabelled.join(', ')}`,
    );
  }
}

if (values['snapshot-agi-code']) {
  const folder = agiCodeFolder(root);
  if (!folder) {
    console.error('The AGI Code checkout was not found. Set AGI_CODE_DIR to its folder.');
    process.exit(1);
  }
  const snapshot = await collectAgiCode(folder);
  const lines = snapshot.entries.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n');
  const comment =
    'Written by node scripts/qa/inventory.mjs --snapshot-agi-code from the AGI Code checkout. Do not edit.';
  fs.writeFileSync(
    path.join(root, SNAPSHOT),
    `{\n  "$comment": ${JSON.stringify(comment)},\n  "commit": "${snapshot.commit}",\n  "changedFiles": ${snapshot.changedFiles},\n  "entries": [\n${lines}\n  ]\n}\n`,
  );
  console.log(
    `${SNAPSHOT}: ${snapshot.entries.length} parts at ${snapshot.commit.slice(0, 8)} with ${snapshot.changedFiles} changed files`,
  );
  process.exit(0);
}

const inventory =
  values.module || values.id ? await recentInventory(root) : await buildInventory(root);
const { entries, routes, problems, unreached } = inventory;

if (values.json) {
  console.log(JSON.stringify({ entries, routes, unreached }, null, 2));
} else if (values.module) {
  const { byModule } = assignModules(entries, readModules(root));
  const list = byModule.get(values.module);
  if (!list) {
    console.error(`docs/qa/${values.module} is not in scripts/qa/modules.json`);
    process.exit(1);
  }
  const words = new Set(list.flatMap((entry) => entry.labels));
  console.log(`docs/qa/${values.module}: ${list.length} parts, ${words.size} labels to name`);
  list.forEach(show);
} else if (values.id) {
  entries.filter((entry) => entry.id === values.id).forEach(show);
} else if (values.find) {
  const needle = values.find.toLowerCase();
  entries.filter((entry) => JSON.stringify(entry).toLowerCase().includes(needle)).forEach(show);
} else if (values.routes) {
  for (const route of routes) {
    console.log(
      `${route.id.slice(4)}  ${route.machine ? `machine: ${route.machine}` : `${route.calledFrom.join(', ')}: ${route.via.join(', ') || route.callers[0]}`}`,
    );
  }
} else {
  const table = new Map();
  for (const entry of entries) {
    const row = table.get(entry.surface) ?? { parts: 0, controls: 0, labels: 0, kinds: new Map() };
    row.parts += 1;
    row.controls += entry.controls;
    row.labels += entry.labels.length;
    row.kinds.set(entry.kind, (row.kinds.get(entry.kind) ?? 0) + 1);
    table.set(entry.surface, row);
  }
  for (const [surface, row] of table) {
    const kinds = [...row.kinds].map(([kind, count]) => `${count} ${kind}`).join(', ');
    console.log(
      `${surface}: ${row.parts} parts, ${row.controls} controls, ${row.labels} labels (${kinds})`,
    );
  }
  const machine = routes.filter((route) => route.machine).length;
  console.log(
    `server: ${routes.length} addresses, ${routes.length - machine} reached from a screen or an app, ${machine} for machines`,
  );
  const folder = agiCodeFolder(root);
  if (folder) {
    const ids = new Set(inventory.agiCode.entries.map(({ id }) => id));
    const fresh = await collectAgiCode(folder);
    const changed = fresh.entries.filter(({ id }) => !ids.delete(id)).length + ids.size;
    console.log(
      changed === 0
        ? 'the AGI Code snapshot is current'
        : `the AGI Code snapshot is ${changed} parts behind: run with --snapshot-agi-code`,
    );
  }
  console.log(`not on any page, so not listed: ${unreached.length} files with a control`);
  for (const file of unreached) console.log(`  ${file}`);
}
for (const problem of problems) console.error(`problem: ${problem}`);
