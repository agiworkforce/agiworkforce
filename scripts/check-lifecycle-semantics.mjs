#!/usr/bin/env node

// Soft delete and archive are promises about what a reader and a model may
// still see. This guard enumerates the tables that carry the promise and the
// production modules that read them, and fails on any reader that ignores it.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { readForeignKeys, readTableColumns } from './check-resource-metadata.mjs';
import { expandProjectReadScope } from './lib/project-scope-sql.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const CONTRACT_PATH = 'packages/contracts/types/src/lifecycle-semantics.json';
export const SEMANTICS_MODULE = 'packages/contracts/types/src/resource-lifecycle.ts';
export const MIGRATIONS_DIR = 'apps/web/db/neon';
export const SERVER_ROOTS = Object.freeze(['apps/web/app/', 'apps/web/lib/', 'apps/web/db/']);

export const READ_CLASSES = Object.freeze([
  'erasure',
  'purge',
  'retention-sweep',
  'ownership-check',
  'write-path',
  // The withdrawal itself is the payload: a replica or a copy of the subject's
  // own data is wrong without it.
  'tombstone-sync',
  'data-export',
  // The read selects the marker so the caller can refuse, restore or purge.
  'tombstone-check',
  'defect',
]);

export const SHARE_SURFACE_COLUMNS = Object.freeze([
  'share_token',
  'token',
  'visibility',
  'public_slug',
]);

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);

function isNonProductionPath(relativePath) {
  return (
    /\.(test|spec|bench|stories)\.[cm]?tsx?$/.test(relativePath) ||
    /\.d\.ts$/.test(relativePath) ||
    /(^|\/)(__tests__|__mocks__|__fixtures__|tests|fixtures|e2e|node_modules|dist|build|\.next|\.turbo|coverage)\//.test(
      relativePath,
    )
  );
}

export function loadContract(repoRoot = REPO_ROOT) {
  return JSON.parse(readFileSync(path.join(repoRoot, CONTRACT_PATH), 'utf8'));
}

