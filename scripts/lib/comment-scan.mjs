import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { GIT_MAX_BUFFER } from './git-output.mjs';

export const REPO_ROOT = process.cwd();

export const REPO_ROOTS = [
  'apps',
  'packages',
  'crates',
  'services',
  'scripts',
  'docs',
  'tools',
  'infrastructure',
  'examples',
  '.github',
  '.claude',
];

export const REFERENCE_EXTENSIONS = [
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'rs',
  'md',
  'json',
  'toml',
  'sql',
  'yaml',
  'yml',
  'sh',
  'py',
  'css',
];

const SLASH_COMMENT_LANGS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.rs']);

// A `/*` or `//` inside a string or a regular expression starts no comment, and only the syntax
// tree tells them apart, so these languages read comments from token trivia. Rust has no such
// parse here and keeps the line scan.
const SYNTAX_COMMENT_LANGS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

const HASH_COMMENT_LANGS = new Set(['.toml']);

export function workspaceFiles() {
  const output = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  });
  return [...new Set(output.split('\0').filter(Boolean))].filter((file) =>
    fs.existsSync(path.join(REPO_ROOT, file)),
  );
}

export function readText(relativePath) {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
}

export function extractComments(source, extension) {
  if (HASH_COMMENT_LANGS.has(extension)) {
    return extractHashComments(source);
  }
  if (!SLASH_COMMENT_LANGS.has(extension)) {
    return [];
  }

  if (SYNTAX_COMMENT_LANGS.has(extension)) {
    return extractSyntaxComments(source, extension);
  }

  const out = [];
  const lines = source.split('\n');
  let inBlock = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    let buffer = '';
    let column = 0;

    while (column < line.length) {
      if (inBlock) {
        const end = line.indexOf('*/', column);
        if (end === -1) {
          buffer += line.slice(column);
          column = line.length;
        } else {
          buffer += line.slice(column, end);
          column = end + 2;
          inBlock = false;
        }
        continue;
      }

      const lineStart = line.indexOf('//', column);
      const blockStart = line.indexOf('/*', column);

      const lineIsUrl = lineStart > 0 && line[lineStart - 1] === ':';

      if (lineStart !== -1 && !lineIsUrl && (blockStart === -1 || lineStart < blockStart)) {
        buffer += line.slice(lineStart + 2);
        column = line.length;
        continue;
      }
      if (blockStart !== -1) {
        column = blockStart + 2;
        inBlock = true;
        continue;
      }
      if (lineIsUrl) {
        column = lineStart + 2;
        continue;
      }
      break;
    }

    if (buffer.trim()) {
      out.push({ line: i + 1, text: buffer });
    }
  }

  return out;
}

function extractSyntaxComments(source, extension) {
  const ts = typescript();
  const sourceFile = parseSource(source, `source${extension}`);
  const text = sourceFile.text;
  const ranges = new Map();
  const collect = (position) => {
    for (const range of [
      ...(ts.getLeadingCommentRanges(text, position) ?? []),
      ...(ts.getTrailingCommentRanges(text, position) ?? []),
    ]) {
      ranges.set(range.pos, range.end);
    }
  };
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.JsxText) return;
    collect(node.pos);
    collect(node.end);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  collect(sourceFile.endOfFileToken.pos);

  const byLine = new Map();
  for (const [pos, end] of [...ranges].sort((left, right) => left[0] - right[0])) {
    const isBlock = text.startsWith('/*', pos);
    const body = text.slice(pos + 2, isBlock ? Math.max(pos + 2, end - 2) : end);
    let line = sourceFile.getLineAndCharacterOfPosition(pos).line + 1;
    for (const piece of body.split('\n')) {
      byLine.set(line, (byLine.get(line) ?? '') + piece);
      line += 1;
    }
  }
  return [...byLine]
    .filter(([, buffer]) => buffer.trim())
    .map(([line, buffer]) => ({ line, text: buffer }));
}

function extractHashComments(source) {
  const out = [];
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const hash = lines[i].indexOf('#');
    if (hash === -1) continue;
    const before = lines[i].slice(0, hash);
    const quotes = (before.match(/"/g) ?? []).length;
    if (quotes % 2 === 1) continue;
    const text = lines[i].slice(hash + 1);
    if (text.trim()) out.push({ line: i + 1, text });
  }
  return out;
}

export function markdownProseLines(source) {
  const out = [];
  const lines = source.split('\n');
  let fence = null;
  for (let i = 0; i < lines.length; i += 1) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (fence !== null) {
      if (
        marker &&
        marker[1][0] === fence.character &&
        marker[1].length >= fence.length &&
        marker[2].trim() === ''
      ) {
        fence = null;
      }
      continue;
    }
    if (marker && (marker[1][0] !== '`' || !marker[2].includes('`'))) {
      fence = { character: marker[1][0], length: marker[1].length };
      continue;
    }
    out.push({ line: i + 1, text: lines[i] });
  }
  return out;
}

