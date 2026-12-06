// A project id travels from the client on every request, so it authorises
// nothing on its own: a project read is scoped only once an account is bound.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { readTableColumns } from '../check-resource-metadata.mjs';
import { expandProjectReadScope } from './project-scope-sql.mjs';

export const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

export const SERVER_ROOTS = Object.freeze(['apps/web/app', 'apps/web/lib']);

/** The project row itself: its primary key is the project id. */
export const PROJECT_ROOT_TABLE = 'user_projects';

const OWNER_COLUMNS = Object.freeze([
  'user_id',
  'owner_user_id',
  'owner_id',
  'created_by',
  'member_user_id',
  'organization_id',
  'shared_with_user_id',
]);

/** True when a condition of the statement compares an owner column. */
function bindsOwner(sql) {
  return sqlConstrainsColumn(sql, OWNER_COLUMNS);
}

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);

function isNonProduction(relativePath) {
  return (
    /\.(test|spec|bench|stories)\.[cm]?tsx?$/.test(relativePath) ||
    /\.d\.ts$/.test(relativePath) ||
    /(^|\/)(__tests__|__mocks__|__fixtures__|tests|fixtures|e2e|node_modules|\.next|\.turbo)\//.test(
      relativePath,
    )
  );
}

function walk(dir, repoRoot, out) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry);
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    const relative = path.relative(repoRoot, full).split(path.sep).join('/');
    if (info.isDirectory()) {
      if (!isNonProduction(`${relative}/`)) walk(full, repoRoot, out);
      continue;
    }
    if (!SOURCE_EXTENSIONS.has(path.extname(entry))) continue;
    if (isNonProduction(relative)) continue;
    out.push(relative);
  }
  return out;
}

export function productionFiles(repoRoot = REPO_ROOT) {
  const files = [];
  for (const root of SERVER_ROOTS) walk(path.join(repoRoot, root), repoRoot, files);
  return files.sort();
}

/**
 * Tables the migrations give a project scope to, plus the project row itself.
 * Enumerated from the SQL so a new project-scoped table joins the check.
 */
export function projectScopedTables(repoRoot = REPO_ROOT) {
  const tables = new Set([PROJECT_ROOT_TABLE]);
  for (const [table, columns] of readTableColumns(repoRoot)) {
    if (columns.has('project_id')) tables.add(table);
  }
  return tables;
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');
}

