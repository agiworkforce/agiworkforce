#!/usr/bin/env node
/**
 * Every operation that changes the state of a key or a stored secret has a
 * production caller.
 *
 * Reachability is normally asked of a whole module, and a module answers yes as
 * soon as anything imports any one of its exports. A key lifecycle lives inside
 * such a module: `organizationKeyRing` is imported all over the app, so the file
 * is reachable, while `rotateOrganizationKey` next to it has never been called
 * by anything but its own test. The rotation exists, is tested, and cannot be
 * performed. So the question is asked one export at a time.
 *
 * The subjects are enumerated from the file tree: every module that handles key
 * material, meaning it imports the envelope or the customer-key module, plus
 * everything under the crypto directory itself.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const BASELINE_PATH = 'scripts/config/security-key-lifecycle-baseline.json';
const REGISTRY_PATH = 'apps/web/lib/crypto/connector-secret-reseal.ts';
const WORKSPACE_RING_CALL = 'organizationKeyRing(';
const SEAL_CALL = 'sealEnvelope(';
const SCAN_ROOTS = ['apps/web', 'packages', 'scripts'];
const CRYPTO_DIR = 'apps/web/lib/crypto/';
const SKIPPED_DIRS = new Set([
  'node_modules',
  '.next',
  'dist',
  'build',
  'target',
  'coverage',
  '__mocks__',
  'e2e',
]);

/** A module that imports one of these handles key material by definition. */
const KEY_MATERIAL_IMPORT =
  /from\s+['"](?:@\/lib\/crypto\/(?:envelope|cmek)|\.{1,2}(?:\/crypto)?\/(?:envelope|cmek))['"]/;

/**
 * The verbs that move a key or a sealed value from one state to another. A
 * reader is not here: reading is what the rest of the app already does, and a
 * reader nobody calls costs nothing. A writer nobody calls is a control the
 * product claims and cannot perform.
 */
const LIFECYCLE_VERBS = new Set([
  'provision',
  'rotate',
  'revoke',
  'replace',
  'retire',
  'rewrap',
  'reseal',
  'reencrypt',
  'preload',
  'unseal',
  'destroy',
  'purge',
]);

/** `run` carries no meaning of its own, so it hands the question to what follows. */
const NEUTRAL_PREFIXES = new Set(['run', 'perform', 'execute', 'start', 'begin']);

const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '.mjs', '.js', '/index.ts', '/index.tsx'];

export function isLifecycleOperation(name) {
  const words = name.split(/(?=[A-Z])/).map((word) => word.toLowerCase());
  const [first, ...rest] = words;
  if (LIFECYCLE_VERBS.has(first)) return true;
  return NEUTRAL_PREFIXES.has(first) && rest.some((word) => LIFECYCLE_VERBS.has(word));
}

function isTestPath(file) {
  return (
    /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file) || file.includes(`${path.sep}__tests__${path.sep}`)
  );
}

function sourceFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      sourceFiles(full, out);
      continue;
    }
    if (/\.(?:ts|tsx|mjs|js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function relative(file) {
  return path.relative(scanRoot, file).split(path.sep).join('/');
}

function parse(source, name = 'module.tsx') {
  return ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function modifiers(node) {
  return ts.canHaveModifiers(node) ? (ts.getModifiers(node) ?? []) : [];
}

function hasModifier(node, kind) {
  return modifiers(node).some((modifier) => modifier.kind === kind);
}

/**
 * Every binding the module exports, by the name an importer asks for and the
 * name the module declares it under: declarations at any indentation, export
 * lists with or without an alias, and the default export.
 */
export function exportedBindings(source) {
  const bindings = [];
  for (const statement of parse(source).statements) {
    const exported = hasModifier(statement, ts.SyntaxKind.ExportKeyword);
    const isDefault = hasModifier(statement, ts.SyntaxKind.DefaultKeyword);
    if (ts.isFunctionDeclaration(statement) && exported && statement.name) {
      const local = statement.name.text;
      bindings.push({ exported: isDefault ? 'default' : local, local });
    } else if (ts.isVariableStatement(statement) && exported) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) {
          bindings.push({ exported: declaration.name.text, local: declaration.name.text });
        }
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      !statement.isTypeOnly &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        if (element.isTypeOnly) continue;
        bindings.push({
          exported: element.name.text,
          local: (element.propertyName ?? element.name).text,
        });
      }
    } else if (ts.isExportAssignment(statement) && ts.isIdentifier(statement.expression)) {
      bindings.push({ exported: 'default', local: statement.expression.text });
    }
  }
  return bindings;
}

function operationName(binding) {
  return binding.exported === 'default' ? binding.local : binding.exported;
}

