#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { GIT_MAX_BUFFER } from './lib/git-output.mjs';

const root = process.cwd();

const SOURCE_EXTENSIONS = new Set(['.cjs', '.js', '.jsx', '.mjs', '.rs', '.ts', '.tsx']);
const MANIFEST_BASENAMES = new Set(['package.json', 'Cargo.toml']);
// A guard and its test have to spell out the shapes they reject.
const EXEMPT_FILES = new Set([
  'scripts/check-llm-failure-guardrails.mjs',
  'scripts/check-llm-failure-guardrails.test.mjs',
  'scripts/check-raw-html-sinks.test.mjs',
  'scripts/lib/raw-html-sinks.mjs',
  'scripts/check-test-integrity.mjs',
  'scripts/check-test-integrity.test.mjs',
]);
const EXEMPT_PATH_PREFIXES = [];
const TAXONOMY_PATH = 'docs/agent-context/llm-failure-taxonomy.json';
const SKIP_RATCHET_PATH = 'scripts/config/skipped-test-ratchet.json';

const TEST_THEATER_PATTERNS = [
  {
    regex: /\bexpect\s*\(\s*true\s*\)\s*\.toBe\s*\(\s*true\s*\)/g,
    label: 'expect(true).toBe(true)',
  },
  {
    regex: /\bassert_eq!\s*\(\s*true\s*,/g,
    label: 'assert_eq!(true, ...)',
  },
  {
    regex: /\bassert!\s*\(\s*true\s*\)/g,
    label: 'assert!(true)',
  },
  {
    regex:
      /\bexpect\s*\(\s*(true|false|0|1|''|"")\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)/g,
    label: 'a literal compared against itself asserts nothing about the code under test',
  },
  {
    regex: /\bexpect\s*\(\s*(?:true|1)\s*\)\s*\.\s*(?:toBeTruthy|toBeDefined)\s*\(/g,
    label: 'expect(<truthy literal>).toBeTruthy() asserts nothing',
  },
  {
    regex: /\bassert_eq!\s*\(\s*([\w.]+)\s*,\s*\1\s*[,)]/g,
    label: 'assert_eq! compares a value against itself',
  },
  {
    regex: /\.\s*(?:toEqual|toBe|toStrictEqual)\s*\(\s*expect\s*\.\s*anything\s*\(\s*\)\s*\)/g,
    label: 'toEqual(expect.anything()) accepts every value but undefined and null',
  },
  {
    regex: /\.\s*length\s*\)\s*\.\s*toBeGreaterThanOrEqual\s*\(\s*0\s*\)/g,
    label: 'a length is never below zero, so this assertion passes on an empty result',
  },
  {
    regex: /\.\s*toContain\s*\(\s*(?:''|"")\s*\)/g,
    label: 'every string contains the empty string',
  },
];

const PRODUCTION_STUB_PATTERNS = [
  {
    regex: /\bthrow\s+new\s+Error\s*\(\s*['"`][Nn]ot implemented/g,
    label: 'throw new Error("not implemented")',
  },
  {
    regex: /\btodo!\s*\(/g,
    label: 'todo!() macro',
  },
  {
    regex: /\bunimplemented!\s*\(/g,
    label: 'unimplemented!() macro',
  },
];

const STRICT_PRODUCTION_PATTERNS = [
  {
    regex:
      /\b(?:TODO|FIXME|HACK|XXX)\b[^\n]*(?:implement|wire|finish|later|placeholder|stub|fake|mock|temporary|coming soon)/gi,
    label: 'production placeholder TODO/FIXME/HACK',
  },
  {
    regex: /\b(?:pseudo|pretend|simulated|fake)\s+implementation\b/gi,
    label: 'fake implementation wording in production source',
  },
  {
    regex: /\b(?:implementation|compile|green check)\s+theater\b/gi,
    label: 'implementation/compile/green-check theater wording in production source',
  },
  {
    regex: /\b(?:dummy|mock|fake)\s+(?:response|user|implementation)\b/gi,
    label: 'production dummy/mock/fake response marker',
  },
];

const STRICT_SOURCE_PATTERNS = [
  {
    regex: /\b(?:describe|it|test)\.skip(?:If)?\s*\(/g,
    label: 'skipped test or conditional skipped test',
  },
  {
    regex: /#\s*\[\s*ignore\s*\]/g,
    label: 'ignored Rust test',
  },
  {
    regex: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g,
    label: 'empty catch block',
  },
  {
    regex: /\b(?:eval|Function)\s*\(/g,
    label: 'dynamic code execution sink',
  },
  {
    regex: /\bdangerouslySetInnerHTML\b/g,
    label: 'raw HTML rendering sink',
  },
];

const SKIP_CENSUS_PATTERNS = [
  {
    regex: /\b(?:describe|it|test)\.skip(?:If)?\s*\(/g,
    kind: 'js-skip',
  },
  {
    regex: /#\s*\[\s*ignore\s*(?:=\s*"([^"]*)")?\s*\]/g,
    kind: 'rust-ignore',
  },
];

/**
 * Lexical class of every character of a source file, so a census reads code as code: a closed
 * comment before a call does not hide it, and a string or a comment that spells a call or a
 * directive is not one. JavaScript and TypeScript are classified from the TypeScript parse tree
 * (its leaves are the literal and code tokens; what lies between them is scanned for comments);
 * Rust and CSS by small lexers that know their comment and string forms.
 */
export const CODE = 1;
export const LITERAL = 2;
export const COMMENT = 3;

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

const LITERAL_KINDS = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.RegularExpressionLiteral,
  ts.SyntaxKind.JsxText,
]);

const COMMENT_TRIVIA = new Set([
  ts.SyntaxKind.SingleLineCommentTrivia,
  ts.SyntaxKind.MultiLineCommentTrivia,
  ts.SyntaxKind.ShebangTrivia,
]);

const UNCLASSIFIED_TRIVIA = new Set([
  ts.SyntaxKind.WhitespaceTrivia,
  ts.SyntaxKind.NewLineTrivia,
  ts.SyntaxKind.ConflictMarkerTrivia,
]);

function classifyScript(text, fileName, scriptKind) {
  const classes = new Uint8Array(text.length);
  const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, false, scriptKind);
  const leaves = [];
  const visit = (node) => {
    let parent = false;
    ts.forEachChild(node, (child) => {
      parent = true;
      visit(child);
    });
    if (!parent) leaves.push(node);
  };
  ts.forEachChild(sourceFile, visit);
  leaves.sort((a, b) => a.pos - b.pos);

  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard);
  const scanGap = (from, to) => {
    if (to <= from) return;
    scanner.setText(text, from, to - from);
    for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
      if (UNCLASSIFIED_TRIVIA.has(kind)) continue;
      classes.fill(
        COMMENT_TRIVIA.has(kind) ? COMMENT : CODE,
        scanner.getTokenStart(),
        scanner.getTokenEnd(),
      );
    }
  };

  let cursor = 0;
  for (const leaf of leaves) {
    // A childless node that is not a token (an empty block, `{}` in JSX) holds only punctuation
    // and trivia, so it is scanned like the gaps between tokens.
    if (leaf.kind > ts.SyntaxKind.LastToken) continue;
    const start = Math.max(cursor, leaf.getStart(sourceFile));
    scanGap(cursor, start);
    if (leaf.end > start) {
      classes.fill(LITERAL_KINDS.has(leaf.kind) ? LITERAL : CODE, start, leaf.end);
    }
    cursor = Math.max(cursor, leaf.end);
  }
  scanGap(cursor, text.length);
  return classes;
}

const RUST_RAW_STRING = /(?:b|c)?r(#*)"/y;
const RUST_CHAR = /b?'(?:\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]{1,6}\}|[^\n])|[^\\'\n])'/y;
const IDENTIFIER_CHAR = /[A-Za-z0-9_]/;

function classifyRust(text) {
  const classes = new Uint8Array(text.length);
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    const following = text[i + 1];
    const afterIdentifier = IDENTIFIER_CHAR.test(text[i - 1] ?? '');
    if (char === '/' && following === '/') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      classes.fill(COMMENT, i, stop);
      i = stop;
      continue;
    }
    if (char === '/' && following === '*') {
      let depth = 1;
      let j = i + 2;
      while (j < text.length && depth > 0) {
        if (text.startsWith('/*', j)) {
          depth += 1;
          j += 2;
        } else if (text.startsWith('*/', j)) {
          depth -= 1;
          j += 2;
        } else {
          j += 1;
        }
      }
      classes.fill(COMMENT, i, j);
      i = j;
      continue;
    }
    RUST_RAW_STRING.lastIndex = i;
    const raw = afterIdentifier ? null : RUST_RAW_STRING.exec(text);
    if (raw) {
      const close = text.indexOf(`"${raw[1]}`, RUST_RAW_STRING.lastIndex);
      const stop = close === -1 ? text.length : close + 1 + raw[1].length;
      classes.fill(LITERAL, i, stop);
      i = stop;
      continue;
    }
    if (char === '"' || (!afterIdentifier && (char === 'b' || char === 'c') && following === '"')) {
      let j = text.indexOf('"', i) + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      const stop = Math.min(j + 1, text.length);
      classes.fill(LITERAL, i, stop);
      i = stop;
      continue;
    }
    RUST_CHAR.lastIndex = i;
    const literal =
      !afterIdentifier && (char === "'" || char === 'b') ? RUST_CHAR.exec(text) : null;
    if (literal) {
      classes.fill(LITERAL, i, RUST_CHAR.lastIndex);
      i = RUST_CHAR.lastIndex;
      continue;
    }
    if (!/\s/.test(char)) classes[i] = CODE;
    i += 1;
  }
  return classes;
}

