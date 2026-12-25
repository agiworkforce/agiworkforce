// The Desktop shell: what Electron draws around the hosted web app. Read from the
// syntax tree, so a new menu, window, dialog or notification appears by itself.
import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { isTestPath, listSourceFiles, toRepoRelative } from '../../lib/module-graph.mjs';
import { kebab } from './components.mjs';
import { normalizeLabel } from './source-controls.mjs';

const ELECTRON = 'apps/desktop/electron';
const HOST_BRIDGE = 'packages/contracts/local-runtime/src/host-bridge.ts';

function words(node, constants) {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    return [
      node.head.text +
        node.templateSpans
          .map((span) => {
            const name = span.expression.getText();
            return `${constants.get(name) ?? '{…}'}${span.literal.text}`;
          })
          .join(''),
    ];
  }
  if (ts.isConditionalExpression(node)) {
    return [...words(node.whenTrue, constants), ...words(node.whenFalse, constants)];
  }
  if (ts.isArrayLiteralExpression(node))
    return node.elements.flatMap((item) => words(item, constants));
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
    return words(node.expression, constants);
  const constant = constants.get(node.getText());
  return constant ? [constant] : [];
}

function stringConstants(sourceFile, into) {
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      let value = node.initializer;
      while (ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) value = value.expression;
      if (ts.isStringLiteralLike(value)) into.set(node.name.text, value.text);
      if (ts.isObjectLiteralExpression(value)) {
        for (const property of value.properties) {
          if (ts.isPropertyAssignment(property) && ts.isStringLiteralLike(property.initializer)) {
            into.set(`${node.name.text}.${property.name.getText()}`, property.initializer.text);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

function unitName(node, sourceFile) {
  for (let current = node.parent; current && current !== sourceFile; current = current.parent) {
    if (ts.isFunctionDeclaration(current) && current.name) return current.name.text;
    if (ts.isMethodDeclaration(current)) return current.name.getText();
    if (ts.isVariableDeclaration(current)) {
      const holdsCode = current.initializer && ts.isFunctionLike(current.initializer);
      if (holdsCode || current.parent.parent.parent === sourceFile) return current.name.getText();
    }
  }
  return 'main';
}

export function collectDesktop(root) {
  const files = listSourceFiles(path.join(root, ELECTRON)).filter((file) => {
    const source = toRepoRelative(root, file);
    return source.endsWith('.ts') && !isTestPath(source) && !/\/(dist|scripts)\//.test(source);
  });
  const parsed = files.map((file) => ({
    source: toRepoRelative(root, file),
    tree: ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true),
  }));
  const constants = new Map();
  const names = ts.createSourceFile(
    'names.ts',
    fs.readFileSync(path.join(root, 'packages/contracts/types/src/product-names.ts'), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  stringConstants(names, constants);
  for (const { tree } of parsed) stringConstants(tree, constants);

  const found = new Map();
  const add = (kind, source, unit, node, labels) => {
    const base = kebab(path.basename(source, '.ts'));
    const name = unit ? kebab(unit) : '';
    const id = `${kind}:desktop/${[base === kind ? '' : base, name].filter(Boolean).join('-')}`;
    if (!found.has(id)) {
      const line = node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
      found.set(id, {
        id,
        surface: 'desktop',
        kind,
        source,
        unit,
        line,
        controls: 0,
        unlabelled: [],
        labels: [],
      });
    }
    const entry = found.get(id);
    entry.controls += 1;
    for (const label of labels.map(normalizeLabel)) {
      if (label && label.length <= 160 && !entry.labels.includes(label)) entry.labels.push(label);
    }
  };

  for (const { source, tree } of parsed) {
    const visit = (node) => {
      if (
        ts.isNewExpression(node) &&
        /^(BrowserWindow|WebContentsView)$/.test(node.expression.getText())
      ) {
        const title = node.arguments?.[0]?.properties?.find((p) => p.name?.getText() === 'title');
        add(
          'window',
          source,
          unitName(node, tree),
          node,
          title ? words(title.initializer, constants) : [],
        );
      }
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText();
        if (/createNativeNotification$/.test(callee) && node.arguments[0]) {
          const option = node.arguments[0];
          const texts = ts.isObjectLiteralExpression(option)
            ? option.properties
                .filter(
                  (p) => ts.isPropertyAssignment(p) && ['title', 'body'].includes(p.name.getText()),
                )
                .flatMap((p) => words(p.initializer, constants))
            : [];
          add('notification', source, unitName(node, tree), node, texts);
        }
        if (/showOpenDialog$|showSaveDialog$/.test(callee)) {
          add('native-dialog', source, unitName(node, tree), node, []);
        }
      }
      if (ts.isObjectLiteralExpression(node)) {
        const property = (name) =>
          node.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === name)
            ?.initializer;
        if (property('buttons')) {
          add('native-dialog', source, unitName(node, tree), node, [
            ...words(property('message'), constants),
            ...words(property('buttons'), constants),
            ...words(property('checkboxLabel'), constants),
          ]);
        } else if (property('label') && /(appMenu|tray)\.ts$/.test(source)) {
          const unit = unitName(node, tree);
          add(
            source.endsWith('tray.ts') ? 'tray' : 'app-menu',
            source,
            unit,
            node,
            words(property('label'), constants),
          );
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    const text = tree.getFullText();
    if (/shellScreens\.ts$|signInScreen\.ts$|firstLoadGuard\.ts$/.test(source)) {
      const labels = [
        ...text.matchAll(/(?:label|title|heading|action|retryLabel):\s*'([^']{2,120})'/g),
      ].map(([, label]) => label);
      if (labels.length > 0) add('window', source, '', tree, labels);
    }
  }

  const bridge = fs.readFileSync(path.join(root, HOST_BRIDGE), 'utf8');
  const start = bridge.indexOf('HOST_MENU_SHORTCUTS');
  const list = bridge.slice(start, bridge.indexOf('];', start));
  const shortcuts = [
    ...list.matchAll(/id: '([\w-]+)',\s*description: '([^']+)',\s*accelerator: '([^']+)'/g),
  ].map(([, id, description, accelerator]) => ({
    id: `shortcut:desktop/${id.replace(/^host-/, '')}`,
    surface: 'desktop',
    kind: 'shortcut',
    source: HOST_BRIDGE,
    keys: accelerator,
    controls: 1,
    unlabelled: [],
    labels: [description],
  }));
  if (shortcuts.length === 0) throw new Error(`${HOST_BRIDGE}: the menu shortcuts were not found`);
  for (const [name, label] of constants) {
    if (!name.startsWith('SHORTCUT_LABELS.')) continue;
    shortcuts.push({
      id: `shortcut:desktop/global-${kebab(name.split('.')[1].replace(/Shortcut$/, ''))}`,
      surface: 'desktop',
      kind: 'shortcut',
      source: `${ELECTRON}/garnishCore.ts`,
      keys: 'set in the tray menu, Shortcuts',
      controls: 1,
      unlabelled: [],
      labels: [label],
    });
  }
  return { entries: [...found.values(), ...shortcuts] };
}
