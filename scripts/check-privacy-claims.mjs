#!/usr/bin/env node
// A privacy page may only state what the code does. Each claim below names the
// sentence a page publishes and the code path that makes it true, and fails
// when either side moves without the other.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { scriptKindFor, withoutComments } from './check-security-claims.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const COOKIES_PAGE = 'apps/web/app/cookies/page.tsx';
export const CONSENT_SIGNALS = 'apps/web/lib/consent-signals.ts';
export const COOKIE_CONSENT = 'apps/web/shared/lib/cookie-consent.ts';
export const CONSENT_CENTRE = 'apps/web/app/privacy/requests/ConsentCentre.tsx';
export const STORAGE_TABLE_TEST = 'apps/web/app/cookies/device-storage-table.test.ts';

/**
 * Published copy, with JSX entities resolved and whitespace flattened, so a
 * sentence pinned here matches however the page happens to wrap it.
 */
export function publishedCopy(source) {
  return source
    .replace(/&middot;/g, '·')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/\{'\s*'\}/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * The code with comments and inert text blanked, offsets kept. An expression
 * statement that runs nothing (a bare string, `void '...'`, `'...'.length`), or
 * the plain-data value of a constant nothing in the file reads (exported or
 * not), executes nothing, so a backing file reduced to such text still
 * contains every needle and backs none of them.
 */
export function withoutInertText(source, fileName) {
  const code = withoutComments(source, fileName);
  const kind = scriptKindFor(fileName);
  if (kind === undefined) return code;
  const sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, kind);
  const uses = new Map();
  const countUses = (node) => {
    if (ts.isIdentifier(node)) uses.set(node.text, (uses.get(node.text) ?? 0) + 1);
    ts.forEachChild(node, countUses);
  };
  countUses(sourceFile);
  const out = [...code];
  const blank = (node) => {
    for (let index = node.getStart(sourceFile); index < node.end; index += 1) {
      if (out[index] !== '\n') out[index] = ' ';
    }
  };
  const isAssignment = (kind) =>
    kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
  // Whether evaluating the node can run anything: a call, construction, await,
  // assignment, update, delete, yield or tagged template. A function body is
  // not evaluated by writing it down, so it is not searched.
  const runsSomething = (node) => {
    if (
      ts.isCallExpression(node) ||
      ts.isNewExpression(node) ||
      ts.isAwaitExpression(node) ||
      ts.isTaggedTemplateExpression(node) ||
      ts.isDeleteExpression(node) ||
      ts.isYieldExpression(node) ||
      ts.isJsxElement(node) ||
      ts.isJsxSelfClosingElement(node) ||
      ts.isJsxFragment(node)
    ) {
      return true;
    }
    if (ts.isBinaryExpression(node) && isAssignment(node.operatorToken.kind)) return true;
    if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      return true;
    }
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return false;
    return ts.forEachChild(node, runsSomething) === true;
  };
  // Plain data: nothing in it runs, and it is not a function or class whose
  // body another file might call through the export.
  const isInertData = (node) =>
    node !== undefined && !ts.isFunctionLike(node) && !ts.isClassLike(node) && !runsSomething(node);
  const visit = (node) => {
    if (ts.isExpressionStatement(node) && !runsSomething(node.expression)) blank(node);
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      isInertData(node.initializer) &&
      uses.get(node.name.text) === 1
    ) {
      blank(node.initializer);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return out.join('');
}

function read(root, relative, failures) {
  const target = path.join(root, relative);
  if (!fs.existsSync(target)) {
    failures.push(`${relative} does not exist`);
    return null;
  }
  return fs.readFileSync(target, 'utf8');
}