function classifyCss(text) {
  const classes = new Uint8Array(text.length);
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      classes.fill(COMMENT, i, stop);
      i = stop;
      continue;
    }
    if (char === '"' || char === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== char && text[j] !== '\n') {
        j += text[j] === '\\' ? 2 : 1;
      }
      const stop = Math.min(j + 1, text.length);
      classes.fill(LITERAL, i, stop);
      i = stop;
      continue;
    }
    if (!/\s/.test(char)) classes[i] = CODE;
    i += 1;
  }
  return classes;
}

export function classifySource(text, fileName) {
  const extension = path.extname(fileName).toLowerCase();
  if (extension === '.rs') return classifyRust(text);
  if (extension === '.css') return classifyCss(text);
  return classifyScript(text, fileName, SCRIPT_KINDS.get(extension) ?? ts.ScriptKind.TSX);
}

/** The text with every comment character blanked; offsets and line breaks are unchanged. */
export function blankComments(text, fileName, classes = classifySource(text, fileName)) {
  let out = '';
  let from = 0;
  for (let i = 0; i <= text.length; i += 1) {
    const inComment = i < text.length && classes[i] === COMMENT;
    const wasComment = i > 0 && classes[i - 1] === COMMENT;
    if (inComment === wasComment) continue;
    const run = text.slice(from, i);
    out += wasComment ? run.replace(/[^\r\n]/g, ' ') : run;
    from = i;
  }
  return out + text.slice(from);
}