export function lifecycleBindings(source) {
  return exportedBindings(source).filter(
    (binding) =>
      isLifecycleOperation(binding.exported === 'default' ? binding.local : binding.exported) ||
      isLifecycleOperation(binding.local),
  );
}

export function lifecycleExports(source) {
  return lifecycleBindings(source).map(operationName);
}

function resolvesTo(specifier, fromRel, targetRel) {
  const base = specifier.startsWith('@/')
    ? path.posix.join('apps/web', specifier.slice(2))
    : specifier.startsWith('.')
      ? path.posix.join(path.posix.dirname(fromRel), specifier)
      : null;
  if (base === null) return false;
  return RESOLVE_SUFFIXES.some((suffix) => `${base}${suffix}` === targetRel);
}

function unwrap(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAwaitExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

function dynamicImportSpecifier(node) {
  const inner = unwrap(node);
  if (
    inner &&
    ts.isCallExpression(inner) &&
    inner.expression.kind === ts.SyntaxKind.ImportKeyword &&
    inner.arguments.length > 0 &&
    ts.isStringLiteralLike(inner.arguments[0])
  ) {
    return inner.arguments[0].text;
  }
  return null;
}

/**
 * True when `callerSource` binds the subject's export through an import of the
 * subject module and then calls it, or hands it to a call as a value. A comment,
 * a string, an unused import, `void name` and a same-named function imported
 * from somewhere else are none of these.
 */
export function invokesExport(callerRel, callerSource, subjectRel, exported) {
  const tree = parse(callerSource, callerRel);
  const locals = new Set();
  const namespaces = new Set();
  const bindImport = (clause) => {
    if (!clause || clause.isTypeOnly) return;
    if (clause.name && exported === 'default') locals.add(clause.name.text);
    const named = clause.namedBindings;
    if (!named) return;
    if (ts.isNamespaceImport(named)) namespaces.add(named.name.text);
    else {
      for (const element of named.elements) {
        if (!element.isTypeOnly && (element.propertyName ?? element.name).text === exported) {
          locals.add(element.name.text);
        }
      }
    }
  };
  const visitBindings = (node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      resolvesTo(node.moduleSpecifier.text, callerRel, subjectRel)
    ) {
      bindImport(node.importClause);
    } else if (ts.isVariableDeclaration(node) && node.initializer) {
      const specifier = dynamicImportSpecifier(node.initializer);
      if (specifier !== null && resolvesTo(specifier, callerRel, subjectRel)) {
        if (ts.isObjectBindingPattern(node.name)) {
          for (const element of node.name.elements) {
            const asked = element.propertyName ?? element.name;
            if (
              ts.isIdentifier(asked) &&
              asked.text === exported &&
              ts.isIdentifier(element.name)
            ) {
              locals.add(element.name.text);
            }
          }
        } else if (ts.isIdentifier(node.name)) {
          namespaces.add(node.name.text);
        }
      }
    }
    ts.forEachChild(node, visitBindings);
  };
  visitBindings(tree);
  if (locals.size === 0 && namespaces.size === 0) return false;

  const isSubject = (node) => {
    const inner = unwrap(node);
    if (!inner) return false;
    if (ts.isIdentifier(inner)) return locals.has(inner.text);
    if (ts.isPropertyAccessExpression(inner)) {
      const owner = unwrap(inner.expression);
      return (
        inner.name.text === exported &&
        Boolean(owner) &&
        ts.isIdentifier(owner) &&
        namespaces.has(owner.text)
      );
    }
    return false;
  };
  let invoked = false;
  const visitUses = (node) => {
    if (invoked) return;
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      if (isSubject(node.expression) || (node.arguments ?? []).some(isSubject)) {
        invoked = true;
        return;
      }
    }
    ts.forEachChild(node, visitUses);
  };
  visitUses(tree);
  return invoked;
}

export function handlesKeyMaterial(rel, source) {
  return rel.startsWith(CRYPTO_DIR) || KEY_MATERIAL_IMPORT.test(source);
}

/**
 * The registry a rotation walks, read back from the module that declares it
 * rather than restated here.
 */
export function readWorkspaceSealedStores(source) {
  const block =
    /WORKSPACE_SEALED_STORES:\s*readonly WorkspaceSealedStore\[\]\s*=\s*\[([\s\S]*?)\n\];/.exec(
      source,
    );
  if (block === null) return [];
  const stores = [];
  for (const entry of block[1].split(/\}\s*,/)) {
    const module = /module:\s*'([^']+)'/.exec(entry);
    const table = /table:\s*'([^']+)'/.exec(entry);
    const column = /column:\s*'([^']+)'/.exec(entry);
    const contextPrefix = /contextPrefix:\s*'([^']+)'/.exec(entry);
    if (!module || !table || !column || !contextPrefix) continue;
    stores.push({
      module: module[1],
      table: table[1],
      column: column[1],
      contextPrefix: contextPrefix[1],
    });
  }
  return stores;
}

