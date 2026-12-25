// The web app. Pages come from the file system; the rest is what they reach.
import fs from 'node:fs';
import path from 'node:path';

import {
  collectWorkspacePackageAliases,
  createResolver,
  isTestPath,
  listSourceFiles,
  toRepoRelative,
} from '../../lib/module-graph.mjs';
import { collectComponents, flattenControls } from './components.mjs';
import { createGraph } from './imports.mjs';
import { englishMessages } from './messages.mjs';
import { readControls } from './source-controls.mjs';

const WEB = 'apps/web';
const FRAME = /^(layout|error|not-found|loading|global-error|template|default)\.tsx$/;
/** `/dev` pages are harnesses for engineers; they answer 404 outside a local server. */
const NOT_A_SCREEN = /^(dev|api)\//;

export function pageRoute(relativeToApp) {
  const segments = relativeToApp
    .split('/')
    .slice(0, -1)
    .filter((segment) => !/^\(.*\)$/.test(segment) && !segment.startsWith('@'));
  return `/${segments.join('/')}`;
}

export function tsconfigAliases(folder) {
  const config = JSON.parse(fs.readFileSync(path.join(folder, 'tsconfig.json'), 'utf8'));
  const base = path.resolve(folder, config.compilerOptions.baseUrl ?? '.');
  return Object.fromEntries(
    Object.entries(config.compilerOptions.paths ?? {}).map(([alias, [target]]) => [
      alias,
      path.resolve(base, target.replace(/\/\*$/, '')),
    ]),
  );
}

function pageTitle(text) {
  return text.match(/title:\s*(?:\{\s*absolute:\s*)?['"`]([^'"`$]{2,90})['"`]/)?.[1];
}

export function collectWeb(root) {
  const app = path.join(root, WEB, 'app');
  const relative = (file) => path.relative(app, file).split(path.sep).join('/');
  const files = listSourceFiles(app).filter((file) => !NOT_A_SCREEN.test(relative(file)));
  const pageFiles = files.filter((file) => path.basename(file) === 'page.tsx');
  const frames = files.filter((file) => FRAME.test(path.basename(file)));
  const dependencies = createGraph(
    createResolver({
      ...collectWorkspacePackageAliases(root),
      ...tsconfigAliases(path.join(root, WEB)),
    }),
  );
  const { components, reachable, strings, texts } = collectComponents({
    root,
    surface: 'web',
    screens: pageFiles.map((file) => ({ file, name: pageRoute(relative(file)) })),
    frames,
    dependencies,
    include: (source) => /^(apps\/web|packages\/ui)\//.test(source),
    resolveMessage: englishMessages(root),
  });
  const pages = pageFiles.map((file) => ({
    id: `web:${pageRoute(relative(file))}`,
    surface: 'web',
    kind: 'page',
    source: toRepoRelative(root, file),
    title: pageTitle(texts.get(file)),
    ...flattenControls(readControls(file, texts.get(file), strings)),
  }));
  return { entries: [...pages, ...components], reachable, dependencies };
}

/** Component files with a control that no page reaches. They are not on screen; the list is reported so it can be read. */
export function unreachedComponents(root, reachable) {
  return [
    `${WEB}/app`,
    `${WEB}/features`,
    `${WEB}/shared`,
    'packages/ui/ui/src',
    'packages/ui/unified-chat/src',
  ]
    .flatMap((folder) => listSourceFiles(path.join(root, folder)))
    .filter(
      (file) =>
        file.endsWith('.tsx') && !reachable.has(file) && !isTestPath(toRepoRelative(root, file)),
    )
    .filter(
      (file) => flattenControls(readControls(file, fs.readFileSync(file, 'utf8'))).controls > 0,
    )
    .map((file) => toRepoRelative(root, file));
}
