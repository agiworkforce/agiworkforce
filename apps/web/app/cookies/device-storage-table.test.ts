import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { SESSION_RECOVERY_STORAGE_KEY } from '@/app/session-expired/SessionRecovery';
import {
  AGE_CHECK_STORAGE_KEY,
  MARKETING_EMAIL_ATTEMPT_STORAGE_KEY,
  MARKETING_EMAIL_CHOICE_STORAGE_KEY,
  TERMS_GATE_STORAGE_KEY,
} from '@/app/signup/signupAttemptMarkers';

const webRoot = resolve(__dirname, '../..');
const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  'dist',
  'build',
  'out',
  'coverage',
  'e2e',
  'test-results',
  'public',
]);

type StorageArea = 'Local storage' | 'Session storage';

const STORE_OF_API: Readonly<Record<string, StorageArea>> = {
  localStorage: 'Local storage',
  sessionStorage: 'Session storage',
};

// Keys the table names outright, with the store each row says they live in.
// The key cell is a comma-separated list where one row covers several keys of
// the same kind.
function declaredStores(): Map<string, string> {
  const page = readFileSync(join(webRoot, 'app/cookies/page.tsx'), 'utf8');
  const table = page.slice(page.indexOf('const STORAGE'), page.indexOf('function cookieRows'));
  const stores = new Map<string, string>();
  for (const match of table.matchAll(/^\s{4}key: '([^']+)',\n\s{4}store: '([^']+)',$/gm)) {
    const [, cell, store] = match;
    if (!cell || !store) continue;
    for (const key of cell.split(',')) stores.set(key.trim(), store);
  }
  return stores;
}

function declaredKeys(): Set<string> {
  return new Set(declaredStores().keys());
}

function sourceFiles(): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      if (SKIP_DIRS.has(entry) || entry.startsWith('.')) continue;
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry)) continue;
      if (/\.test\.tsx?$/.test(entry) || full.includes('__tests__') || full.includes('__mocks__')) {
        continue;
      }
      files.push(full);
    }
  };
  walk(webRoot);
  return files;
}

/** Every module-level `const NAME = 'literal'` in the app, so a key held in one
 * module and written in another still resolves to the string the browser sees.
 * Class members and indented locals are skipped: a field such as an error's
 * `name` would otherwise shadow a storage-adapter parameter of the same name. */
function constantValues(files: readonly string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(
      /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?=\s*'([^'\n]+)'/gm,
    )) {
      const [, name, value] = match;
      if (name && value !== undefined) values.set(name, value);
    }
  }
  return values;
}

function writtenKeys(
  files: readonly string[],
  values: ReadonlyMap<string, string>,
): { key: string; file: string; store: StorageArea }[] {
  const written: { key: string; file: string; store: StorageArea }[] = [];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(
      /(localStorage|sessionStorage)\s*\.setItem\(\s*([^,\n]+?)\s*,/g,
    )) {
      const [, api, argument] = match;
      const store = api ? STORE_OF_API[api] : undefined;
      if (!argument || !store) continue;
      const literal = /^'([^']+)'$/.exec(argument)?.[1];
      const key = literal ?? values.get(argument);
      if (key) written.push({ key, file: file.slice(webRoot.length + 1), store });
    }
  }
  return written;
}

const PREFIXED = /^(agi|agiworkforce)[-_.:]/;

function storageEntries(): Map<string, string>[] {
  const source = readFileSync(join(webRoot, 'app/cookies/page.tsx'), 'utf8');
  const parsed = ts.createSourceFile(
    'page.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declarations = parsed.statements.flatMap((statement) =>
    ts.isVariableStatement(statement) ? [...statement.declarationList.declarations] : [],
  );
  const table = declarations.find((declaration) => declaration.name.getText(parsed) === 'STORAGE');
  if (!table?.initializer || !ts.isArrayLiteralExpression(table.initializer)) {
    throw new Error('The rendered device-storage table is unavailable');
  }
  expect(source).toContain('rows={storageRows(STORAGE)}');
  return table.initializer.elements.map((row) => {
    if (!ts.isObjectLiteralExpression(row)) throw new Error('Unmeasured storage row');
    return new Map(
      row.properties.map((property) => {
        if (!ts.isPropertyAssignment(property)) throw new Error('Unmeasured storage field');
        return [property.name.getText(parsed), property.initializer.getText(parsed)] as const;
      }),
    );
  });
}

