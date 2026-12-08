import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

export function readMigrations(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: fs.readFileSync(path.join(dir, name), 'utf8') }));
}

/**
 * The live body of each `create or replace function`, last definition winning,
 * so a trigger rewritten by a later migration is read as it will actually run.
 */
export function liveFunctionBodies(migrations) {
  const bodies = new Map();
  const header = /create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(/gi;
  for (const { sql } of migrations) {
    header.lastIndex = 0;
    let match;
    while ((match = header.exec(sql)) !== null) {
      const open = sql.indexOf('$$', match.index);
      if (open === -1) continue;
      const close = sql.indexOf('$$', open + 2);
      if (close === -1) continue;
      bodies.set(match[1], sql.slice(open + 2, close));
    }
  }
  return bodies;
}

export function stringArrayConst(source, name) {
  const start = source.indexOf(`${name} = [`);
  if (start === -1) return null;
  const end = source.indexOf(']', start);
  if (end === -1) return null;
  return [...source.slice(start, end).matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
}

export function checkConstraintValues(sql, column) {
  const at = sql.indexOf(`${column} in (`);
  if (at === -1) return null;
  const close = sql.indexOf(')', at);
  if (close === -1) return null;
  return [...sql.slice(at, close).matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
}

/** Every `(source_kind = 'x') = (x_id is not null)` pair in the table constraint. */
export function singleSourceMapping(sql) {
  return Object.fromEntries(
    [...sql.matchAll(/\(source_kind = '([a-z_]+)'\)\s*=\s*\((\w+) is not null\)/g)].map((match) => [
      match[1],
      match[2],
    ]),
  );
}

export function enqueueCaseKinds(sql) {
  return [
    ...new Set(
      [...sql.matchAll(/case when p_source_kind = '([a-z_]+)' then/g)].map((match) => match[1]),
    ),
  ];
}

export function cascadingColumns(sql) {
  return [
    ...sql.matchAll(/^\s*(\w+)\s+uuid\s+references\s+public\.\w+\(id\)\s+on delete cascade/gim),
  ].map((match) => match[1]);
}

/**
 * The clauses of the switch statement `marker` names (`switch (<discriminant>)`), read from the
 * syntax tree: only that statement's own `case '<kind>':` clauses, never text from a later switch.
 * A clause that falls through takes the body of the next clause that has statements.
 */
function switchClauses(source, marker) {
  const discriminant = /^switch\s*\(([\s\S]+)\)$/.exec(marker.trim())?.[1].replace(/\s+/g, '');
  if (!discriminant || !source.includes(marker)) return null;
  const sourceFile = ts.createSourceFile('loader.ts', source, ts.ScriptTarget.Latest, true);
  let statement = null;
  const visit = (node) => {
    if (statement) return;
    if (
      ts.isSwitchStatement(node) &&
      node.expression.getText(sourceFile).replace(/\s+/g, '') === discriminant
    ) {
      statement = node;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  if (!statement) return null;

  const clauses = statement.caseBlock.clauses;
  const arms = [];
  for (let index = 0; index < clauses.length; index += 1) {
    const clause = clauses[index];
    if (!ts.isCaseClause(clause)) continue;
    const label = clause.expression;
    if (!ts.isStringLiteral(label) && !ts.isNoSubstitutionTemplateLiteral(label)) continue;
    let owner = index;
    while (owner < clauses.length - 1 && clauses[owner].statements.length === 0) owner += 1;
    const body = clauses[owner].statements.map((node) => node.getFullText(sourceFile)).join('');
    arms.push({ kind: label.text, body });
  }
  return arms;
}

export function switchCaseArms(source, marker) {
  const arms = switchClauses(source, marker);
  return arms === null ? null : [...new Set(arms.map((arm) => arm.kind))];
}

/** Each `case 'kind':` arm's body, so what a loader admits can be read per kind. */
export function switchArmBodies(source, marker) {
  const arms = switchClauses(source, marker);
  if (arms === null) return null;
  const bodies = {};
  for (const { kind, body } of arms) if (!(kind in bodies)) bodies[kind] = body;
  return bodies;
}

export function quotedArgumentsTo(text, fn) {
  const needle = `${fn}(`;
  const found = [];
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    const close = text.indexOf(')', at);
    if (close === -1) break;
    for (const match of text.slice(at, close).matchAll(/'([a-z_]+)'/g)) found.push(match[1]);
  }
  return [...new Set(found)];
}