function lazyClasses(text, fileName) {
  let classes = null;
  return () => (classes ??= classifySource(text, fileName));
}

function gitText(args, cwd = root) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: GIT_MAX_BUFFER,
    });
  } catch (error) {
    throw new Error(`Git ${args[0]} failed (${error.code ?? error.status ?? 'unknown'})`);
  }
}

export function gitFiles(args, cwd = root) {
  return gitText(args, cwd)
    .split('\0')
    .filter(Boolean)
    .map((file) => path.join(cwd, file));
}

const workingReader = {
  exists: existsSync,
  read: (file) => readFileSync(file, 'utf8'),
};

export function stagedReader(cwd = root) {
  const blobs = new Map();
  const indexEntries = () => gitText(['ls-files', '--stage', '-z'], cwd);
  const entries = indexEntries();
  for (const entry of entries.split('\0').filter(Boolean)) {
    const match = /^\d+ ([a-f0-9]+) ([0-3])\t([\s\S]+)$/.exec(entry);
    if (!match || match[2] !== '0') throw new Error('Staged guard requires a fully merged index');
    blobs.set(path.join(cwd, match[3]), match[1]);
  }
  return {
    exists: (file) => blobs.has(file),
    assertUnchanged: () => {
      if (entries !== indexEntries()) throw new Error('Staged index changed during validation');
    },
    read: (file) => {
      const blob = blobs.get(file);
      if (!blob) throw new Error(`Missing staged input: ${path.relative(cwd, file)}`);
      return gitText(['cat-file', 'blob', blob], cwd);
    },
  };
}

function rel(file) {
  return path.relative(root, file).replaceAll(path.sep, '/');
}

function isProductionPath(relativePath) {
  return (
    !/(^|\/)(__tests__|__mocks__|e2e|test|tests)(\/|$)/.test(relativePath) &&
    !/\.(test|spec)\.[cm]?[jt]sx?$/.test(relativePath)
  );
}

function isExemptPath(relativePath) {
  return EXEMPT_PATH_PREFIXES.some((prefix) => relativePath.startsWith(prefix));
}

