#!/usr/bin/env node
// Every falsifiable sentence in docs/security/security.md carries an executable
// proof, and the document cannot drift from the index that names it.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DOCUMENT = 'docs/security/security.md';
export const INDEX = 'docs/security/security-claims.json';
export const SCOPE_MANIFEST = 'packages/contracts/cloud-contracts/src/connector-scopes.ts';

// A product claim with no executable proof is allowed only while it names why,
// and the set may shrink but never grow.
export const UNPROVEN_CEILING = 5;

// A sentence that states how this document is maintained, what an operator has
// to do by hand, or a risk the owner accepted, rather than product behaviour.
export const NARRATIVE_KINDS = new Set([
  'maintenance-rule',
  'operator-procedure',
  'accepted-risk',
  'blocked-by-human',
  'historical-record',
  'external-fact',
]);

const ASSERTION =
  /\b(never|always|every|cannot|refuses?|fails? closed|fail-closed|enforced|no [a-z-]+ (?:is|are|may|can|exists|enters|reaches)|must (?:never|not|be|say|have|stay|reinstall)|is not|does not|are not|only|excludes)\b/i;

const ID_SHAPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SCRIPT_KINDS = new Map([
  ['.ts', ts.ScriptKind.TS],
  ['.mts', ts.ScriptKind.TS],
  ['.cts', ts.ScriptKind.TS],
  ['.tsx', ts.ScriptKind.TSX],
  ['.js', ts.ScriptKind.JS],
  ['.mjs', ts.ScriptKind.JS],
  ['.cjs', ts.ScriptKind.JS],
  ['.jsx', ts.ScriptKind.JSX],
]);

const HASH_COMMENT_EXTENSIONS = new Set(['.yml', '.yaml', '.sh', '.toml', '.py']);

function isJsDocNode(node) {
  return node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode;
}

export function scriptKindFor(fileName) {
  return SCRIPT_KINDS.get(path.extname(fileName));
}

/**
 * The source with every comment blanked and every other character, line and
 * offset kept, so text a guard credits is text the program contains. TypeScript
 * and JavaScript, JSX included, are read through the compiler's own tokens, so
 * a `//` in a string, a regular expression or JSX text survives. YAML, shell,
 * TOML and Python lose whole-line comments and comments after whitespace; Rust
 * loses line, doc and nested block comments. Anything else is returned as it is.
 */
