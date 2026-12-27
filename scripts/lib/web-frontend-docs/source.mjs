/**
 * Reads the workspace the way the web frontend documents need it: files, syntax trees, what an
 * import points at, and the value of a constant. Syntax only; no type is checked and nothing is run.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { GIT_MAX_BUFFER } from '../git-output.mjs';

const EXTENSIONS = ['.ts', '.tsx', '.mts', '.js', '.mjs'];
const WEB = 'apps/web';
const WEB_ALIASES = [
  ['@/', `${WEB}/`],
  ['@features/', `${WEB}/features/`],
  ['@shared/', `${WEB}/shared/`],
];
const MAX_HOPS = 12;

const TEST_PATH =
  /(?:^|\/)(?:__tests__|__mocks__|__fixtures__|test|tests|e2e)\/|\.(?:test|spec|bench|stories)\.[cm]?[jt]sx?$/;

export function isTestPath(file) {
  return TEST_PATH.test(file);
}

function listFiles(root) {
  const inGit = fs.existsSync(path.join(root, '.git'));
  if (!inGit) {
    return fs
      .readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.parentPath.includes('node_modules'))
      .map((entry) =>
        path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
      );
  }
  const output = execFileSync(
    'git',
    ['ls-files', '-co', '--exclude-standard', '-z', '--', 'apps', 'packages', 'docs'],
    { cwd: root, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER },
  );
  return [...new Set(output.split('\0').filter(Boolean))].filter((file) =>
    fs.existsSync(path.join(root, file)),
  );
}

export function collapse(text) {
  return text.replace(/\s+/g, ' ').trim();
}

export class Workspace {
  constructor(root) {
    this.root = root;
    this.files = new Set(listFiles(root).sort());
    this.texts = new Map();
    this.trees = new Map();
    this.exportCache = new Map();
    this.packages = this.readPackages();
  }

  has(file) {
    return this.files.has(file);
  }

  list(prefix, pattern) {
    return [...this.files].filter((file) => file.startsWith(prefix) && pattern.test(file));
  }

  read(file) {
    if (!this.texts.has(file)) {
      this.texts.set(file, fs.readFileSync(path.join(this.root, file), 'utf8'));
    }
    return this.texts.get(file);
  }

  tree(file) {
    if (!this.trees.has(file)) {
      this.trees.set(
        file,
        ts.createSourceFile(
          file,
          this.read(file),
          ts.ScriptTarget.Latest,
          true,
          file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
        ),
      );
    }
    return this.trees.get(file);
  }

  readPackages() {
    const packages = new Map();
    for (const file of this.list('packages/', /^packages\/[^/]+\/[^/]+\/package\.json$/)) {
      const manifest = JSON.parse(this.read(file));
      packages.set(manifest.name, { dir: path.posix.dirname(file), manifest });
    }
    return packages;
  }

  withExtension(base) {
    if (this.files.has(base)) return base;
    for (const extension of EXTENSIONS) {
      if (this.files.has(base + extension)) return base + extension;
    }
    for (const extension of EXTENSIONS) {
      if (this.files.has(`${base}/index${extension}`)) return `${base}/index${extension}`;
    }
    // A TypeScript file is imported under the name it has after the build.
    const source = base.replace(/\.m?jsx?$/, '');
    return source === base ? null : this.withExtension(source);
  }

  /** The repository file an import points at, or null for an outside package. */
  resolve(from, specifier) {
    if (specifier.startsWith('.')) {
      return this.withExtension(
        path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier)),
      );
    }
    if (from.startsWith(`${WEB}/`)) {
      for (const [alias, target] of WEB_ALIASES) {
        if (specifier.startsWith(alias)) {
          return this.withExtension(target + specifier.slice(alias.length));
        }
      }
    }
    if (!specifier.startsWith('@agiworkforce/')) return null;
    const [scope, name, ...rest] = specifier.split('/');
    const known = this.packages.get(`${scope}/${name}`);
    if (!known) return null;
    const key = rest.length === 0 ? '.' : `./${rest.join('/')}`;
    const target = exportTarget(known.manifest, key);
    return target ? this.withExtension(path.posix.join(known.dir, target)) : null;
  }

  /** What a file imports, by local name: where it comes from and under which name. */
  imports(file) {
    const found = new Map();
    for (const statement of this.tree(file).statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
      const specifier = statement.moduleSpecifier.text;
      const clause = statement.importClause;
      if (clause.name) found.set(clause.name.text, { specifier, name: 'default' });
      const bindings = clause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) {
        found.set(bindings.name.text, { specifier, name: '*' });
      } else if (bindings) {
        for (const element of bindings.elements) {
          found.set(element.name.text, {
            specifier,
            name: (element.propertyName ?? element.name).text,
          });
        }
      }
    }
    return found;
  }

  /** The declaration of a name in the file's own top level, exported or not. */
  declaration(file, name) {
    return this.exportsOf(file).declarations.get(name) ?? null;
  }

  exportsOf(file) {
    if (this.exportCache.has(file)) return this.exportCache.get(file);
    const result = { declarations: new Map(), named: new Map(), stars: [] };
    this.exportCache.set(file, result);
    for (const statement of this.tree(file).statements) {
      const flags = ts.canHaveModifiers(statement) ? (ts.getModifiers(statement) ?? []) : [];
      const exported = flags.some((flag) => flag.kind === ts.SyntaxKind.ExportKeyword);
      const isDefault = flags.some((flag) => flag.kind === ts.SyntaxKind.DefaultKeyword);
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (!ts.isIdentifier(declaration.name)) continue;
          result.declarations.set(declaration.name.text, declaration);
          if (exported) result.named.set(declaration.name.text, { local: declaration.name.text });
        }
      } else if (
        ts.isFunctionDeclaration(statement) ||
        ts.isClassDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement) ||
        ts.isEnumDeclaration(statement)
      ) {
        const name = statement.name?.text ?? 'default';
        result.declarations.set(name, statement);
        if (exported) result.named.set(isDefault ? 'default' : name, { local: name });
      } else if (ts.isExportAssignment(statement)) {
        const target = statement.expression;
        if (ts.isIdentifier(target)) result.named.set('default', { local: target.text });
        else {
          result.declarations.set('default', target);
          result.named.set('default', { local: 'default' });
        }
      } else if (ts.isExportDeclaration(statement)) {
        const specifier = statement.moduleSpecifier?.text;
        if (!statement.exportClause) {
          if (specifier) result.stars.push(specifier);
        } else if (ts.isNamedExports(statement.exportClause)) {
          for (const element of statement.exportClause.elements) {
            const local = (element.propertyName ?? element.name).text;
            result.named.set(element.name.text, specifier ? { specifier, local } : { local });
          }
        }
      }
    }
    return result;
  }

  /** Follows re-exports to the file that declares a name. */
  origin(file, name, hops = 0) {
    if (!file || hops > MAX_HOPS || !/\.[cm]?[jt]sx?$/.test(file)) return null;
    const { declarations, named, stars } = this.exportsOf(file);
    const entry = named.get(name);
    if (entry?.specifier) {
      return this.origin(this.resolve(file, entry.specifier), entry.local, hops + 1);
    }
    if (entry) {
      if (declarations.has(entry.local)) return { file, name: entry.local };
      const imported = this.imports(file).get(entry.local);
      if (!imported) return null;
      return this.origin(this.resolve(file, imported.specifier), imported.name, hops + 1);
    }
    if (name === 'default') return null;
    for (const specifier of stars) {
      const found = this.origin(this.resolve(file, specifier), name, hops + 1);
      if (found) return found;
    }
    return null;
  }

  /** The declaration a local name stands for, in this file or in the one it is imported from. */
  lookup(file, name) {
    const own = this.declaration(file, name);
    if (own) return { file, name, node: own };
    const imported = this.imports(file).get(name);
    if (!imported || imported.name === '*') return null;
    const origin = this.origin(this.resolve(file, imported.specifier), imported.name);
    if (!origin) return null;
    return { ...origin, node: this.declaration(origin.file, origin.name) };
  }

  /** The text a constant expression has, or null when it is only known when the page runs. */
  constantText(file, node, hops = 0) {
    if (!node || hops > MAX_HOPS) return null;
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
      return this.constantText(file, node.expression, hops + 1);
    }
    if (ts.isTemplateExpression(node)) {
      let text = node.head.text;
      for (const span of node.templateSpans) {
        const part = this.constantText(file, span.expression, hops + 1);
        if (part === null) return null;
        text += part + span.literal.text;
      }
      return text;
    }
    if (ts.isIdentifier(node)) {
      const found = this.lookup(file, node.text);
      if (!found?.node || !ts.isVariableDeclaration(found.node)) return null;
      return this.constantText(found.file, found.node.initializer, hops + 1);
    }
    if (ts.isPropertyAccessExpression(node)) {
      const found = this.constantMember(file, node, hops + 1);
      return found ? this.constantText(found.file, found.node, hops + 1) : null;
    }
    return null;
  }

  constantMember(file, node, hops) {
    if (hops > MAX_HOPS) return null;
    let holder = null;
    if (ts.isIdentifier(node.expression)) {
      const found = this.lookup(file, node.expression.text);
      if (found?.node && ts.isVariableDeclaration(found.node)) {
        holder = { file: found.file, node: found.node.initializer };
      }
    } else if (ts.isPropertyAccessExpression(node.expression)) {
      holder = this.constantMember(file, node.expression, hops + 1);
    }
    let value = holder?.node;
    while (value && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value))) {
      value = value.expression;
    }
    if (!value || !ts.isObjectLiteralExpression(value)) return null;
    const property = value.properties.find(
      (entry) => ts.isPropertyAssignment(entry) && propertyName(entry.name) === node.name.text,
    );
    return property ? { file: holder.file, node: property.initializer } : null;
  }
}