export function extractStatements(source) {
  const statements = [];
  const patterns = [
    /`([^`]*?(?:from|into|update|join)\s+(?:public\s*\.\s*)?[a-z_]+[\s\S]*?)`/gi,
    /'([^'\n]*?(?:from|into|update|join)\s+(?:public\s*\.\s*)?[a-z_]+[^'\n]*?)'/gi,
    /"([^"\n]*?(?:from|into|update|join)\s+(?:public\s*\.\s*)?[a-z_]+[^"\n]*?)"/gi,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(source))) {
      if (/^\s*(?:with|select|insert|update|delete)\b/i.test(match[1])) {
        statements.push({ sql: match[1], index: match.index });
      }
    }
  }
  return statements.sort((left, right) => left.index - right.index);
}

function tablesRead(sql, scoped) {
  const found = new Set();
  for (const match of sql.matchAll(
    /(?:from|join|into|update)\s+(?:public\s*\.\s*)?([a-z_][a-z0-9_]*)/gi,
  )) {
    const table = match[1].toLowerCase();
    if (scoped.has(table)) found.add(table);
  }
  return [...found];
}

function narrowsByProject(sql, tables) {
  if (sqlConstrainsColumn(sql, ['project_id'])) return true;
  return tables.includes(PROJECT_ROOT_TABLE) && sqlConstrainsColumn(sql, ['id']);
}

/**
 * A statement whose own conditions bind the project row to an account. Reading
 * project rows through it is what makes a later project_id predicate safe, in
 * the same function: an authorisation another function performed, for a
 * project it was handed, says nothing about the project this one reads.
 */
function authorisesProject(sql, tables) {
  return tables.includes(PROJECT_ROOT_TABLE) && narrowsByProject(sql, tables) && bindsOwner(sql);
}

/** The innermost function around each offset, as its [start, end) span. */
function functionScopes(source) {
  const tree = ts.createSourceFile(
    'module.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const functions = [];
  const visit = (node) => {
    if (ts.isFunctionLike(node) && node.body) functions.push([node.getStart(tree), node.end]);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return (offset) => {
    let best = [0, source.length];
    for (const [start, end] of functions) {
      if (start <= offset && offset < end && end - start < best[1] - best[0]) best = [start, end];
    }
    return best;
  };
}

/** The one loader that binds the owner, the workspace and the lifecycle. */
export const CONTEXT_LOADER = 'loadProjectContext';

/** Renderers that turn a project into text a model reads. */
export const CONTEXT_RENDERERS = Object.freeze([
  'renderProjectContext',
  'formatProjectSystemPrompt',
]);

/**
 * The loader answers null for a project that is archived, deleted, or no longer
 * this account's, so a caller that does not test the result runs unscoped.
 */
function handlesNull(source, name) {
  return new RegExp(
    [
      `!\\s*${name}\\b`,
      `\\bif\\s*\\(\\s*${name}\\s*\\)`,
      `\\b${name}\\s*(?:===|!==|==|!=)\\s*null`,
      `\\b${name}\\s*\\?`,
      `\\b${name}\\s*&&`,
    ].join('|'),
  ).test(source);
}

/**
 * How far past the call the test may sit. A null test further away than this is
 * not guarding this call, and the same name is often a parameter elsewhere.
 */
const NULL_CHECK_WINDOW_LINES = 25;

function windowAfter(source, index) {
  const rest = source.slice(index);
  return rest.split('\n').slice(0, NULL_CHECK_WINDOW_LINES).join('\n');
}

export function findUncheckedProjectContextLoads(
  repoRoot = REPO_ROOT,
  files = productionFiles(repoRoot),
) {
  const findings = [];
  const call = new RegExp(`\\b${CONTEXT_LOADER}\\s*\\(`, 'g');
  const assignment = new RegExp(
    `(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*(?::[^=]+)?=[^;]*?\\b${CONTEXT_LOADER}\\s*\\($`,
  );

  for (const relative of files) {
    if (relative.endsWith('lib/services/project-context-service.ts')) continue;
    let source;
    try {
      source = stripComments(readFileSync(path.join(repoRoot, relative), 'utf8'));
    } catch {
      continue;
    }
    call.lastIndex = 0;
    let match;
    while ((match = call.exec(source))) {
      const line = source.slice(0, match.index).split('\n').length;
      const assigned = assignment.exec(source.slice(0, match.index + match[0].length));
      if (!assigned) {
        findings.push({ file: relative, line, binding: null });
        continue;
      }
      if (!handlesNull(windowAfter(source, match.index), assigned[1])) {
        findings.push({ file: relative, line, binding: assigned[1] });
      }
    }
  }
  return findings;
}

/**
 * Modules that render a project into a prompt without loading it through the
 * scoped loader, which is how an unscoped project reaches a model.
 */
export function findUnloadedProjectRenders(
  repoRoot = REPO_ROOT,
  files = productionFiles(repoRoot),
) {
  const findings = [];
  for (const relative of files) {
    if (relative.endsWith('lib/services/project-context-service.ts')) continue;
    let source;
    try {
      source = stripComments(readFileSync(path.join(repoRoot, relative), 'utf8'));
    } catch {
      continue;
    }
    const rendered = CONTEXT_RENDERERS.filter((name) =>
      new RegExp(`\\b${name}\\s*\\(`).test(source),
    );
    if (rendered.length === 0) continue;
    if (new RegExp(`\\b${CONTEXT_LOADER}\\s*\\(`).test(source)) continue;
    findings.push({ file: relative, renderers: rendered });
  }
  return findings;
}

const TEMPLATE_CONSTANT = /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*`([^`]*)`/g;
const NAMED_IMPORT = /import\s+\{([^}]*)\}\s*from\s*'@\/([^']+)'/g;
const BARE_INTERPOLATION = /\$\{\s*([A-Za-z_$][\w$]*)\s*\}/g;

function templateConstants(source) {
  return new Map([...source.matchAll(TEMPLATE_CONSTANT)].map((match) => [match[1], match[2]]));
}

/**
 * The SQL fragments a module can splice into a statement by name: its own
 * template constants and the ones it imports from another server module.
 * A fragment that binds the owner binds it in every statement it is spliced
 * into, so the statement is judged with the fragment's text in place.
 */
function spliceableFragments(source, repoRoot) {
  const fragments = templateConstants(source);
  for (const match of source.matchAll(NAMED_IMPORT)) {
    let imported;
    try {
      imported = stripComments(
        readFileSync(path.join(repoRoot, `apps/web/${match[2]}.ts`), 'utf8'),
      );
    } catch {
      continue;
    }
    const exported = templateConstants(imported);
    for (const specifier of match[1].split(',')) {
      const [name, local = name] = specifier.trim().split(/\s+as\s+/);
      if (name && exported.has(name)) fragments.set(local, exported.get(name));
    }
  }
  return fragments;
}

function spliceFragments(sql, fragments) {
  return sql.replace(BARE_INTERPOLATION, (whole, name) => fragments.get(name) ?? whole);
}

export function findUnscopedProjectReads(repoRoot = REPO_ROOT, files = productionFiles(repoRoot)) {
  const scoped = projectScopedTables(repoRoot);
  const findings = [];

  for (const relative of files) {
    let source;
    try {
      source = stripComments(readFileSync(path.join(repoRoot, relative), 'utf8'));
    } catch {
      continue;
    }
    let statements = extractStatements(source);
    if (statements.some((statement) => statement.sql.includes('${'))) {
      const fragments = spliceableFragments(source, repoRoot);
      statements = statements.map((statement) => ({
        ...statement,
        sql: spliceFragments(statement.sql, fragments),
      }));
    }
    const scopeOf = functionScopes(source);
    // An authorisation covers what runs after it in the same function or in a
    // closure inside it, never a sibling function.
    const authorisations = [];
    for (const statement of statements) {
      statement.sql = expandProjectReadScope(statement.sql, source, relative, repoRoot);
      const tables = tablesRead(statement.sql, scoped);
      if (tables.length === 0) continue;
      if (authorisesProject(statement.sql, tables)) {
        authorisations.push({ scope: scopeOf(statement.index), at: statement.index });
        continue;
      }
      if (!narrowsByProject(statement.sql, tables)) continue;
      if (bindsOwner(statement.sql)) continue;
      const authorised = authorisations.some(
        ({ scope: [start, end], at }) =>
          at < statement.index && start <= statement.index && statement.index < end,
      );
      if (authorised) continue;
      findings.push({
        file: relative,
        tables: tables.sort(),
        line: source.slice(0, statement.index).split('\n').length,
        sql: statement.sql.replace(/\s+/g, ' ').trim().slice(0, 160),
      });
    }
  }

  return findings;
}

// ---------------------------------------------------------------------------
// SQL predicate regions, shared by the tenant-isolation guards (db, membership,
// memory, unattended work, usage pool, Work task and project reads). A column
// constrains rows only where SQL evaluates it as a condition: a WHERE, a JOIN
// ON, a HAVING or a policy USING clause, or the column list an INSERT writes.
// The same name in a select list, a RETURNING list, a SET list, a quoted value
// or a comment constrains nothing.
// ---------------------------------------------------------------------------

/**
 * SQL text with `--` and nested block comments blanked and the inside of quoted
 * strings and quoted identifiers blanked, offsets and line breaks kept. A
 * `${...}` interpolation is left as written for the caller to resolve.
 */
export function maskSqlText(sql) {
  const out = sql.split('');
  const blank = (at) => {
    if (out[at] !== '\n') out[at] = ' ';
  };
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === '$' && sql[i + 1] === '{') {
      let depth = 0;
      while (i < sql.length) {
        if (sql[i] === '{') depth += 1;
        else if (sql[i] === '}' && --depth === 0) break;
        i += 1;
      }
      i += 1;
    } else if (c === "'" || c === '"') {
      i += 1;
      while (i < sql.length) {
        if (sql[i] === c && sql[i + 1] === c) {
          blank(i);
          blank(i + 1);
          i += 2;
        } else if (sql[i] === c) {
          i += 1;
          break;
        } else blank(i++);
      }
    } else if (c === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') blank(i++);
    } else if (c === '/' && sql[i + 1] === '*') {
      let depth = 0;
      while (i < sql.length) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth += 1;
          blank(i);
          blank(i + 1);
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth -= 1;
          blank(i);
          blank(i + 1);
          i += 2;
          if (depth === 0) break;
        } else blank(i++);
      }
    } else i += 1;
  }
  return out.join('');
}

