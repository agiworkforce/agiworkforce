// The AGI Code app lives in its own checkout. It is read when that folder is
// here; everywhere else the committed snapshot stands in for it, with the commit
// it was taken from.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { createResolver, listSourceFiles, toRepoRelative } from '../../lib/module-graph.mjs';
import { collectComponents, flattenControls, kebab } from './components.mjs';
import { createGraph } from './imports.mjs';
import { readControls } from './source-controls.mjs';

export const SNAPSHOT = 'scripts/qa/agi-code-inventory.json';

export function agiCodeFolder(root) {
  const folder = path.resolve(root, process.env.AGI_CODE_DIR || '../agi-code');
  return fs.existsSync(path.join(folder, 'apps/web/src/routes')) ? folder : null;
}

/** `_chat.settings.voice.tsx` is `/settings/voice`; a leading underscore has no address. */
export function tanstackRoute(fileName) {
  const parts = fileName
    .replace(/\.tsx$/, '')
    .split('.')
    .filter((part) => !part.startsWith('_') && part !== 'index');
  return `/${parts.join('/')}`;
}

export async function collectAgiCode(folder) {
  const { inOurWords } = await import(
    pathToFileURL(path.join(folder, 'scripts/lib/product-name.ts')).href
  );
  const src = path.join(folder, 'apps/web/src');
  const routes = path.join(src, 'routes');
  const files = listSourceFiles(routes).filter(
    (file) => file.endsWith('.tsx') && !/\.test\./.test(file),
  );
  const isFrame = (file) =>
    ['__root.tsx', '_chat.tsx', '_chat.settings.tsx'].includes(path.basename(file));
  const screens = files
    .filter((file) => !isFrame(file))
    .map((file) => ({ file, name: tanstackRoute(path.basename(file)) }));
  // English text is its own key here: the sources hold the words, and the build swaps in ours.
  const { components, strings, texts } = collectComponents({
    root: folder,
    surface: 'agi-code',
    screens,
    frames: files.filter(isFrame),
    dependencies: createGraph(createResolver({ '~/*': src })),
    include: (source) => source.startsWith('apps/web/src/'),
    resolveMessage: (key) => key,
  });
  const pages = screens.map(({ file, name }) => ({
    id: `agi-code:${name}`,
    surface: 'agi-code',
    kind: 'screen',
    source: toRepoRelative(folder, file),
    ...flattenControls(readControls(file, texts.get(file), strings)),
  }));
  const keysFile = 'packages/shared/src/keybindings.ts';
  const keys = fs.readFileSync(path.join(folder, keysFile), 'utf8');
  const byCommand = new Map();
  for (const [, key, command] of keys.matchAll(/\{ key: "([^"]+)", command: "([^"]+)"/g)) {
    byCommand.set(command, [...(byCommand.get(command) ?? []), key]);
  }
  const listFile = 'packages/contracts/src/keybindings.ts';
  const list = fs.readFileSync(path.join(folder, listFile), 'utf8');
  const commands = new Set(
    [
      ...list.slice(0, list.indexOf('SCRIPT_RUN_COMMAND_PATTERN')).matchAll(/^\s+"([\w.]+)",$/gm),
    ].map(([, name]) => name),
  );
  const shortcuts = [...commands].map((command) => ({
    id: `shortcut:agi-code/${kebab(command)}`,
    surface: 'agi-code',
    kind: 'shortcut',
    source: listFile,
    keys: byCommand.get(command)?.join(' or ') ?? 'not set until the person sets one',
    controls: 1,
    unlabelled: [],
    labels: [],
  }));
  const entries = [...pages, ...components, ...shortcuts]
    // The file matters: a few use one of the replaced words for something else and keep it.
    .map((entry) => ({
      ...entry,
      labels: [...new Set(entry.labels.map((label) => inOurWords(label, `/${entry.source}`)))],
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return {
    commit: execFileSync('git', ['-C', folder, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    changedFiles: execFileSync('git', ['-C', folder, 'status', '--porcelain'], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean).length,
    entries,
  };
}

export function readSnapshot(root) {
  return JSON.parse(fs.readFileSync(path.join(root, SNAPSHOT), 'utf8'));
}