function exists(repoRoot, relativePath) {
  try {
    readFileSync(path.join(repoRoot, relativePath), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function readSource(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch {
    return null;
  }
}

export function repositoryFiles(repoRoot = REPO_ROOT) {
  const output = execFileSync(
    'git',
    ['-C', repoRoot, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  return [...new Set(output.split('\0').filter(Boolean))].sort();
}

/** The archived row of the shared contract, read rather than restated. */
export function readArchivedSemantics(repoRoot = REPO_ROOT) {
  const source = readSource(repoRoot, SEMANTICS_MODULE);
  if (source === null) return null;
  const block = /archived:\s*\{([^}]*)\}/.exec(source);
  if (block === null) return null;
  const facets = {};
  for (const match of block[1].matchAll(/([A-Za-z]+):\s*(true|false)/g)) {
    facets[match[1]] = match[2] === 'true';
  }
  return Object.keys(facets).length === 0 ? null : facets;
}

/** Every table carrying a withdrawal marker, whatever the column is spelled. */
export function findMarkedTables({ tables, contract }) {
  const marked = new Map();
  for (const [kind, columns] of Object.entries(contract.markerColumns)) {
    for (const [table, tableColumns] of tables) {
      const column = columns.find((candidate) => tableColumns.has(candidate));
      if (column === undefined) continue;
      const entry = marked.get(table) ?? {};
      entry[kind] = column;
      marked.set(table, entry);
    }
  }
  return marked;
}

/** A table that hands the resource to somebody who is not its owner. */
export function findShareSurfaces({ tables, foreignKeys }) {
  const surfaces = new Map();
  for (const key of foreignKeys) {
    const columns = tables.get(key.child);
    if (columns === undefined) continue;
    if (!SHARE_SURFACE_COLUMNS.some((column) => columns.has(column))) continue;
    if (key.child === key.parent) continue;
    const entries = surfaces.get(key.parent) ?? new Set();
    entries.add(key.child);
    surfaces.set(key.parent, entries);
  }
  return surfaces;
}

// A word that follows a table name because SQL put it there, never because
// somebody aliased the table to it.
const ALIAS_STOP_WORDS = new Set([
  'all',
  'and',
  'as',
  'asc',
  'by',
  'case',
  'conflict',
  'cross',
  'delete',
  'desc',
  'distinct',
  'do',
  'else',
  'end',
  'except',
  'exists',
  'fetch',
  'for',
  'from',
  'full',
  'group',
  'having',
  'inner',
  'insert',
  'intersect',
  'into',
  'is',
  'join',
  'lateral',
  'left',
  'limit',
  'materialized',
  'natural',
  'not',
  'nothing',
  'null',
  'offset',
  'on',
  'only',
  'or',
  'order',
  'outer',
  'recursive',
  'returning',
  'right',
  'select',
  'set',
  'tablesample',
  'then',
  'union',
  'update',
  'using',
  'values',
  'when',
  'where',
  'window',
  'with',
]);

// Prose names tables too. Only text that issues a statement is judged as one.
const SQL_VERB = /\b(?:select|insert\s+into|update|delete\s+from|with)\b/i;

function splitStatements(sql) {
  const statements = [];
  let current = '';
  let quote = null;
  for (const char of sql) {
    if (quote !== null) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === ';') {
      statements.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  statements.push(current);
  return statements;
}

// The statements a module issues are read from its parsed program, so a comment
// is not SQL, a fragment is the one its own scope declares, and a fragment
// chosen at runtime is judged in every form it can take.
const parsedModules = new Map();

function parseModule(source, relativePath = 'module.ts') {
  const key = `${relativePath}\0${source}`;
  let tree = parsedModules.get(key);
  if (tree === undefined) {
    tree = ts.createSourceFile(
      relativePath,
      source,
      ts.ScriptTarget.Latest,
      true,
      relativePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    parsedModules.set(key, tree);
  }
  return tree;
}

function visitTree(node, visit) {
  if (visit(node) === false) return;
  ts.forEachChild(node, (child) => visitTree(child, visit));
}

function unwrap(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function bindingNames(name, out = []) {
  if (ts.isIdentifier(name)) out.push(name.text);
  else
    for (const element of name.elements ?? [])
      if (!ts.isOmittedExpression(element)) bindingNames(element.name, out);
  return out;
}

function scopeStatements(scope) {
  if (
    ts.isSourceFile(scope) ||
    ts.isBlock(scope) ||
    ts.isModuleBlock(scope) ||
    ts.isCaseClause(scope) ||
    ts.isDefaultClause(scope)
  ) {
    return scope.statements;
  }
  return [];
}

/**
 * The declaration an identifier refers to where it is used: the innermost
 * scope that declares the name wins, and a parameter, loop variable or import
 * shadows every outer binding of it.
 */
function bindingOf(identifier) {
  const name = identifier.text;
  for (let scope = identifier.parent; scope !== undefined; scope = scope.parent) {
    for (const statement of scopeStatements(scope)) {
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (bindingNames(declaration.name).includes(name)) return declaration;
        }
      } else if (
        (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) &&
        statement.name?.text === name
      ) {
        return statement;
      } else if (ts.isImportDeclaration(statement)) {
        const clause = statement.importClause;
        if (clause?.name?.text === name) return clause;
        const named = clause?.namedBindings;
        if (named !== undefined && ts.isNamespaceImport(named) && named.name.text === name) {
          return named;
        }
        if (named !== undefined && ts.isNamedImports(named)) {
          const element = named.elements.find((entry) => entry.name.text === name);
          if (element !== undefined) return element;
        }
      }
    }
    if (ts.isFunctionLike(scope)) {
      for (const parameter of scope.parameters ?? []) {
        if (bindingNames(parameter.name).includes(name)) return parameter;
      }
    }
    if (
      (ts.isForOfStatement(scope) || ts.isForInStatement(scope) || ts.isForStatement(scope)) &&
      scope.initializer !== undefined &&
      ts.isVariableDeclarationList(scope.initializer)
    ) {
      for (const declaration of scope.initializer.declarations) {
        if (bindingNames(declaration.name).includes(name)) return declaration;
      }
    }
    if (ts.isCatchClause(scope) && scope.variableDeclaration !== undefined) {
      if (bindingNames(scope.variableDeclaration.name).includes(name)) {
        return scope.variableDeclaration;
      }
    }
  }
  return null;
}

function isStringLiteralNode(node) {
  return (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateExpression(node)
  );
}

function isExported(declaration) {
  const statement = declaration.parent?.parent;
  return (
    statement !== undefined &&
    ts.isVariableStatement(statement) &&
    (statement.modifiers ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
  );
}

// A statement whose fragments can each take several forms is judged in every
// combination. Past this many, the forms counted so far are judged together with
// the literal's own text, every fragment left unresolved, which can only
// withhold credit.
const MAX_FORMS = 256;

function form(text, helpers = new Set()) {
  return { text, helpers };
}

function combine(left, right) {
  const out = [];
  for (const a of left) {
    for (const b of right) {
      if (out.length >= MAX_FORMS) return out;
      out.push(form(a.text + b.text, new Set([...a.helpers, ...b.helpers])));
    }
  }
  return out;
}

function union(...lists) {
  const out = [];
  for (const list of lists) for (const entry of list) if (out.length < MAX_FORMS) out.push(entry);
  return out;
}

/**
 * Every value a binding can hold: its initialiser and each plain assignment to
 * it. A binding updated in place (`+=`, `++`) holds a value no single
 * expression gives, so it resolves to nothing.
 */
function assignedValues(declaration, tree) {
  const values = [declaration.initializer];
  const constant = (declaration.parent.flags & ts.NodeFlags.Const) !== 0;
  if (constant) return values;
  let rewritten = false;
  visitTree(tree, (node) => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
      ts.isIdentifier(unwrap(node.left)) &&
      bindingOf(unwrap(node.left)) === declaration
    ) {
      if (node.operatorToken.kind === ts.SyntaxKind.EqualsToken) values.push(node.right);
      else rewritten = true;
    } else if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      ts.isIdentifier(unwrap(node.operand)) &&
      bindingOf(unwrap(node.operand)) === declaration
    ) {
      rewritten = true;
    }
    return true;
  });
  return rewritten ? null : values;
}

/** The fragment list a name is declared as, with the pushes it always receives. */
function fragmentList(declaration) {
  const initializer =
    declaration.initializer === undefined ? null : unwrap(declaration.initializer);
  if (initializer === null || !ts.isArrayLiteralExpression(initializer)) return null;
  const entries = [...initializer.elements];
  const statement = declaration.parent?.parent;
  const scope = statement?.parent;
  for (const sibling of scope === undefined ? [] : scopeStatements(scope)) {
    if (!ts.isExpressionStatement(sibling)) continue;
    const call = unwrap(sibling.expression);
    if (
      !ts.isCallExpression(call) ||
      !ts.isPropertyAccessExpression(call.expression) ||
      call.expression.name.text !== 'push'
    ) {
      continue;
    }
    const target = unwrap(call.expression.expression);
    if (ts.isIdentifier(target) && bindingOf(target) === declaration)
      entries.push(...call.arguments);
  }
  return entries;
}

function opaque(node, context) {
  const value = unwrap(node);
  const helpers = new Set();
  if (ts.isIdentifier(value)) helpers.add(value.text);
  else if (ts.isCallExpression(value) && ts.isIdentifier(unwrap(value.expression))) {
    helpers.add(unwrap(value.expression).text);
  }
  return [form(` \${${value.getText(context.tree)}} `, helpers)];
}

function renderFragments(entries, separator, context, seen) {
  let out = [form('')];
  entries.forEach((entry, index) => {
    if (index > 0) out = combine(out, [form(separator)]);
    out = combine(out, renderValue(entry, context, seen));
  });
  return out;
}

/** Every text an interpolated expression can contribute to the statement. */
function renderValue(node, context, seen) {
  const value = unwrap(node);
  if (isStringLiteralNode(value)) return renderLiteral(value, context, seen);
  if (ts.isConditionalExpression(value)) {
    return union(
      renderValue(value.whenTrue, context, seen),
      renderValue(value.whenFalse, context, seen),
    );
  }
  if (ts.isBinaryExpression(value)) {
    const operator = value.operatorToken.kind;
    if (
      operator === ts.SyntaxKind.QuestionQuestionToken ||
      operator === ts.SyntaxKind.BarBarToken
    ) {
      return union(renderValue(value.left, context, seen), renderValue(value.right, context, seen));
    }
    if (operator === ts.SyntaxKind.AmpersandAmpersandToken) {
      return union(renderValue(value.right, context, seen), [form('')]);
    }
    if (operator === ts.SyntaxKind.PlusToken) {
      return combine(
        renderValue(value.left, context, seen),
        renderValue(value.right, context, seen),
      );
    }
  }
  if (
    ts.isCallExpression(value) &&
    ts.isPropertyAccessExpression(value.expression) &&
    value.expression.name.text === 'join' &&
    ts.isIdentifier(unwrap(value.expression.expression))
  ) {
    const declaration = bindingOf(unwrap(value.expression.expression));
    const entries =
      declaration !== null && ts.isVariableDeclaration(declaration)
        ? fragmentList(declaration)
        : null;
    if (entries !== null && !seen.has(declaration)) {
      const separatorNode = value.arguments[0] === undefined ? null : unwrap(value.arguments[0]);
      const separator =
        separatorNode !== null && ts.isStringLiteralLike(separatorNode) ? separatorNode.text : ',';
      context.used.add(declaration);
      return renderFragments(entries, ` ${separator} `, context, new Set([...seen, declaration]));
    }
  }
  if (ts.isIdentifier(value)) {
    const declaration = bindingOf(value);
    if (
      declaration !== null &&
      ts.isVariableDeclaration(declaration) &&
      ts.isIdentifier(declaration.name) &&
      declaration.initializer !== undefined &&
      !seen.has(declaration)
    ) {
      const next = new Set([...seen, declaration]);
      const entries = fragmentList(declaration);
      if (entries !== null) {
        context.used.add(declaration);
        return renderFragments(entries, ' , ', context, next);
      }
      const values = assignedValues(declaration, context.tree);
      if (values === null)
        return opaque(value, context).map((entry) => ({ ...entry, unresolved: true }));
      const rendered = union(...values.map((assigned) => renderValue(assigned, context, next)));
      if (!rendered.every((entry) => entry.unresolved)) {
        context.used.add(declaration);
        return rendered.map((entry) => form(` ${entry.text} `, entry.helpers));
      }
    }
  }
  return opaque(value, context).map((entry) => ({ ...entry, unresolved: true }));
}

function renderLiteral(literal, context, seen) {
  if (!ts.isTemplateExpression(literal)) return [form(literal.text)];
  let out = [form(literal.head.text)];
  for (const span of literal.templateSpans) {
    out = combine(out, renderValue(span.expression, context, seen));
    out = combine(out, [form(span.literal.text)]);
  }
  return out;
}

function withinLimit(forms, literal, tree) {
  if (forms.length < MAX_FORMS || !ts.isTemplateExpression(literal)) return forms;
  let text = literal.head.text;
  for (const span of literal.templateSpans) {
    text += ` \${${span.expression.getText(tree)}} ${span.literal.text}`;
  }
  return [...forms, form(text)];
}

/** The string literals of a module that are not part of an enclosing template. */
function topLevelLiterals(tree) {
  const literals = [];
  visitTree(tree, (node) => {
    if (
      ts.isImportDeclaration(node) ||
      ts.isExportDeclaration(node) ||
      ts.isLiteralTypeNode(node)
    ) {
      return false;
    }
    if (isStringLiteralNode(node)) {
      literals.push(node);
      return false;
    }
    return true;
  });
  return literals;
}

/** A literal is spliced when it initialises a binding another literal renders. */
function bindingOfLiteral(literal) {
  let node = literal;
  while (
    node.parent !== undefined &&
    (ts.isParenthesizedExpression(node.parent) ||
      ts.isAsExpression(node.parent) ||
      ts.isSatisfiesExpression(node.parent) ||
      ts.isConditionalExpression(node.parent) ||
      ts.isBinaryExpression(node.parent))
  ) {
    node = node.parent;
  }
  const parent = node.parent;
  return parent !== undefined && ts.isVariableDeclaration(parent) && parent.initializer === node
    ? parent
    : null;
}

/**
 * Every SQL statement a module can issue, in every form its fragments can give
 * it, with the helpers each form invokes. A fragment consumed by another literal
 * in the same file is judged in the statement that uses it, never on its own.
 */
export function sqlStatementRecords(source, relativePath = 'module.ts') {
  const tree = parseModule(source, relativePath);
  const literals = topLevelLiterals(tree);
  const context = { tree, used: new Set() };
  const rendered = literals.map((literal) => ({
    literal,
    forms: withinLimit(renderLiteral(literal, context, new Set()), literal, tree),
  }));

  const records = [];
  for (const { literal, forms } of rendered) {
    const binding = bindingOfLiteral(literal);
    if (binding !== null && context.used.has(binding) && !isExported(binding)) continue;
    for (const entry of forms) {
      const text = entry.text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)--[^\n]*/g, '$1 ');
      for (const statement of splitStatements(text)) {
        const trimmed = statement.trim();
        if (trimmed.length > 0 && SQL_VERB.test(trimmed)) {
          records.push({
            sql: trimmed,
            helpers: entry.helpers,
            start: literal.getStart(tree),
            end: literal.getEnd(),
          });
        }
      }
    }
  }
  return records;
}

export function sqlStatements(source) {
  return sqlStatementRecords(source).map((record) => record.sql);
}

const referencePatterns = new Map();

function referencePattern(table) {
  let pattern = referencePatterns.get(table);
  if (pattern === undefined) {
    pattern = new RegExp(
      `(\\bfrom\\s+|\\bjoin\\s+|,\\s*)(?:only\\s+)?(?:lateral\\s+)?(?:public\\s*\\.\\s*)?${table}\\b`,
      'g',
    );
    referencePatterns.set(table, pattern);
  }
  return pattern;
}

/** Each place a statement puts a table in scope, under the name it uses there. */
function tableReferences(statement, table) {
  const references = [];
  for (const match of statement.matchAll(referencePattern(table))) {
    const after = statement.slice(match.index + match[0].length);
    // A comma puts a table in the FROM list, and a column in the select list.
    if (match[1].startsWith(',') && /^\s*[,).:]/.test(after)) continue;
    const candidate = /^\s*(?:as\s+)?([a-z_][a-z0-9_]*)/.exec(after);
    const alias = candidate !== null && !ALIAS_STOP_WORDS.has(candidate[1]) ? candidate[1] : null;
    references.push({ alias, name: alias ?? table });
  }
  return references;
}

