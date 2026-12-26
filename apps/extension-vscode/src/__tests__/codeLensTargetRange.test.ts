import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { declarationSpan } from '../features/code-lens/declarationSpan';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string): string => readFileSync(resolve(here, '..', rel), 'utf8');

describe('declarationSpan', () => {
  it('covers a braced function body, not just its signature', () => {
    const lines = [
      'export function alpha(a: number) {',
      '  const b = a * 2;',
      '  return b;',
      '}',
      '',
      'export function beta() {}',
    ];

    expect(declarationSpan(lines, 0)).toMatchObject({ startLine: 0, endLine: 3 });
  });

  it('stops at the end of the declaration rather than running to end of file', () => {
    const lines = [
      'function first() {',
      '  return 1;',
      '}',
      'function second() {',
      '  return 2;',
      '}',
    ];

    expect(declarationSpan(lines, 0)?.endLine).toBe(2);
    expect(declarationSpan(lines, 3)?.endLine).toBe(5);
  });

  it('handles a single-line declaration', () => {
    expect(declarationSpan(['export function beta() {}'], 0)).toMatchObject({
      startLine: 0,
      endLine: 0,
    });
  });

  it('uses indentation where the language has no braces', () => {
    const lines = [
      'def alpha(x):',
      '    y = x + 1',
      '    return y',
      '',
      'def beta(x):',
      '    return x',
    ];

    expect(declarationSpan(lines, 0)).toMatchObject({ startLine: 0, endLine: 2 });
    expect(declarationSpan(lines, 4)).toMatchObject({ startLine: 4, endLine: 5 });
  });

  it('covers the body after a parameter list that spans lines', () => {
    const lines = [
      'export async function upload(',
      '  file: Blob,',
      '  { retries = 3 }: { retries?: number } = {},',
      '): Promise<void> {',
      '  await put(file, retries);',
      '}',
      'function next() {}',
    ];
    expect(declarationSpan(lines, 0)).toEqual({ startLine: 0, endLine: 5, endCharacter: 1 });
  });

  it('covers the body when the brace stands on its own line', () => {
    expect(
      declarationSpan(['void Run()', '{', '    Work();', '}', 'void Next()', '{', '}'], 0)?.endLine,
    ).toBe(3);
    expect(
      declarationSpan(['class A', '  extends B', '{', '  x = 1;', '}', 'class C {}'], 0)?.endLine,
    ).toBe(4);
  });

  it('covers a Python body after a parameter list that spans lines', () => {
    const lines = ['def alpha(', '    x,', '):', '    return x', '', 'def beta():', '    pass'];
    expect(declarationSpan(lines, 0)?.endLine).toBe(3);
  });

  it('gives no range when braces are unbalanced mid-edit', () => {
    expect(declarationSpan(['function broken() {', '  const x = 1;'], 0)).toBeUndefined();
    expect(declarationSpan(['function broken(', '  x,'], 0)).toBeUndefined();
  });

  it.each([
    ['a string', 'typescript', ["  if (s === '}') return 1;", '  return "{";']],
    ['a string with an escaped quote', 'typescript', ["  return s === '\\'}';"]],
    ['a template', 'typescript', ['  return `}', '}', '${ `}` + { a: 1 }.a } {{`;']],
    ['a line comment', 'typescript', ['  // } and "', '  return 1;']],
    ['a block comment', 'typescript', ["  /* } it's", '} */', '  return 1;']],
    ['a pattern', 'typescript', ['  return s.replace(/[/}]\\}/g, "") / 2;']],
    ['words with an apostrophe', 'typescriptreact', ["  return <p>Don't {s} </p>;"]],
    ['a character', 'rust', ["  if c == '}' { return '\\''; }", "  let r: &'a str = s;"]],
    ['a string over several lines', 'rust', ['  let s = "}', '} \\" }";']],
    ['a raw string', 'go', ['  return `\\` + "}"']],
    ['a text block', 'java', ['  return """', '    }"', '    """;']],
  ])('does not count a brace in %s (%s)', (_case, languageId, body) => {
    const lines = ["pub fn parse<'a>(s: &'a str, t: &'a str) {", ...body, '}', 'after() {}'];
    if (languageId !== 'rust') lines[0] = 'function parse(s) {';

    expect(declarationSpan(lines, 0, languageId)).toEqual({
      startLine: 0,
      endLine: body.length + 1,
      endCharacter: 1,
    });
  });

  it('gives no range when the count ends before the body does', () => {
    const lines = ['fn parse() {', '  let r = r#"" } "#;', '  1', '}'];
    expect(declarationSpan(lines, 0, 'rust')).toBeUndefined();
  });

  it('gives no range when the count runs past the end of the declaration', () => {
    const lines = ['class A {', '  static a() {', '    match(~q{ { });', '  }', '}', 'x()'];
    expect(declarationSpan(lines, 1, 'typescript')).toBeUndefined();
  });

  it('covers a Python body past text and comments that stand further left', () => {
    const lines = [
      'def alpha(x):  # it is {',
      '    """Says:',
      'nothing at all.',
      '    """',
      '# a note in the first column',
      '    return x',
      '',
      '# about beta',
      'def beta():',
      '    pass',
    ];
    expect(declarationSpan(lines, 0, 'python')).toMatchObject({ endLine: 5 });
  });

  it('covers the last line of a declaration that ends with a word', () => {
    const lines = ['def alpha', '  1', 'end', 'def beta', 'end'];
    expect(declarationSpan(lines, 0, 'ruby')).toEqual({
      startLine: 0,
      endLine: 2,
      endCharacter: 3,
    });
  });
});

describe('lens → command wiring', () => {
  const provider = read('features/code-lens/codeLensProvider.ts');
  const commands = read('core/commandSetup.ts');
  const inline = read('core/runInlineCommand.ts');

  it('passes the target range as a command argument', () => {
    expect(provider).toContain('arguments: [targetRange]');
    expect(provider.match(/arguments: \[targetRange\]/g)?.length).toBe(4);
  });

  it('registers the inline commands so they accept that argument', () => {
    for (const command of ['explain', 'fix', 'refactor', 'generateTests', 'docs']) {
      expect(commands).toContain(`register('agi-workforce.${command}', async (targetRange?`);
    }
  });

  it('no longer resolves an empty selection to the whole document', () => {
    expect(inline).not.toContain('getText(selection.isEmpty ? undefined : selection)');
    expect(inline).toContain('targetRange ?? (selection.isEmpty ? undefined : selection)');
  });

  it('warns instead of sending anything when there is no range at all', () => {
    expect(inline).toContain('if (explicitRange === undefined)');
    expect(inline).toContain('Select some code first');
  });
});
