import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../../../..');
const SCOPES = ['apps/web', 'packages/ui'];
const FOREIGN = /features\/(marketing|site)\/|\.test\.tsx$/;
const TRAILING_MARGIN = /(^|\s)(me|mr)-(1|1\.5|2)(\s|$)/;

/** Icons that stand directly in the shared Button and carry a margin on top of its own gap. */
function doubledGaps(file: string, source: string): string[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const inButton = (node: ts.Node): void => {
    if (ts.isJsxElement(node)) return;
    if (ts.isJsxSelfClosingElement(node)) {
      const className = node.attributes.properties.find(
        (property) => ts.isJsxAttribute(property) && property.name.getText(tree) === 'className',
      );
      const words = className?.getText(tree).match(/(['"`])([^]*?)\1/g) ?? [];
      if (words.some((word) => TRAILING_MARGIN.test(word.slice(1, -1)))) {
        found.push(`${file}: ${node.getText(tree)}`);
      }
      return;
    }
    ts.forEachChild(node, inButton);
  };
  const walk = (node: ts.Node): void => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(tree) === 'Button') {
      node.children.forEach(inButton);
    }
    ts.forEachChild(node, walk);
  };
  walk(tree);
  return found;
}

describe('the gap between an icon and its word', () => {
  it('sees an icon that widens the gap of its button, and only there', () => {
    const icon = '<Copy className="me-2 h-4 w-4" />';
    expect(doubledGaps('a.tsx', `<Button>${icon} Copy</Button>`)).toHaveLength(1);
    expect(doubledGaps('a.tsx', `<Button>{busy ? ${icon} : null} Copy</Button>`)).toHaveLength(1);
    expect(doubledGaps('a.tsx', `<MenuItem>${icon} Copy</MenuItem>`)).toHaveLength(0);
  });

  it('comes from the shared Button alone', () => {
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...SCOPES], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    })
      .split('\n')
      .filter((file) => file.endsWith('.tsx') && !FOREIGN.test(file));
    expect(files.length).toBeGreaterThan(500);

    const doubled = files.flatMap((file) => {
      const source = readFileSync(resolve(ROOT, file), 'utf8');
      return /<Button\b/.test(source) ? doubledGaps(file, source) : [];
    });
    expect(doubled).toEqual([]);
  }, 30_000);
});
