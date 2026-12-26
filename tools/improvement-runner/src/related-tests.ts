import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { isRunnableTest, nearest, SCRIPT } from './check-programs.ts';
import type { Workspace } from './workspace.ts';

/**
 * The tests of the same package that reach the changed files, nearest first: the changed tests,
 * those that import a changed module, and those that import a module that does. Vitest's own
 * `related` has no such limit, and for a module near the middle of the web app it runs almost
 * the whole suite, which is the pull request's work and not this runner's.
 */
const HOPS = 2;
export const MOST_TESTS = 40;
/** A module imported by more than this is everywhere, and its importers say little. */
const MOST_IMPORTERS = 60;

const EXTENSION = /\.[cm]?[jt]sx?$/;

export interface RelatedTests {
  readonly tests: readonly string[];
  /** Tests that also reach the change and are left to the pull request's checks. */
  readonly left: number;
}

/** What an import of this file ends in: its own path, or its folder when it is an index. */
function importTargets(file: string): string[] {
  const module = file.replace(EXTENSION, '');
  return basename(module) === 'index' ? [module, dirname(module)] : [module];
}

function pointsAt(specifier: string, importer: string, targets: ReadonlySet<string>): boolean {
  const named = specifier.replace(EXTENSION, '');
  if (named.startsWith('.')) return targets.has(join(dirname(importer), named));
  // An alias stands for some folder above the module, so what follows it has to match.
  const rest = named.slice(named.indexOf('/'));
  return [...targets].some((target) => target.endsWith(rest));
}

async function importersOf(
  workspace: Workspace,
  folder: string,
  files: readonly string[],
): Promise<string[]> {
  const targets = new Set(files.flatMap(importTargets));
  const names = [...new Set([...targets].map((target) => basename(target)))];
  if (names.length === 0) return [];
  const patterns = names.flatMap((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return ['-e', `['"\`][^'"\`]*/${escaped}(\\.[cm]?[jt]sx?)?['"\`]`];
  });
  const found = await workspace.attemptGit([
    '--literal-pathspecs',
    'grep',
    '-I',
    '-o',
    '--null',
    '--no-color',
    '-E',
    ...patterns,
    '--',
    folder || '.',
  ]);
  const importers = new Set<string>();
  for (const line of found.stdout.split('\n')) {
    const [importer = '', match = ''] = line.split('\0');
    if (!SCRIPT.test(importer) || files.includes(importer)) continue;
    if (pointsAt(match.slice(1, -1), importer, targets)) importers.add(importer);
  }
  return [...importers];
}

export async function relatedTests(
  workspace: Workspace,
  changed: readonly string[],
): Promise<RelatedTests> {
  const tests = new Set(changed.filter(isRunnableTest));
  const packages = new Map<string, string[]>();
  for (const file of changed.filter((path) => SCRIPT.test(path) && !isRunnableTest(path))) {
    const folder =
      nearest(workspace.tree, file, (candidate) => existsSync(join(candidate, 'package.json'))) ??
      '';
    packages.set(folder, [...(packages.get(folder) ?? []), file]);
  }
  for (const [folder, sources] of packages) {
    let modules = sources;
    for (let hop = 0; hop < HOPS && modules.length > 0; hop += 1) {
      const importers = await importersOf(workspace, folder, modules);
      for (const importer of importers) if (isRunnableTest(importer)) tests.add(importer);
      const next = importers.filter((importer) => !isRunnableTest(importer));
      modules = next.length > MOST_IMPORTERS ? [] : next;
    }
  }
  const all = [...tests];
  return { tests: all.slice(0, MOST_TESTS), left: Math.max(0, all.length - MOST_TESTS) };
}
