import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { noticeText } from '../platform/noticeText';

const SOURCE = path.resolve(__dirname, '..');

function sourceFiles(folder: string): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(file);
    return entry.name.endsWith('.ts') ? [file] : [];
  });
}

const isConstant = (node: ts.Node): boolean =>
  ts.isIdentifier(node) && /^[A-Z][A-Z0-9_]*$/u.test(node.text);

/** `presentDeviceCode` writes the sign-in links itself and passes the code through `noticeText`. */
const SIGN_IN_PROMPT = 'prompt.message';

/** Whether every word of the text is the extension's own, or it went through `noticeText`. */
function isSafe(node: ts.Expression): boolean {
  if (node.getText() === SIGN_IN_PROMPT) return true;
  if (ts.isStringLiteralLike(node) || isConstant(node)) return true;
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return isConstant(node.expression);
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.every(({ expression }) => isSafe(expression));
  }
  if (ts.isConditionalExpression(node)) return isSafe(node.whenTrue) && isSafe(node.whenFalse);
  if (ts.isBinaryExpression(node)) return isSafe(node.left) && isSafe(node.right);
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return false;
  const [called, values] = [node.expression.text, node.arguments.at(-1)];
  if (called === 'noticeText') return true;
  if (called !== 't' && called !== 'tPlural') return false;
  return (
    node.arguments.length === (called === 't' ? 1 : 2) ||
    (values !== undefined &&
      ts.isObjectLiteralExpression(values) &&
      values.properties.every(
        (property) => ts.isPropertyAssignment(property) && isSafe(property.initializer),
      ))
  );
}

function wordsOf(value: ts.ObjectLiteralExpression, names: readonly string[]): ts.Expression[] {
  return value.properties.flatMap((property) => {
    if (property.name === undefined || !names.includes(property.name.getText())) return [];
    if (ts.isPropertyAssignment(property)) return [property.initializer];
    return ts.isShorthandPropertyAssignment(property) ? [property.name] : [];
  });
}

/** The text of a notice, or of a progress notice, that a call shows. A modal shows no links. */
function noticeWords(call: ts.CallExpression): ts.Expression[] {
  if (!ts.isPropertyAccessExpression(call.expression)) return [];
  const [first, ...rest] = call.arguments;
  if (first === undefined) return [];
  const called = call.expression.name.text;
  if (/^show(?:Warning|Information|Error)Message$/u.test(called)) {
    return rest.some((argument) => argument.getText().includes('modal: true')) ? [] : [first];
  }
  if (!ts.isObjectLiteralExpression(first)) return [];
  if (called === 'report') return wordsOf(first, ['message']);
  return called === 'withProgress' && first.getText().includes('ProgressLocation.Notification')
    ? wordsOf(first, ['title'])
    : [];
}

describe('the words of a notice', () => {
  it('keeps what comes from outside from becoming a link that runs a command', () => {
    const shown = noticeText('Which? [Open](command:workbench.action.quit) or [a](https://a.test)');
    expect(shown).toBe('Which? [Open] (command:workbench.action.quit) or [a] (https://a.test)');
    expect(noticeText(shown)).toBe(shown);
  });

  it('go through noticeText wherever they are not the extension’s own', () => {
    let notices = 0;
    const open: string[] = [];
    for (const file of sourceFiles(SOURCE)) {
      const source = ts.createSourceFile(
        file,
        fs.readFileSync(file, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      );
      const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node)) {
          const words = noticeWords(node);
          notices += words.length;
          for (const word of words.filter((expression) => !isSafe(expression))) {
            const { line } = source.getLineAndCharacterOfPosition(word.getStart());
            open.push(`${path.relative(SOURCE, file)}:${line + 1} ${word.getText()}`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect(notices).toBeGreaterThan(300);
    expect(open).toEqual([]);
  });
});
