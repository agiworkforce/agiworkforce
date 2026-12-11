#!/usr/bin/env node
/**
 * Every outbound call this server makes reaches a host the repository chose, or
 * a host it resolved and refused before the socket opened.
 *
 * The modules are enumerated from the file tree. A guard that selects its own
 * subjects by searching for the name of the helper it is about to require can
 * only ever see a module that already adopted the helper: the module that never
 * heard of it is the one that reaches an attacker's host, and it is invisible.
 * So the question asked here runs the other way. For every outbound call, where
 * did the target come from? An identifier declared at module scope, imported,
 * or built inside the function out of such identifiers is this repository's own
 * choice of host. Anything else arrived as a parameter, a request body or a
 * stored row, and the host has to be resolved before it is dialled.
 *
 * On the url_fetch and web_search surfaces the target is never this
 * repository's, so vetting it in the calling function is not enough there and
 * the call itself belongs to the shared transport.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import {
  calledNames,
  hostBearingExpressions,
  isClientModule,
  moduleScopeFunctions,
  outboundFetchCalls,
  parseModule,
  sourceFilesUnder,
  unwrapExpression,
} from './lib/url-fetch-egress.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const SCAN_ROOTS = ['apps/web/app', 'apps/web/lib'];

/** Feature trees keep their server half in one directory; find every one of them. */
function featureServerRoots(root) {
  const features = path.join(root, 'apps/web/features');
  if (!fs.existsSync(features)) return [];
  return fs
    .readdirSync(features, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(features, entry.name, 'server'))
    .filter((dir) => fs.existsSync(dir));
}

/** The modules that implement the vetting, and so handle an unvetted URL by trade. */
const TRANSPORT = ['apps/web/lib/egress-policy.ts', 'apps/web/lib/url-fetch/guarded-fetch.ts'];

/** The one module allowed to open the socket itself, once it has vetted the hop. */
const SHARED = 'apps/web/lib/url-fetch/guarded-fetch.ts';

/**
 * The surfaces where the URL is never this repository's: `url_fetch` takes the
 * model's word for it and `web_search` takes a search vendor's, so vetting the
 * host in the calling function is not enough, the call itself belongs to the
 * shared transport.
 */
const TOOL_SURFACES = ['apps/web/lib/url-fetch', 'apps/web/lib/web-search'];

const SHARED_CALLS = ['guardedFetch', 'credentialedFetch'];
const MCP_POLICY_MARKER = 'McpEgressPolicy';

/** Any one of these resolves the host and refuses an address inside the network. */
const VETTING = ['assertResolvedPublicHostname', 'validateEgressUrl', ...SHARED_CALLS];

/** A module that admits the URL only when its own allowlist recognises it. */
const ALLOWLIST_PREDICATE = /^is(?:Trusted|Allowed|Permitted)[A-Za-z]*Url$/;

const SAFE_REDIRECTS = ['manual', 'error'];

function relative(file) {
  return path.relative(scanRoot, file).split(path.sep).join('/');
}

/** Names every module can reach without declaring them. */
const GLOBAL_NAMES = new Set(['process', 'globalThis', 'URL', 'String', 'Number']);
const MAX_BINDING_DEPTH = 8;

function isFunctionLike(node) {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node)
  );
}

function bindingNames(name) {
  if (ts.isIdentifier(name)) return [name.text];
  return name.elements.flatMap((element) =>
    ts.isOmittedExpression(element) ? [] : bindingNames(element.name),
  );
}

/** What a statement list declares under `name`, if anything. */
function declarationIn(statements, name) {
  for (const statement of statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!bindingNames(declaration.name).includes(name)) continue;
        return {
          kind: 'variable',
          initializer: ts.isIdentifier(declaration.name) ? (declaration.initializer ?? null) : null,
        };
      }
    } else if (
      (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) &&
      statement.name?.text === name
    ) {
      return { kind: 'declared' };
    } else if (ts.isImportDeclaration(statement) && statement.importClause) {
      const clause = statement.importClause;
      const bound = [
        clause.name?.text,
        ...(clause.namedBindings && ts.isNamedImports(clause.namedBindings)
          ? clause.namedBindings.elements.map((element) => element.name.text)
          : clause.namedBindings
            ? [clause.namedBindings.name.text]
            : []),
      ];
      if (bound.includes(name)) return { kind: 'declared' };
    }
  }
  return null;
}