function lineForOffset(text, offset) {
  return text.slice(0, offset).split('\n').length;
}

const ALLOW_DIRECTIVE = /llm-guardrail-allow:/g;

/**
 * A directive counts only where it is written in a comment, within two lines of the site. A site
 * inside a string is source the file embeds (a preview document, a generated script), so there a
 * directive inside the string, which is that embedded source's own comment, also counts.
 */
function isAllowedByAnnotation(lines, lineNo, classesOf, siteOffset) {
  const siteClass = classesOf()[siteOffset];
  let offset = 0;
  for (let i = 1; i < lineNo - 2 && i <= lines.length; i++) offset += lines[i - 1].length + 1;
  for (let i = Math.max(1, lineNo - 2); i <= lineNo + 2 && i <= lines.length; i++) {
    const line = lines[i - 1];
    ALLOW_DIRECTIVE.lastIndex = 0;
    let match;
    while ((match = ALLOW_DIRECTIVE.exec(line)) !== null) {
      const directiveClass = classesOf()[offset + match.index];
      if (directiveClass === COMMENT) return true;
      if (siteClass === LITERAL && directiveClass === LITERAL) return true;
    }
    offset += line.length + 1;
  }
  return false;
}

function isCommentLine(line) {
  const trimmed = line.trim();
  if (trimmed.startsWith('#[') || trimmed.startsWith('#![')) return false;
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('*') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('#')
  );
}

function collectPatternViolations(
  files,
  patterns,
  { productionOnly = false, reader = workingReader } = {},
) {
  const violations = [];
  for (const file of files) {
    const relativePath = rel(file);
    if (EXEMPT_FILES.has(relativePath)) continue;
    if (isExemptPath(relativePath)) continue;
    if (!SOURCE_EXTENSIONS.has(path.extname(file))) continue;
    if (productionOnly && !isProductionPath(relativePath)) continue;
    const text = reader.read(file);
    const lines = text.split('\n');
    const classesOf = lazyClasses(text, relativePath);
    for (const { regex, label } of patterns) {
      regex.lastIndex = 0;
      let match;
      while ((match = regex.exec(text)) !== null) {
        const lineNo = lineForOffset(text, match.index);
        if (isAllowedByAnnotation(lines, lineNo, classesOf, match.index)) continue;
        if (isCommentLine(lines[lineNo - 1] ?? '')) continue;
        violations.push(`${relativePath}:${lineNo} ${label}`);
      }
    }
  }
  return violations;
}

/**
 * Skip sites are counted where the skip is code: a skip spelled in a comment or a string is not
 * one, and a closed comment in front of a real skip does not hide it.
 */
export function scanSkipSites(relativePath, text) {
  const sites = [];
  const lines = text.split('\n');
  const classesOf = lazyClasses(text, relativePath);
  for (const { regex, kind } of SKIP_CENSUS_PATTERNS) {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (classesOf()[match.index] !== CODE) continue;
      const lineNo = lineForOffset(text, match.index);
      const reason = match[1];
      const justification =
        kind === 'rust-ignore' && typeof reason === 'string' && reason.trim() !== ''
          ? 'reason'
          : isAllowedByAnnotation(lines, lineNo, classesOf, match.index)
            ? 'annotated'
            : 'none';
      sites.push({ path: relativePath, line: lineNo, kind, justification });
    }
  }
  return sites.sort((a, b) => a.line - b.line);
}

function collectSkipCensus(files, reader = workingReader) {
  const sites = [];
  for (const file of files) {
    const relativePath = rel(file);
    if (EXEMPT_FILES.has(relativePath)) continue;
    if (isExemptPath(relativePath)) continue;
    if (!SOURCE_EXTENSIONS.has(path.extname(file))) continue;
    sites.push(...scanSkipSites(relativePath, reader.read(file)));
  }
  return sites.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
}

export function unjustifiedByPath(sites) {
  const counts = new Map();
  for (const site of sites) {
    if (site.justification !== 'none') continue;
    counts.set(site.path, (counts.get(site.path) ?? 0) + 1);
  }
  return counts;
}

export function summarizeSkipCensus(sites) {
  const tally = { total: sites.length, reason: 0, annotated: 0, unjustified: 0 };
  for (const site of sites) {
    if (site.justification === 'reason') tally.reason += 1;
    else if (site.justification === 'annotated') tally.annotated += 1;
    else tally.unjustified += 1;
  }
  return tally;
}

