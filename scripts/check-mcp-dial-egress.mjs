#!/usr/bin/env node
/**
 * Every MCP dial in the hosted app goes out through the managed egress policy.
 *
 * `connectMcpServer` takes its policy optionally and falls back to a pinned
 * public fetch, so a dial that forgets one still compiles and still passes its
 * unit test: nothing in the type system says which fetch reaches the network.
 * The hosted app connects to servers a user named, which is the definition of
 * a request an attacker chooses the destination of, so each dial has to name
 * `MCP_EGRESS_POLICY` and none may ask for the private network. The source of
 * truth is the set of dial sites in the tree, walked here rather than listed.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { parseModule, staticPropertyName, unwrapExpression } from './lib/url-fetch-egress.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DIAL_ROOTS = ['apps/web/app', 'apps/web/lib', 'apps/web/features', 'apps/web/shared'];
const DIAL_MODULE = '@agiworkforce/mcp';
/** Each dial and where it takes its egress policy: a property of its one argument, or a position. */
const DIAL_FUNCTIONS = {
  connectMcpServer: { property: 'egressPolicy' },
  buildMcpToolCatalog: { position: 1 },
};
const REQUIRED_POLICY = 'MCP_EGRESS_POLICY';
const PRIVATE_NETWORK_OPT_IN = 'allowPrivateNetwork';
const SKIP_DIR = /^(node_modules|\.next|\.turbo|coverage|dist|out|build)$/u;
const SOURCE_FILE = /\.(?:ts|tsx)$/u;
const TEST_FILE = /(?:\.test\.|\.spec\.|__tests__|__mocks__)/u;

export function walkSources(dir) {
  if (!fs.existsSync(dir)) return [];
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIR.test(entry.name)) continue;
      found.push(...walkSources(full));
      continue;
    }
    if (SOURCE_FILE.test(entry.name) && !TEST_FILE.test(full)) found.push(full);
  }
  return found;
}

/**
 * The local names each dial goes by in this module: its own name, an import
 * alias, a namespace member, or a `const` bound to any of those.
 */
function dialBindings(sourceFile) {
  const direct = new Map(Object.keys(DIAL_FUNCTIONS).map((name) => [name, name]));
  const namespaces = new Set();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    if (statement.moduleSpecifier.text !== DIAL_MODULE) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text);
      continue;
    }
    for (const element of bindings.elements) {
      const original = (element.propertyName ?? element.name).text;
      if (original in DIAL_FUNCTIONS) direct.set(element.name.text, original);
    }
  }
  const dialOf = (node) => {
    const expression = unwrapExpression(node);
    if (!expression) return null;
    if (ts.isIdentifier(expression)) return direct.get(expression.text) ?? null;
    if (
      ts.isPropertyAccessExpression(expression) &&
      ts.isIdentifier(expression.expression) &&
      namespaces.has(expression.expression.text) &&
      expression.name.text in DIAL_FUNCTIONS
    ) {
      return expression.name.text;
    }
    return null;
  };
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const dial = dialOf(node.initializer);
      if (dial) direct.set(node.name.text, dial);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return dialOf;
}

