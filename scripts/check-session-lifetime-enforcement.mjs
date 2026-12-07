#!/usr/bin/env node

// How long a credential may keep working, asked of every credential class the
// product authenticates. The classes are enumerated from the route gate itself,
// so a fifth way in cannot land without an answer, and the answer has to be
// visible in the module that is supposed to give it.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const ROUTE_GATE = 'apps/web/lib/api-auth.ts';
export const POLICY_MODULE = 'apps/web/lib/auth/session-policy.ts';

export const POLICY_ENV = 'SESSION_ABSOLUTE_LIFETIME_HOURS';

const SEARCH_ROOTS = ['apps/web/app', 'apps/web/lib', 'packages/platform/identity/src'];
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);
const SKIP_DIRECTORIES = new Set(['node_modules', '.next', 'dist']);

/** A call that turns a presented credential into a principal. */
const VERIFIER_NAME = /^(?:verify[A-Z]\w*|getRequestIdentity)$/;

/** Names the gate calls that never take a credential from the caller. */
const NOT_A_CREDENTIAL = new Set(['verifyIdentitySessionToken']);

/**
 * A credential class whose age the product really does bound, with the module
 * that bounds it and the statement that does. The statement is checked, so a
 * bound removed from that module fails here rather than going quiet.
 */
export const CREDENTIAL_AGE_BOUNDS = [
  {
    verifier: 'verifyKey',
    credential: 'an API key',
    boundedIn: 'apps/web/lib/services/api-key-service.ts',
    proves: /expires_at IS NULL OR expires_at > now\(\)/i,
    why: 'the key row is returned only while it is unrevoked and unexpired',
  },
  {
    verifier: 'verifyDeveloperTokenSignature',
    credential: 'a device access token',
    boundedIn: 'apps/web/lib/server/developer-token.ts',
    proves: /expires_at > now\(\)/i,
    why: 'the token is honoured only while its refresh family still holds a live row',
  },
  {
    verifier: 'verifySessionToken',
    credential: 'a provider session token presented as a bearer',
    boundedIn: 'apps/web/lib/auth/session-age.ts',
    proves: /(?<![.\w])hasOutlivedAbsoluteLifetime\(/,
    why: 'the session start is read once and measured against the absolute lifetime',
    calledFromGate: /(?<![.\w])assertSessionWithinAbsoluteLifetime\(/,
  },
  {
    verifier: 'verifyNativeSessionToken',
    credential:
      'a native app provider session token presented as a bearer beside its surface proof',
    boundedIn: 'apps/web/lib/auth/session-age.ts',
    proves: /(?<![.\w])hasOutlivedAbsoluteLifetime\(/,
    why: 'it is the same provider session, admitted only when it names its session id, and that session start is measured against the absolute lifetime',
    calledFromGate: /(?<![.\w])assertSessionWithinAbsoluteLifetime\(/,
  },
  {
    verifier: 'getRequestIdentity',
    credential: 'the browser session cookie',
    boundedIn: 'apps/web/lib/auth/session-age.ts',
    proves: /(?<![.\w])hasOutlivedAbsoluteLifetime\(/,
    why: 'the session start is read once and measured against the absolute lifetime',
    calledFromGate: /(?<![.\w])assertSessionWithinAbsoluteLifetime\(/,
  },
];

/**
 * Credential classes with no bound on total age, each with what the product
 * relies on instead. A class here keeps working past the absolute lifetime this
 * product publishes, so the list is a defect record, not an exemption: nothing
 * may join it, and it goes stale the moment the gate consults the policy.
 */
export const UNBOUNDED_CREDENTIALS = [];

function read(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function isTestPath(relativePath) {
  return (
    /\.(test|spec)\.[cm]?tsx?$/.test(relativePath) ||
    /(^|\/)(__tests__|__mocks__|e2e)\//.test(relativePath)
  );
}

function sourceFiles(repoRoot, roots) {
  const found = [];
  const walk = (relativePath) => {
    const absolute = path.join(repoRoot, relativePath);
    let stats;
    try {
      stats = statSync(absolute);
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      throw error;
    }
    if (!stats.isDirectory()) {
      if (SOURCE_EXTENSIONS.has(path.extname(relativePath)) && !isTestPath(relativePath)) {
        found.push(relativePath);
      }
      return;
    }
    for (const entry of readdirSync(absolute).sort()) {
      if (SKIP_DIRECTORIES.has(entry)) continue;
      walk(path.posix.join(relativePath, entry));
    }
  };
  for (const root of roots) walk(root);
  return found;
}

function parse(source, fileName = 'module.ts') {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

/** Whether a declaration's name, or a pattern it destructures, binds `name`. */
function bindsName(binding, name) {
  if (ts.isIdentifier(binding)) return binding.text === name;
  return binding.elements.some(
    (element) => !ts.isOmittedExpression(element) && bindsName(element.name, name),
  );
}

/**
 * Whether the identifier a call names is a function this module writes for
 * itself at that point: a function declaration, or a `const` or `let` whose
 * initializer is a function, in the call's own scopes or the module's. It is
 * read outward from the call and the nearest declaration of the name answers,
 * so a local of the same name inside some other function hides nothing. A
 * parameter, a destructured binding and a value read from `import()`,
 * `require` or an object are not functions written here: they are somebody
 * else's verifier under a local name, and the credential class stays listed.
 */
function declaredWhereCalled(identifier) {
  const name = identifier.text;
  for (let scope = identifier.parent; scope; scope = scope.parent) {
    if (
      ts.isFunctionLike(scope) &&
      scope.parameters.some((parameter) => bindsName(parameter.name, name))
    ) {
      return false;
    }
    if (ts.isFunctionLike(scope) && scope.name && ts.isIdentifier(scope.name)) {
      if (scope.name.text === name && !ts.isFunctionDeclaration(scope)) return true;
    }
    const statements =
      ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope)
        ? scope.statements
        : null;
    if (!statements) continue;
    for (const statement of statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return true;
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!bindsName(declaration.name, name)) continue;
        return ts.isIdentifier(declaration.name) && isFunctionValue(declaration.initializer);
      }
    }
  }
  return false;
}

/**
 * The credential classes the gate authenticates, read out of the gate's calls.
 * A bare call to a function the gate declares where the call is made is the
 * gate's own wrapper, whose body is read too; a member call such as
 * `external.verifySignedLinkToken()`, or a call to an imported function, is
 * never that wrapper, whatever local name happens to match it elsewhere.
 */
export function credentialVerifiers(gateSource) {
  const sourceFile = parse(gateSource, 'gate.ts');
  const verifiers = new Set();
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee) && VERIFIER_NAME.test(callee.text)) {
        if (!declaredWhereCalled(callee)) verifiers.add(callee.text);
      } else if (ts.isPropertyAccessExpression(callee) && VERIFIER_NAME.test(callee.name.text)) {
        verifiers.add(callee.name.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  for (const name of NOT_A_CREDENTIAL) verifiers.delete(name);
  return [...verifiers].sort();
}

/**
 * What a module declares, as text: every call it makes, written as `callee(`,
 * and every string in it. Comments are not in it. A declaration of a string is
 * not a use of it, so this answers only whether a module names something; what
 * a module does is `proofText`.
 */
export function executedText(source, fileName = 'module.ts') {
  const sourceFile = parse(source, fileName);
  const parts = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      parts.push(`${node.expression.getText(sourceFile)}(`);
    } else if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
      parts.push(node.getText(sourceFile).slice(1, -1));
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return parts.join('\n');
}

function isFunctionValue(node) {
  const expression = node && unwrapParens(node);
  return (
    Boolean(expression) && (ts.isArrowFunction(expression) || ts.isFunctionExpression(expression))
  );
}

function unwrapParens(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isSatisfiesExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

/** The module-scope function a node sits in, as the name callers reach it by, or null at the top. */
function regionOf(node) {
  for (let current = node; current.parent; current = current.parent) {
    if (!ts.isSourceFile(current.parent)) continue;
    if (ts.isFunctionDeclaration(current) && current.name) return current.name.text;
    if (ts.isVariableStatement(current)) {
      const named = current.declarationList.declarations.filter(
        (declaration) =>
          ts.isIdentifier(declaration.name) && isFunctionValue(declaration.initializer),
      );
      if (named.length === 1 && current.declarationList.declarations.length === 1) {
        return named[0].name.text;
      }
    }
    return null;
  }
  return null;
}

/** Names a module exports, so the code behind them runs for somebody. */
function exportedNames(sourceFile) {
  const names = new Set();
  for (const statement of sourceFile.statements) {
    const exported = (ts.getCombinedModifierFlags(statement) & ts.ModifierFlags.Export) !== 0;
    if (ts.isFunctionDeclaration(statement) && statement.name && exported) {
      names.add(statement.name.text);
    } else if (ts.isVariableStatement(statement) && exported) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.add(declaration.name.text);
      }
    } else if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier) {
      const clause = statement.exportClause;
      if (clause && ts.isNamedExports(clause)) {
        for (const element of clause.elements)
          names.add((element.propertyName ?? element.name).text);
      }
    } else if (ts.isExportAssignment(statement)) {
      const value = unwrapParens(statement.expression);
      if (ts.isIdentifier(value)) names.add(value.text);
    }
  }
  return names;
}

/**
 * The module-scope functions that run: an exported one, and any one a running
 * region names. A function declared and never named again has no caller, so a
 * call or a statement inside it proves nothing about what the module does.
 */
function liveRegions(sourceFile) {
  const mentions = new Map();
  const declared = new Set();
  for (const statement of sourceFile.statements) {
    const region = regionOf(statement);
    if (region !== null) declared.add(region);
  }
  const visit = (node) => {
    if (ts.isIdentifier(node) && declared.has(node.text)) {
      const own =
        (ts.isFunctionDeclaration(node.parent) && node.parent.name === node) ||
        (ts.isVariableDeclaration(node.parent) && node.parent.name === node);
      if (!own) {
        const from = regionOf(node);
        if (!mentions.has(from)) mentions.set(from, new Set());
        mentions.get(from).add(node.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  const live = new Set([null, ...exportedNames(sourceFile)]);
  const queue = [...live];
  while (queue.length > 0) {
    for (const name of mentions.get(queue.pop()) ?? []) {
      if (live.has(name)) continue;
      live.add(name);
      queue.push(name);
    }
  }
  return live;
}

/** A call that only reports: a logger or the console reads a string to print it, not to act on it. */
function isDiagnosticCall(call) {
  const callee = unwrapParens(call.expression);
  const name = ts.isPropertyAccessExpression(callee)
    ? callee.name.text
    : ts.isIdentifier(callee)
      ? callee.text
      : '';
  const receiver =
    ts.isPropertyAccessExpression(callee) && ts.isIdentifier(unwrapParens(callee.expression))
      ? unwrapParens(callee.expression).text
      : '';
  return (
    /^(?:console|logger|log|telemetry|metrics)$/i.test(receiver) ||
    /^(?:log|info|warn|error|debug|trace|captureMessage|captureException)$/.test(name)
  );
}

/**
 * Whether what a function returns is read by something. A named function of the
 * module is read when one of its call sites hands the result to a call, or when
 * it is exported, where the callers are out of sight; a callback or any other
 * function is taken to be read.
 */
function returnedValueIsRead(returning, sourceFile, depth) {
  let fn = returning;
  while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
  if (!fn) return true;
  const name =
    regionOf(fn) !== null && fn.parent && isModuleScopeFunction(fn) ? regionOf(fn) : null;
  if (name === null) return true;
  if (exportedNames(sourceFile).has(name)) return true;
  let read = false;
  const visit = (node) => {
    if (read) return;
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name &&
      isHandedToACall(node, sourceFile, depth + 1)
    ) {
      read = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return read;
}

/** A function declared directly at module scope, by declaration or as the initializer of one const. */
function isModuleScopeFunction(fn) {
  if (ts.isFunctionDeclaration(fn)) return ts.isSourceFile(fn.parent);
  const holder = fn.parent;
  return (
    ts.isVariableDeclaration(holder) &&
    ts.isVariableDeclarationList(holder.parent) &&
    ts.isVariableStatement(holder.parent.parent) &&
    ts.isSourceFile(holder.parent.parent.parent)
  );
}

/**
 * Whether every function a node is written inside, below its module-scope
 * function, can run: an immediately invoked or callback function, one handed or
 * returned on as a value, or one whose name the enclosing function uses again.
 * An arrow bound to a name nothing mentions again is dead code, and a call in
 * it proves nothing.
 */
function nestedFunctionsRun(node) {
  for (let current = node.parent; current && !ts.isSourceFile(current); current = current.parent) {
    if (!ts.isFunctionLike(current) || isModuleScopeFunction(current)) continue;
    if (ts.isFunctionDeclaration(current)) {
      if (!current.name || !isMentionedAgain(current.name, current.parent)) return false;
      continue;
    }
    let outer = current.parent;
    while (outer && (ts.isParenthesizedExpression(outer) || ts.isAsExpression(outer))) {
      outer = outer.parent;
    }
    if (outer && ts.isVariableDeclaration(outer) && ts.isIdentifier(outer.name)) {
      if (!isMentionedAgain(outer.name, enclosingBody(outer))) return false;
    }
  }
  return true;
}

function enclosingBody(node) {
  let current = node.parent;
  while (current && !ts.isBlock(current) && !ts.isSourceFile(current)) current = current.parent;
  return current;
}

/** Whether `scope` names the declared `identifier` anywhere besides its own declaration. */
function isMentionedAgain(identifier, scope) {
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (ts.isIdentifier(node) && node.text === identifier.text && node !== identifier) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  if (scope) visit(scope);
  return found;
}

/** Whether a call is handed the value `node` stands for, directly or through what holds it. */
function isHandedToACall(node, sourceFile, depth = 0) {
  if (depth > 3) return false;
  let current = node;
  for (let parent = current.parent; parent; current = parent, parent = parent.parent) {
    if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
      return parent.expression !== current && !isDiagnosticCall(parent);
    }
    if (ts.isTaggedTemplateExpression(parent)) return parent.template === current;
    if (
      ts.isTemplateExpression(parent) ||
      ts.isTemplateSpan(parent) ||
      ts.isParenthesizedExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      ts.isSatisfiesExpression(parent) ||
      ts.isConditionalExpression(parent) ||
      ts.isArrayLiteralExpression(parent) ||
      ts.isObjectLiteralExpression(parent) ||
      ts.isSpreadElement(parent) ||
      ts.isSpreadAssignment(parent) ||
      (ts.isPropertyAssignment(parent) && parent.initializer === current) ||
      (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.PlusToken)
    ) {
      continue;
    }
    if (ts.isReturnStatement(parent)) return returnedValueIsRead(parent, sourceFile, depth);
    if (ts.isArrowFunction(parent) && parent.body === current) {
      return returnedValueIsRead(parent, sourceFile, depth);
    }
    if (
      ts.isVariableDeclaration(parent) &&
      parent.initializer === current &&
      ts.isIdentifier(parent.name)
    ) {
      return nameIsHandedToACall(parent.name, sourceFile, depth + 1);
    }
    return false;
  }
  return false;
}

/** Whether any use of a declared name is handed to a call, so the value it holds is read. */
function nameIsHandedToACall(declaration, sourceFile, depth) {
  let handed = false;
  const visit = (node) => {
    if (handed) return;
    if (ts.isIdentifier(node) && node.text === declaration.text && node !== declaration) {
      if (isHandedToACall(node, sourceFile, depth)) handed = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return handed;
}

/**
 * What a module does, as text a proof can be matched against: each call a
 * running function makes, written as `callee(`, and each string such a
 * function hands to a call, such as the SQL a query runs. A comment is not in
 * it; neither is a string nothing reads, a function nothing calls, or the
 * declaration of a function, which is not a call to it.
 */
export function proofText(source, fileName = 'module.ts') {
  const sourceFile = parse(source, fileName);
  const live = liveRegions(sourceFile);
  const parts = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && live.has(regionOf(node)) && nestedFunctionsRun(node)) {
      parts.push(`${node.expression.getText(sourceFile)}(`);
    } else if (
      (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) &&
      live.has(regionOf(node)) &&
      nestedFunctionsRun(node) &&
      isHandedToACall(node, sourceFile)
    ) {
      parts.push(node.getText(sourceFile).slice(1, -1));
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return parts.join('\n');
}

export function checkSessionLifetimeEnforcement(repoRoot = REPO_ROOT, options = {}) {
  const gatePath = options.gate ?? ROUTE_GATE;
  const policyPath = options.policy ?? POLICY_MODULE;
  const roots = options.roots ?? SEARCH_ROOTS;
  const bounds = options.bounds ?? CREDENTIAL_AGE_BOUNDS;
  const unbounded = options.unbounded ?? UNBOUNDED_CREDENTIALS;
  const errors = [];
  const report = { verifiers: 0, bounded: 0, unbounded: 0, policyReferences: 0 };

  const gate = read(repoRoot, gatePath);
  if (gate === null) {
    errors.push(`${gatePath}: the route gate is gone, so no credential class can be enumerated.`);
    return { errors, report };
  }

  const verifiers = credentialVerifiers(gate);
  const gateExecuted = proofText(gate, gatePath);
  report.verifiers = verifiers.length;
  if (verifiers.length === 0) {
    errors.push(
      `${gatePath}: no credential verifier found, so the sweep no longer matches how the gate authenticates.`,
    );
  }

  const boundBy = new Map(bounds.map((entry) => [entry.verifier, entry]));
  const unboundedBy = new Map(unbounded.map((entry) => [entry.verifier, entry]));

  for (const verifier of verifiers) {
    const bound = boundBy.get(verifier);
    if (bound) {
      report.bounded += 1;
      const source = read(repoRoot, bound.boundedIn);
      if (source === null) {
        errors.push(
          `${bound.boundedIn}: names the bound on ${bound.credential} and does not exist.`,
        );
      } else if (!bound.proves.test(proofText(source, bound.boundedIn))) {
        errors.push(
          `${bound.boundedIn}: no longer bounds ${bound.credential}. ${bound.why}, and the statement that did is gone.`,
        );
      }
      if (bound.calledFromGate && !bound.calledFromGate.test(gateExecuted)) {
        errors.push(
          `${gatePath}: ${bound.credential} is bounded in ${bound.boundedIn} and the gate no longer asks it, ` +
            'so the bound is code nothing runs.',
        );
      }
      continue;
    }
    if (unboundedBy.has(verifier)) {
      report.unbounded += 1;
      continue;
    }
    errors.push(
      `${gatePath}: authenticates through ${verifier} and nothing says how long that credential may keep working. ` +
        'Bound it, or record what the product relies on instead.',
    );
  }

  for (const entry of [...bounds, ...unbounded]) {
    if (!verifiers.includes(entry.verifier)) {
      errors.push(
        `${entry.verifier} is classified here and ${gatePath} no longer calls it; drop the entry.`,
      );
    }
  }

  for (const entry of unbounded) {
    if (entry.reliesOn.length < 40) {
      errors.push(`${entry.verifier}: an unbounded credential needs the reason stated in full.`);
    }
  }

  // The one way an entry above goes stale: the gate starts asking the policy.
  if (/AbsoluteLifetime|sessionLifetimeExceeded/.test(gate) && unbounded.length > 0) {
    errors.push(
      `${gatePath}: now consults the session lifetime policy, so ` +
        `${unbounded.map((entry) => entry.verifier).join(', ')} is no longer unbounded. Drop the entry.`,
    );
  }

  const policy = read(repoRoot, policyPath);
  if (policy === null) {
    errors.push(`${policyPath}: the session lifetime policy module does not exist.`);
  } else if (!executedText(policy, policyPath).includes(POLICY_ENV)) {
    errors.push(`${policyPath}: no longer declares ${POLICY_ENV}.`);
  }

  const definitions = [];
  for (const relativePath of sourceFiles(repoRoot, roots)) {
    const source = read(repoRoot, relativePath);
    if (source === null || !source.includes(POLICY_ENV)) continue;
    report.policyReferences += 1;
    if (
      new RegExp(`(?:const|let|var|function)\\s+\\w*\\s*=?[^\\n]*['"\`]${POLICY_ENV}['"\`]`).test(
        source,
      )
    ) {
      definitions.push(relativePath);
    }
  }
  const strayDefinitions = definitions.filter((relativePath) => relativePath !== policyPath);
  if (strayDefinitions.length > 0) {
    errors.push(
      `${strayDefinitions.join(', ')}: reads ${POLICY_ENV} directly. One module answers how long a session may ` +
        `last, and it is ${policyPath}.`,
    );
  }

  return { errors, report };
}

function main() {
  const { errors, report } = checkSessionLifetimeEnforcement();

  if (errors.length > 0) {
    console.error('Session lifetime enforcement check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log(
    `check-session-lifetime-enforcement: OK (${report.verifiers} credential class(es): ` +
      `${report.bounded} bounded, ${report.unbounded} relying on the provider's own expiry)`,
  );
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