const REGION_START = /\b(where|having|on(?!\s+conflict\b)|using(?=\s*\())\b/gi;
const REGION_END =
  /^(?:group\s+by|order\s+by|limit|offset|returning|window|union|intersect|except|on\s+conflict|do\s+(?:update|nothing)|for\s+(?:update|share|no\s+key|key)|join|inner|left|right|full|cross|natural|set|values|select|from|where|having|with\s+check|to)\b/i;

/**
 * The condition clauses of a statement, as masked lower-case text, plus each
 * INSERT column list. Nested subqueries stay inside the clause that holds them
 * and contribute their own clauses too.
 */
/**
 * Spans of a statement that only compute output: each select list (from SELECT
 * to its FROM, or the end of its group) and each RETURNING list. A condition
 * inside one, such as an EXISTS projected as a column, filters no row.
 */
function projectionSpans(text) {
  const spans = [];
  const groupEnd = (from) => {
    let depth = 0;
    for (let i = from; i < text.length; i += 1) {
      if (text[i] === '(') depth += 1;
      else if (text[i] === ')' && --depth < 0) return i;
    }
    return text.length;
  };
  for (const match of text.matchAll(/\b(select|returning)\b/g)) {
    const start = match.index + match[0].length;
    const end = groupEnd(start);
    if (match[1] === 'returning') {
      spans.push([start, end]);
      continue;
    }
    let depth = 0;
    let stop = end;
    for (let i = start; i < end; i += 1) {
      if (text[i] === '(') depth += 1;
      else if (text[i] === ')') depth -= 1;
      else if (depth === 0 && /^from\b/.test(text.slice(i)) && !/[a-z0-9_]/.test(text[i - 1])) {
        if (!/\bdistinct\s+$/.test(text.slice(start, i))) {
          stop = i;
          break;
        }
      }
    }
    spans.push([start, stop]);
  }
  return spans;
}

export function sqlPredicateRegions(sql) {
  const text = maskSqlText(sql).toLowerCase();
  const regions = [];
  const projections = projectionSpans(text);
  for (const match of text.matchAll(REGION_START)) {
    if (projections.some(([from, to]) => match.index >= from && match.index < to)) continue;
    const start = match.index + match[0].length;
    let depth = 0;
    let end = text.length;
    for (let i = start; i < text.length; i += 1) {
      const c = text[i];
      if (c === '(') depth += 1;
      else if (c === ')') {
        depth -= 1;
        if (depth < 0) {
          end = i;
          break;
        }
      } else if (c === ';' && depth === 0) {
        end = i;
        break;
      } else if (depth === 0 && /[a-z]/.test(c) && !/[a-z0-9_$.]/.test(text[i - 1] ?? ' ')) {
        if (REGION_END.test(text.slice(i)) && !/\bdistinct\s+$/.test(text.slice(start, i))) {
          end = i;
          break;
        }
      }
    }
    regions.push(text.slice(start, end));
  }
  for (const match of text.matchAll(
    /\binsert\s+into\s+[a-z0-9_."]+\s*(?:as\s+[a-z_]+\s*)?\(([^)]*)\)/gi,
  )) {
    regions.push(` ${match[1]} `);
  }
  return regions;
}

const COMPARISON_OPERATORS = new Set([
  '=',
  '<>',
  '!=',
  '<=',
  '>=',
  '<',
  '>',
  '@>',
  '<@',
  '&&',
  'in',
  'is',
  'between',
  'like',
  'ilike',
]);
const OPERAND_FILLER = new Set(['not', 'distinct', 'from', 'any', 'all', '(', 'array', 'some']);

function escapeColumn(column) {
  return column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sqlTokens(region) {
  return [
    ...region.matchAll(
      /\$\{[^}]*\}|\$\d+(?:::[a-z_\[\]]+)?|[a-z_][a-z0-9_]*(?:\s*\.\s*[a-z_][a-z0-9_]*)*|\d+(?:\.\d+)?|<>|!=|<=|>=|@>|<@|&&|::|[=<>(),]/gi,
    ),
  ].map((match) => match[0].replace(/\s+/g, '').toLowerCase());
}

const columnOf = (token) => token.split('.').pop();

/** The tokens of the operand ending just before `index`: one term or one (...) group. */
function operandBefore(tokens, index) {
  let end = index - 1;
  while (end >= 1 && tokens[end - 1] === '::') end -= 2;
  if (tokens[end] !== ')') return end >= 0 ? [tokens[end]] : [];
  let depth = 0;
  for (let i = end; i >= 0; i -= 1) {
    if (tokens[i] === ')') depth += 1;
    else if (tokens[i] === '(' && --depth === 0) {
      const head = i > 0 && /^[a-z_]/.test(tokens[i - 1]) ? i - 1 : i;
      return tokens.slice(head, end + 1).filter((token) => !'(),'.includes(token));
    }
  }
  return [];
}

/** The tokens of the operand starting just after `index`, past NOT, ANY and the like. */
function operandAfter(tokens, index) {
  let start = index + 1;
  while (start < tokens.length && OPERAND_FILLER.has(tokens[start]) && tokens[start] !== '(') {
    start += 1;
  }
  if (tokens[start] !== '(' && tokens[start + 1] !== '(') {
    return start < tokens.length ? [tokens[start]] : [];
  }
  const open = tokens[start] === '(' ? start : start + 1;
  let depth = 0;
  for (let i = open; i < tokens.length; i += 1) {
    if (tokens[i] === '(') depth += 1;
    else if (tokens[i] === ')' && --depth === 0) {
      return tokens.slice(start, i + 1).filter((token) => !'(),'.includes(token));
    }
  }
  return tokens.slice(start).filter((token) => !'(),'.includes(token));
}

/**
 * True when some predicate region compares one of `columns` against something
 * other than the same column, or an INSERT names it among the columns it
 * writes. `user_id = user_id` is true for every row and constrains nothing.
 */
export function sqlConstrainsColumn(sql, columns) {
  const wanted = new Set(
    (Array.isArray(columns) ? columns : [columns]).map((c) => c.toLowerCase()),
  );
  const text = maskSqlText(sql).toLowerCase();
  for (const match of text.matchAll(
    /\binsert\s+into\s+[a-z0-9_."]+\s*(?:as\s+[a-z_]+\s*)?\(([^)]*)\)/gi,
  )) {
    if (sqlTokens(match[1]).some((token) => wanted.has(columnOf(token)))) return true;
  }
  for (const region of sqlPredicateRegions(sql)) {
    const tokens = sqlTokens(region);
    for (let i = 0; i < tokens.length; i += 1) {
      if (!COMPARISON_OPERATORS.has(tokens[i])) continue;
      const lhs = operandBefore(tokens, i);
      const rhs = operandAfter(tokens, i);
      const hit = (operand) =>
        operand.some((token) => wanted.has(columnOf(token)) && !/^[\d$]/.test(token));
      if (!hit(lhs) && !hit(rhs)) continue;
      if (lhs.join(' ') === rhs.join(' ')) continue;
      return true;
    }
  }
  return false;
}

/** True when some predicate region calls one of `functions` (`name(`), not names it. */
export function sqlPredicateCalls(sql, functions) {
  const call = new RegExp(
    `(?<![a-z0-9_$])(?:[a-z_]+\\.)?(?:${functions.map(escapeColumn).join('|')})\\s*\\(`,
    'i',
  );
  return sqlPredicateRegions(sql).some((region) => call.test(region));
}

/** The paren groups around `index`, innermost first, as [open, close) offsets. */
function enclosingGroups(text, index) {
  const groups = [];
  let depth = 0;
  for (let i = index - 1; i >= 0; i -= 1) {
    if (text[i] === ')') depth += 1;
    else if (text[i] === '(') {
      if (depth > 0) depth -= 1;
      else {
        let inner = 0;
        let close = text.length;
        for (let j = i + 1; j < text.length; j += 1) {
          if (text[j] === '(') inner += 1;
          else if (text[j] === ')' && inner-- === 0) {
            close = j;
            break;
          }
        }
        groups.push([i + 1, close]);
      }
    }
  }
  groups.push([0, text.length]);
  return groups;
}

/** A group's own text with every nested parenthesised group blanked out. */
function ownLevel(text) {
  let depth = 0;
  return [...text]
    .map((c) => {
      if (c === '(') return depth++ === 0 ? c : ' ';
      if (c === ')') return --depth === 0 ? c : ' ';
      return depth > 0 && c !== '\n' ? ' ' : c;
    })
    .join('');
}

/**
 * The query with the body of every CTE it never reads blanked out, so an
 * owner-bound sibling (an insert that names the owner, a scoped select nobody
 * joins) does not lend its condition to the statement beside it. A CTE the
 * query reads (FROM, JOIN, USING or a FROM list, by name) keeps its body: its condition then does
 * bound what the query touches. `at` is the reference being judged, whose own
 * CTE is never blanked.
 */
function withoutUnreadCtes(group, at) {
  const text = maskSqlText(group).toLowerCase();
  const definitions = [];
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') depth -= 1;
    if (depth !== 0) continue;
    const head =
      /^(?:\bwith\s+(?:recursive\s+)?|,\s*)([a-z_][a-z0-9_]*)\s+as\s+(?:not\s+)?(?:materialized\s+)?\(/.exec(
        text.slice(i),
      );
    if (!head || (i > 0 && /[a-z0-9_]/.test(text[i - 1]) && text[i] !== ',')) continue;
    const open = i + head[0].length - 1;
    let inner = 0;
    let close = text.length;
    for (let j = open; j < text.length; j += 1) {
      if (text[j] === '(') inner += 1;
      else if (text[j] === ')' && --inner === 0) {
        close = j;
        break;
      }
    }
    definitions.push({ name: head[1], open, close });
    i = close;
  }
  const out = group.split('');
  for (const { name, open, close } of definitions) {
    if (at > open && at < close) continue;
    const rest = text.slice(0, open) + text.slice(close);
    if (new RegExp(`\\b(?:from|join|using)\\s+${name}\\b|,\\s*${name}\\b`).test(rest)) continue;
    for (let k = open + 1; k < close; k += 1) if (out[k] !== '\n') out[k] = ' ';
  }
  return out.join('');
}

/**
 * The tables among `tables` that some reference in `sql` reaches without a
 * scope: each FROM, JOIN, INTO or UPDATE of one has to be bound by
 * `scoped(text, table)` applied to the query that holds it (its subqueries included), or to the
 * conditions of a query that encloses it. A sibling CTE or a projected
 * subquery that is scoped does not scope this reference.
 */
export function sqlUnscopedRelations(sql, tables, scoped) {
  const names = [...tables].map(escapeColumn);
  if (names.length === 0) return [];
  const text = maskSqlText(sql).toLowerCase();
  const touch = new RegExp(
    `\\b(?:from|join|into|update)\\s+(?:only\\s+)?(?:public\\s*\\.\\s*)?(${names.join('|')})\\b`,
    'g',
  );
  const unscoped = new Set();
  for (const match of text.matchAll(touch)) {
    const [inner, ...outer] = enclosingGroups(text, match.index);
    const own = withoutUnreadCtes(sql.slice(inner[0], inner[1]), match.index - inner[0]);
    if (scoped(own, match[1])) continue;
    if (outer.some(([open, close]) => scoped(ownLevel(sql.slice(open, close)), match[1]))) continue;
    unscoped.add(match[1]);
  }
  return [...unscoped];
}