/**
 * The statement as its predicates read it: quoted SQL data is emptied, and each
 * select list is blanked apart from the subqueries it holds. A marker that is a
 * value, or that is only projected, filters nothing.
 */
export function predicateText(statement) {
  const text = statement.replace(/'(?:[^']|'')*'/g, "''").split('');
  // Blank a select list, keeping each parenthesised subquery it holds.
  const blankProjection = (start, end) => {
    let level = 0;
    let kept = false;
    for (let index = start; index < end; index += 1) {
      const character = text[index];
      if (character === '(') {
        if (level === 0) {
          kept = /^\(\s*(?:select|with)\b/.test(text.slice(index, end).join(''));
        }
        level += 1;
      } else if (character === ')') {
        level -= 1;
        if (level === 0 && kept) {
          kept = false;
          continue;
        }
      }
      if (!kept && character !== '\n') text[index] = ' ';
    }
  };
  const source = text.join('');
  const open = new Map();
  let depth = 0;
  for (const match of source.matchAll(/\b(?:select|from)\b|[()]/g)) {
    const token = match[0];
    if (token === '(') {
      depth += 1;
    } else if (token === ')') {
      if (open.has(depth)) blankProjection(open.get(depth), match.index);
      open.delete(depth);
      depth = Math.max(0, depth - 1);
    } else if (token === 'select') {
      open.set(depth, match.index + token.length);
    } else if (open.has(depth) && !/\bdistinct\s+$/.test(source.slice(0, match.index))) {
      // `is distinct from` compares; only a clause-level from ends the select list.
      blankProjection(open.get(depth), match.index);
      open.delete(depth);
    }
  }
  for (const start of open.values()) blankProjection(start, text.length);
  return text.join('');
}

