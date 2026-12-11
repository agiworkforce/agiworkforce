#!/usr/bin/env node

// The monthly voice allowance is a SQL sum over the usage JSON of settled
// managed-usage requests. It counts particular operations and reads one field
// per operation, so a route that settles a finished session without writing
// that field has its minutes counted as zero, and one that writes it on a
// refused session charges the allowance for work that never ran.
//
// Both halves are enumerated here from the quota query itself rather than from
// a list kept beside it: the operations it counts, the field it sums for each,
// and then every settlement in the app that names one of those operations.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const QUOTA_PATH = 'apps/web/lib/services/tier-unit-quota-service.ts';
export const APP_DIR = 'apps/web/app/api';
const METERED_UNIT = 'voice_minutes';

function read(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch {
    return null;
  }
}

function walk(root, dir, out) {
  let entries;
  try {
    entries = readdirSync(path.join(root, dir));
  } catch {
    return out;
  }
  for (const entry of entries) {
    const relative = `${dir}/${entry}`;
    if (statSync(path.join(root, relative)).isDirectory()) walk(root, relative, out);
    else if (entry.endsWith('.ts') && !entry.includes('.test.')) out.push(relative);
  }
  return out;
}

/**
 * The operations the voice allowance counts and the usage field it sums for
 * each, taken from the quota query's own CASE arms.
 */
export function readMeteredOperations(source) {
  const block = new RegExp(`${METERED_UNIT}:\\s*\\{([\\s\\S]*?)\\n  \\},`).exec(source);
  if (!block) return null;
  const arms = [
    ...block[1].matchAll(
      /when\s+usage->>'operation'\s*=\s*'\$\{([A-Z_]+)\}'[\s\S]*?usage->>'([A-Za-z]+)'/g,
    ),
  ];
  const operations = [];
  for (const arm of arms) {
    const constant = new RegExp(`const ${arm[1]}\\s*=\\s*'([a-z_]+)'`).exec(source);
    if (!constant) continue;
    operations.push({ operation: constant[1], constant: arm[1], field: arm[2] });
  }
  return operations.length > 0 ? operations : null;
}

function visitTree(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => visitTree(child, visit));
}

function unwrap(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function bindingNames(name, out = []) {
  if (ts.isIdentifier(name)) out.push(name);
  else
    for (const element of name.elements ?? [])
      if (!ts.isOmittedExpression(element)) bindingNames(element.name, out);
  return out;
}

/** The declaration an identifier refers to at the place it is used, innermost scope first. */
function declarationOf(identifier) {
  const name = identifier.text;
  for (let scope = identifier.parent; scope !== undefined; scope = scope.parent) {
    const statements =
      ts.isSourceFile(scope) ||
      ts.isBlock(scope) ||
      ts.isModuleBlock(scope) ||
      ts.isCaseClause(scope) ||
      ts.isDefaultClause(scope)
        ? scope.statements
        : [];
    for (const statement of statements) {
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (bindingNames(declaration.name).some((bound) => bound.text === name))
            return declaration;
        }
      } else if (
        (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) &&
        statement.name?.text === name
      ) {
        return statement;
      }
    }
    if (ts.isFunctionLike(scope)) {
      for (const parameter of scope.parameters ?? []) {
        if (bindingNames(parameter.name).some((bound) => bound.text === name)) return parameter;
      }
    }
  }
  return null;
}

function propertyName(property) {
  const name = property.name;
  if (name === undefined) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) return name.text;
  return null;
}

/**
 * The usage object a settlement writes: the literal it passes, or the object a
 * local binding of that name holds where the call can see it. Fields are read
 * from the object's own properties; one that appears only inside a spread
 * branch may be written, which is not the same as always written.
 */
function usageObject(expression) {
  const value = unwrap(expression);
  if (ts.isObjectLiteralExpression(value)) return value;
  if (!ts.isIdentifier(value)) return null;
  const declaration = declarationOf(value);
  if (
    declaration === null ||
    !ts.isVariableDeclaration(declaration) ||
    !ts.isIdentifier(declaration.name) ||
    declaration.initializer === undefined
  ) {
    return null;
  }
  const initializer = unwrap(declaration.initializer);
  return ts.isObjectLiteralExpression(initializer) ? initializer : null;
}

