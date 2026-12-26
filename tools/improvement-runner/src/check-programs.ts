import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';

import { describeCommand } from './process.ts';
import type { Sandbox } from './sandbox.ts';
import type { Workspace } from './workspace.ts';

/**
 * Which program checks which file. A file belongs to the nearest package above it, and the
 * package says what runs its tests:
 *
 *   package.json whose test script runs Vitest, or a vitest.config.ts   Vitest, from that package
 *   package.json that depends on Jest                                   Jest
 *   any other package.json                                              node --test
 *   Cargo.toml                                                          cargo test
 *   anything else                                                       nothing
 */

export const SCRIPT = /\.[cm]?[jt]sx?$/;

/** A file a test program runs by itself, unlike a helper beside one or a test that needs a browser. */
export function isRunnableTest(path: string): boolean {
  if (/(^|\/)e2e\//.test(path)) return false;
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(path) || /(^|\/)tests\/[^/]+\.rs$/.test(path);
}

export interface CheckContext {
  readonly workspace: Workspace;
  readonly sandbox: Sandbox;
  readonly signal: AbortSignal;
  /** Whether this machine has a program. */
  readonly has: (program: string) => Promise<boolean>;
}

export type TestTool = 'vitest' | 'jest' | 'node' | 'cargo';

export interface TestGroup {
  readonly tool: TestTool;
  /** Repository-relative folder the tool runs in; '' is the root. */
  readonly folder: string;
  readonly files: string[];
}

/** The nearest folder above a file, inside the copy, that satisfies `matches`. */
export function nearest(
  tree: string,
  path: string,
  matches: (folder: string) => boolean,
): string | null {
  for (let folder = dirname(path); ; folder = dirname(folder)) {
    const here = folder === '.' ? '' : folder;
    if (matches(join(tree, here))) return here;
    if (here === '') return null;
  }
}

/** A tool's own entry file, from the package first: the web app has its own Vitest. */
export function programOf(tree: string, folder: string, entry: string): string | null {
  const found = nearest(tree, join(folder, 'x'), (candidate) =>
    existsSync(join(candidate, 'node_modules', entry)),
  );
  return found === null ? null : join(tree, found, 'node_modules', entry);
}

/** How a check is written down, so that a person can repeat it in their own copy. */
export function shownCommand(folder: string, args: readonly string[], program = 'node'): string {
  const command = describeCommand(program, args);
  return folder ? `cd ${describeCommand(folder, [])} && ${command}` : command;
}

async function toolOfPackage(folder: string): Promise<TestTool | null> {
  if (existsSync(join(folder, 'vitest.config.ts'))) return 'vitest';
  try {
    const manifest = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    if (/\bvitest\b/.test(manifest.scripts?.['test'] ?? '')) return 'vitest';
    return 'jest' in { ...manifest.dependencies, ...manifest.devDependencies } ? 'jest' : 'node';
  } catch {
    return null;
  }
}

export async function groupByTool(tree: string, files: readonly string[]): Promise<TestGroup[]> {
  const groups = new Map<string, TestGroup>();
  for (const file of files) {
    const rust = extname(file) === '.rs';
    if (!rust && !SCRIPT.test(file)) continue;
    const markers = rust ? ['Cargo.toml'] : ['package.json', 'vitest.config.ts'];
    const folder = nearest(tree, file, (candidate) =>
      markers.some((marker) => existsSync(join(candidate, marker))),
    );
    if (folder === null) continue;
    const tool = rust ? 'cargo' : await toolOfPackage(join(tree, folder));
    if (tool === null) continue;
    const key = `${tool}:${folder}`;
    const group = groups.get(key) ?? { tool, folder, files: [] };
    group.files.push(file);
    groups.set(key, group);
  }
  return [...groups.values()];
}