/**
 * A marker answers for the name it is qualified with and no other. Unqualified,
 * it answers only for a table nothing aliased, and only where it reads as a
 * predicate: a column list that merely names it selects withdrawn rows.
 */
function markerSatisfied({ statement, reference, marker }) {
  // A qualified marker counts only where it is compared, as the bare form
  // below does: selecting it into the column list is not filtering on it.
  const qualified = `\\b${reference.name}\\s*\\.\\s*${marker}`;
  const compared = `(?:not\\s+)?${qualified}\\s*(?:is\\b|=|<|>|!)`;
  if (new RegExp(`${compared}|coalesce\\s*\\(\\s*${qualified}\\b`).test(statement)) return true;
  if (reference.alias !== null) return false;
  return new RegExp(
    `(^|[^.\\w])(?:not\\s+)?${marker}\\s*(?:is\\b|=|<|>|!)|coalesce\\s*\\(\\s*${marker}\\b`,
  ).test(statement);
}

/** The module specifiers a file may use to import a module: the app alias and the relative path. */
function importSpecifiers(fromFile, modulePath) {
  const withoutExtension = modulePath.replace(/\.[cm]?[jt]sx?$/, '');
  const specifiers = new Set([withoutExtension.replace(/^apps\/web\//, '@/')]);
  const relative = path.posix.relative(path.posix.dirname(fromFile), withoutExtension);
  specifiers.add(relative.startsWith('.') ? relative : `./${relative}`);
  return specifiers;
}

function importsSymbolFrom(source, symbol, specifiers) {
  for (const specifier of specifiers) {
    const escaped = specifier.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const pattern = new RegExp(
      `import\\s+(?:type\\s+)?\\{[^}]*\\b${symbol}\\b[^}]*\\}\\s*from\\s*['"]${escaped}['"]`,
    );
    if (pattern.test(source)) return true;
  }
  return false;
}

/** The text of one top-level declaration in a module, up to the next declaration. */
function declarationOf(source, symbol) {
  const start = new RegExp(
    `(?:^|\\n)(?:export\\s+)?(?:async\\s+)?(?:const|function)\\s+${symbol}\\b`,
  ).exec(source);
  if (start === null) return null;
  const rest = source.slice(start.index + start[0].length);
  const next = /\n(?:export\s+)?(?:async\s+)?(?:const|function|class|type|interface)\s/.exec(rest);
  return next === null ? rest : rest.slice(0, next.index);
}

/** Whether a helper's own declaration states the marker as a predicate. */
function helperStatesMarker(repoRoot, helper, marker) {
  const module = readSource(repoRoot, helper.module);
  const declaration = module === null ? null : declarationOf(module, helper.symbol);
  if (declaration === null) return false;
  return new RegExp(
    `(?:^|[^\\w])(?:\\w+\\s*\\.\\s*)?(?:not\\s+)?${marker}\\s*(?:is\\b|=|<|>|!)`,
    'i',
  ).test(declaration);
}

/**
 * A helper stands in for the marker only as the symbol of the module the contract
 * names (defined there or imported from there), only where the statement
 * interpolates or calls it, and only while that declaration still states the
 * marker. A same-named local helper, or the name spelled in SQL text, earns nothing.
 */
function statementUsesCreditedHelper({ repoRoot, invoked, raw, relativePath, helpers, marker }) {
  return helpers.some((helper) => {
    if (!invoked.has(helper.symbol)) return false;
    const reachable =
      relativePath === helper.module ||
      importsSymbolFrom(raw, helper.symbol, importSpecifiers(relativePath, helper.module));
    return reachable && helperStatesMarker(repoRoot, helper, marker);
  });
}

/**
 * A production statement that puts a marked table in scope and never narrows
 * that scope to the rows still standing is reading withdrawn rows.
 */
export function findUnfilteredReads({ repoRoot = REPO_ROOT, files, contract, marked }) {
  const helpersFor = new Map();
  for (const helper of contract.predicateHelpers ?? []) {
    for (const table of helper.resources) {
      const entries = helpersFor.get(table) ?? [];
      entries.push(helper);
      helpersFor.set(table, entries);
    }
  }

  const reads = [];
  for (const relativePath of files) {
    if (!SERVER_ROOTS.some((root) => relativePath.startsWith(root))) continue;
    if (!SOURCE_EXTENSIONS.has(path.extname(relativePath))) continue;
    if (isNonProductionPath(relativePath)) continue;
    const raw = readSource(repoRoot, relativePath);
    if (raw === null) continue;
    const lowerSource = raw.toLowerCase();
    const candidates = [...marked].filter(([table]) => lowerSource.includes(table));
    if (candidates.length === 0) continue;

    const seen = new Set();
    for (const record of sqlStatementRecords(raw, relativePath)) {
      const statement = expandProjectReadScope(record.sql, raw, relativePath, repoRoot);
      const lower = statement.toLowerCase();
      const predicates = predicateText(lower);
      for (const [table, markers] of candidates) {
        if (!lower.includes(table)) continue;
        // Soft delete is withdrawn consent, so it is the marker a reader owes.
        // Archive only binds a table that has no soft delete of its own.
        const marker = markers.softDeleted ?? markers.archived;
        const references = tableReferences(lower, table);
        if (references.length === 0) continue;
        const helpers = helpersFor.get(table) ?? [];
        if (
          statementUsesCreditedHelper({
            repoRoot,
            invoked: record.helpers,
            raw,
            relativePath,
            helpers,
            marker,
          })
        )
          continue;
        if (
          references.every((reference) =>
            markerSatisfied({ statement: predicates, reference, marker }),
          )
        )
          continue;
        const key = `${relativePath}#${table}`;
        if (seen.has(key)) continue;
        seen.add(key);
        reads.push({ file: relativePath, table, marker });
      }
    }
  }
  return reads;
}

function checkResourceCoverage({ contract, tables, marked, errors }) {
  for (const [table, markers] of marked) {
    const resource = contract.resources[table];
    if (resource === undefined) {
      errors.push(
        `${CONTRACT_PATH}: ${table} carries ${Object.values(markers).join(' and ')} and declares no ` +
          'lifecycle semantics. A row a surface can withdraw needs its promises written down.',
      );
      continue;
    }
    for (const [kind, column] of Object.entries(markers)) {
      if (resource[kind] === undefined) {
        errors.push(
          `${CONTRACT_PATH}: ${table} carries ${column} and declares no ${kind} semantics.`,
        );
        continue;
      }
      if (resource[kind].column !== column) {
        errors.push(
          `${CONTRACT_PATH}: ${table} declares ${kind} column ${resource[kind].column}, but the ` +
            `migrations give it ${column}.`,
        );
      }
    }
  }

  for (const [table, resource] of Object.entries(contract.resources)) {
    const columns = tables.get(table);
    if (columns === undefined) {
      errors.push(`${CONTRACT_PATH}: declares ${table}, which no migration creates.`);
      continue;
    }
    for (const kind of ['softDeleted', 'archived']) {
      const entry = resource[kind];
      if (entry === undefined) continue;
      if (!columns.has(entry.column)) {
        errors.push(
          `${CONTRACT_PATH}: ${table} claims ${kind} column ${entry.column}, which no migration adds.`,
        );
      }
    }
  }
}

function resolveModule(repoRoot, fromFile, specifier) {
  let base = null;
  if (specifier.startsWith('@/')) base = `apps/web/${specifier.slice(2)}`;
  else if (specifier.startsWith('.'))
    base = path.posix.join(path.posix.dirname(fromFile), specifier);
  if (base === null) return null;
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ]) {
    if (/\.tsx?$/.test(candidate) && exists(repoRoot, candidate)) return candidate;
  }
  return null;
}

function topLevelDeclaration(tree, name) {
  for (const statement of tree.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement;
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration;
      }
    }
  }
  return null;
}