export function validateSkipRatchet(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return [`${SKIP_RATCHET_PATH} must be a JSON object`];
  }
  if (!Array.isArray(config.debt)) {
    return [`${SKIP_RATCHET_PATH} must declare a "debt" array`];
  }
  const errors = [];
  const seen = new Set();
  for (const [index, entry] of config.debt.entries()) {
    const prefix = `${SKIP_RATCHET_PATH} debt[${index}]`;
    if (!entry || typeof entry !== 'object') {
      errors.push(`${prefix} must be an object`);
      continue;
    }
    if (typeof entry.path !== 'string' || entry.path.trim() === '') {
      errors.push(`${prefix} must name a path`);
    } else if (seen.has(entry.path)) {
      errors.push(`${prefix} duplicates path ${entry.path}`);
    } else {
      seen.add(entry.path);
    }
    if (!Number.isInteger(entry.count) || entry.count < 1) {
      errors.push(`${prefix} count must be a positive integer`);
    }
    if (typeof entry.reason !== 'string' || entry.reason.trim().length < 20) {
      errors.push(`${prefix} must record a reason of at least 20 characters`);
    }
    if (typeof entry.trackedBy !== 'string' || entry.trackedBy.trim() === '') {
      errors.push(`${prefix} must name a tracking id`);
    }
  }
  return errors;
}

export function diffSkipRatchet(actual, debt, { detectStale = true } = {}) {
  const declared = new Map();
  for (const entry of debt) {
    if (!entry || typeof entry.path !== 'string') continue;
    declared.set(entry.path, (declared.get(entry.path) ?? 0) + (entry.count ?? 0));
  }
  const violations = [];
  for (const file of [...actual.keys()].sort()) {
    const count = actual.get(file);
    const allowed = declared.get(file) ?? 0;
    if (count > allowed) {
      violations.push(
        `${file} has ${count} undeclared skipped/ignored test(s) (${allowed} declared in ${SKIP_RATCHET_PATH}), give each an inline reason, an llm-guardrail-allow: annotation, or declare it as tracked debt`,
      );
    }
  }
  if (!detectStale) return violations;
  for (const file of [...declared.keys()].sort()) {
    const allowed = declared.get(file);
    const count = actual.get(file) ?? 0;
    if (count < allowed) {
      violations.push(
        `${SKIP_RATCHET_PATH} declares ${allowed} unjustified skip(s) for ${file} but ${count} reproduce, lower the count, this list only ratchets down`,
      );
    }
  }
  return violations;
}

function collectSkipRatchetViolations(sites, { detectStale, reader = workingReader }) {
  const full = path.join(root, SKIP_RATCHET_PATH);
  if (!reader.exists(full)) return [`${SKIP_RATCHET_PATH} missing`];
  let config;
  try {
    config = JSON.parse(reader.read(full));
  } catch (error) {
    return [`${SKIP_RATCHET_PATH} invalid JSON: ${error.message}`];
  }
  const errors = validateSkipRatchet(config);
  if (errors.length > 0) return errors;
  return diffSkipRatchet(unjustifiedByPath(sites), config.debt, { detectStale });
}

function collectManifestViolations(files, reader = workingReader) {
  const violations = [];
  for (const file of files) {
    if (!MANIFEST_BASENAMES.has(path.basename(file))) continue;
    const relativePath = rel(file);
    if (path.basename(file) === 'package.json') {
      const text = reader.read(file);
      let pkg;
      try {
        pkg = JSON.parse(text);
      } catch {
        continue;
      }
      for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        const deps = pkg[section];
        if (!deps || typeof deps !== 'object') continue;
        for (const [name, version] of Object.entries(deps)) {
          if (typeof version !== 'string') continue;
          if (version === '*' || version === 'latest' || /^[xX]$/.test(version)) {
            violations.push(`${relativePath} ${section}.${name}=${version} unpinned dependency`);
          }
        }
      }
    }
  }
  return violations;
}