function spreadFields(expression, out) {
  const value = unwrap(expression);
  if (ts.isObjectLiteralExpression(value)) {
    for (const property of value.properties) {
      if (ts.isSpreadAssignment(property)) spreadFields(property.expression, out);
      else {
        const name = propertyName(property);
        if (name !== null) out.add(name);
      }
    }
  } else if (ts.isConditionalExpression(value)) {
    spreadFields(value.whenTrue, out);
    spreadFields(value.whenFalse, out);
  } else if (ts.isBinaryExpression(value)) {
    spreadFields(value.right, out);
  }
  return out;
}

function readUsage(object) {
  const writes = new Set();
  const mayWrite = new Set();
  let operation = null;
  for (const property of object.properties) {
    if (ts.isSpreadAssignment(property)) {
      spreadFields(property.expression, mayWrite);
      continue;
    }
    const name = propertyName(property);
    if (name === null) continue;
    writes.add(name);
    mayWrite.add(name);
    if (name !== 'operation') continue;
    if (ts.isShorthandPropertyAssignment(property)) {
      operation = { identifier: property.name.text };
    } else if (ts.isPropertyAssignment(property)) {
      const value = unwrap(property.initializer);
      if (ts.isStringLiteralLike(value)) operation = { literal: value.text };
      else if (ts.isIdentifier(value)) operation = { identifier: value.text };
    }
  }
  return { writes, mayWrite, operation };
}

/**
 * Every finalize call the module executes, with the outcome it settles and the
 * usage it writes. The call, the outcome and the fields come from the parsed
 * program, so a commented call or a field named only in a comment is not one.
 */
export function readSettlements(source) {
  const tree = ts.createSourceFile(
    'route.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const settlements = [];
  visitTree(tree, (node) => {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    const name = ts.isIdentifier(callee)
      ? callee.text
      : ts.isPropertyAccessExpression(callee)
        ? callee.name.text
        : null;
    if (name !== 'finalizeManagedUsageRequest') return;
    const argument = node.arguments[0] === undefined ? null : unwrap(node.arguments[0]);
    if (argument === null || !ts.isObjectLiteralExpression(argument)) return;
    let outcome = null;
    let usage = null;
    for (const property of argument.properties) {
      const key = propertyName(property);
      if (key === 'outcome' && ts.isPropertyAssignment(property)) {
        const value = unwrap(property.initializer);
        if (ts.isStringLiteralLike(value)) outcome = value.text;
      } else if (key === 'usage') {
        usage = usageObject(
          ts.isShorthandPropertyAssignment(property) ? property.name : property.initializer,
        );
      }
    }
    const read =
      usage === null
        ? { writes: new Set(), mayWrite: new Set(), operation: null }
        : readUsage(usage);
    settlements.push({
      outcome,
      usage: usage === null ? '' : `usage: ${usage.getText(tree)}`,
      ...read,
    });
  });
  return settlements;
}

export function checkVoiceSessionMetering(repoRoot = REPO_ROOT) {
  const failures = [];
  const quota = read(repoRoot, QUOTA_PATH);
  if (quota === null) {
    failures.push(`${QUOTA_PATH} is missing; nothing bounds the monthly voice allowance`);
    return failures;
  }

  const metered = readMeteredOperations(quota);
  if (metered === null) {
    failures.push(`${QUOTA_PATH} no longer says which usage fields the voice allowance sums`);
    return failures;
  }

  const files = walk(repoRoot, APP_DIR, []);
  const seen = new Map(metered.map((entry) => [entry.operation, 0]));
  for (const relative of files) {
    const source = read(repoRoot, relative);
    if (source === null || !source.includes('finalizeManagedUsageRequest')) continue;
    for (const settlement of readSettlements(source)) {
      for (const { operation, constant, field } of metered) {
        const named = settlement.operation;
        if (named === null || (named.literal !== operation && named.identifier !== constant))
          continue;
        seen.set(operation, (seen.get(operation) ?? 0) + 1);
        if (settlement.outcome === 'completed' && !settlement.writes.has(field)) {
          failures.push(
            `${relative} settles a completed ${operation} without ${field}, so the allowance counts it as nothing`,
          );
        }
        if (settlement.outcome === 'failed' && settlement.mayWrite.has(field)) {
          failures.push(
            `${relative} writes ${field} on a released ${operation}, so a refused session spends the allowance`,
          );
        }
      }
    }
  }

  for (const [operation, count] of seen) {
    if (count === 0) {
      failures.push(`nothing under ${APP_DIR} settles ${operation}, which the allowance counts`);
    }
  }

  return failures;
}

function main() {
  const failures = checkVoiceSessionMetering();
  if (failures.length > 0) {
    console.error('Voice session metering failed:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log('Voice metering: every settled session writes the field the allowance sums.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