/**
 * A column sealed under a workspace's ring that the registry does not name
 * stays sealed under a version the retirement then drops. So the modules are
 * enumerated from the tree and the registry has to account for every one.
 */
function normalizeTable(table) {
  return table.toLowerCase().replace(/^public\./, '');
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The text of a string or template, with each substitution as a placeholder. */
function literalText(node) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((span) => `$\{}${span.literal.text}`).join('');
  }
  return null;
}

/**
 * What a sealing module actually does with the registry's fields: the SQL it
 * hands to a call, and the context its sealEnvelope calls seal under, followed
 * through a local helper that returns the context. Comments and strings that no
 * call receives are not read.
 */
export function sealingEvidence(source) {
  const tree = parse(source);
  const sqlArguments = [];
  const returnedText = new Map();
  for (const statement of tree.statements) {
    const fn = ts.isFunctionDeclaration(statement)
      ? statement
      : ts.isVariableStatement(statement)
        ? statement.declarationList.declarations
            .map((declaration) => declaration.initializer)
            .find((init) => init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)))
        : null;
    const name = ts.isFunctionDeclaration(statement)
      ? statement.name?.text
      : ts.isVariableStatement(statement)
        ? statement.declarationList.declarations[0]?.name?.text
        : null;
    if (!fn || !name || !fn.body) continue;
    const texts = [];
    if (!ts.isBlock(fn.body)) {
      const text = literalText(unwrap(fn.body));
      if (text !== null) texts.push(text);
    } else {
      const visit = (node) => {
        if (ts.isFunctionLike(node)) return;
        if (ts.isReturnStatement(node) && node.expression) {
          const text = literalText(unwrap(node.expression));
          if (text !== null) texts.push(text);
        }
        ts.forEachChild(node, visit);
      };
      ts.forEachChild(fn.body, visit);
    }
    if (texts.length > 0) returnedText.set(name, texts);
  }
  const contexts = [];
  const contextTexts = (node) => {
    const inner = unwrap(node);
    if (!inner) return [];
    const text = literalText(inner);
    if (text !== null) return [text];
    if (ts.isCallExpression(inner) && ts.isIdentifier(inner.expression)) {
      return returnedText.get(inner.expression.text) ?? [];
    }
    return [];
  };
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression);
      const calleeName = callee && ts.isIdentifier(callee) ? callee.text : null;
      if (calleeName === 'sealEnvelope' && node.arguments.length >= 4) {
        contexts.push(...contextTexts(node.arguments[3]));
      }
      for (const argument of node.arguments) {
        const text = literalText(unwrap(argument) ?? argument);
        if (text !== null) sqlArguments.push(text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return { sqlArguments, contexts };
}

function writesColumn(sql, table, column) {
  const tableName = `(?:public\\.)?${escapeRegExp(normalizeTable(table))}`;
  const col = `\\b${escapeRegExp(column.toLowerCase())}\\b`;
  const lower = sql.toLowerCase();
  const insert = new RegExp(`\\binsert\\s+into\\s+${tableName}\\s*\\(([^)]*)\\)`).exec(lower);
  if (insert && new RegExp(col).test(insert[1])) return true;
  const update = new RegExp(`\\bupdate\\s+${tableName}\\s+set\\b([\\s\\S]*)`).exec(lower);
  return Boolean(update && new RegExp(`${col}\\s*=`).test(update[1]));
}

function writesTable(sql, table) {
  const tableName = `(?:public\\.)?${escapeRegExp(normalizeTable(table))}\\b`;
  return new RegExp(`\\b(?:insert\\s+into|update)\\s+${tableName}`).test(sql.toLowerCase());
}

/**
 * A column sealed under a workspace's ring that the registry does not name
 * stays sealed under a version the retirement then drops. So the modules are
 * enumerated from the tree and the registry has to account for every one.
 */
function workspaceSealFailures(sealingModules, stores, sourceOf) {
  const failures = [];
  const named = new Set(stores.map((store) => store.module));
  for (const rel of sealingModules) {
    if (named.has(rel)) continue;
    failures.push(
      `${rel} seals a value under a workspace key ring and no entry in ${REGISTRY_PATH} names ` +
        `it. A rotation would leave that column sealed under the version it then retires.`,
    );
  }
  for (const store of stores) {
    const source = sourceOf(store.module);
    if (source === null || !sealingModules.includes(store.module)) {
      failures.push(
        `${REGISTRY_PATH} names ${store.module}, which no longer seals under a workspace key ` +
          `ring. Remove the entry or restore the module.`,
      );
      continue;
    }
    const { sqlArguments, contexts } = sealingEvidence(source);
    const checks = [
      ['table', store.table, sqlArguments.some((sql) => writesTable(sql, store.table))],
      [
        'column',
        store.column,
        sqlArguments.some((sql) => writesColumn(sql, store.table, store.column)),
      ],
      [
        'context',
        store.contextPrefix,
        contexts.some((text) => text.startsWith(store.contextPrefix)),
      ],
    ];
    for (const [label, literal, present] of checks) {
      if (present) continue;
      failures.push(
        `${REGISTRY_PATH} gives ${store.module} the ${label} "${literal}", which does not ` +
          `appear in it as a write or a seal context. The rewrap would walk a column nothing writes.`,
      );
    }
  }
  return failures;
}

function main() {
  const files = SCAN_ROOTS.flatMap((root) => sourceFiles(path.join(scanRoot, root)));
  const production = files.filter((file) => !isTestPath(file));
  if (production.length === 0) {
    console.error('check-security-key-lifecycle: no source file was found, which cannot be right.');
    process.exit(1);
  }

  const cache = new Map();
  const read = (file) => {
    if (!cache.has(file)) cache.set(file, fs.readFileSync(file, 'utf8'));
    return cache.get(file);
  };

  const baselinePath = path.join(scanRoot, BASELINE_PATH);
  const baseline = fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
    : { unreachable: [] };
  const excused = new Map();
  for (const entry of baseline.unreachable ?? []) {
    if (!entry.reason || !entry.owner) {
      console.error(
        `${BASELINE_PATH} entry ${entry.module}::${entry.name} needs both a reason and the file ` +
          `that owes the call.`,
      );
      process.exit(1);
    }
    excused.set(`${entry.module}::${entry.name}`, entry);
  }

  const unreachable = [];
  let operations = 0;
  let subjects = 0;

  for (const file of production) {
    const rel = relative(file);
    const source = read(file);
    if (!handlesKeyMaterial(rel, source)) continue;
    const bindings = lifecycleBindings(source);
    if (bindings.length === 0) continue;
    subjects += 1;
    for (const binding of bindings) {
      operations += 1;
      const name = operationName(binding);
      const called = production.some(
        (other) =>
          other !== file && invokesExport(relative(other), read(other), rel, binding.exported),
      );
      if (!called) unreachable.push({ module: rel, name });
    }
  }

  const live = unreachable.filter((entry) => !excused.has(`${entry.module}::${entry.name}`));
  const fixed = [...excused.keys()].filter(
    (key) => !unreachable.some((entry) => `${entry.module}::${entry.name}` === key),
  );

  const failures = live.map(
    (entry) =>
      `${entry.module}::${entry.name} changes the state of a key or a stored secret and nothing ` +
      `outside its own tests calls it. The control exists and cannot be performed. Give it a ` +
      `route, a job or a script, or delete it.`,
  );
  for (const key of fixed) {
    failures.push(
      `${BASELINE_PATH} still excuses ${key}, which now has a caller. Remove the entry so the ` +
        `list can only shrink.`,
    );
  }

  const byPath = new Map(production.map((file) => [relative(file), file]));
  const sourceOf = (rel) => {
    const file = byPath.get(rel);
    return file ? read(file) : null;
  };
  // A workspace ring is resolved in the running app, so a guard or a job that
  // only names the symbols is not one of its sealing modules.
  const sealingModules = [...byPath.keys()].filter((rel) => {
    if (rel === REGISTRY_PATH || rel.startsWith(CRYPTO_DIR) || rel.startsWith('scripts/')) {
      return false;
    }
    const source = sourceOf(rel);
    return source.includes(WORKSPACE_RING_CALL) && source.includes(SEAL_CALL);
  });
  const registrySource = sourceOf(REGISTRY_PATH);
  const stores = registrySource === null ? [] : readWorkspaceSealedStores(registrySource);
  failures.push(...workspaceSealFailures(sealingModules, stores, sourceOf));

  if (failures.length === 0) {
    console.log(
      `check-security-key-lifecycle: ${subjects} modules handle key material, ${operations} ` +
        `lifecycle operations, ${excused.size} awaiting a caller, none new; ` +
        `${stores.length} workspace-sealed column(s) in ${sealingModules.length} module(s).`,
    );
    process.exit(0);
  }

  console.error('Key lifecycle operations nothing can reach:\n');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error(`\n${failures.length} finding(s).`);
  process.exit(1);
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