/**
 * The SQL an owner executes: its own statements, and those of each function it
 * imports from a module in the app and calls. A comment, an unused string or a
 * helper it imports and never calls writes nothing.
 */
function siteStatements(repoRoot, site) {
  const source = readSource(repoRoot, site);
  if (source === null) return [];
  const statements = sqlStatementRecords(source, site).map((record) => record.sql.toLowerCase());
  const tree = parseModule(source, site);
  const called = new Set();
  visitTree(tree, (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) called.add(node.expression);
    return true;
  });
  for (const statement of tree.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      statement.importClause?.isTypeOnly ||
      statement.importClause?.namedBindings === undefined ||
      !ts.isNamedImports(statement.importClause.namedBindings) ||
      !ts.isStringLiteralLike(statement.moduleSpecifier)
    ) {
      continue;
    }
    const target = resolveModule(repoRoot, site, statement.moduleSpecifier.text);
    if (target === null) continue;
    for (const element of statement.importClause.namedBindings.elements) {
      if (element.isTypeOnly) continue;
      const invoked = [...called].some((callee) => bindingOf(callee) === element);
      if (!invoked) continue;
      const targetSource = readSource(repoRoot, target);
      if (targetSource === null) continue;
      const declaration = topLevelDeclaration(
        parseModule(targetSource, target),
        (element.propertyName ?? element.name).text,
      );
      if (declaration === null) continue;
      for (const record of sqlStatementRecords(targetSource, target)) {
        if (record.start >= declaration.pos && record.end <= declaration.end) {
          statements.push(record.sql.toLowerCase());
        }
      }
    }
  }
  return statements;
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether a statement deletes from (or, for 'any', updates or deletes) a table. */
function mutatesTable(statement, table, kind) {
  const name = `(?:only\\s+)?(?:public\\s*\\.\\s*)?${escapeRegExp(table)}\\b`;
  const verb = kind === 'delete' ? `delete\\s+from\\s+` : `(?:delete\\s+from|update)\\s+`;
  return new RegExp(`\\b${verb}${name}`).test(statement);
}

/** The assignments of an UPDATE's SET clause, split at top-level commas. */
function setAssignments(statement, table) {
  const update = new RegExp(
    `\\bupdate\\s+(?:only\\s+)?(?:public\\s*\\.\\s*)?${escapeRegExp(table)}\\b[^;]*?\\bset\\b`,
  ).exec(statement);
  if (update === null) return [];
  const rest = statement.slice(update.index + update[0].length);
  const assignments = [];
  let depth = 0;
  let current = '';
  for (let index = 0; index < rest.length; index += 1) {
    const character = rest[index];
    if (depth === 0 && /^\s(?:where|returning|from)\b/.test(rest.slice(index))) break;
    if (character === '(') depth += 1;
    else if (character === ')') {
      if (depth === 0) break;
      depth -= 1;
    } else if (character === ',' && depth === 0) {
      assignments.push(current);
      current = '';
      continue;
    }
    current += character;
  }
  assignments.push(current);
  return assignments;
}

/**
 * Whether a statement puts a withdrawn row back: an assignment in its SET clause
 * gives the marker the live value (null or false), or a value the caller binds,
 * directly or as an arm of a CASE. Writing now() or true withdraws; naming the
 * column in a predicate writes nothing.
 */
