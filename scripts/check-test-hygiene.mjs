#!/usr/bin/env node
/**
 * Two ways a suite reports green without measuring anything: one focused test
 * that silently skips its file, and a retry that runs a flaky test until it
 * passes. Skips are counted by check-llm-failure-guardrails; empty and
 * vacuous tests by check-test-integrity. The security scan has the same fault: Semgrep skips what
 * its parser cannot read, up to the rest of the file, and then its gate refuses the whole scan. So
 * every TypeScript and shell file is held to the forms it reads. Each rule below was seen to fail
 * in Semgrep 1.178.0 and its replacement to pass; a trivial local rule does not show the errors,
 * the packs CI names do.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { GIT_MAX_BUFFER } from './lib/git-output.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BASELINE_PATH = 'scripts/config/test-hygiene.json';
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  'dist',
  'build',
  'out',
  'target',
  'coverage',
  'test-results',
  'playwright-report',
]);
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const CONFIG_FILE = /(?:playwright|vitest|jest)[.\w-]*\.config\.[cm]?[jt]s$/;
const SHELL_FILE = /\.(?:ba)?sh$/;
const SCANNED_FILE = /\.(?:[cm]?tsx?|(?:ba)?sh)$/;
const MIN_REASON = 60;

const FOCUSED = [
  { regex: /\b(?:describe|it|test|suite|context)\s*\.\s*only\s*\(/g, label: 'a focused test' },
  { regex: /\bf(?:describe|it)\s*\(/g, label: 'a focused test' },
];

const SUITE_RETRY = [
  { regex: /\.\s*configure\s*\(\s*\{[^}]*\bretries\s*:\s*([1-9]\d*)/g, label: 'suite retries' },
  { regex: /\bthis\s*\.\s*retries\s*\(\s*([1-9]\d*)/g, label: 'suite retries' },
];

const NAME_THE_IMPORT = "name it first (type XModule = typeof import('x')) and pass XModule";
const SCANNER_UNPARSEABLE_TYPESCRIPT = [
  {
    regex: /<\s*typeof\s+import\s*\([^)]*\)\s*>\s*\(\s*\)/g,
    label: 'an inline `typeof import()` type argument on an empty call',
    fix: NAME_THE_IMPORT,
  },
  {
    regex: /<\s*typeof\s+import\s*\([^)]*\)\s*>\s*\([^()]*,\s*\)/g,
    label: 'an inline `typeof import()` type argument on a call with a trailing comma',
    fix: NAME_THE_IMPORT,
  },
];
// Read with strings blanked, where the same words are text and not code.
const SCANNER_UNPARSEABLE_NAMES = [
  {
    regex: /\b(?:const|let|var)\s+using\b|\(\s*using\s*(?:\?\s*)?:|[(,]\s*using\s*[,)]/g,
    label: 'a variable called `using`',
    fix: 'give it another name; a `using x = ...` declaration is read',
  },
  {
    regex: /(?:[=(,:[?&|!;{}]|\breturn)\s*\/<!--[^\n]*\//g,
    label: 'a regular expression that begins with an html comment sign',
    fix: 'write it as <!-{2}',
  },
];

const SHELL_WORD = String.raw`(?:"(?:[^"\\\n]|\\.)*"|'[^'\n]*'|\$\([^()\n]*\)|(?!\$\()[^\s"'])+`;
const SHELL_COMMAND = String.raw`(?:^|[;&|{(]|\b(?:if|elif|while|until|then|do|else)\b)[ \t]*`;
const SCANNER_UNPARSEABLE_SHELL = [
  {
    regex: new RegExp(`${SHELL_COMMAND}case[ \\t]+${SHELL_WORD}[ \\t]+in[ \\t]+[^\\s#]`, 'gm'),
    label: 'a pattern on the line of its `case ... in`',
    fix: 'begin the first pattern on a line of its own',
  },
  {
    regex: new RegExp(`${SHELL_COMMAND}![ \\t]+[A-Za-z_]\\w*=${SHELL_WORD}[ \\t]*&&`, 'gm'),
    label: 'a negated assignment before `&&`',
    fix: 'write if name=$(...); then :; elif ...',
  },
];

const CONFIG_RETRY = /(^|[^.\w])retries\s*:\s*([^,\n}]+)/g;

function walk(root, relative, out) {
  const absolute = path.join(root, relative);
  if (!fs.existsSync(absolute)) return out;
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true }).sort()) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const next = relative === '.' ? entry.name : path.join(relative, entry.name);
    if (entry.isDirectory()) walk(root, next, out);
    else out.push(next);
  }
  return out;
}

function productFiles(root) {
  if (!fs.existsSync(path.join(root, '.git'))) return walk(root, '.', []);
  return execFileSync('git', ['ls-files', '-c', '-o', '--exclude-standard', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  })
    .split('\0')
    .filter(Boolean);
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

/**
 * A comment or a string can hold the same words as the code. Blank both before
 * matching so a test about retries is not read as a test that retries.
 */
export function maskNonCode(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (match, prefix) => prefix + ' '.repeat(match.length - 1))
    .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, (literal) => literal.replace(/[^\n]/g, ' '));
}

export function testFiles(root) {
  return productFiles(root).filter((relative) => TEST_FILE.test(path.basename(relative)));
}

