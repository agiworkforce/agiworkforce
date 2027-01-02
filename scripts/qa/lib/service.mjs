// What reaches a person without a screen of its own: emails, notifications and
// pushes the server sends. Read from the code that builds each message.
import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { isTestPath, listSourceFiles, toRepoRelative } from '../../lib/module-graph.mjs';
import { kebab } from './components.mjs';
import { normalizeLabel } from './source-controls.mjs';

function words(node) {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    return [node.head.text + node.templateSpans.map((span) => `{…}${span.literal.text}`).join('')];
  }
  if (ts.isConditionalExpression(node)) return [...words(node.whenTrue), ...words(node.whenFalse)];
  if (ts.isParenthesizedExpression(node)) return words(node.expression);
  return [];
}

function unitOf(node, sourceFile) {
  for (let current = node.parent; current && current !== sourceFile; current = current.parent) {
    if (ts.isFunctionDeclaration(current) && current.name) return current.name.text;
  }
  for (let current = node.parent; current && current !== sourceFile; current = current.parent) {
    if (ts.isVariableDeclaration(current)) return current.name.getText();
  }
  return 'main';
}

// The question before a connector sends mail shows somebody's mail; the server sends nothing itself.
const SHOWN_MAIL_TYPE = 'ToolApprovalMail';

function onlyShowsMail(node, sourceFile) {
  for (let current = node.parent; current && current !== sourceFile; current = current.parent) {
    if (ts.isFunctionDeclaration(current)) return current.type?.getText() === SHOWN_MAIL_TYPE;
  }
  return false;
}

const property = (node, name) =>
  node.properties.find(
    (p) =>
      (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) &&
      p.name.getText() === name,
  );

export function collectService(root) {
  const files = ['apps/web/lib', 'apps/web/app/api']
    .flatMap((folder) => listSourceFiles(path.join(root, folder)))
    .filter((file) => file.endsWith('.ts') && !isTestPath(toRepoRelative(root, file)));
  const found = new Map();
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    if (!/\bsubject\b|recordNotification\(|sendPush|sendWebPush/.test(text)) continue;
    const source = toRepoRelative(root, file);
    const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const base = kebab(
      path.basename(source) === 'route.ts'
        ? source.split('/').slice(-3, -1).join('-')
        : path.basename(source, '.ts').replace(/-service$/, ''),
    );
    const add = (kind, node, labels) => {
      const unit = kebab(
        unitOf(node, tree)
          .replace(/^(send|build|record)(?=[A-Z])/, '')
          .replace(/^(POST|GET)$/, ''),
      );
      const id = `${kind}:web/${[base, unit].filter(Boolean).join('-')}`;
      const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      if (!found.has(id)) {
        found.set(id, {
          id,
          surface: 'service',
          kind,
          source,
          line,
          controls: 0,
          unlabelled: [],
          labels: [],
        });
      }
      const entry = found.get(id);
      entry.controls += 1;
      for (const label of labels.map(normalizeLabel))
        if (label && !entry.labels.includes(label)) entry.labels.push(label);
    };
    const visit = (node) => {
      if (ts.isObjectLiteralExpression(node)) {
        const subject = property(node, 'subject');
        if (
          subject &&
          (property(node, 'html') || property(node, 'text')) &&
          !onlyShowsMail(node, tree)
        ) {
          const assigned = [];
          for (const [, value] of text.matchAll(/\bsubject(?:: | = )(['`"][^\n]+?)(?:,|;)?$/gm)) {
            assigned.push(value.replace(/^['`"]|['`"]$/g, ''));
          }
          const own = subject.initializer ? words(subject.initializer) : [];
          add('email', node, own.length > 0 ? own : assigned);
        }
      }
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText();
        if (/^recordNotification$/.test(callee)) {
          const option = node.arguments.find((argument) => ts.isObjectLiteralExpression(argument));
          add('notification', node, option ? words(property(option, 'title')?.initializer) : []);
        }
        if (/^(send\w*Push\w*|sendWebPush\w*)$/.test(callee)) add('push', node, []);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  return { entries: [...found.values()] };
}

function listBetween(text, name, file) {
  const start = text.indexOf(name);
  if (start < 0) throw new Error(`${file}: ${name} was not found`);
  return text.slice(start, text.indexOf('\n];', start));
}

/** Keys, slash commands, settings addresses and old addresses of the web app, each from its own registry. */
export function collectWebRegistries(root) {
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const entry = (kind, name, source, labels, extra) => ({
    id: `${kind}:web/${name}`,
    surface: 'web',
    kind,
    source,
    controls: 1,
    unlabelled: [],
    labels,
    ...extra,
  });
  const entries = [];

  const keysFile = 'packages/ui/unified-chat/src/lib/shortcutRegistry.ts';
  const keysText = read(keysFile);
  for (const block of keysText.split(/\n {2}\{|\{\n/).filter((part) => /\bid: '/.test(part))) {
    const id = block.match(/\bid: '([\w-]+)'/)[1];
    const description = block.match(/description: '([^']+)'/)?.[1];
    if (!description) continue;
    const key = block.match(/\bkey: '([^']+)'/)?.[1] ?? 'set in the shared shortcut it extends';
    const held = ['control', 'meta', 'shift', 'alt'].filter((name) =>
      new RegExp(`\\b${name}: true`).test(block),
    );
    entries.push(
      entry('shortcut', id, keysFile, [description], { keys: [...held, key].join('+') }),
    );
  }

  const slashFile = 'packages/ui/unified-chat/src/lib/slashCommands.ts';
  for (const [, id, label] of listBetween(
    read(slashFile),
    'BUILT_IN_SLASH_COMMANDS',
    slashFile,
  ).matchAll(/id: '([\w-]+)',\s*label: '([^']+)'/g)) {
    entries.push(entry('slash', id, slashFile, [label], { typed: label }));
  }

  const sectionsFile = 'apps/web/features/settings/lib/web-settings-sections.ts';
  const sections = read(sectionsFile);
  for (const [name, where] of [
    ['WEB_SETTINGS_CONTENT_SECTIONS', 'a browser'],
    ['WEB_SETTINGS_BUILT_IN_SECTIONS', 'a browser'],
    ['WEB_SETTINGS_HOSTED_SECTIONS', 'the Desktop app only'],
  ]) {
    const start = sections.indexOf(`export const ${name} = [`);
    if (start < 0) throw new Error(`${sectionsFile}: ${name} was not found`);
    for (const [, key] of sections
      .slice(start, sections.indexOf(']', start))
      .matchAll(/'([\w-]+)'/g)) {
      entries.push(
        entry('settings', key, sectionsFile, [], { address: `/settings/${key}`, shownIn: where }),
      );
    }
  }

  const configFile = 'apps/web/next.config.ts';
  const config = read(configFile);
  const start = config.indexOf('async redirects()');
  if (start < 0) throw new Error(`${configFile}: the redirects were not found`);
  for (const [, from, to] of config
    .slice(start)
    .matchAll(/source:\s*'([^']+)',\s*destination:\s*'([^']+)'/g)) {
    entries.push(entry('redirect', from.replace(/^\//, ''), configFile, [], { from, to }));
  }
  for (const kind of ['shortcut', 'slash', 'settings', 'redirect']) {
    if (!entries.some((item) => item.kind === kind))
      throw new Error(`the web ${kind} list was not found`);
  }
  return { entries };
}
