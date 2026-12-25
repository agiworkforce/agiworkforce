#!/usr/bin/env node
/**
 * docs/qa holds one set of test steps for people and for agents that use the
 * screen. This says whether it covers the product: every part of the inventory
 * (scripts/qa/inventory.mjs, read from the code) is in a module, every module has
 * its spec, no spec names a part that is gone, every flow has the parts a tester
 * needs, and every control a covered part shows is named in a spec.
 *
 * `strict` in scripts/qa/modules.json is the one switch. While it is false the
 * specs are being written and this reports; once true, every line is a failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { buildInventory, recentInventory } from './qa/lib/inventory.mjs';
import { MODULES, assignModules, readModules } from './qa/lib/modules.mjs';
import { SPEC_ROOT, listSpecs, namesLabel, parseSpec } from './qa/lib/specs.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Compares what exists with what is written. Pure, so the test can plant each fault. */
export function judge({ entries, modules, specs }) {
  const problems = [];
  const known = new Map(entries.map((entry) => [entry.id, entry]));
  const { byModule, unassigned, unused } = assignModules(entries, modules);
  for (const entry of unassigned)
    problems.push(`${entry.id} is in no module of ${MODULES} (${entry.source})`);
  for (const rule of unused) problems.push(`${MODULES} holds a pattern that fits nothing: ${rule}`);

  const coveredBy = new Map();
  const flowNames = new Map();
  for (const [file, spec] of specs) {
    if (!byModule.has(file)) problems.push(`${SPEC_ROOT}/${file} is not a module of ${MODULES}`);
    for (const problem of spec.problems) problems.push(`${SPEC_ROOT}/${file}: ${problem}`);
    for (const id of spec.covers) {
      if (!known.has(id))
        problems.push(`${SPEC_ROOT}/${file}: ${id} does not exist in the product`);
      coveredBy.set(id, [...(coveredBy.get(id) ?? []), file]);
    }
    for (const flow of spec.flows) {
      if (flowNames.has(flow.name))
        problems.push(`${flow.name} names a flow in both ${flowNames.get(flow.name)} and ${file}`);
      flowNames.set(flow.name, file);
    }
  }
  const missing = [];
  for (const [file, parts] of byModule) {
    if (!specs.has(file)) {
      missing.push(file);
      problems.push(`${SPEC_ROOT}/${file} is not written yet (${parts.length} parts)`);
      continue;
    }
    for (const part of parts)
      if (!coveredBy.has(part.id))
        problems.push(`${SPEC_ROOT}/${file}: nothing covers ${part.id} (${part.source})`);
  }
  for (const [id, files] of coveredBy) {
    const entry = known.get(id);
    // A part two modules share is judged once both are written.
    const owners = [...byModule]
      .filter(([, parts]) => parts.some((part) => part.id === id))
      .map(([file]) => file);
    // A shortcut's description is shown in the list of shortcuts, not where the key is used.
    if (!entry || entry.kind === 'shortcut' || owners.some((file) => !specs.has(file))) continue;
    const unnamed = entry.labels.filter(
      (label) => !files.some((file) => namesLabel(specs.get(file).words, label)),
    );
    if (unnamed.length > 0) {
      problems.push(
        `${SPEC_ROOT}/${files[0]}: ${id} has controls no step names: ${unnamed.map((label) => `"${label}"`).join(', ')}`,
      );
    }
  }
  const flows = [...specs.values()].flatMap((spec) => spec.flows);
  return {
    problems,
    counts: {
      parts: entries.length,
      covered: [...coveredBy.keys()].filter((id) => known.has(id)).length,
      modules: byModule.size,
      written: byModule.size - missing.length,
      flows: flows.length,
      confirmed: flows.filter((flow) => flow.confirmed).length,
    },
  };
}

export function readSpecs(root) {
  return new Map(
    listSpecs(root).map((file) => [
      file,
      parseSpec(fs.readFileSync(path.join(root, SPEC_ROOT, file), 'utf8')),
    ]),
  );
}

export async function run(root = REPO_ROOT, { only } = {}) {
  const inventory = only ? await recentInventory(root) : await buildInventory(root);
  const modules = readModules(root);
  const { problems, counts } = judge({
    entries: inventory.entries,
    modules,
    specs: readSpecs(root),
  });
  const all = [...inventory.problems, ...problems];
  return {
    strict: modules.strict === true,
    counts,
    problems: only ? all.filter((line) => line.includes(only)) : all,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const only = process.argv
    .find((argument) => argument.startsWith('--only='))
    ?.slice('--only='.length);
  const { strict, counts, problems } = await run(REPO_ROOT, { only });
  console.log(
    `qa coverage: ${counts.covered} of ${counts.parts} parts covered, ${counts.written} of ${counts.modules} specs written, ` +
      `${counts.flows} flows, ${counts.confirmed} confirmed by a first run`,
  );
  // A module nobody has written says everything about its parts in one line.
  const shown =
    only || strict ? problems : problems.filter((line) => !line.includes('is not written yet'));
  for (const problem of shown) console.log(`  ${problem}`);
  if (strict && problems.length > 0) {
    console.error(
      `check-qa-coverage: ${problems.length} problem(s). Write or correct the spec; docs/qa/README.md says how.`,
    );
    process.exit(1);
  }
  if (!strict)
    console.log(
      `qa coverage: reporting only, ${problems.length} open. Set "strict" to true in ${MODULES} to enforce it.`,
    );
}