/**
 * Where an identifier is declared, read outward from the use: a parameter of
 * an enclosing function, a local, or a name at module scope.
 */
export function resolveIdentifier(identifier) {
  const name = identifier.text;
  for (let scope = identifier.parent; scope; scope = scope.parent) {
    if (isFunctionLike(scope)) {
      const index = scope.parameters.findIndex((parameter) =>
        bindingNames(parameter.name).includes(name),
      );
      if (index !== -1) {
        const parameter = scope.parameters[index];
        return {
          kind: 'parameter',
          fn: scope,
          index,
          destructured: !ts.isIdentifier(parameter.name),
          initializer: parameter.initializer ?? null,
        };
      }
    }
    const statements =
      ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope)
        ? scope.statements
        : null;
    if (!statements) continue;
    const found = declarationIn(statements, name);
    if (found) return { ...found, moduleScope: ts.isSourceFile(scope) };
  }
  return null;
}

/** The name call sites use for a function: its own, or the const it is assigned to. */
function functionName(fn) {
  if ((ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn)) && fn.name) return fn.name.text;
  const holder = fn.parent;
  if (holder && ts.isVariableDeclaration(holder) && ts.isIdentifier(holder.name)) {
    return holder.name.text;
  }
  return null;
}

function callSites(sourceFile, name) {
  const sites = [];
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name
    ) {
      sites.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return sites;
}

/**
 * The name a value is read from. A call or a constructor of a global
 * (`new URL(x)`, `String(x)`) is not read from that global: its result is
 * built out of its arguments, which the callers judge, so no name stands for it.
 */
function rootIdentifier(node) {
  let current = unwrapExpression(node);
  while (current) {
    if (ts.isIdentifier(current)) return current;
    if (ts.isCallExpression(current) || ts.isNewExpression(current)) {
      const callee = unwrapExpression(current.expression);
      if (callee && ts.isIdentifier(callee) && isGlobalName(callee)) return null;
      // `URL.parse(x)` and `new globalThis.URL(x)` are built out of their
      // arguments just as `new URL(x)` is; only a method of the process
      // environment, `process.env.X.trim()`, is still read from it.
      const owner = calleeOwner(callee);
      if (owner && owner.text !== 'process' && isGlobalName(owner)) return null;
    }
    if (
      ts.isPropertyAccessExpression(current) ||
      ts.isElementAccessExpression(current) ||
      ts.isCallExpression(current) ||
      ts.isNewExpression(current) ||
      ts.isNonNullExpression(current)
    ) {
      current = unwrapExpression(current.expression);
      continue;
    }
    return null;
  }
  return null;
}

/** The identifier a member callee such as `URL.parse` or `globalThis.URL` hangs from. */
function calleeOwner(callee) {
  let current = callee;
  while (
    current &&
    (ts.isPropertyAccessExpression(current) ||
      ts.isElementAccessExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isParenthesizedExpression(current))
  ) {
    current = current.expression;
  }
  return current && ts.isIdentifier(current) ? current : null;
}

function isGlobalName(identifier) {
  return GLOBAL_NAMES.has(identifier.text) && resolveIdentifier(identifier) === null;
}

/**
 * True when every part of the target that can name a machine is this
 * repository's choice: a literal, a name declared at module scope or imported,
 * a local built out of such names, or a parameter every call site in this
 * module fills with one. A template or `new URL(path, base)` is read through to
 * the parts that reach the authority, so a host interpolated into a fixed
 * scheme is judged by where the host came from.
 */
