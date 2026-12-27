import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const webRoot = process.cwd();
const repoRoot = resolve(webRoot, '../..');
const SHELL = 'WebAppShell';
const MAIN_LANDMARK = /<main\b|role="main"|role: 'main'/;
const NAV_SOURCES = [
  resolve(repoRoot, 'packages/ui/ui/src/sidebar'),
  resolve(webRoot, 'shared/components/layout'),
];
const SHELL_ROOTS = [
  'shared/components/layout/WebAppShell.tsx',
  'features/chat/pages/WebChatPage.tsx',
];

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (entry.name.endsWith('.tsx') && !/\.(test|spec|stories)\.tsx$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const parse = (file: string) =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, 4);

const ALIASES: Array<[RegExp, string]> = [
  [/^@shared\//, 'shared/'],
  [/^@features\//, 'features/'],
  [/^@\//, ''],
];

function resolveImport(from: string, specifier: string): string | null {
  let base: string | null = null;
  if (specifier.startsWith('.')) base = resolve(dirname(from), specifier);
  const alias = ALIASES.find(([pattern]) => pattern.test(specifier));
  if (alias) base = resolve(webRoot, specifier.replace(alias[0], alias[1]));
  if (!base) return null;
  for (const candidate of [
    `${base}.tsx`,
    `${base}.ts`,
    join(base, 'index.tsx'),
    join(base, 'index.ts'),
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function importsOf(sourceFile: ts.SourceFile): Map<string, string> {
  const imported = new Map<string, string>();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
    const specifier = (statement.moduleSpecifier as ts.StringLiteral).text;
    const clause = statement.importClause;
    if (clause.name) imported.set(clause.name.text, specifier);
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) imported.set(element.name.text, specifier);
    }
  }
  return imported;
}

function declares(sourceFile: ts.SourceFile, name: string): boolean {
  return sourceFile.statements.some((statement) => {
    if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
      return statement.name?.text === name;
    }
    if (ts.isVariableStatement(statement)) {
      return statement.declarationList.declarations.some(
        (declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === name,
      );
    }
    return false;
  });
}

/** Follows barrel re-exports to the module that defines the component. */
function definingModule(file: string, name: string, hops = 4): string | null {
  const sourceFile = parse(file);
  if (declares(sourceFile, name)) return file;
  if (hops === 0) return null;
  for (const statement of sourceFile.statements) {
    if (!ts.isExportDeclaration(statement) || !statement.moduleSpecifier) continue;
    const clause = statement.exportClause;
    const match =
      !clause ||
      (ts.isNamedExports(clause) && clause.elements.some((element) => element.name.text === name));
    if (!match) continue;
    const next = resolveImport(file, (statement.moduleSpecifier as ts.StringLiteral).text);
    const found = next ? definingModule(next, name, hops - 1) : null;
    if (found) return found;
  }
  return null;
}

function jsxTags(node: ts.Node, out = new Set<string>()): Set<string> {
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    out.add(node.tagName.getText());
  }
  ts.forEachChild(node, (child) => void jsxTags(child, out));
  return out;
}

/** Follows the components rendered inside the shell, and the ones they render in turn. */
function mainLandmarksUnder(
  file: string,
  roots: ts.Node[],
  depth: number,
  seen: Set<string>,
): string[] {
  const sourceFile = roots[0]!.getSourceFile();
  const imported = importsOf(sourceFile);
  const found: string[] = [];
  for (const root of roots) {
    if (MAIN_LANDMARK.test(root.getText())) found.push(relative(webRoot, file));
    if (depth === 0) continue;
    for (const tag of jsxTags(root)) {
      const name = tag.split('.')[0]!;
      const specifier = imported.get(name);
      const resolved = specifier ? resolveImport(file, specifier) : null;
      const target = resolved ? definingModule(resolved, name) : null;
      if (!target || seen.has(target) || target.includes(`${SHELL}.tsx`)) continue;
      seen.add(target);
      const child = parse(target);
      found.push(...mainLandmarksUnder(target, [child], depth - 1, seen));
    }
  }
  return found;
}

interface ShellUse {
  file: string;
  children: ts.JsxElement;
}

function shellUses(): ShellUse[] {
  const uses: ShellUse[] = [];
  for (const root of ['app', 'features']) {
    for (const file of sourceFiles(resolve(webRoot, root))) {
      if (!readFileSync(file, 'utf8').includes(`<${SHELL}`)) continue;
      const visit = (node: ts.Node): void => {
        if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === SHELL) {
          uses.push({ file, children: node });
        }
        ts.forEachChild(node, visit);
      };
      visit(parse(file));
    }
  }
  return uses;
}

function countMainLandmarks(file: string): number {
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const isMainTag = node.tagName.getText() === 'main';
      const role = node.attributes.properties.find(
        (property) => ts.isJsxAttribute(property) && property.name.getText() === 'role',
      ) as ts.JsxAttribute | undefined;
      if (isMainTag || role?.initializer?.getText() === '"main"') count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return count;
}

describe('the app shell gives assistive tech one map of the page', () => {
  const uses = shellUses();

  it('finds every route that renders inside the shell', () => {
    expect(uses.length).toBeGreaterThanOrEqual(8);
  });

  it('never nests a second main landmark inside the one the shell provides', () => {
    const offenders = uses.flatMap(({ file, children }) =>
      mainLandmarksUnder(file, [...children.children], 2, new Set()),
    );
    expect([...new Set(offenders)]).toEqual([]);
  });

  it('gives each shell exactly one main landmark, the one the skip link targets', () => {
    for (const shell of SHELL_ROOTS) {
      expect(countMainLandmarks(resolve(webRoot, shell)), shell).toBe(1);
      expect(readFileSync(resolve(webRoot, shell), 'utf8')).toMatch(/id="main-content"/);
    }
  });

  it('names every navigation landmark the shell draws', () => {
    const unnamed: string[] = [];
    for (const dir of NAV_SOURCES) {
      for (const file of sourceFiles(dir)) {
        const visit = (node: ts.Node): void => {
          if (
            (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
            node.tagName.getText() === 'nav'
          ) {
            const named = node.attributes.properties.some(
              (property) =>
                ts.isJsxAttribute(property) &&
                ['aria-label', 'aria-labelledby'].includes(property.name.getText()),
            );
            if (!named) unnamed.push(relative(repoRoot, file));
          }
          ts.forEachChild(node, visit);
        };
        visit(parse(file));
      }
    }
    expect(unnamed).toEqual([]);
  });
});

const ROUTE_SCREEN = /^(page|error|not-found)\.tsx$/;
/** Development screens, which production does not serve. */
const UNSERVED = 'app/dev/';
/** Wrappers that put context around a screen; what they draw beside it is not its content. */
const CONTEXT_ONLY = /(Provider|Providers|Boundary)$/;

function rendersSkipTarget(node: ts.Node): boolean {
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    const id = node.attributes.properties.find(
      (property) => ts.isJsxAttribute(property) && property.name.getText() === 'id',
    ) as ts.JsxAttribute | undefined;
    if (id?.initializer && /['"]main-content['"]/.test(id.initializer.getText())) return true;
  }
  return ts.forEachChild(node, rendersSkipTarget) ?? false;
}

/** The modules a file draws from: its components, the ones it loads later, and its re-exports. */
function drawnModules(file: string, sourceFile: ts.SourceFile): string[] {
  const imported = importsOf(sourceFile);
  const drawn = new Set<string>();
  const add = (specifier: string | undefined) => {
    const target = specifier ? resolveImport(file, specifier) : null;
    if (target) drawn.add(target);
  };
  const component = (name: string) => {
    if (/^[A-Z]/.test(name) && !CONTEXT_ONLY.test(name)) add(imported.get(name));
  };
  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      component(node.tagName.getText().split('.')[0]!);
    } else if (ts.isCallExpression(node)) {
      const [argument] = node.arguments;
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        if (argument && ts.isStringLiteralLike(argument)) add(argument.text);
      } else if (ts.isIdentifier(node.expression)) component(node.expression.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      add((node.moduleSpecifier as ts.StringLiteral).text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return [...drawn];
}

function once<T>(read: (file: string) => T): (file: string) => T {
  const known = new Map<string, T>();
  return (file) => {
    if (!known.has(file)) known.set(file, read(file));
    return known.get(file)!;
  };
}

const parsed = once(parse);
const drawnBy = once((file) => drawnModules(file, parsed(file)));
const hasSkipTarget = once((file) => {
  const sourceFile = parsed(file);
  return sourceFile.text.includes('main-content') && rendersSkipTarget(sourceFile);
});

function reachesSkipTarget(files: string[]): boolean {
  const seen = new Set(files);
  const queue = [...files];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (hasSkipTarget(file)) return true;
    for (const next of drawnBy(file)) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
}

/** The components a layout puts around its screens. What it draws instead of them does not count. */
const framesOf = once((layout) => {
  const sourceFile = parsed(layout);
  const imported = importsOf(sourceFile);
  const frames: string[] = [];
  const visit = (node: ts.Node, around: string[]): void => {
    if (ts.isJsxExpression(node) && node.expression?.getText() === 'children') {
      frames.push(...around);
    }
    const inside = ts.isJsxElement(node)
      ? [...around, node.openingElement.tagName.getText()]
      : around;
    ts.forEachChild(node, (child) => visit(child, inside));
  };
  visit(sourceFile, []);
  return frames.flatMap((name) => {
    const specifier = CONTEXT_ONLY.test(name) ? undefined : imported.get(name);
    return (specifier && resolveImport(layout, specifier)) || [];
  });
});

function withFrames(screen: string): string[] {
  const files = [screen];
  for (let dir = dirname(screen); dir !== resolve(webRoot, 'app'); dir = dirname(dir)) {
    const layout = join(dir, 'layout.tsx');
    if (existsSync(layout)) files.push(...framesOf(layout));
  }
  return files;
}

const onlyRedirects = (file: string) => {
  const source = readFileSync(file, 'utf8');
  return drawnBy(file).length === 0 && /\b(redirect|permanentRedirect)\(/.test(source);
};

/** Several hundred files are read and parsed, which a busy machine does not do in five seconds. */
const READS_EVERY_SCREEN_MS = 30_000;

describe('the skip link of every screen leads to its content', () => {
  const served = sourceFiles(resolve(webRoot, 'app')).filter(
    (file) => ROUTE_SCREEN.test(basename(file)) && !relative(webRoot, file).startsWith(UNSERVED),
  );

  it('reads the public site, the app and both consoles', () => {
    const names = served.map((file) => relative(webRoot, file));
    expect(names).toEqual(
      expect.arrayContaining([
        'app/page.tsx',
        'app/chat/page.tsx',
        'app/workspace/page.tsx',
        'app/admin/page.tsx',
        'app/error.tsx',
        'app/not-found.tsx',
      ]),
    );
  });

  it(
    'finds the target in what each of them draws',
    () => {
      const lost = served
        .filter((file) => !onlyRedirects(file) && !reachesSkipTarget(withFrames(file)))
        .map((file) => relative(webRoot, file));
      expect(lost).toEqual([]);
    },
    READS_EVERY_SCREEN_MS,
  );
});