export function withoutComments(source, fileName) {
  const extension = path.extname(fileName);
  const kind = SCRIPT_KINDS.get(extension);
  if (kind !== undefined) {
    const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
    const out = [...source];
    const blank = (range) => {
      for (let index = range.pos; index < range.end; index += 1) {
        if (out[index] !== '\n') out[index] = ' ';
      }
    };
    const visit = (node) => {
      if (isJsDocNode(node)) return;
      const children = node.getChildren(sourceFile);
      if (children.length > 0) {
        for (const child of children) visit(child);
        return;
      }
      if (node.kind === ts.SyntaxKind.JsxText) return;
      for (const range of ts.getTrailingCommentRanges(source, node.pos) ?? []) blank(range);
      for (const range of ts.getLeadingCommentRanges(source, node.pos) ?? []) blank(range);
    };
    visit(sourceFile);
    return out.join('');
  }
  if (extension === '.rs') return scanRust(source, { literals: false });
  if (HASH_COMMENT_EXTENSIONS.has(extension)) {
    return source
      .split('\n')
      .map((line) => line.replace(/(^|\s)#(?![!{]).*$/u, (_, lead) => lead))
      .join('\n');
  }
  return source;
}

const RUST_RAW_STRING = /^b?r(#*)"/;
const RUST_CHAR = /^'(?:\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]{1,6}\}|.)|[^\\'\n])'/u;

/**
 * Rust source with every comment blanked, and with `literals` also the inside of
 * every string and character literal, each other character, line and offset kept.
 * Strings, raw strings and character literals are read whole, so a `//` or a brace
 * inside one is not code, and block comments nest as they do in Rust.
 */
function scanRust(source, { literals }) {
  const out = source.split('');
  const blank = (from, to) => {
    for (let index = from; index < to; index += 1) {
      if (out[index] !== '\n') out[index] = ' ';
    }
  };
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (char === '/' && next === '/') {
      const end = source.indexOf('\n', index);
      const stop = end === -1 ? source.length : end;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === '/' && next === '*') {
      let depth = 1;
      let cursor = index + 2;
      while (cursor < source.length && depth > 0) {
        if (source[cursor] === '/' && source[cursor + 1] === '*') {
          depth += 1;
          cursor += 2;
        } else if (source[cursor] === '*' && source[cursor + 1] === '/') {
          depth -= 1;
          cursor += 2;
        } else {
          cursor += 1;
        }
      }
      blank(index, cursor);
      index = cursor;
      continue;
    }
    const raw = /\w/.test(source[index - 1] ?? '')
      ? null
      : RUST_RAW_STRING.exec(source.slice(index, index + 300));
    if (raw) {
      const open = index + raw[0].length;
      const close = source.indexOf(`"${raw[1]}`, open);
      const end = close === -1 ? source.length : close;
      if (literals) blank(open, end);
      index = close === -1 ? source.length : close + 1 + raw[1].length;
      continue;
    }
    if (char === '"') {
      let cursor = index + 1;
      while (cursor < source.length && source[cursor] !== '"') {
        cursor += source[cursor] === '\\' ? 2 : 1;
      }
      if (literals) blank(index + 1, cursor);
      index = cursor + 1;
      continue;
    }
    if (char === "'") {
      const literal = RUST_CHAR.exec(source.slice(index, index + 16));
      if (literal) {
        if (literals) blank(index + 1, index + literal[0].length - 1);
        index += literal[0].length;
        continue;
      }
    }
    index += 1;
  }
  return out.join('');
}