describe('the device-storage table on /cookies', () => {
  const files = sourceFiles();
  const values = constantValues(files);
  const written = writtenKeys(files, values);

  it('finds the keys the app actually writes, rather than proving nothing', () => {
    expect(written.length).toBeGreaterThan(10);
    expect(written.map((entry) => entry.key)).toContain('cookie-consent');
  });

  // The last row of the table accounts for the remainder by the prefix they
  // share, so a key is covered either by name or by that prefix. A key with
  // neither is one the page does not disclose.
  it('names, or covers by prefix, every key the app writes', () => {
    const declared = declaredKeys();
    const undisclosed = written
      .filter((entry) => !declared.has(entry.key) && !PREFIXED.test(entry.key))
      .map((entry) => `${entry.key} (${entry.file})`);

    expect([...new Set(undisclosed)].sort()).toEqual([]);
  });

  it('names every key that keeps what a person typed, and never calls the rest free of personal data', () => {
    const declared = declaredKeys();
    const typed: Readonly<Record<string, string>> = {
      'agi-composer-draft': 'features/chat/components/Composer/composer-draft-storage.ts',
      'agi.support.draft': 'features/support/components/MessengerComposer.tsx',
      'agi.support-desk.draft': 'features/support-desk/lib/use-desk-draft.ts',
      'agi:schedule-draft': 'features/schedules/components/schedule-from-turn.ts',
      'agi.project.pendingHandoff.v1': 'features/projects/lib/project-chat-handoff.ts',
      'agi:mcp-context-pending': 'features/connectors/lib/mcp-context-selection.ts',
    };
    for (const [key, file] of Object.entries(typed)) {
      expect(
        readFileSync(join(webRoot, file), 'utf8'),
        `${file} no longer writes ${key}`,
      ).toContain(key);
      expect(declared.has(key), `${key} holds typed text and has no row`).toBe(true);
    }
    const rest = storageEntries().at(-1)?.get('holds') ?? '';
    expect(rest).toContain('nothing you wrote');
    expect(rest).not.toMatch(/no personal data/i);
  });

  it('names the store a named key is actually written to', () => {
    const declared = declaredStores();
    const misfiled = written
      .filter((entry) => declared.has(entry.key) && declared.get(entry.key) !== entry.store)
      .map(
        (entry) =>
          `${entry.key}: table says ${declared.get(entry.key)}, ${entry.file} writes ${entry.store}`,
      );

    expect([...new Set(misfiled)].sort()).toEqual([]);
  });

  it('keeps the prefix claim true, so the sign-out sweep can find them all', () => {
    const declared = declaredKeys();
    for (const entry of written) {
      expect(
        declared.has(entry.key) || PREFIXED.test(entry.key),
        `${entry.key} written by ${entry.file}`,
      ).toBe(true);
    }
  });

  it('gives a row of its own to each key that a sign-out keeps', () => {
    const kept = written.filter(
      (entry) => entry.store === 'Local storage' && entry.key.startsWith('agi.notice.'),
    );
    expect(kept.map((entry) => entry.key)).toContain('agi.notice.ended-session');
    for (const { key } of kept) {
      const row = storageEntries().find((entry) => entry.get('key') === `'${key}'`);
      expect(row?.get('clearedBy'), `${key} has no row`).toMatch(/signing out does not remove it/i);
    }
  });

  it('discloses the one sign-up marker in local storage instead of treating tab closure as cleanup', () => {
    const entries = storageEntries();
    const local = entries.filter((entry) => entry.get('key') === 'TERMS_GATE_STORAGE_KEY');
    expect(local).toHaveLength(1);
    expect(local[0]?.get('store')).toBe("'Local storage'");
    expect(local[0]?.get('clearedBy')).not.toMatch(/closing the tab/i);

    const markers = readFileSync(join(webRoot, 'app/signup/signupAttemptMarkers.ts'), 'utf8');
    expect(markers).toContain('window.localStorage.setItem(TERMS_GATE_STORAGE_KEY,');
    expect(PREFIXED.test(TERMS_GATE_STORAGE_KEY)).toBe(true);
  });

  it('lists no key the sign-up screens only clear as leftovers', () => {
    const files = sourceFiles();
    const writtenKeyNames = new Set(writtenKeys(files, constantValues(files)).map((e) => e.key));
    const page = readFileSync(join(webRoot, 'app/cookies/page.tsx'), 'utf8');
    for (const [name, key] of [
      ['AGE_CHECK_STORAGE_KEY', AGE_CHECK_STORAGE_KEY],
      ['MARKETING_EMAIL_CHOICE_STORAGE_KEY', MARKETING_EMAIL_CHOICE_STORAGE_KEY],
      ['MARKETING_EMAIL_ATTEMPT_STORAGE_KEY', MARKETING_EMAIL_ATTEMPT_STORAGE_KEY],
    ] as const) {
      expect(writtenKeyNames.has(key), `${key} is written again`).toBe(false);
      expect(page).not.toContain(name);
      expect(page).not.toContain(key);
    }
  });

  it('lists no key the removed Free plan notices used to write', () => {
    const files = sourceFiles();
    const writtenKeyNames = writtenKeys(files, constantValues(files)).map((e) => e.key);
    const page = readFileSync(join(webRoot, 'app/cookies/page.tsx'), 'utf8');
    for (const key of ['agi.notice.free-plan-training', 'agi.notice.free-model-promotion']) {
      expect(
        writtenKeyNames.some((written) => written.startsWith(key)),
        `${key} is written again`,
      ).toBe(false);
      expect(page).not.toContain(key);
    }
    for (const notice of ['FreePlanTrainingNotice.tsx', 'FreeModelPromotionNotice.tsx']) {
      expect(page).not.toContain(notice);
    }
  });

  it('discloses the session recovery attempt in session storage, as the page that writes it names it', () => {
    const entries = storageEntries();
    const session = entries.filter(
      (entry) => entry.get('key') === `'${SESSION_RECOVERY_STORAGE_KEY}'`,
    );
    expect(session).toHaveLength(1);
    expect(session[0]?.get('store')).toBe("'Session storage'");
    expect(session[0]?.get('holds')).toMatch(/address within this site/i);
    expect(session[0]?.get('holds')).toMatch(/not sent to us/i);
    const recovery = readFileSync(join(webRoot, 'app/session-expired/SessionRecovery.tsx'), 'utf8');
    expect(recovery).toMatch(/window\.sessionStorage\.setItem\(\s*SESSION_RECOVERY_STORAGE_KEY,/);
  });
});
