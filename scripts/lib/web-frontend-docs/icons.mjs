/** The icons a screen can use: our own set by subject, and the Lucide icons the web app adds. */
import path from 'node:path';

import { isTestPath } from './source.mjs';

const GLYPHS = 'packages/ui/icons/src/glyphs/';
const OWN = '@agiworkforce/icons';
const SECOND = 'lucide-react';
const READERS = ['apps/web/', 'packages/ui/ui/src/', 'packages/ui/unified-chat/src/'];
const SHAPE = /export const (\w+) = createIcon\(/g;
const ALIAS = /export const (\w+) = ([A-Z]\w+);/g;

/** Where the names of an icon package are imported: name to files. */
function readersOf(workspace, specifier) {
  const found = new Map();
  const statement = new RegExp(
    `import\\s+(type\\s+)?\\{([^}]*)\\}\\s*from\\s*['"]${specifier}['"]`,
    'g',
  );
  for (const file of READERS.flatMap((root) => workspace.list(root, /\.tsx?$/))) {
    if (isTestPath(file)) continue;
    for (const [, onlyTypes, names] of workspace.read(file).matchAll(statement)) {
      if (onlyTypes) continue;
      for (const part of names.split(',')) {
        const word = part.replace(/\/\/.*$/gm, '').trim();
        if (!word || word.startsWith('type ')) continue;
        const name = word.split(/\s+as\s+/)[0].replace(/^Lucide(?=[A-Z])/, '');
        found.set(name, (found.get(name) ?? new Set()).add(file));
      }
    }
  }
  return found;
}

function part(file) {
  return file.startsWith('apps/web/features/site/') ||
    file.startsWith('apps/web/features/marketing/') ||
    file.startsWith('apps/web/features/docs/')
    ? 'the site'
    : 'the app';
}

function where(files) {
  const parts = [...new Set([...files].map(part))].sort();
  return parts.length === 0 ? 'No' : parts.join(' and ');
}

/** What the check compares: which icons we have, not who imports them. */
export function onlyOwnIcons(text) {
  return text.replace(/^(\| `\w+`[^|]*\|).*$/gm, '$1').replace(/^Imported .*$/gm, '');
}

export function renderIcons(workspace, header) {
  const own = readersOf(workspace, OWN);
  const second = readersOf(workspace, SECOND);
  const groups = workspace.list(GLYPHS, /\.tsx$/).map((file) => ({
    name: path.posix
      .basename(file, '.tsx')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase(),
    file,
    icons: [
      ...[...workspace.read(file).matchAll(SHAPE)].map(([, name]) => ({ name })),
      ...[...workspace.read(file).matchAll(ALIAS)].map(([, name, of]) => ({ name, of })),
    ],
  }));
  const ours = new Set(groups.flatMap(({ icons }) => icons.map(({ name }) => name)));
  const lines = [
    ...header,
    '# Icons',
    '',
    `The icons of the web app by name. How an icon is drawn, coloured and named is in \`docs/architecture/web-frontend/design-system.md\`. To see one, open its file: each is a small drawing on a grid of 24.`,
    '',
    `The app draws from two sources: \`${OWN}\`, our own set, and \`${SECOND}\`. Many icons exist in both, and the app takes some from each. **Used by** says whether the public site (\`features/site\`, \`features/marketing\`, \`features/docs\`) or the rest of the web app and its shared packages import it, without tests. The check compares only the names of our set, so the rest is as old as the last render.`,
    '',
    `## Our set`,
    '',
  ];
  for (const { name, file, icons } of groups) {
    if (icons.length === 0) continue;
    lines.push(
      `### ${name[0].toUpperCase()}${name.slice(1)}`,
      '',
      `File: [\`${path.posix.basename(file)}\`](../../../${file}).`,
      '',
      '| Icon | Used by | Also taken from Lucide |',
      '| --- | --- | --- |',
      ...icons.map(({ name: icon, of }) => {
        const label = of ? `\`${icon}\`, the same drawing as \`${of}\`` : `\`${icon}\``;
        return `| ${label} | ${where(own.get(icon) ?? [])} | ${second.has(icon) ? `By ${where(second.get(icon))}` : 'No'} |`;
      }),
      '',
    );
  }
  const others = [...second.keys()].filter((name) => /^[A-Z]/.test(name) && !ours.has(name)).sort();
  const inApp = others.filter((name) =>
    [...second.get(name)].some((file) => part(file) === 'the app'),
  );
  const onSite = others.filter((name) => !inApp.includes(name));
  const row = (names) => names.map((name) => `\`${name}\``).join(', ');
  lines.push(
    '## Lucide icons that our set does not have',
    '',
    `Imported from \`${SECOND}\` by the app or its shared packages: ${row(inApp)}.`,
    '',
    `Imported only by the public site: ${onSite.length > 0 ? row(onSite) : 'none'}.`,
    '',
  );
  return { body: lines.join('\n'), count: ours.size };
}
