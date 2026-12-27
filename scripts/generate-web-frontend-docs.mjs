#!/usr/bin/env node
/**
 * Renders docs/generated/web-frontend from the code of the web app and its shared packages, and
 * from the page notes in docs/architecture/web-frontend/routes. With --check it writes nothing and
 * fails when a committed copy differs from a fresh render, or when a note is missing, left over or
 * incomplete.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  NEIGHBOUR_LINES,
  readComponents,
  renderComponentIndex,
  renderComponentSet,
} from './lib/web-frontend-docs/components.mjs';
import { onlyOwnIcons, renderIcons } from './lib/web-frontend-docs/icons.mjs';
import {
  areaFile,
  areaOf,
  NOTES_DIR,
  readNotes,
  readRedirects,
  readRoutes,
  renderArea,
  renderIndex,
  TESTS_LINE,
} from './lib/web-frontend-docs/routes.mjs';
import { Workspace } from './lib/web-frontend-docs/source.mjs';
import { readTokenValues, renderTokens, renderValues } from './lib/web-frontend-docs/tokens.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RENDER = 'pnpm generate:web-frontend-docs';
export const OUT_DIR = 'docs/generated/web-frontend';
const AREA_ORDER = ['public', 'chat', 'account'];

function header(sources) {
  return [
    '<!-- GENERATED FILE, do not edit.',
    `     Source: ${sources}`,
    `     Render: ${RENDER}`,
    '     Verify: pnpm check:web-frontend-docs -->',
    '',
  ];
}

function renderRoutes(workspace) {
  const { pages, proxy } = readRoutes(workspace);
  const { notes, problems } = readNotes(workspace, pages);
  const names = [...new Set([...AREA_ORDER, ...pages.map((page) => areaOf(page, notes))])];
  const areas = names
    .map((area) => ({ area, pages: pages.filter((page) => areaOf(page, notes) === area) }))
    .filter(({ pages: own }) => own.length > 0);
  const source = header(`apps/web/app, apps/web/proxy.ts and ${NOTES_DIR}`);
  const redirects = readRedirects(workspace);
  const files = {
    'routes.md': renderIndex({ areas, notes, proxy, redirects, header: source }),
    ...Object.fromEntries(
      areas.map(({ area, pages: own }) => [areaFile(area), renderArea(area, own, notes, source)]),
    ),
  };
  const located = pages.map((page) => ({ ...page, area: areaOf(page, notes) }));
  return { files, problems, pages: located, counts: { pages: pages.length, notes: notes.size } };
}

export async function render(root = REPO_ROOT) {
  const workspace = new Workspace(root);
  const routes = renderRoutes(workspace);
  const sets = readComponents(workspace, routes.pages);
  const values = await readTokenValues(workspace);
  const icons = renderIcons(
    workspace,
    header('packages/ui/icons/src/glyphs, apps/web, packages/ui'),
  );
  const files = {
    ...routes.files,
    'tokens.md': renderTokens(
      workspace,
      header(
        'packages/ui/design-tokens/src, apps/web/app/globals.css, apps/web/features/site/styles',
      ),
    ),
    'tokens-code.md': renderValues(
      workspace,
      values,
      header('packages/ui/design-tokens/src/index.ts'),
    ),
    'icons.md': icons.body,
    'components.md': renderComponentIndex(sets, header('apps/web, packages/ui')),
    ...Object.fromEntries(
      sets.map((set) => [
        set.name,
        renderComponentSet(set, header(set.roots.join(', ')), routes.pages.length),
      ]),
    ),
  };
  const components = Object.fromEntries(sets.map((set) => [set.name, set.components.length]));
  return {
    files,
    problems: routes.problems,
    counts: { ...routes.counts, icons: icons.count, components },
  };
}

const NEIGHBOUR_LINE = new RegExp(`^(?:${NEIGHBOUR_LINES.join('|')}).*\n\n`, 'gm');
const TESTS_OF_A_PAGE = new RegExp(`^${TESTS_LINE.replaceAll('*', '\\*')}.*\n`, 'gm');

/**
 * Which files and pages use a component changes with almost every change to the app. Asking for a
 * new render each time would cost more than an old list does. Whether any file uses it is kept.
 */
function withoutNeighbours(text) {
  return text
    .replace(/\b[1-9]\d* files?(?= (?:of the web app|elsewhere)\b)/g, 'some files')
    .replace(NEIGHBOUR_LINE, '')
    .replace(TESTS_OF_A_PAGE, '');
}

/** The part of a document that has to match a fresh render. */
function compared(name, text) {
  return name === 'icons.md' ? onlyOwnIcons(text) : withoutNeighbours(text);
}

export function compareWithCommitted(root, files) {
  const folder = path.join(root, OUT_DIR);
  const committed = fs.existsSync(folder) ? fs.readdirSync(folder) : [];
  const problems = [];
  for (const [name, body] of Object.entries(files)) {
    if (!committed.includes(name)) problems.push(`${OUT_DIR}/${name}: missing`);
    else if (
      compared(name, fs.readFileSync(path.join(folder, name), 'utf8')) !== compared(name, body)
    ) {
      problems.push(`${OUT_DIR}/${name}: differs from a fresh render`);
    }
  }
  for (const name of committed) {
    if (!(name in files)) problems.push(`${OUT_DIR}/${name}: nothing renders it any more`);
  }
  return problems;
}

export function write(root, files) {
  const folder = path.join(root, OUT_DIR);
  fs.mkdirSync(folder, { recursive: true });
  for (const name of fs.readdirSync(folder)) {
    if (!(name in files)) fs.rmSync(path.join(folder, name));
  }
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), body);
}

async function main() {
  const { files, problems, counts } = await render();
  const summary = `${counts.pages} pages, ${counts.notes} notes, ${counts.icons} icons, components: ${Object.entries(
    counts.components,
  )
    .map(([name, count]) => `${name} ${count}`)
    .join(', ')}`;
  if (!process.argv.includes('--check')) {
    write(REPO_ROOT, files);
    console.log(`Wrote ${Object.keys(files).length} files to ${OUT_DIR}: ${summary}.`);
    for (const problem of problems) console.log(`- ${problem}`);
    return;
  }
  const stale = compareWithCommitted(REPO_ROOT, files);
  if (problems.length + stale.length > 0) {
    if (problems.length > 0) {
      console.error(`Page notes in ${NOTES_DIR} are missing, left over or incomplete:`);
      for (const problem of problems) console.error(`- ${problem}`);
    }
    if (stale.length > 0) {
      console.error(`Generated documents are out of date. Run: ${RENDER}`);
      for (const problem of stale) console.error(`- ${problem}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(`Verified ${Object.keys(files).length} generated documents: ${summary}.`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