function restoresMarker(statement, table, column) {
  const live = '(?:null|false|\\$\\d+)(?![\\w])';
  const target = new RegExp(
    `^\\s*(?:[a-z_][a-z0-9_]*\\s*\\.\\s*)?${escapeRegExp(column)}\\s*=([\\s\\S]*)$`,
  );
  return setAssignments(statement, table).some((assignment) => {
    const value = target.exec(assignment)?.[1];
    if (value === undefined) return false;
    return (
      new RegExp(`^\\s*${live}`).test(value) ||
      new RegExp(`\\b(?:then|else)\\s+${live}`).test(value)
    );
  });
}

function checkRecovery({ repoRoot, contract, errors }) {
  const gaps = new Map(
    (contract.recoveryGaps ?? []).map((gap) => [`${gap.table}#${gap.facet}`, gap]),
  );
  const seen = new Set();

  const record = (table, facet, message) => {
    const key = `${table}#${facet}`;
    const gap = gaps.get(key);
    if (gap === undefined) {
      errors.push(message);
      return;
    }
    seen.add(key);
  };

  for (const [table, resource] of Object.entries(contract.resources)) {
    for (const kind of ['softDeleted', 'archived']) {
      const entry = resource[kind];
      if (entry === undefined) continue;

      if (entry.retirement !== undefined) {
        const retirement = entry.retirement;
        const retiredSource =
          typeof retirement?.retiredBy === 'string'
            ? readSource(repoRoot, retirement.retiredBy)
            : null;
        const purgeSource =
          typeof entry.purgedBy === 'string' ? readSource(repoRoot, entry.purgedBy) : null;
        const column = entry.column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (
          kind !== 'softDeleted' ||
          entry.restoredBy !== null ||
          (retirement?.reason ?? '').length < 80 ||
          !retiredSource ||
          !new RegExp(`\\bset\\s+${column}\\s*=\\s*(?:now|clock_timestamp)\\s*\\(`, 'i').test(
            retiredSource,
          ) ||
          !purgeSource ||
          !/await\s+input\.remove\s*\(/.test(purgeSource)
        ) {
          errors.push(
            `${CONTRACT_PATH}: ${table} retirement needs an irreversible marker writer, the physical cleanup owner and a complete reason; it cannot masquerade as a restore.`,
          );
        }
        continue;
      }
      if (entry.restoredBy === null) {
        record(
          table,
          `${kind}.restore`,
          `${CONTRACT_PATH}: ${table} can be ${kind} and names nothing that puts it back. ` +
            'A withdrawal nobody can undo is a deletion with a slower name.',
        );
      } else if (!exists(repoRoot, entry.restoredBy)) {
        errors.push(
          `${CONTRACT_PATH}: ${table} names restore site ${entry.restoredBy}, which does not exist.`,
        );
      } else {
        const statements = siteStatements(repoRoot, entry.restoredBy);
        if (!statements.some((statement) => restoresMarker(statement, table, entry.column))) {
          errors.push(
            `${CONTRACT_PATH}: ${entry.restoredBy} is named as the restore site for ${table} and ` +
              `never writes ${entry.column} back.`,
          );
        }
      }

      if (kind !== 'softDeleted') continue;
      if (entry.purgedBy === null) {
        record(
          table,
          'softDeleted.purge',
          `${CONTRACT_PATH}: ${table} is soft deleted and nothing purges it. "Recoverable until ` +
            'purge" needs a purge; without one the row is kept forever.',
        );
      } else if (!exists(repoRoot, entry.purgedBy)) {
        errors.push(
          `${CONTRACT_PATH}: ${table} names purge site ${entry.purgedBy}, which does not exist.`,
        );
      } else {
        const statements = siteStatements(repoRoot, entry.purgedBy);
        if (!statements.some((statement) => mutatesTable(statement, table, 'delete'))) {
          errors.push(
            `${CONTRACT_PATH}: ${entry.purgedBy} is named as the purge site for ${table} and never ` +
              'deletes from it.',
          );
        }
      }
    }
  }

  for (const [key, gap] of gaps) {
    if (typeof gap.why !== 'string' || gap.why.trim().length === 0) {
      errors.push(`${CONTRACT_PATH}: recovery gap ${key} carries no reason.`);
    }
    if (typeof gap.fix !== 'string' || gap.fix.trim().length === 0) {
      errors.push(`${CONTRACT_PATH}: recovery gap ${key} does not say what would close it.`);
    }
    if (!seen.has(key)) {
      errors.push(
        `${CONTRACT_PATH}: recovery gap ${key} no longer describes a real gap. Delete it; this list only shrinks.`,
      );
    }
  }
}

function checkSharing({ repoRoot, contract, shareSurfaces, errors }) {
  for (const [table, resource] of Object.entries(contract.resources)) {
    const surfaces = [...(shareSurfaces.get(table) ?? [])].sort();
    if (surfaces.length === 0) continue;
    for (const kind of ['softDeleted', 'archived']) {
      const entry = resource[kind];
      if (entry === undefined) continue;
      if (entry.sharing === undefined) {
        errors.push(
          `${CONTRACT_PATH}: ${table} is handed out through ${surfaces.join(', ')} and does not say ` +
            `what ${kind} does to that link.`,
        );
        continue;
      }
      if (!contract.sharingOutcomes.includes(entry.sharing.outcome)) {
        errors.push(
          `${CONTRACT_PATH}: ${table} declares ${kind} sharing outcome "${entry.sharing.outcome}", ` +
            `which is not one of ${contract.sharingOutcomes.join(', ')}.`,
        );
      }
      const declared = new Set(entry.sharing.surfaces);
      for (const surface of surfaces) {
        if (!declared.has(surface)) {
          errors.push(
            `${CONTRACT_PATH}: ${table} hands itself out through ${surface}, which its ${kind} ` +
              'sharing entry does not name.',
          );
        }
      }
      for (const surface of declared) {
        if (!surfaces.includes(surface)) {
          errors.push(
            `${CONTRACT_PATH}: ${table} names share surface ${surface}, which no longer references it.`,
          );
        }
      }
      if (entry.sharing.outcome === 'revoked') {
        const site = entry.sharing.revokedBy;
        if (typeof site !== 'string' || !exists(repoRoot, site)) {
          errors.push(
            `${CONTRACT_PATH}: ${table} claims ${kind} revokes its share links and names no site that does it.`,
          );
        } else if (
          !siteStatements(repoRoot, site).some((statement) =>
            surfaces.some((surface) => mutatesTable(statement, surface, 'any')),
          )
        ) {
          errors.push(
            `${CONTRACT_PATH}: ${site} is named as the ${kind} revocation site for ${table} and ` +
              `changes none of ${surfaces.join(', ')}.`,
          );
        }
      }
    }
  }
}

function checkReads({ contract, reads, errors }) {
  const exemptions = new Map(
    (contract.readExemptions ?? []).map((entry) => [`${entry.file}#${entry.table}`, entry]),
  );
  const seen = new Set();
  const fresh = [];

  for (const read of reads) {
    const key = `${read.file}#${read.table}`;
    if (exemptions.has(key)) {
      seen.add(key);
      continue;
    }
    fresh.push(read);
  }

  for (const [key, entry] of exemptions) {
    if (!READ_CLASSES.includes(entry.class)) {
      errors.push(
        `${CONTRACT_PATH}: read exemption ${key} claims class "${entry.class}", which is not one of ` +
          `${READ_CLASSES.join(', ')}.`,
      );
    }
    if (typeof entry.why !== 'string' || entry.why.trim().length === 0) {
      errors.push(`${CONTRACT_PATH}: read exemption ${key} carries no reason.`);
    }
    if (
      entry.class === 'defect' &&
      (typeof entry.fix !== 'string' || entry.fix.trim().length === 0)
    ) {
      errors.push(`${CONTRACT_PATH}: read exemption ${key} is a defect and does not name its fix.`);
    }
    if (!seen.has(key)) {
      errors.push(
        `${CONTRACT_PATH}: read exemption ${key} no longer reads withdrawn rows. Delete it; this list only shrinks.`,
      );
    }
  }

  return fresh;
}

function checkArchiveAgreement({ repoRoot, contract, errors }) {
  const shared = readArchivedSemantics(repoRoot);
  if (shared === null) {
    errors.push(
      `${SEMANTICS_MODULE}: RESOURCE_LIFECYCLE_SEMANTICS no longer states what archived means. ` +
        'The archive checks are reading nothing.',
    );
    return;
  }
  for (const facet of contract.archiveFacets) {
    if (shared[facet] === undefined) {
      errors.push(
        `${SEMANTICS_MODULE}: archived says nothing about "${facet}", which ${CONTRACT_PATH} requires.`,
      );
    }
  }
  if (shared.searchable !== false || shared.aiRetrievable !== false) {
    errors.push(
      `${SEMANTICS_MODULE}: archived is declared searchable or retrievable, so nothing stops an ` +
        'archived resource reaching a search result or a model context.',
    );
  }
}

const DELETE_TARGET = /delete\s+from\s+(?:only\s+)?(?:public\s*\.\s*)?([a-z_][a-z0-9_]*)/gi;

function stringValue(node) {
  const value = unwrap(node);
  if (ts.isStringLiteralLike(value)) return value.text;
  if (ts.isIdentifier(value)) {
    const declaration = bindingOf(value);
    if (
      declaration !== null &&
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer !== undefined &&
      ts.isStringLiteralLike(unwrap(declaration.initializer))
    ) {
      return unwrap(declaration.initializer).text;
    }
  }
  return null;
}

/**
 * The table names a `delete from ${name}` can receive when `name` is a loop
 * variable over a list the module declares, or a parameter its callers in the
 * module fill with a literal. A table name the module merely spells deletes nothing.
 */
function namesBoundTo(identifier, tree) {
  const declaration = bindingOf(identifier);
  if (declaration === null) return [];
  if (ts.isParameter(declaration)) {
    const owner = declaration.parent;
    const position = owner.parameters.indexOf(declaration);
    if (!ts.isFunctionDeclaration(owner) || owner.name === undefined || position === -1) return [];
    const names = [];
    visitTree(tree, (node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        bindingOf(node.expression) === owner &&
        node.arguments[position] !== undefined
      ) {
        const name = stringValue(node.arguments[position]);
        if (name !== null) names.push(name);
      }
    });
    return names;
  }
  const loop = declaration.parent?.parent;
  if (!ts.isVariableDeclaration(declaration) || loop === undefined || !ts.isForOfStatement(loop)) {
    return [];
  }
  let key = null;
  if (ts.isObjectBindingPattern(declaration.name)) {
    const element = declaration.name.elements.find(
      (entry) => ts.isIdentifier(entry.name) && entry.name.text === identifier.text,
    );
    if (element === undefined) return [];
    key = (element.propertyName ?? element.name).text;
  } else if (!ts.isIdentifier(declaration.name)) {
    return [];
  }
  const iterated = unwrap(loop.expression);
  const list = ts.isIdentifier(iterated) ? bindingOf(iterated) : null;
  const initializer =
    list !== null && ts.isVariableDeclaration(list) && list.initializer !== undefined
      ? unwrap(list.initializer)
      : null;
  if (initializer === null || !ts.isArrayLiteralExpression(initializer)) return [];
  const names = [];
  for (const element of initializer.elements) {
    const entry = unwrap(element);
    if (key === null) {
      const name = stringValue(entry);
      if (name !== null) names.push(name);
      continue;
    }
    if (!ts.isObjectLiteralExpression(entry)) continue;
    const property = entry.properties.find(
      (candidate) =>
        ts.isPropertyAssignment(candidate) &&
        (ts.isIdentifier(candidate.name) || ts.isStringLiteralLike(candidate.name)) &&
        candidate.name.text === key,
    );
    const name = property === undefined ? null : stringValue(property.initializer);
    if (name !== null) names.push(name);
  }
  return names;
}