export function buildPathIndex(files) {
  const exact = new Set(files);
  const directories = new Set();
  const suffixes = new Map();

  for (const file of files) {
    const segments = file.split('/');
    for (let i = 1; i < segments.length; i += 1) {
      directories.add(segments.slice(0, i).join('/'));
    }
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const suffix = segments.slice(i).join('/');
      if (!suffixes.has(suffix)) suffixes.set(suffix, []);
      suffixes.get(suffix).push(file);
    }
  }

  return { exact, directories, suffixes };
}

export function resolveReference(reference, fromFile, index, { allowDirectory = false } = {}) {
  const clean = reference.replace(/^\.\//, '').replace(/\/+$/, '');
  if (!clean) return true;

  if (index.exact.has(clean)) return true;
  if (allowDirectory && index.directories.has(clean)) return true;

  const segments = fromFile.split('/');
  for (let i = segments.length - 1; i > 0; i -= 1) {
    const candidate = `${segments.slice(0, i).join('/')}/${clean}`;
    if (index.exact.has(candidate)) return true;
    if (allowDirectory && index.directories.has(candidate)) return true;
  }

  // A reference names exactly one file: at the root, or under a directory the
  // citing file sits in. A same-named file anywhere else (an archive, an
  // example, another package) is a different file and cannot stand in for a
  // missing one, so `index.suffixes` grants no credit here.
  return false;
}

export function extensionOf(relativePath) {
  return path.extname(relativePath).toLowerCase();
}

// Source-kind helpers. A guard that credits a declaration, a call or a member
// has to read it from the syntax tree: text inside a comment, a string or an
// unused declaration is not a control. TypeScript loads on first use so the
// comment-only importers of this module do not pay for it.
const requireFromHere = createRequire(import.meta.url);
let typescriptModule = null;

export function typescript() {
  typescriptModule ??= requireFromHere('typescript');
  return typescriptModule;
}

/** A syntax-only parse (no type checking) with parent pointers set. */
export function parseSource(source, fileName = 'source.ts') {
  const ts = typescript();
  const extension = path.extname(fileName).toLowerCase();
  const kind =
    extension === '.tsx'
      ? ts.ScriptKind.TSX
      : extension === '.jsx'
        ? ts.ScriptKind.JSX
        : ['.js', '.mjs', '.cjs'].includes(extension)
          ? ts.ScriptKind.JS
          : ts.ScriptKind.TS;
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
}

/** Every comment in a parsed file as `{ pos, end }`, read from token trivia. */
export function commentRanges(sourceFile) {
  const ts = typescript();
  const text = sourceFile.text;
  const ranges = new Map();
  const visit = (node) => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) {
      return;
    }
    if (node.kind === ts.SyntaxKind.JsxText) return;
    const children = node.getChildren(sourceFile);
    if (children.length === 0) {
      // Leading ranges skip a comment on the line `pos` starts on; trailing
      // ranges are exactly that comment, so together they cover the trivia.
      for (const range of [
        ...(ts.getTrailingCommentRanges(text, node.pos) ?? []),
        ...(ts.getLeadingCommentRanges(text, node.pos) ?? []),
      ]) {
        ranges.set(range.pos, range.end);
      }
      return;
    }
    for (const child of children) visit(child);
  };
  visit(sourceFile);
  return [...ranges]
    .map(([pos, end]) => ({ pos, end }))
    .sort((left, right) => left.pos - right.pos);
}

/**
 * The source with every comment blanked to spaces, newlines and offsets kept,
 * so a line number or an index into it still points at the original.
 */
export function codeOnly(source, fileName = 'source.ts') {
  const sourceFile = typeof source === 'string' ? parseSource(source, fileName) : source;
  const text = sourceFile.text;
  let out = '';
  let cursor = 0;
  for (const { pos, end } of commentRanges(sourceFile)) {
    out += text.slice(cursor, pos) + text.slice(pos, end).replace(/[^\n]/g, ' ');
    cursor = end;
  }
  return out + text.slice(cursor);
}