/** What the scan reads in full or not at all. A deleted file is still listed until it is staged. */
export function scannedFiles(root) {
  return productFiles(root).filter(
    (relative) =>
      (SCANNED_FILE.test(relative) || TEST_FILE.test(path.basename(relative))) &&
      fs.existsSync(path.join(root, relative)),
  );
}

export function configFiles(root) {
  return productFiles(root).filter((relative) => CONFIG_FILE.test(path.basename(relative)));
}

function matchesOf(code, rules) {
  const found = [];
  for (const { regex, label, fix } of rules) {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(code)) !== null) {
      found.push({ line: lineOf(code, match.index), label, fix });
    }
  }
  return found;
}

function scan(source, rules) {
  return matchesOf(maskNonCode(source), rules);
}

export function focusedTests(source) {
  return scan(source, FOCUSED);
}

export function scannerUnparseable(source, relative = 'a.test.ts') {
  if (SHELL_FILE.test(relative)) {
    const code = source.replace(/^[ \t]*#[^\n]*/gm, (line) => ' '.repeat(line.length));
    return matchesOf(code, SCANNER_UNPARSEABLE_SHELL);
  }
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (match, prefix) => prefix + ' '.repeat(match.length - 1));
  return [
    ...matchesOf(code, SCANNER_UNPARSEABLE_TYPESCRIPT),
    ...matchesOf(maskNonCode(source), SCANNER_UNPARSEABLE_NAMES),
  ];
}

export function suiteRetries(source) {
  return scan(source, SUITE_RETRY);
}

/**
 * A runner-level retry count is a policy, not a defect, but it decides whether
 * a flaky test can stay a release gate, so it has to be stated on purpose.
 */
export function configRetries(source) {
  const masked = maskNonCode(source);
  const found = [];
  CONFIG_RETRY.lastIndex = 0;
  let match;
  while ((match = CONFIG_RETRY.exec(masked)) !== null) {
    const value = match[2].trim();
    if (/^0$/.test(value)) continue;
    found.push({
      line: lineOf(masked, match.index),
      value: source.slice(match.index, CONFIG_RETRY.lastIndex).trim(),
    });
  }
  return found;
}

function loadBaseline(root) {
  const absolute = path.join(root, BASELINE_PATH);
  if (!fs.existsSync(absolute)) return {};
  return JSON.parse(fs.readFileSync(absolute, 'utf8'));
}

function reconcile({ declared, found, failures, key }) {
  const seen = new Set();
  for (const finding of found) {
    const entry = declared.get(finding.id);
    if (entry === undefined) continue;
    seen.add(finding.id);
    if ((entry.reason ?? '').trim().length < MIN_REASON) {
      failures.push(`${BASELINE_PATH}: ${key} entry '${finding.id}' needs a reason, not a label`);
    }
  }
  for (const id of declared.keys()) {
    if (!seen.has(id)) {
      failures.push(`${BASELINE_PATH}: ${key} entry '${id}' matches nothing now; delete it`);
    }
  }
  return found.filter((finding) => !declared.has(finding.id));
}

export function checkTestHygiene(root = REPO_ROOT) {
  const failures = [];
  const baseline = loadBaseline(root);
  const files = testFiles(root);
  if (files.length === 0) {
    failures.push('no test file found; the walk would be empty');
    return { failures, files: 0, configs: 0 };
  }

  const focused = [];
  const retried = [];
  const unparseable = [];
  for (const relative of files) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8');
    for (const finding of focusedTests(source)) {
      focused.push({ ...finding, id: `${relative}:${finding.line}` });
    }
    for (const finding of suiteRetries(source)) {
      retried.push({ ...finding, id: `${relative}:${finding.line}`, file: relative });
    }
  }

  for (const relative of scannedFiles(root)) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8');
    for (const finding of scannerUnparseable(source, relative)) {
      unparseable.push({ ...finding, id: `${relative}:${finding.line}` });
    }
  }

  for (const finding of focused) {
    failures.push(
      `${finding.id} is ${finding.label}; every other test in that file stops running and the suite still reports green`,
    );
  }

  for (const finding of unparseable) {
    failures.push(`${finding.id} has ${finding.label}, which Semgrep cannot parse; ${finding.fix}`);
  }

  const declaredRetries = new Map((baseline.retries ?? []).map((entry) => [entry.id, entry]));
  const configs = configFiles(root);
  for (const relative of configs) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8');
    for (const finding of configRetries(source)) {
      retried.push({ ...finding, id: `${relative}:${finding.line}`, file: relative });
    }
  }

  for (const finding of reconcile({
    declared: declaredRetries,
    found: retried,
    failures,
    key: 'retries',
  })) {
    failures.push(
      `${finding.id} retries a failing test until it passes, which turns a flake into a green gate; declare it with a reason or remove it`,
    );
  }

  return { failures, files: files.length, configs: configs.length, retries: retried.length };
}

function main() {
  const { failures, files, configs, retries } = checkTestHygiene(process.cwd());
  if (failures.length > 0) {
    console.error('Test hygiene:\n');
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(`\n${failures.length} finding(s).`);
    process.exit(1);
  }
  console.log(
    `check-test-hygiene: ${files} test file(s), no focused test, ${retries} declared retry policy(ies) over ${configs} runner config(s).`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