function collectTaxonomyViolations(reader = workingReader) {
  const violations = [];
  const full = path.join(root, TAXONOMY_PATH);
  if (!reader.exists(full)) {
    return [`${TAXONOMY_PATH} missing`];
  }
  let taxonomy;
  try {
    taxonomy = JSON.parse(reader.read(full));
  } catch (error) {
    return [`${TAXONOMY_PATH} invalid JSON: ${error.message}`];
  }
  if (
    !Array.isArray(taxonomy.highestSignalKeywords) ||
    taxonomy.highestSignalKeywords.length < 50
  ) {
    violations.push(`${TAXONOMY_PATH} highestSignalKeywords must contain at least 50 entries`);
  }
  if (!Array.isArray(taxonomy.categories) || taxonomy.categories.length < 28) {
    violations.push(`${TAXONOMY_PATH} categories must cover all 28 failure groups`);
  }
  for (const [idx, category] of (taxonomy.categories ?? []).entries()) {
    const prefix = `${TAXONOMY_PATH} categories[${idx}]`;
    if (!category.id || !category.name) violations.push(`${prefix} missing id/name`);
    if (!Array.isArray(category.keywords) || category.keywords.length === 0) {
      violations.push(`${prefix} must list keywords`);
    }
    if (!Array.isArray(category.preventWith) || category.preventWith.length === 0) {
      violations.push(`${prefix} must list prevention controls`);
    }
  }
  return violations;
}

function collectVitestDrift(files, reader = workingReader) {
  const violations = [];
  for (const file of files) {
    if (path.basename(file) !== 'package.json') continue;
    const relativePath = rel(file);
    const text = reader.read(file);
    let pkg;
    try {
      pkg = JSON.parse(text);
    } catch {
      continue;
    }
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      const deps = pkg[section];
      if (!deps || typeof deps !== 'object') continue;
      for (const name of ['vitest', '@vitest/ui', '@vitest/coverage-v8']) {
        const version = deps[name];
        if (typeof version !== 'string') continue;
        if (/^\^?3\.|^\^?4\.0\.|3\.2\.4|4\.0\.18/.test(version)) {
          violations.push(`${relativePath} ${section}.${name}=${version}`);
        }
      }
    }
  }

  const lockfile = path.join(root, 'pnpm-lock.yaml');
  if (reader.exists(lockfile)) {
    const lock = reader.read(lockfile);
    const lockPatterns = [/vitest@3\.2\.4/g, /vitest@4\.0\.18/g];
    for (const regex of lockPatterns) {
      regex.lastIndex = 0;
      let match;
      while ((match = regex.exec(lock)) !== null) {
        violations.push(`pnpm-lock.yaml:${lineForOffset(lock, match.index)} ${match[0]}`);
      }
    }
  }
  return violations;
}

export function main(argv = process.argv.slice(2)) {
  const strictMode = argv.includes('--strict');
  const changedMode = argv.includes('--changed');
  const stagedMode = argv.includes('--staged');
  const wholeTree = !changedMode && !stagedMode;

  const reader = stagedMode ? stagedReader() : workingReader;
  const discovered = stagedMode
    ? gitFiles(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRTUXB'])
    : changedMode
      ? gitFiles(['diff', '--name-only', '-z', '--diff-filter=ACMRTUXB', 'HEAD'])
      : gitFiles(['ls-files', '-c', '-o', '--exclude-standard', '-z']);

  const files = stagedMode ? discovered : discovered.filter((file) => reader.exists(file));
  const census = collectSkipCensus(files, reader);
  const tally = summarizeSkipCensus(census);

  const violations = [
    ...collectTaxonomyViolations(reader),
    ...collectPatternViolations(files, TEST_THEATER_PATTERNS, { reader }),
    ...collectPatternViolations(files, PRODUCTION_STUB_PATTERNS, { productionOnly: true, reader }),
    ...collectVitestDrift(files, reader),
    ...collectSkipRatchetViolations(census, { detectStale: wholeTree, reader }),
  ];

  if (strictMode || changedMode || stagedMode) {
    violations.push(...collectPatternViolations(files, STRICT_SOURCE_PATTERNS, { reader }));
    violations.push(
      ...collectPatternViolations(files, STRICT_PRODUCTION_PATTERNS, {
        productionOnly: true,
        reader,
      }),
    );
    violations.push(...collectManifestViolations(files, reader));
  }

  reader.assertUnchanged?.();

  console.log(
    `skip census (${stagedMode ? 'staged index' : wholeTree ? 'whole tree' : 'changed files'}): ${tally.total} skipped/ignored test site(s), ` +
      `${tally.reason} with an inline reason, ${tally.annotated} annotated, ${tally.unjustified} unjustified`,
  );

  if (violations.length > 0) {
    console.error('check:llm-failures FAIL');
    for (const violation of violations) console.error(`- ${violation}`);
    return 1;
  }

  console.log('check:llm-failures PASS');
  return 0;
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) process.exit(main());