function exportTarget(manifest, key) {
  const entry = manifest.exports?.[key];
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object') {
    for (const condition of ['import', 'default', 'types']) {
      if (typeof entry[condition] === 'string') return entry[condition];
    }
  }
  return key === '.' ? (manifest.main ?? null) : null;
}

export function propertyName(node) {
  return node &&
    (ts.isIdentifier(node) || ts.isStringLiteralLike(node) || ts.isNumericLiteral(node))
    ? node.text
    : null;
}

/** The first sentence of the comment directly above a declaration, or null. */
export function leadingSentence(tree, node) {
  const text = tree.text;
  const ranges = ts.getLeadingCommentRanges(text, node.getFullStart()) ?? [];
  const last = ranges.at(-1);
  if (!last) return null;
  // A blank line between the comment and the declaration means it describes the file, not this.
  if (/\n\s*\n/.test(text.slice(last.end, node.getStart(tree)))) return null;
  const block =
    last.kind === ts.SyntaxKind.MultiLineCommentTrivia
      ? [last]
      : ranges.filter(
          (range, index) =>
            range.kind === ts.SyntaxKind.SingleLineCommentTrivia &&
            !/\n\s*\n/.test(text.slice(range.end, ranges[index + 1]?.pos ?? range.end)),
        );
  const words = collapse(
    block
      .map((range) =>
        text
          .slice(range.pos, range.end)
          .replace(/^\/\*+|\*+\/$/g, '')
          .replace(/^\s*(?:\*|\/\/+)[ \t]?/gm, ''),
      )
      .join('\n')
      .replace(/@\w+[\s\S]*$/, ''),
  );
  if (!words || /^(?:eslint|ts-|prettier|biome|#|─|-{3}|={3})/.test(words)) return null;
  const sentence = /^.*?[.!?](?=\s|$)/.exec(words)?.[0] ?? words;
  return sentence;
}
