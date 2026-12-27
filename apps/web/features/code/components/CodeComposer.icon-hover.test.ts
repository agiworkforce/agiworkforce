import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  BOX_ROW_ITEM_CLASS,
  MESSAGE_BOX_BUTTON_CLASS,
} from '@features/chat/components/Composer/message-box';
import { START_ROW_CLASS } from '@features/chat/components/HomeStarters/start-row';
import { CODE_FIELD_CLASS } from './CodeMessageBox';

const featureRoot = join(process.cwd(), 'features/code');

const PROP_PASSED_CLASS_NAMES: Record<string, string> = {
  'components/LocalWorktreePreferences.tsx buttonClassName':
    'utility classes passed in by features/desktop-host',
  'components/LocalWorktreePreferences.tsx fieldClassName':
    'utility classes passed in by features/desktop-host',
  'components/LocalWorktreeSettings.tsx buttonClassName':
    'utility classes passed in by features/desktop-host',
  'components/LocalWorktreeSettings.tsx fieldClassName':
    'utility classes passed in by features/desktop-host',
};

const SHARED_CLASSES: Record<string, string> = {
  BOX_ROW_ITEM_CLASS,
  CODE_FIELD_CLASS,
  MESSAGE_BOX_BUTTON_CLASS,
  START_ROW_CLASS,
};

function sharedClassOf(key: string): string | undefined {
  return SHARED_CLASSES[key.split(' ')[1] ?? ''];
}

type DisabledUse = { module: string; className: string; tag: string; at: string };
type Unresolved = { key: string; at: string };

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.tsx') && !entry.name.includes('.test.') ? [path] : [];
  });
}