/** Tables a module deletes, whether it spells the name or iterates a list of them. */
export function tablesClearedBy({ repoRoot, files, tables }) {
  const cleared = new Set();
  for (const relativePath of files) {
    const source = readSource(repoRoot, relativePath);
    if (source === null) continue;
    for (const record of sqlStatementRecords(source, relativePath)) {
      for (const match of record.sql.matchAll(DELETE_TARGET)) cleared.add(match[1].toLowerCase());
    }
    const tree = parseModule(source, relativePath);
    visitTree(tree, (node) => {
      if (!ts.isTemplateExpression(node)) return true;
      node.templateSpans.forEach((span, index) => {
        const before = index === 0 ? node.head.text : node.templateSpans[index - 1].literal.text;
        const target = unwrap(span.expression);
        if (!/delete\s+from\s+(?:only\s+)?(?:public\s*\.\s*)?$/i.test(before)) return;
        if (!ts.isIdentifier(target)) return;
        for (const name of namesBoundTo(target, tree)) if (tables.has(name)) cleared.add(name);
      });
      return true;
    });
  }
  return cleared;
}

/** Everything a cascade takes with it once one of `roots` is deleted. */
export function cascadeClosure({ roots, foreignKeys }) {
  const children = new Map();
  for (const key of foreignKeys) {
    if (key.action !== 'cascade') continue;
    const entries = children.get(key.parent) ?? new Set();
    entries.add(key.child);
    children.set(key.parent, entries);
  }
  const reached = new Set(roots);
  const queue = [...roots];
  while (queue.length > 0) {
    for (const child of children.get(queue.pop()) ?? []) {
      if (reached.has(child)) continue;
      reached.add(child);
      queue.push(child);
    }
  }
  return reached;
}

