import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from 'next/constants';
import type ts from 'typescript';

const TEST_DIRECTORY = '__tests__';
const ROUTE_FILE = 'route.ts';
const SOURCE_SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];
const IMPORT_ROOTS: Readonly<Record<string, string>> = {
  '@/': '.',
  '@shared/': 'shared',
  '@features/': 'features',
};
/** Everything these modules hand out runs under a role that cannot bypass policy, bound to a caller. */
const CALLER_BOUND_MODULES = new Set([
  'lib/server/rls-db.ts',
  'lib/server/claimed-user-scope-db.ts',
]);
/** The one module that hands out connections of the database owner, which bypass policy. */
const OWNER_MODULE = 'lib/server/neon-db.ts';
const EVERY_EXPORT = '*';

type Compiler = typeof ts;

export interface RouteIsolationCounts {
  callerBound: number;
  callerBoundAndOwner: number;
  ownerOnly: number;
  noDatabase: number;
  databaseBacked: number;
}

interface Export {
  file: string;
  name: string;
}

interface References {
  names: ReadonlySet<string>;
  lazyImports: readonly { specifier: string; names: readonly string[] }[];
}

interface ModuleGraph {
  imports: Map<string, { specifier: string; name: string }>;
  declarations: Map<string, ts.Node>;
  reexports: Map<string, { specifier: string | null; name: string }>;
  starReexports: string[];
}

function routeFiles(directory: string, found: string[] = []): string[] {
  for (const entry of readdirSync(directory)) {
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) {
      if (entry !== TEST_DIRECTORY) routeFiles(full, found);
    } else if (entry === ROUTE_FILE) {
      found.push(full);
    }
  }
  return found;
}

function isFile(path: string): boolean {
  return existsSync(path) && statSync(path).isFile();
}

function resolveImport(webRoot: string, from: string, specifier: string): string | null {
  let base: string | null = null;
  if (specifier.startsWith('.')) base = resolve(dirname(from), specifier);
  for (const [prefix, directory] of Object.entries(IMPORT_ROOTS)) {
    if (specifier.startsWith(prefix)) {
      base = join(webRoot, directory, specifier.slice(prefix.length));
    }
  }
  if (base === null) return null;
  const resolvedBase = base;
  return SOURCE_SUFFIXES.map((suffix) => `${resolvedBase}${suffix}`).find(isFile) ?? null;
}

function boundNames(compiler: Compiler, name: ts.BindingName): string[] {
  if (compiler.isIdentifier(name)) return [name.text];
  return name.elements.flatMap((element) =>
    compiler.isOmittedExpression(element) ? [] : boundNames(compiler, element.name),
  );
}

function namesAnotherObjectsMember(compiler: Compiler, node: ts.Identifier): boolean {
  const { parent } = node;
  return (
    (compiler.isPropertyAccessExpression(parent) && parent.name === node) ||
    (compiler.isPropertyAssignment(parent) && parent.name === node)
  );
}

/** What `await import()` hands out: the destructured names, or everything when it is kept whole. */
function lazilyImportedNames(compiler: Compiler, call: ts.CallExpression): readonly string[] {
  let holder: ts.Node = call.parent;
  while (!compiler.isVariableDeclaration(holder) && !compiler.isStatement(holder))
    holder = holder.parent;
  if (!compiler.isVariableDeclaration(holder) || !compiler.isObjectBindingPattern(holder.name)) {
    return [EVERY_EXPORT];
  }
  return holder.name.elements.map((element) => (element.propertyName ?? element.name).getText());
}

function referencesOf(compiler: Compiler, root: ts.Node): References {
  const names = new Set<string>();
  const lazyImports: { specifier: string; names: readonly string[] }[] = [];
  const visit = (node: ts.Node): void => {
    if (compiler.isTypeNode(node) && !compiler.isExpressionWithTypeArguments(node)) return;
    if (compiler.isIdentifier(node) && !namesAnotherObjectsMember(compiler, node))
      names.add(node.text);
    if (
      compiler.isCallExpression(node) &&
      node.expression.kind === compiler.SyntaxKind.ImportKeyword
    ) {
      const [target] = node.arguments;
      if (target && compiler.isStringLiteralLike(target)) {
        lazyImports.push({ specifier: target.text, names: lazilyImportedNames(compiler, node) });
      }
    }
    compiler.forEachChild(node, visit);
  };
  visit(root);
  return { names, lazyImports };
}