function scanDisabledElements(): { uses: DisabledUse[]; unresolved: Unresolved[] } {
  const uses: DisabledUse[] = [];
  const unresolved: Unresolved[] = [];

  for (const file of sourceFiles(featureRoot)) {
    const sourceFile = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const rel = relative(featureRoot, file);
    const styleImports = new Map<string, string>();
    for (const statement of sourceFile.statements) {
      if (
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text.endsWith('.module.css') &&
        statement.importClause?.name
      ) {
        styleImports.set(
          statement.importClause.name.text,
          resolve(dirname(file), statement.moduleSpecifier.text),
        );
      }
    }
    const initializers = new Map<string, ts.Expression>();
    const collectInitializers = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        initializers.set(node.name.text, node.initializer);
      }
      ts.forEachChild(node, collectInitializers);
    };
    collectInitializers(sourceFile);

    const visit = (node: ts.Node): void => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText();
        const attribute = (name: string) =>
          node.attributes.properties.find(
            (property): property is ts.JsxAttribute =>
              ts.isJsxAttribute(property) && property.name.getText() === name,
          );
        const classAttribute = attribute('className');
        if (/^[a-z]/.test(tag) && attribute('disabled') && classAttribute?.initializer) {
          const at = `${rel}:${sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
          const found: DisabledUse[] = [];
          const freeIdentifiers: string[] = [];
          const seen = new Set<string>();
          const walk = (expression: ts.Node): void => {
            if (
              ts.isElementAccessExpression(expression) &&
              ts.isIdentifier(expression.expression) &&
              styleImports.has(expression.expression.text) &&
              ts.isStringLiteralLike(expression.argumentExpression)
            ) {
              found.push({
                module: styleImports.get(expression.expression.text) ?? '',
                className: expression.argumentExpression.text,
                tag,
                at,
              });
              return;
            }
            if (
              ts.isPropertyAccessExpression(expression) &&
              ts.isIdentifier(expression.expression) &&
              styleImports.has(expression.expression.text)
            ) {
              found.push({
                module: styleImports.get(expression.expression.text) ?? '',
                className: expression.name.text,
                tag,
                at,
              });
              return;
            }
            if (ts.isCallExpression(expression)) {
              expression.arguments.forEach(walk);
              return;
            }
            if (
              ts.isBinaryExpression(expression) &&
              expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
            ) {
              walk(expression.right);
              return;
            }
            if (ts.isConditionalExpression(expression)) {
              walk(expression.whenTrue);
              walk(expression.whenFalse);
              return;
            }
            if (ts.isIdentifier(expression) && !seen.has(expression.text)) {
              seen.add(expression.text);
              const initializer = initializers.get(expression.text);
              if (initializer) walk(initializer);
              else freeIdentifiers.push(expression.text);
              return;
            }
            ts.forEachChild(expression, walk);
          };
          walk(classAttribute.initializer);
          uses.push(...found);
          if (found.length === 0) {
            for (const name of freeIdentifiers) unresolved.push({ key: `${rel} ${name}`, at });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return { uses, unresolved };
}

function splitTopLevel(text: string, separators: RegExp): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const character of text) {
    if (character === '(' || character === '[') depth += 1;
    if (character === ')' || character === ']') depth -= 1;
    if (depth === 0 && separators.test(character)) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += character;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function hoverRules(cssPath: string, className: string): { compounds: string[]; body: string }[] {
  const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const classPattern = new RegExp(`\\.${className}(?![\\w-])`);
  const rules: { compounds: string[]; body: string }[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const compounds: string[] = [];
    for (const selector of splitTopLevel(match[1] ?? '', /,/)) {
      for (const compound of splitTopLevel(selector, /[\s>+~]/)) {
        if (classPattern.test(compound) && compound.includes(':hover')) compounds.push(compound);
      }
    }
    if (compounds.length > 0) rules.push({ compounds, body: match[2] ?? '' });
  }
  return rules;
}

function hoverCompounds(cssPath: string, className: string): string[] {
  return hoverRules(cssPath, className).flatMap((rule) => rule.compounds);
}

function element(tag: string, compound: string, disabled: boolean): Element {
  const node = document.createElement(tag);
  for (const [, name] of compound.matchAll(/\.([\w-]+)/g)) node.classList.add(name ?? '');
  for (const [, name, value] of compound.matchAll(/\[([\w-]+)(?:=['"]?([^'"\]]*)['"]?)?\]/g)) {
    node.setAttribute(name ?? '', value ?? '');
  }
  if (disabled) node.setAttribute('disabled', '');
  return node;
}

const { uses, unresolved } = scanDisabledElements();

describe('Code hover rules on natively disabled controls (WEB-CODE-DISABLED-ICON-HOVER-01)', () => {
  it('finds the disabled controls it is meant to check', () => {
    const classNames = new Set(uses.map((use) => use.className));
    for (const known of ['headerButton', 'iconButton', 'secondaryButton']) {
      expect(classNames).toContain(known);
    }
  });

  it('resolves the class of every natively disabled element', () => {
    const unknown = unresolved.filter(
      (entry) => !(entry.key in PROP_PASSED_CLASS_NAMES) && sharedClassOf(entry.key) === undefined,
    );
    expect(unknown).toEqual([]);
  });

  it('gives no hover style to a disabled control that wears a class shared with Home', () => {
    const shared = unresolved.map((entry) => sharedClassOf(entry.key)).filter(Boolean);
    expect(shared).toContain(MESSAGE_BOX_BUTTON_CLASS);
    expect(shared).toContain(BOX_ROW_ITEM_CLASS);
    for (const classes of shared) {
      const hovers = classes!.split(' ').filter((name) => name.includes('hover:'));
      expect(hovers.filter((name) => !name.startsWith('not-disabled:'))).toEqual([]);
    }
  });

  it('gives no hover style to a disabled control and keeps it for an enabled one', () => {
    const failures: string[] = [];
    const checkedClasses = new Set<string>();
    const done = new Set<string>();
    for (const use of uses) {
      const key = `${use.module} ${use.className} ${use.tag}`;
      if (done.has(key)) continue;
      done.add(key);
      for (const compound of hoverCompounds(use.module, use.className)) {
        const resting = compound.replace(/:hover/g, '').replace(/::[\w-]+(\([^)]*\))?/g, '');
        const label = `${basename(use.module)} ${compound} on <${use.tag}> (${use.at})`;
        checkedClasses.add(use.className);
        if (!element(use.tag, resting, false).matches(resting)) {
          failures.push(`${label}: enabled control does not match`);
        }
        if (element(use.tag, resting, true).matches(resting)) {
          failures.push(`${label}: disabled control takes the hover style`);
        }
      }
    }
    expect(failures).toEqual([]);
    for (const known of ['headerButton', 'iconButton', 'secondaryButton']) {
      expect(checkedClasses).toContain(known);
    }
  });

  it('keeps the enabled icon button hover background and text colour', () => {
    const cssPath = join(featureRoot, 'CloudCodePage.module.css');
    const bodies = hoverRules(cssPath, 'controlIconButton').map((rule) => rule.body);
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) {
      expect(body).toContain('background: var(--chat-surface-hover)');
      expect(body).toContain('color: var(--chat-text-primary)');
    }
  });
});