/** The text of a string or substitution-free template literal, else null. */
export function literalText(node) {
  const ts = typescript();
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

/** An identifier or literal property name; a computed name is null. */
export function propertyNameText(name) {
  const ts = typescript();
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name)) return name.text;
  if (ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  if (ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  return null;
}

/**
 * The value under `as const`, `satisfies`, parentheses, `Object.freeze(...)`
 * and `new Set(...)`, which add no members of their own.
 */
export function unwrapExpression(node) {
  const ts = typescript();
  let current = node;
  for (;;) {
    if (!current) return current;
    if (
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isParenthesizedExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isNonNullExpression(current)
    ) {
      current = current.expression;
      continue;
    }
    if (
      ts.isCallExpression(current) &&
      ts.isPropertyAccessExpression(current.expression) &&
      ts.isIdentifier(current.expression.expression) &&
      current.expression.expression.text === 'Object' &&
      current.expression.name.text === 'freeze' &&
      current.arguments.length === 1
    ) {
      current = current.arguments[0];
      continue;
    }
    if (
      ts.isNewExpression(current) &&
      ts.isIdentifier(current.expression) &&
      current.expression.text === 'Set' &&
      current.arguments?.length === 1
    ) {
      current = current.arguments[0];
      continue;
    }
    return current;
  }
}

function hasExportModifier(node) {
  const ts = typescript();
  return (ts.getModifiers?.(node) ?? node.modifiers ?? []).some(
    (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
  );
}

/**
 * Top-level declarations by name: `{ node, kind, exported, initializer }`.
 * Kinds are `const`, `let`, `var`, `function`, `class`, `interface`, `type`
 * and `enum`. A name exported by `export { name }` is marked exported.
 */
export function topLevelDeclarations(sourceFile) {
  const ts = typescript();
  const declarations = new Map();
  const reExported = new Set();
  for (const statement of sourceFile.statements) {
    const exported = hasExportModifier(statement);
    if (ts.isVariableStatement(statement)) {
      const flags = statement.declarationList.flags;
      const kind = flags & ts.NodeFlags.Const ? 'const' : flags & ts.NodeFlags.Let ? 'let' : 'var';
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        declarations.set(declaration.name.text, {
          node: declaration,
          kind,
          exported,
          initializer: declaration.initializer ?? null,
        });
      }
      continue;
    }
    const named = [
      [ts.isFunctionDeclaration, 'function'],
      [ts.isClassDeclaration, 'class'],
      [ts.isInterfaceDeclaration, 'interface'],
      [ts.isTypeAliasDeclaration, 'type'],
      [ts.isEnumDeclaration, 'enum'],
    ].find(([is]) => is(statement));
    if (named && statement.name) {
      const name = statement.name.text;
      const previous = declarations.get(name);
      // Overloads and declaration merging: any exported signature exports the name.
      declarations.set(name, {
        node: previous?.node ?? statement,
        kind: named[1],
        exported: exported || Boolean(previous?.exported),
        initializer: null,
        body: statement.body ?? previous?.body ?? null,
      });
      continue;
    }
    if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        reExported.add((element.propertyName ?? element.name).text);
      }
    }
  }
  for (const name of reExported) {
    const declaration = declarations.get(name);
    if (declaration) declaration.exported = true;
  }
  return declarations;
}

/** Calls `visit(node)` for every node in the tree, depth first. */
export function walkNodes(node, visit) {
  const ts = typescript();
  visit(node);
  ts.forEachChild(node, (child) => walkNodes(child, visit));
}

/**
 * Whether an identifier reads a binding: a declaration name, a property key, a
 * member name or an import or export specifier is not a read.
 */
export function isIdentifierUse(node) {
  const ts = typescript();
  if (!ts.isIdentifier(node)) return false;
  const parent = node.parent;
  if (!parent) return false;
  if (
    (ts.isVariableDeclaration(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isFunctionExpression(parent) ||
      ts.isClassDeclaration(parent) ||
      ts.isInterfaceDeclaration(parent) ||
      ts.isTypeAliasDeclaration(parent) ||
      ts.isEnumDeclaration(parent) ||
      ts.isParameter(parent) ||
      ts.isBindingElement(parent) ||
      ts.isImportSpecifier(parent) ||
      ts.isImportClause(parent) ||
      ts.isNamespaceImport(parent) ||
      ts.isExportSpecifier(parent) ||
      ts.isPropertyAssignment(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isEnumMember(parent)) &&
    parent.name === node
  ) {
    return false;
  }
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if (ts.isQualifiedName(parent) && parent.right === node) return false;
  return true;
}