export function targetIsRepoChosen(node, sourceFile, depth = 0) {
  if (depth > MAX_BINDING_DEPTH) return false;
  return hostBearingExpressions(node).every((part) => {
    const expression = unwrapExpression(part);
    if (ts.isStringLiteralLike(expression)) return true;
    const root = rootIdentifier(expression);
    if (!root) return false;
    const declared = resolveIdentifier(root);
    if (declared === null) return GLOBAL_NAMES.has(root.text);
    if (declared.kind === 'declared') return true;
    if (declared.kind === 'variable') {
      if (declared.moduleScope) return true;
      return declared.initializer !== null
        ? targetIsRepoChosen(declared.initializer, sourceFile, depth + 1)
        : false;
    }
    if (declared.destructured) return false;
    const name = functionName(declared.fn);
    if (name === null) return false;
    const sites = callSites(sourceFile, name);
    if (sites.length === 0) return false;
    return sites.every((site) => {
      const argument = site.arguments[declared.index];
      if (argument) return targetIsRepoChosen(argument, sourceFile, depth + 1);
      return declared.initializer !== null
        ? targetIsRepoChosen(declared.initializer, sourceFile, depth + 1)
        : false;
    });
  });
}

/** True when the module names `name` in code: an import, a type, a value. */
function referencesName(sourceFile, name) {
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (ts.isIdentifier(node) && node.text === name) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/**
 * The function-like scope a node runs in, or the module when it runs at the top.
 */
function enclosingScope(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (isFunctionLike(current)) return current;
  }
  return node.getSourceFile();
}

