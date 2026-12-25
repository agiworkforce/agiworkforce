// The whole list, from every collector, with the checks that say it is whole.
import { createHash } from 'node:crypto';
import os from 'node:os';
import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';

import { agiCodeFolder, collectAgiCode, readSnapshot } from './agi-code.mjs';
import { collectCli } from './cli.mjs';
import { distancesFrom } from './components.mjs';
import { collectDesktop } from './desktop.mjs';
import { collectChrome, collectVsCode } from './extensions.mjs';
import { collectMobile } from './mobile.mjs';
import { collectRoutes } from './routes.mjs';
import { collectService, collectWebRegistries } from './service.mjs';
import { collectWeb, unreachedComponents } from './web.mjs';

export const OUTSIDE = 'scripts/qa/outside-screens.json';

/** For a file that calls the server, the listed screens that hold it, nearest first. */
function screenFinder(root, web, others) {
  const bySource = new Map();
  for (const entry of [...web.entries, ...others]) {
    if (!bySource.has(entry.source)) bySource.set(entry.source, entry.id);
  }
  const importers = new Map();
  for (const file of web.reachable) {
    for (const child of web.dependencies(file)) {
      if (!importers.has(child)) importers.set(child, []);
      importers.get(child).push(file);
    }
  }
  const relative = (file) => path.relative(root, file).split(path.sep).join('/');
  return (file) => {
    const own = bySource.get(relative(file));
    if (own) return [own];
    for (const [target] of distancesFrom(file, (item) => importers.get(item) ?? [])) {
      const id = bySource.get(relative(target));
      if (id) return [id];
    }
    return [];
  };
}

export async function buildInventory(root, { withRoutes = true, freshAgiCode = false } = {}) {
  const web = collectWeb(root);
  const parts = [
    web.entries,
    collectWebRegistries(root).entries,
    collectService(root).entries,
    collectMobile(root).entries,
    collectDesktop(root).entries,
    collectChrome(root).entries,
    collectVsCode(root).entries,
    collectCli(root).entries,
  ];
  const folder = agiCodeFolder(root);
  const agiCode = freshAgiCode && folder ? await collectAgiCode(folder) : readSnapshot(root);
  const outside = JSON.parse(fs.readFileSync(path.join(root, OUTSIDE), 'utf8')).screens.map(
    (screen) => ({
      id: screen.id,
      surface: 'outside',
      kind: 'outside',
      source: OUTSIDE,
      controls: 0,
      unlabelled: [],
      labels: [],
      what: screen.what,
      reachedFrom: screen.reachedFrom,
    }),
  );
  const entries = [...parts.flat(), ...agiCode.entries, ...outside];

  const problems = [];
  const seen = new Map();
  for (const entry of entries) {
    if (seen.has(entry.id))
      problems.push(
        `two parts share the id ${entry.id}: ${seen.get(entry.id)} and ${entry.source}`,
      );
    seen.set(entry.id, entry.source);
  }
  let routes = [];
  if (withRoutes) {
    const collected = collectRoutes(root, screenFinder(root, web, parts.flat()));
    routes = collected.entries;
    for (const route of collected.stale)
      problems.push(
        `scripts/qa/machine-routes.json holds an entry that is no longer true: ${route}`,
      );
    for (const route of routes) {
      if (route.callers.length === 0 && !route.machine) {
        problems.push(
          `${route.id} is reached by no screen and has no reason in scripts/qa/machine-routes.json (${route.source})`,
        );
      }
    }
  }
  return {
    entries,
    routes,
    problems,
    unreached: unreachedComponents(root, web.reachable),
    agiCode,
  };
}

const RECENT_MINUTES = 120;

/** When the readers last changed, because a new reader makes the last answer an old one. */
function readerVersion(root) {
  const folder = path.join(root, 'scripts/qa/lib');
  const snapshot = path.join(root, 'scripts/qa/agi-code-inventory.json');
  return [...fs.readdirSync(folder).map((name) => path.join(folder, name)), snapshot]
    .map((file) => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0)
    .sort((a, b) => a - b)
    .at(-1);
}

/**
 * The inventory of the last two hours, for a writer who asks about one file again and again.
 * A whole run always reads the code, so the answer that counts is never an old one.
 */
export async function recentInventory(root) {
  const name = createHash('sha256')
    .update(`${root} ${readerVersion(root)}`)
    .digest('hex')
    .slice(0, 12);
  const file = path.join(os.tmpdir(), `agi-qa-inventory-${name}.json`);
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (stat && Date.now() - stat.mtimeMs < RECENT_MINUTES * 60_000)
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  const inventory = await buildInventory(root);
  const part = `${file}.${process.pid}`;
  fs.writeFileSync(part, JSON.stringify(inventory), { mode: 0o600 });
  fs.renameSync(part, file);
  return inventory;
}