function readModule(compiler: Compiler, file: string): ModuleGraph {
  const source = compiler.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    compiler.ScriptTarget.Latest,
    true,
  );
  const graph: ModuleGraph = {
    imports: new Map(),
    declarations: new Map(),
    reexports: new Map(),
    starReexports: [],
  };
  for (const statement of source.statements) {
    if (compiler.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      if (!clause || clause.isTypeOnly) continue;
      const specifier = (statement.moduleSpecifier as ts.StringLiteral).text;
      if (clause.name) graph.imports.set(clause.name.text, { specifier, name: 'default' });
      const bindings = clause.namedBindings;
      if (!bindings) continue;
      if (compiler.isNamespaceImport(bindings)) {
        graph.imports.set(bindings.name.text, { specifier, name: EVERY_EXPORT });
        continue;
      }
      for (const element of bindings.elements) {
        if (element.isTypeOnly) continue;
        const name = (element.propertyName ?? element.name).text;
        graph.imports.set(element.name.text, { specifier, name });
      }
    } else if (compiler.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) continue;
      const specifier = statement.moduleSpecifier
        ? (statement.moduleSpecifier as ts.StringLiteral).text
        : null;
      if (statement.exportClause && compiler.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          const name = (element.propertyName ?? element.name).text;
          graph.reexports.set(element.name.text, { specifier, name });
        }
      } else if (specifier !== null) {
        graph.starReexports.push(specifier);
      }
    } else if (compiler.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        for (const name of boundNames(compiler, declaration.name)) {
          graph.declarations.set(name, declaration);
        }
      }
    } else if (
      compiler.isFunctionDeclaration(statement) ||
      compiler.isClassDeclaration(statement)
    ) {
      graph.declarations.set(statement.name?.text ?? 'default', statement);
    } else if (compiler.isExportAssignment(statement)) {
      graph.declarations.set('default', statement);
    }
  }
  return graph;
}

/** Follows one export to the exports it names, through imports, re-exports and lazy imports. */
function namedBy(
  compiler: Compiler,
  webRoot: string,
  file: string,
  graph: ModuleGraph,
  name: string,
) {
  const found: Export[] = [];
  const followImport = (specifier: string, imported: string): void => {
    const target = resolveImport(webRoot, file, specifier);
    if (target) found.push({ file: target, name: imported });
  };
  const wanted =
    name === EVERY_EXPORT ? [...graph.declarations.keys(), ...graph.reexports.keys()] : [name];
  for (const symbol of wanted) {
    const root = graph.declarations.get(symbol);
    const reexport = graph.reexports.get(symbol);
    if (root) {
      const references = referencesOf(compiler, root);
      for (const used of references.names) {
        const imported = graph.imports.get(used);
        if (imported) followImport(imported.specifier, imported.name);
        else if (used !== symbol && graph.declarations.has(used)) found.push({ file, name: used });
      }
      for (const lazy of references.lazyImports) {
        for (const used of lazy.names) followImport(lazy.specifier, used);
      }
    } else if (reexport) {
      const imported = graph.imports.get(reexport.name);
      if (reexport.specifier !== null) followImport(reexport.specifier, reexport.name);
      else if (imported) followImport(imported.specifier, imported.name);
      else found.push({ file, name: reexport.name });
    } else {
      for (const specifier of graph.starReexports) followImport(specifier, symbol);
    }
  }
  if (name === EVERY_EXPORT) {
    for (const specifier of graph.starReexports) followImport(specifier, EVERY_EXPORT);
  }
  return found;
}

export function measureRouteIsolation(webRoot: string): RouteIsolationCounts {
  // Required here and not imported: next.config.ts loads this file to start the server too,
  // where the compiler, a development dependency, need not be installed.
  const compiler = createRequire(import.meta.url)('typescript') as Compiler;
  const modules = new Map<string, ModuleGraph>();
  const following = new Map<string, readonly string[]>();
  const exports = new Map<string, Export>();

  const keyOf = (target: Export): string => {
    const key = `${relative(webRoot, target.file)}#${target.name}`;
    exports.set(key, target);
    return key;
  };
  const follow = (key: string): readonly string[] => {
    const known = following.get(key);
    if (known) return known;
    const { file, name } = exports.get(key)!;
    const graph = modules.get(file) ?? readModule(compiler, file);
    modules.set(file, graph);
    const keys = [...new Set(namedBy(compiler, webRoot, file, graph, name).map(keyOf))];
    following.set(key, keys);
    return keys;
  };

  const counts = { callerBound: 0, callerBoundAndOwner: 0, ownerOnly: 0, noDatabase: 0 };
  for (const route of routeFiles(join(webRoot, 'app', 'api'))) {
    const reached = new Set([keyOf({ file: route, name: EVERY_EXPORT })]);
    let callerBound = false;
    let owner = false;
    for (const key of reached) {
      const reachedModule = key.slice(0, key.lastIndexOf('#'));
      if (reachedModule === OWNER_MODULE) {
        owner = true;
        continue;
      }
      if (CALLER_BOUND_MODULES.has(reachedModule)) callerBound = true;
      for (const next of follow(key)) reached.add(next);
    }
    if (callerBound) counts.callerBound += 1;
    if (callerBound && owner) counts.callerBoundAndOwner += 1;
    if (owner && !callerBound) counts.ownerOnly += 1;
    if (!owner && !callerBound) counts.noDatabase += 1;
  }
  return { ...counts, databaseBacked: counts.callerBound + counts.ownerOnly };
}

export function writeRouteIsolationCounts(phase: string, webRoot: string): void {
  if (phase !== PHASE_DEVELOPMENT_SERVER && phase !== PHASE_PRODUCTION_BUILD) return;
  const output = join(webRoot, 'lib', 'legal', 'route-isolation.generated.json');
  writeFileSync(output, `${JSON.stringify(measureRouteIsolation(webRoot), null, 2)}\n`);
}