/** Identifiers `name` is written as anywhere except as the callee of a call or its own declaration. */
function isReferencedOutsideCalls(sourceFile, name) {
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (ts.isIdentifier(node) && node.text === name) {
      const parent = node.parent;
      const isCallee = ts.isCallExpression(parent) && parent.expression === node;
      const isDeclaration =
        (ts.isFunctionDeclaration(parent) || ts.isVariableDeclaration(parent)) &&
        parent.name === node;
      if (!isCallee && !isDeclaration) found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/**
 * Whether `scope` asks its own allowlist, in executable code before `index`,
 * about the value named by one of `subjects`. A predicate that is only named in
 * a comment or a string, only declared, or asked about another value admits
 * nothing.
 */
function allowlistAsksBefore(scope, index, subjects) {
  let asked = false;
  const visit = (node) => {
    if (asked || node.pos >= index) return;
    if (
      ts.isCallExpression(node) &&
      node.end <= index &&
      ts.isIdentifier(node.expression) &&
      ALLOWLIST_PREDICATE.test(node.expression.text) &&
      node.arguments.length > 0
    ) {
      const asks = subjectPaths(node.arguments[0]);
      if (asks.some((ask) => subjects.some((subject) => sameSubject(ask, subject)))) {
        asked = true;
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return asked;
}

/**
 * True when every part of `node` that is not the repository's own was passed to
 * the allowlist before it was used: in the scope that uses it, or, when it is a
 * parameter, in every caller that supplies it before the call, or, when it is a
 * local, in what it was assigned from. The allowlist is often applied where a
 * URL is selected rather than where it is dialled, and that is as far back as
 * this follows a value. A function that is also passed around as a value has
 * callers this cannot see, so nothing is credited for its parameters.
 */
function allowlistVets(node, scope, index, sourceFile, depth = 0) {
  if (depth > MAX_BINDING_DEPTH) return false;
  const strangers = hostBearingExpressions(node).filter(
    (part) => !targetIsRepoChosen(part, sourceFile),
  );
  if (strangers.length === 0) return false;
  return strangers.every((part) => {
    const subject = subjectPath(part);
    if (subject === null) return false;
    if (allowlistAsksBefore(scope, index, [subject])) return true;
    const root = rootIdentifier(part);
    const declared = root ? resolveIdentifier(root) : null;
    if (declared === null) return false;
    if (declared.kind === 'variable' && declared.initializer && !declared.moduleScope) {
      return allowlistVets(declared.initializer, scope, index, sourceFile, depth + 1);
    }
    if (declared.kind !== 'parameter' || declared.destructured) return false;
    const name = functionName(declared.fn);
    if (name === null || isReferencedOutsideCalls(sourceFile, name)) return false;
    const sites = callSites(sourceFile, name);
    if (sites.length === 0) return false;
    return sites.every((site) => {
      const argument = site.arguments[declared.index];
      return (
        Boolean(argument) &&
        allowlistVets(
          argument,
          enclosingScope(site),
          site.getStart(sourceFile),
          sourceFile,
          depth + 1,
        )
      );
    });
  });
}

/**
 * `row.endpoint` for a plain member path, with a literal key read as the member
 * it names (`row['endpoint']`, `urls[0]`) and any other key kept as written, so
 * two keys are two subjects. A method called on a value is that value; any
 * other root is the name the value is built from.
 */
function subjectPath(part) {
  let current = unwrapExpression(part);
  const names = [];
  while (current) {
    if (ts.isPropertyAccessExpression(current)) {
      names.unshift(current.name.text);
      current = unwrapExpression(current.expression);
    } else if (ts.isElementAccessExpression(current)) {
      const key = unwrapExpression(current.argumentExpression);
      names.unshift(
        key && (ts.isStringLiteralLike(key) || ts.isNumericLiteral(key))
          ? key.text
          : `[${key ? key.getText() : ''}]`,
      );
      current = unwrapExpression(current.expression);
    } else if (
      ts.isCallExpression(current) &&
      ts.isPropertyAccessExpression(unwrapExpression(current.expression))
    ) {
      current = unwrapExpression(unwrapExpression(current.expression).expression);
    } else break;
  }
  if (current && ts.isIdentifier(current)) return [current.text, ...names].join('.');
  const root = rootIdentifier(part);
  return root ? root.text : null;
}

function subjectPaths(node) {
  return hostBearingExpressions(node).map(subjectPath).filter(Boolean);
}

/** One subject is the other, or a member of it: `url` and `url.hostname` name one value. */
function sameSubject(left, right) {
  return left === right || left.startsWith(`${right}.`) || right.startsWith(`${left}.`);
}

/**
 * The vetting calls made in `scope` before `index`, each with the names its
 * subject is built from. A vetting call after the dial, or one asked about a
 * different value than the one dialled, vets nothing.
 */
function vettingBefore(scope, index) {
  const found = [];
  const visit = (node) => {
    if (node.pos >= index) return;
    if (ts.isCallExpression(node) && node.end <= index && node.arguments.length > 0) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : null;
      if (name && VETTING.includes(name)) {
        found.push({ name, subjects: subjectPaths(node.arguments[0]) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return found;
}

function inToolSurface(rel) {
  return TOOL_SURFACES.some((surface) => rel === surface || rel.startsWith(`${surface}/`));
}

function main() {
  const failures = [];
  let callCount = 0;
  let outsideCount = 0;

  const files = [
    ...SCAN_ROOTS.map((root) => path.join(scanRoot, root)),
    ...featureServerRoots(scanRoot),
  ]
    .filter((dir) => fs.existsSync(dir))
    .flatMap((dir) => sourceFilesUnder(dir));

  if (files.length === 0) {
    console.error(
      'check-security-egress-inventory: no source file was found, which cannot be right.',
    );
    process.exit(1);
  }

  if (!fs.existsSync(path.join(scanRoot, SHARED))) {
    failures.push(`${SHARED} is missing, so there is no one place that vets a hop`);
  }
  for (const surface of TOOL_SURFACES) {
    const dir = path.join(scanRoot, surface);
    if (!fs.existsSync(dir)) {
      failures.push(`${surface} is missing, so nothing proves its outbound calls are bounded`);
      continue;
    }
    const reaches = sourceFilesUnder(dir).some((file) => {
      const called = calledNames(parseModule(fs.readFileSync(file, 'utf8'), file));
      return SHARED_CALLS.some((name) => called.has(name));
    });
    if (!reaches) {
      failures.push(
        `${surface} never calls guardedFetch, so the shared vetting is not in its path`,
      );
    }
  }

  for (const file of files) {
    const rel = relative(file);
    if (TRANSPORT.includes(rel)) continue;
    const source = fs.readFileSync(file, 'utf8');
    // Every outbound callee and every fetch alias spells fetch, and the MCP
    // rule needs its marker; a module with neither has nothing to measure.
    if (!/fetch/i.test(source) && !source.includes(MCP_POLICY_MARKER)) continue;
    const sourceFile = parseModule(source, rel);
    if (isClientModule(source, rel, sourceFile)) continue;
    const moduleCalls = calledNames(sourceFile);

    // An MCP dial carries the user's credential to a server the user named, so
    // the hops are this process's to follow and never the SDK's.
    if (
      referencesName(sourceFile, MCP_POLICY_MARKER) &&
      !SHARED_CALLS.some((name) => moduleCalls.has(name))
    ) {
      failures.push(
        `${rel} hands the MCP client a fetch of its own, so the client follows redirects this ` +
          `process never vets and carries the credential wherever they lead. Route it through ` +
          `credentialedFetch with redirects: 'same-origin'.`,
      );
    }

    const calls = outboundFetchCalls(source, rel, sourceFile);
    if (calls.length === 0) continue;

    const functions = moduleScopeFunctions(source, rel, sourceFile);

    for (const call of calls) {
      callCount += 1;

      const holder = functions.find((fn) => call.index >= fn.start && call.index < fn.end);
      if (targetIsRepoChosen(call.targetNode, call.targetNode.getSourceFile())) continue;

      outsideCount += 1;
      const site = `${rel}::${holder ? holder.name : '<module scope>'}`;
      const target = call.target.trim().split('\n')[0];

      if (inToolSurface(rel)) {
        failures.push(
          `${site} calls ${call.callee}() directly. On this surface the target URL is chosen by a ` +
            `model or a search vendor, so every fetch goes through guardedFetch in ${SHARED}, ` +
            `which vets scheme, credentials and resolved host at the top of every hop.`,
        );
        continue;
      }

      // The allowlist is often applied where the URL is selected rather than
      // where it is dialled, but only for the value the predicate was asked
      // about, or the value that one came from.
      if (
        allowlistVets(call.targetNode, holder ? holder.node : sourceFile, call.index, sourceFile)
      ) {
        continue;
      }
      const targets = subjectPaths(call.targetNode);
      const vetted = new Set(
        vettingBefore(holder ? holder.node : sourceFile, call.index)
          .filter((vetting) =>
            targets.some((target) =>
              vetting.subjects.some((subject) => sameSubject(target, subject)),
            ),
          )
          .map((vetting) => vetting.name),
      );
      if (vetted.size === 0) {
        failures.push(
          `${site} fetches ${target}, a target that arrived from outside this module, without ` +
            `resolving the host first. An address inside the deployment's own network reaches ` +
            `services no caller is authenticated against. Call assertResolvedPublicHostname from ` +
            `apps/web/lib/egress-policy.ts before the call, or fetch through guardedFetch.`,
        );
        continue;
      }
      if (
        !SAFE_REDIRECTS.includes(call.redirect ?? '') &&
        !SHARED_CALLS.some((name) => vetted.has(name))
      ) {
        failures.push(
          `${site} vets its first hop and then follows redirects with ` +
            `'${call.redirect ?? 'follow (unset)'}', so the host it reaches is not the host it ` +
            `vetted. Use redirect: 'manual' and vet each hop, or fetch through guardedFetch.`,
        );
      }
    }
  }

  if (failures.length === 0) {
    console.log(
      `check-security-egress-inventory: ${files.length} server modules, ${callCount} outbound ` +
        `call(s), ${outsideCount} to a target from outside the module, all vetted.`,
    );
    process.exit(0);
  }

  console.error('Outbound calls reaching a host nothing in this process resolved:\n');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error(`\n${failures.length} finding(s).`);
  process.exit(1);
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