// The sentences the cookie policy publishes about the opt-out signal, each with
// what the code must contain for that sentence to be true.
const GPC_CLAIMS = [
  {
    sentence: 'We honour Global Privacy Control',
    backing: [
      { file: CONSENT_SIGNALS, needle: 'sec-gpc', why: 'the header name is read' },
      {
        file: CONSENT_SIGNALS,
        needle: 'globalPrivacyControl',
        why: 'the browser property is read',
      },
      {
        file: COOKIE_CONSENT,
        needle: 'readBrowserGlobalPrivacyControl',
        why: 'consent resolution consults the signal',
      },
    ],
  },
  {
    sentence: 'That refusal wins over an acceptance stored in this browser',
    backing: [
      {
        file: COOKIE_CONSENT,
        needle: 'isAnalyticsLockedByOptOutSignal()) return NECESSARY_ONLY_PREFERENCES',
        why: 'the stored record is overridden on read',
      },
    ],
  },
  {
    sentence: 'the analytics switch in cookie preferences is shown off and locked',
    backing: [
      {
        file: 'apps/web/shared/components/CookieConsent.tsx',
        needle: 'disabled={optedOutBySignal}',
        why: 'the switch is locked',
      },
    ],
  },
  {
    sentence: 'the product-update list in the consent centre',
    backing: [
      {
        file: CONSENT_CENTRE,
        needle: 'isNonEssentialConsentPurpose',
        why: 'the consent centre applies the signal to non-essential purposes',
      },
    ],
  },
  {
    sentence: 'it never touches the strictly necessary cookies in the table above',
    backing: [
      {
        file: CONSENT_SIGNALS,
        needle: 'necessaryForRequest',
        why: 'only purposes that are not necessary are refused',
      },
    ],
  },
  {
    sentence:
      'Do Not Track is a separate, older header with no agreed meaning and we still do not read it',
    absent: [{ file: CONSENT_SIGNALS, needle: 'dnt' }],
  },
  {
    sentence: 'A test now derives the list from the code',
    backing: [
      {
        file: STORAGE_TABLE_TEST,
        needle: 'names, or covers by prefix, every key the app writes',
        why: 'the device-storage table is derived from the keys the app writes',
      },
    ],
  },
];

export function runPrivacyClaimsCheck(root) {
  const failures = [];

  // Credit is read from what the page renders and what the code contains: a
  // sentence in a JSX comment is not published, and a needle in a comment backs
  // nothing. The Do Not Track refusal below reads the raw file, because there a
  // mention anywhere is the conservative answer.
  const cookies = read(root, COOKIES_PAGE, failures);
  if (cookies) {
    const copy = publishedCopy(withoutComments(cookies, COOKIES_PAGE));
    for (const claim of GPC_CLAIMS) {
      if (!copy.includes(claim.sentence)) {
        failures.push(
          `${COOKIES_PAGE} no longer states "${claim.sentence}"; the page and the code path that backs it must move together`,
        );
        continue;
      }
      for (const { file, needle, why } of claim.backing ?? []) {
        const source = read(root, file, failures);
        if (source === null) continue;
        if (!withoutInertText(source, file).includes(needle)) {
          failures.push(
            `${COOKIES_PAGE} states "${claim.sentence}" but ${file} no longer shows that ${why} ("${needle}")`,
          );
        }
      }
      for (const { file, needle } of claim.absent ?? []) {
        const source = read(root, file, failures);
        if (source === null) continue;
        if (new RegExp(`\\b${needle}\\b`, 'i').test(source)) {
          failures.push(
            `${COOKIES_PAGE} says the "${needle}" signal is not read, but ${file} reads it`,
          );
        }
      }
    }
  }

  return failures;
}

function main() {
  const flag = process.argv.indexOf('--root');
  const root = flag >= 0 ? path.resolve(process.argv[flag + 1]) : repoRoot;
  const failures = runPrivacyClaimsCheck(root);
  if (failures.length > 0) {
    console.error('Privacy copy and the code it describes have come apart:\n');
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(`\n${failures.length} problem(s).`);
    process.exit(1);
  }
  console.log('check-privacy-claims: every pinned privacy sentence still matches the code.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