const RUST_TEST_ATTRIBUTE = /#\[\s*(?:[A-Za-z_]\w*::)?test\b[^\]]*\]/;
const RUST_ASSERTION = /\b(?:debug_)?assert(?:_eq|_ne|_matches)?!\s*[([{]/;

/**
 * The Rust test functions named `name`: a `fn` under a `#[test]` or
 * `#[<runtime>::test]` attribute, read with comments and literal contents blanked,
 * so a name in a comment, a doc comment or a string is not a test. Each says
 * whether its body asserts.
 */
function rustTestsNamed(source, name) {
  const code = scanRust(source, { literals: true });
  const found = [];
  for (const match of code.matchAll(/\bfn\s+([A-Za-z_]\w*)\s*(?:<[^>{]*>)?\s*\(/g)) {
    if (match[1] !== name) continue;
    const before = code.slice(Math.max(0, match.index - 1000), match.index);
    const head = /((?:#\[[^\]]*\]\s*)+)(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?$/.exec(before);
    if (!head || !RUST_TEST_ATTRIBUTE.test(head[1])) continue;
    const open = code.indexOf('{', match.index + match[0].length);
    let close = open;
    for (let depth = 0; open !== -1 && close < code.length; close += 1) {
      if (code[close] === '{') depth += 1;
      if (code[close] === '}') depth -= 1;
      if (depth === 0) break;
    }
    const body = open === -1 ? '' : code.slice(open, close + 1);
    found.push({ title: match[1], asserts: RUST_ASSERTION.test(body) });
  }
  return found;
}

function normalise(text) {
  return text.replace(/\s+/g, ' ').trim();
}

export function extractClaimUnits(source) {
  const units = [];
  let inFence = false;
  let started = false;
  let section = '';
  let paragraph = [];

  const flush = () => {
    if (paragraph.length === 0) return;
    const text = paragraph.join(' ');
    for (const sentence of text.split(/(?<=\.)\s+(?=[A-Z`*_(~])/)) {
      const candidate = normalise(sentence);
      if (candidate && ASSERTION.test(candidate)) {
        units.push({ section, kind: 'prose', text: candidate });
      }
    }
    paragraph = [];
  };

  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('```')) {
      flush();
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (/^#{2,4}\s/.test(line)) {
      flush();
      section = line.replace(/^#+\s+/, '');
      started = true;
      continue;
    }
    if (!started) continue;
    if (line === '' || line === '---') {
      flush();
      continue;
    }
    if (line.startsWith('|')) {
      flush();
      if (/^\|[\s|:-]+\|$/.test(line)) {
        const previous = units[units.length - 1];
        if (previous && previous.kind === 'row') previous.isHeader = true;
        continue;
      }
      units.push({ section, kind: 'row', text: normalise(line) });
      continue;
    }
    if (/^(?:[-*]|\d+\.)\s/.test(line)) {
      flush();
      paragraph.push(line.replace(/^(?:[-*]|\d+\.)\s+/, ''));
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return units.filter((unit) => !unit.isHeader);
}

function readCeilingIds(source) {
  const start = source.indexOf('CONNECTOR_OAUTH_SCOPE_CEILINGS');
  if (start < 0) return null;
  const end = source.indexOf('\n};', start);
  if (end < 0) return null;
  const body = source.slice(start, end);
  return new Set([...body.matchAll(/^ {2}'?([a-z0-9-]+)'?:/gm)].map((match) => match[1]));
}

function readDocumentedCeilingIds(source) {
  const start = source.indexOf('### Ceiling table');
  if (start < 0) return null;
  const rest = source.slice(start + 1);
  const next = rest.indexOf('\n### ');
  const section = next < 0 ? rest : rest.slice(0, next);
  return new Set([...section.matchAll(/^\| `([a-z0-9-]+)`\s*\|/gm)].map((match) => match[1]));
}

function fileExists(root, relative) {
  const target = path.join(root, relative);
  return fs.existsSync(target) && fs.statSync(target).isFile();
}

function parseScript(file, source) {
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKindFor(file));
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

const DECLARATION_KINDS = [
  ts.isFunctionDeclaration,
  ts.isClassDeclaration,
  ts.isInterfaceDeclaration,
  ts.isTypeAliasDeclaration,
  ts.isEnumDeclaration,
  ts.isEnumMember,
  ts.isVariableDeclaration,
  ts.isBindingElement,
  ts.isMethodDeclaration,
  ts.isPropertyDeclaration,
  ts.isPropertyAssignment,
  ts.isPropertySignature,
  ts.isExportSpecifier,
];

/**
 * Names the file's code declares or uses. An import clause alone is not a use:
 * a file that imports a control and never calls it does not implement it, and a
 * comment or a string is not code at all.
 */
export function codeNames(file, source) {
  const names = new Set();
  walk(parseScript(file, source), (node) => {
    if (DECLARATION_KINDS.some((is) => is(node))) {
      const name = node.name;
      if (name && (ts.isIdentifier(name) || ts.isStringLiteral(name))) names.add(name.text);
      return;
    }
    if (ts.isIdentifier(node) && !ts.findAncestor(node, ts.isImportDeclaration)) {
      names.add(node.text);
    }
  });
  return names;
}

const TEST_CALLS = new Set(['test', 'it', 'describe', 'suite']);

function calleeRoot(expression) {
  let current = expression;
  while (ts.isCallExpression(current) || ts.isPropertyAccessExpression(current)) {
    current = current.expression;
  }
  return ts.isIdentifier(current) ? current.text : null;
}

function isTestCall(node) {
  return ts.isCallExpression(node) && TEST_CALLS.has(calleeRoot(node.expression));
}

function isAssertion(node) {
  if (!ts.isCallExpression(node)) return false;
  const root = calleeRoot(node.expression);
  if (root !== null && /^(?:expect|assert)/.test(root)) return true;
  return (
    ts.isPropertyAccessExpression(node.expression) &&
    root === 't' &&
    /^(?:assert|plan)$/.test(node.expression.name.text)
  );
}

function asserts(node) {
  let found = false;
  walk(node, (child) => {
    if (!found && isAssertion(child)) found = true;
  });
  return found;
}

/**
 * The test and describe calls whose title contains `name`, each with whether its
 * body asserts anything. A title in a comment is not a call and is not found.
 */
export function testsNamed(file, source, name) {
  if (path.extname(file) === '.rs') return rustTestsNamed(source, name);
  const found = [];
  walk(parseScript(file, source), (node) => {
    if (!isTestCall(node)) return;
    const [title, ...rest] = node.arguments;
    if (!title || !ts.isStringLiteralLike(title) || !title.text.includes(name)) return;
    found.push({ title: title.text, asserts: rest.some(asserts) });
  });
  return found;
}

function hasCode(file, source) {
  return withoutComments(source, file).trim().length > 0;
}

function checkReference(root, reference, label, failures, where) {
  const [relative, symbol] = reference.split('#');
  if (!fileExists(root, relative)) {
    failures.push(`${where}: ${label} "${relative}" does not exist`);
    return;
  }
  const contents = fs.readFileSync(path.join(root, relative), 'utf8');
  if (!symbol) {
    if (!hasCode(relative, contents)) {
      failures.push(`${where}: ${label} "${relative}" has no code`);
    }
    return;
  }
  // A script file names an identifier its code declares or uses; anything else,
  // a workflow key, a shell function or a code fragment, must be in its code.
  const found =
    scriptKindFor(relative) !== undefined && /^[A-Za-z_$][\w$]*$/.test(symbol)
      ? codeNames(relative, contents).has(symbol)
      : withoutComments(contents, relative).includes(symbol);
  if (!found) {
    failures.push(`${where}: ${label} "${relative}" no longer contains "${symbol}"`);
  }
}

function checkProof(root, proof, failures, where) {
  if (!proof || typeof proof !== 'object') {
    failures.push(`${where}: a proof entry is not an object`);
    return;
  }
  const { kind, file, name } = proof;
  if (kind !== 'guard' && kind !== 'test') {
    failures.push(`${where}: proof kind "${kind}" is neither "guard" nor "test"`);
    return;
  }
  if (typeof file !== 'string' || !fileExists(root, file)) {
    failures.push(`${where}: proof file "${file}" does not exist`);
    return;
  }
  const contents = fs.readFileSync(path.join(root, file), 'utf8');
  if (kind === 'guard') {
    if (!/^scripts\/check-[a-z0-9-]+\.mjs$/.test(file)) {
      failures.push(`${where}: guard proof "${file}" is not a scripts/check-*.mjs guard`);
      return;
    }
    if (!hasCode(file, contents)) {
      failures.push(`${where}: guard "${file}" has no code, so it checks nothing`);
    }
    const selfTest = file.replace(/\.mjs$/, '.test.mjs');
    if (!fileExists(root, selfTest)) {
      failures.push(`${where}: guard "${file}" has no self-test at "${selfTest}"`);
      return;
    }
    const testSource = fs.readFileSync(path.join(root, selfTest), 'utf8');
    const guardName = path.posix.basename(file);
    const runsGuard = withoutComments(testSource, selfTest).includes(guardName);
    const assertingTests = testsNamed(selfTest, testSource, '').filter((found) => found.asserts);
    if (!runsGuard || assertingTests.length === 0) {
      failures.push(
        `${where}: self-test "${selfTest}" has no asserting test that runs ${guardName}`,
      );
    }
    return;
  }
  if (typeof name !== 'string' || name.trim() === '') {
    failures.push(`${where}: test proof "${file}" names no test`);
    return;
  }
  const matches = testsNamed(file, contents, name);
  if (matches.length === 0) {
    failures.push(`${where}: test "${name}" no longer exists in "${file}"`);
  } else if (!matches.some((found) => found.asserts)) {
    failures.push(`${where}: test "${name}" in "${file}" asserts nothing`);
  }
}

function checkEntryShape(entry, position, seenIds, failures) {
  const where = `claim ${entry?.id ?? `#${position}`}`;
  if (!entry || typeof entry !== 'object') {
    failures.push(`claim #${position}: entry is not an object`);
    return false;
  }
  if (typeof entry.id !== 'string' || !ID_SHAPE.test(entry.id)) {
    failures.push(`${where}: id is not kebab-case`);
    return false;
  }
  if (seenIds.has(entry.id)) {
    failures.push(`${where}: id is used more than once`);
    return false;
  }
  seenIds.add(entry.id);
  if (typeof entry.section !== 'string' || entry.section.trim() === '') {
    failures.push(`${where}: no section`);
    return false;
  }
  if (entry.kind !== 'prose' && entry.kind !== 'rows') {
    failures.push(`${where}: kind "${entry.kind}" is neither "prose" nor "rows"`);
    return false;
  }
  if (entry.kind === 'prose' && (typeof entry.sentence !== 'string' || !entry.sentence.trim())) {
    failures.push(`${where}: no sentence`);
    return false;
  }
  if (entry.kind === 'rows' && (!Number.isInteger(entry.rows) || entry.rows < 1)) {
    failures.push(`${where}: rows is not a positive integer`);
    return false;
  }
  if (!Array.isArray(entry.implementation) || entry.implementation.length === 0) {
    failures.push(`${where}: names no implementing file`);
    return false;
  }
  return true;
}

export function runSecurityClaimsCheck(root) {
  const failures = [];
  const documentPath = path.join(root, DOCUMENT);
  const indexPath = path.join(root, INDEX);

  if (!fs.existsSync(documentPath)) return [`${DOCUMENT} does not exist`];
  if (!fs.existsSync(indexPath)) return [`${INDEX} does not exist`];

  const source = fs.readFileSync(documentPath, 'utf8');
  let index;
  try {
    index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  } catch (error) {
    return [`${INDEX} is not valid JSON: ${error.message}`];
  }

  if (index.document !== DOCUMENT) {
    failures.push(`${INDEX}: "document" is "${index.document}", expected "${DOCUMENT}"`);
  }
  const claims = Array.isArray(index.claims) ? index.claims : [];
  const unproven = Array.isArray(index.unproven) ? index.unproven : [];
  const narrative = Array.isArray(index.narrative) ? index.narrative : [];
  if (!Array.isArray(index.claims)) failures.push(`${INDEX}: "claims" is not an array`);
  if (!Array.isArray(index.unproven)) failures.push(`${INDEX}: "unproven" is not an array`);
  if (!Array.isArray(index.narrative)) failures.push(`${INDEX}: "narrative" is not an array`);

  if (unproven.length > UNPROVEN_CEILING) {
    failures.push(
      `${INDEX}: ${unproven.length} unproven claims exceeds the ceiling of ${UNPROVEN_CEILING}; a claim without a proof may only leave this list`,
    );
  }

  const units = extractClaimUnits(source);
  const proseUnits = units.filter((unit) => unit.kind === 'prose');
  const rowSections = new Map();
  for (const unit of units) {
    if (unit.kind !== 'row') continue;
    rowSections.set(unit.section, (rowSections.get(unit.section) ?? 0) + 1);
  }

  const claimedSentences = new Map();
  const claimedRowSections = new Map();
  const seenIds = new Set();

  const allEntries = [
    ...claims.map((entry) => ({ entry, list: 'claims' })),
    ...unproven.map((entry) => ({ entry, list: 'unproven' })),
    ...narrative.map((entry) => ({ entry, list: 'narrative' })),
  ];

  for (const [position, { entry, list }] of allEntries.entries()) {
    if (!checkEntryShape(entry, position, seenIds, failures)) continue;
    const where = `claim ${entry.id}`;

    if (list === 'claims') {
      if (!Array.isArray(entry.proof) || entry.proof.length === 0) {
        failures.push(`${where}: names no proof`);
      } else {
        for (const proof of entry.proof) checkProof(root, proof, failures, where);
      }
    } else {
      if (Array.isArray(entry.proof) && entry.proof.length > 0) {
        failures.push(`${where}: has a proof and belongs in "claims"`);
      }
      if (
        list === 'unproven' &&
        (typeof entry.reason !== 'string' || entry.reason.trim().length < 20)
      ) {
        failures.push(`${where}: is unproven and states no reason`);
      }
      if (list === 'narrative' && !NARRATIVE_KINDS.has(entry.why)) {
        failures.push(
          `${where}: narrative "why" is "${entry.why}", expected one of ${[...NARRATIVE_KINDS].join(', ')}`,
        );
      }
    }

    for (const reference of entry.implementation) {
      checkReference(root, reference, 'implementing file', failures, where);
    }

    if (entry.kind === 'prose') {
      const sentence = normalise(entry.sentence);
      const matches = proseUnits.filter((unit) => unit.text === sentence);
      if (matches.length === 0) {
        failures.push(
          `${where}: its sentence is no longer in ${DOCUMENT}; the document changed without the index: "${sentence.slice(0, 120)}"`,
        );
        continue;
      }
      if (matches.length > 1) {
        failures.push(
          `${where}: its sentence appears ${matches.length} times, so it cannot pin one claim`,
        );
      }
      if (matches[0].section !== entry.section) {
        failures.push(
          `${where}: indexed under section "${entry.section}" but the sentence is in "${matches[0].section}"`,
        );
      }
      const owner = claimedSentences.get(sentence);
      if (owner) failures.push(`${where}: duplicates claim ${owner}`);
      else claimedSentences.set(sentence, entry.id);
      continue;
    }

    const actual = rowSections.get(entry.section);
    if (actual === undefined) {
      failures.push(`${where}: section "${entry.section}" holds no table rows`);
      continue;
    }
    if (actual !== entry.rows) {
      failures.push(
        `${where}: section "${entry.section}" now holds ${actual} table rows, the index says ${entry.rows}`,
      );
    }
    const owner = claimedRowSections.get(entry.section);
    if (owner)
      failures.push(`${where}: section "${entry.section}" is already covered by claim ${owner}`);
    else claimedRowSections.set(entry.section, entry.id);
  }

  for (const unit of proseUnits) {
    if (!claimedSentences.has(unit.text)) {
      failures.push(
        `${DOCUMENT} <${unit.section}>: this claim has no entry in ${INDEX}: "${unit.text.slice(0, 140)}"`,
      );
    }
  }
  for (const section of rowSections.keys()) {
    if (!claimedRowSections.has(section)) {
      failures.push(`${DOCUMENT} <${section}>: this table has no entry in ${INDEX}`);
    }
  }

  const manifestPath = path.join(root, SCOPE_MANIFEST);
  if (!fs.existsSync(manifestPath)) {
    failures.push(`${SCOPE_MANIFEST} does not exist, so the ceiling table cannot be checked`);
  } else {
    const declared = readCeilingIds(fs.readFileSync(manifestPath, 'utf8'));
    const documented = readDocumentedCeilingIds(source);
    if (!declared)
      failures.push(`${SCOPE_MANIFEST}: CONNECTOR_OAUTH_SCOPE_CEILINGS could not be read`);
    else if (!documented) failures.push(`${DOCUMENT}: the ceiling table could not be read`);
    else {
      const missing = [...declared].filter((id) => !documented.has(id)).sort();
      const extra = [...documented].filter((id) => !declared.has(id)).sort();
      if (missing.length > 0) {
        failures.push(
          `${DOCUMENT}: the ceiling table omits connector(s) the manifest enforces: ${missing.join(', ')}`,
        );
      }
      if (extra.length > 0) {
        failures.push(
          `${DOCUMENT}: the ceiling table lists connector(s) the manifest does not enforce: ${extra.join(', ')}`,
        );
      }
    }
  }

  return failures;
}

function main() {
  const flag = process.argv.indexOf('--root');
  const root = flag >= 0 ? path.resolve(process.argv[flag + 1]) : repoRoot;
  const failures = runSecurityClaimsCheck(root);
  if (failures.length > 0) {
    console.error('Security claims are not backed by the index:\n');
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(`\n${failures.length} problem(s).`);
    process.exit(1);
  }
  console.log(
    'check-security-claims: every claim in docs/security/security.md is indexed and proved.',
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