function storeMembers({ store, tables }) {
  const byName = store.namePattern === undefined ? null : new RegExp(store.namePattern);
  const byColumn = store.columnPattern === undefined ? null : new RegExp(store.columnPattern);
  const members = [];
  for (const [table, columns] of tables) {
    const named = byName !== null && byName.test(table);
    const carried = byColumn !== null && [...columns].some((column) => byColumn.test(column));
    if (named || carried) members.push(table);
  }
  return members.sort();
}

/**
 * A hard delete that stops at the primary row leaves the copy that made the
 * resource findable. Each store names what clears it, and the members are
 * derived from the schema so a new one is in scope the day it is created.
 */
function checkHardDelete({ repoRoot, contract, tables, foreignKeys, errors }) {
  const stores = contract.hardDeleteStores ?? {};
  const exclusions = new Map(
    (contract.hardDeleteExclusions ?? []).map((entry) => [`${entry.table}#${entry.store}`, entry]),
  );
  const seen = new Set();

  for (const [name, store] of Object.entries(stores)) {
    if (typeof store.why !== 'string' || store.why.trim().length === 0) {
      errors.push(`${CONTRACT_PATH}: hard-delete store "${name}" carries no reason for existing.`);
    }
    const members = storeMembers({ store, tables });
    if (members.length === 0) {
      errors.push(
        `${CONTRACT_PATH}: hard-delete store "${name}" matches no table. The pattern is reading ` +
          'nothing, so the store is unguarded.',
      );
      continue;
    }

    const clearedBy = store.clearedBy ?? [];
    for (const site of clearedBy) {
      if (!exists(repoRoot, site)) {
        errors.push(
          `${CONTRACT_PATH}: hard-delete store "${name}" names ${site}, which does not exist.`,
        );
      }
    }

    const cleared = tablesClearedBy({ repoRoot, files: clearedBy, tables });
    const reached = cascadeClosure({ roots: cleared, foreignKeys });

    for (const table of members) {
      const key = `${table}#${name}`;
      if (store.retained === true) {
        if (!cleared.has(table)) continue;
        errors.push(
          `${CONTRACT_PATH}: ${table} is retained by "${name}" and ${clearedBy.join(', ')} deletes it.`,
        );
        continue;
      }
      if (reached.has(table)) continue;
      if (exclusions.has(key)) {
        seen.add(key);
        continue;
      }
      errors.push(
        `${MIGRATIONS_DIR}: ${table} belongs to the "${name}" store and no erasure path reaches it, ` +
          'directly or by cascade. A hard delete leaves it behind.',
      );
    }
  }

  for (const [key, entry] of exclusions) {
    if (typeof entry.why !== 'string' || entry.why.trim().length === 0) {
      errors.push(`${CONTRACT_PATH}: hard-delete exclusion ${key} carries no reason.`);
    }
    if (!seen.has(key)) {
      errors.push(
        `${CONTRACT_PATH}: hard-delete exclusion ${key} is now reached by erasure. Delete it; this list only shrinks.`,
      );
    }
  }
}

export function checkLifecycleSemantics(repoRoot = REPO_ROOT) {
  const errors = [];
  const contract = loadContract(repoRoot);
  const tables = readTableColumns(repoRoot);
  const foreignKeys = readForeignKeys(repoRoot);
  const marked = findMarkedTables({ tables, contract });
  const shareSurfaces = findShareSurfaces({ tables, foreignKeys });
  const files = repositoryFiles(repoRoot);
  const reads = findUnfilteredReads({ repoRoot, files, contract, marked });

  checkResourceCoverage({ contract, tables, marked, errors });
  checkRecovery({ repoRoot, contract, errors });
  checkSharing({ repoRoot, contract, shareSurfaces, errors });
  checkArchiveAgreement({ repoRoot, contract, errors });
  checkHardDelete({ repoRoot, contract, tables, foreignKeys, errors });
  const unrecorded = checkReads({ contract, reads, errors });

  return {
    errors,
    unrecorded,
    report: {
      marked: marked.size,
      resources: Object.keys(contract.resources).length,
      shareSurfaces: [...shareSurfaces.values()].reduce((total, set) => total + set.size, 0),
      exemptions: (contract.readExemptions ?? []).length,
      defects: (contract.readExemptions ?? []).filter((entry) => entry.class === 'defect').length,
      gaps: (contract.recoveryGaps ?? []).length,
      stores: Object.keys(contract.hardDeleteStores ?? {}).length,
    },
  };
}

function main() {
  const { errors, unrecorded, report } = checkLifecycleSemantics(REPO_ROOT);

  if (errors.length > 0 || unrecorded.length > 0) {
    console.error('Lifecycle semantics check failed:');
    for (const error of errors) console.error(`- ${error}`);
    for (const read of unrecorded) {
      console.error(
        `- ${read.file}: reads ${read.table} without naming its withdrawal marker, so a deleted or ` +
          'archived row reaches this caller. Filter it, or record the read and why.',
      );
    }
    process.exit(1);
  }

  console.log(
    `check-lifecycle-semantics: OK (${report.marked} withdrawable tables, ${report.resources} declared, ` +
      `${report.shareSurfaces} share surfaces, ${report.exemptions} recorded reads of which ` +
      `${report.defects} are defects, ${report.gaps} recovery gap(s), ${report.stores} hard-delete stores)`,
  );
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