function lineOf(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

/** True when the value is the managed policy itself, named in code rather than in text. */
function isRequiredPolicy(node) {
  const expression = unwrapExpression(node);
  return Boolean(expression) && ts.isIdentifier(expression) && expression.text === REQUIRED_POLICY;
}

/** A policy literal that asks for the private network, or might through a key it computes. */
function asksForPrivateNetwork(node) {
  const expression = unwrapExpression(node);
  if (!expression || !ts.isObjectLiteralExpression(expression)) return false;
  return expression.properties.some((property) => {
    if (ts.isSpreadAssignment(property)) return asksForPrivateNetwork(property.expression);
    const name = staticPropertyName(property.name);
    return name === null || name === PRIVATE_NETWORK_OPT_IN;
  });
}

/** The policy a dial is handed, or undefined when the call does not say where it is. */
function policyArgument(call, dial) {
  const where = DIAL_FUNCTIONS[dial];
  if (where.position !== undefined) return call.arguments[where.position] ?? null;
  const params = unwrapExpression(call.arguments[0]);
  if (!params || !ts.isObjectLiteralExpression(params)) return undefined;
  // A spread beside the policy (the stateless runtime every dial merges in) is
  // read as the runtime it names; this guard asks only what the policy key holds.
  let policy = null;
  for (const property of params.properties) {
    if (ts.isSpreadAssignment(property)) continue;
    const name = staticPropertyName(property.name);
    if (name === null) return undefined;
    if (name !== where.property) continue;
    policy = ts.isShorthandPropertyAssignment(property) ? property.name : property.initializer;
  }
  return policy;
}

/** Every dial in a module: each call through any binding, and each binding handed on unread. */
export function dialSites(relativePath, source) {
  const sourceFile = parseModule(source, relativePath);
  const dialOf = dialBindings(sourceFile);
  const sites = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const dial = dialOf(node.expression);
      if (dial) sites.push({ dial, call: node, line: lineOf(sourceFile, node) });
    } else if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
      const dial = dialOf(node);
      const parent = node.parent;
      const escapes =
        dial &&
        !(ts.isCallExpression(parent) && parent.expression === node) &&
        !(ts.isPropertyAccessExpression(parent) && parent.expression === node) &&
        !(ts.isVariableDeclaration(parent) && parent.initializer === node) &&
        !ts.isImportSpecifier(parent) &&
        !ts.isTypeQueryNode(parent) &&
        !ts.isQualifiedName(parent) &&
        !(ts.isVariableDeclaration(parent) && parent.name === node) &&
        !ts.isExportSpecifier(parent);
      if (escapes) sites.push({ dial, call: null, line: lineOf(sourceFile, node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return sites;
}

export function dialViolations(relativePath, source) {
  const problems = [];
  for (const site of dialSites(relativePath, source)) {
    const at = `${relativePath}:${site.line} ${site.dial}()`;
    if (site.call === null) {
      problems.push(`${at} is handed on as a value, so its egress policy cannot be read here`);
      continue;
    }
    const policy = policyArgument(site.call, site.dial);
    if (policy === undefined) {
      problems.push(`${at} is called with arguments its egress policy cannot be read from`);
      continue;
    }
    if (policy !== null && asksForPrivateNetwork(policy)) {
      problems.push(`${at} asks for the private network from the hosted app`);
      continue;
    }
    if (policy === null || !isRequiredPolicy(policy)) {
      problems.push(`${at} does not go out through ${REQUIRED_POLICY}`);
    }
  }
  return problems;
}

export function checkMcpDialEgress(scanRoot = repoRoot) {
  const failures = [];
  let dialCount = 0;
  let fileCount = 0;
  for (const root of DIAL_ROOTS) {
    for (const file of walkSources(path.join(scanRoot, root))) {
      const source = fs.readFileSync(file, 'utf8');
      if (!Object.keys(DIAL_FUNCTIONS).some((name) => source.includes(name))) continue;
      const relativePath = path.relative(scanRoot, file);
      const dials = dialSites(relativePath, source).length;
      if (dials === 0) continue;
      fileCount += 1;
      dialCount += dials;
      failures.push(...dialViolations(relativePath, source));
    }
  }
  return { failures, dialCount, fileCount };
}

function main() {
  const rootIndex = process.argv.indexOf('--root');
  const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;
  const { failures, dialCount, fileCount } = checkMcpDialEgress(scanRoot);
  if (dialCount === 0) {
    console.error('check-mcp-dial-egress: no MCP dial sites found; the walk is measuring nothing.');
    process.exit(1);
  }
  for (const failure of failures) console.error(`FAIL ${failure}`);
  console.log(
    `[mcp dial egress] ${dialCount} dial(s) in ${fileCount} file(s), ${failures.length} failure(s)`,
  );
  process.exitCode = failures.length === 0 ? 0 : 1;
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main();
}
