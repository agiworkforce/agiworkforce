#!/usr/bin/env node
/* global console */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const LOCALES_DIR = 'packages/ui/i18n/locales';
export const REFERENCE_LOCALE = 'en';

export function flattenKeys(value, prefix = '') {
  const keys = new Set();
  for (const [key, child] of Object.entries(value)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (child !== null && typeof child === 'object' && !Array.isArray(child)) {
      for (const nested of flattenKeys(child, full)) keys.add(nested);
    } else {
      keys.add(full);
    }
  }
  return keys;
}

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function pluralCategories(locale) {
  return new Set(new Intl.PluralRules(locale).resolvedOptions().pluralCategories);
}

function unexpectedKeys(localeKeys, referenceKeys, locale) {
  const categories = pluralCategories(locale);
  return [...localeKeys].filter((key) => {
    if (referenceKeys.has(key)) return false;
    const match = PLURAL_SUFFIX.exec(key);
    if (!match) return true;
    const base = key.slice(0, match.index);
    return !categories.has(match[1]) || !referenceKeys.has(`${base}_other`);
  });
}

function unusedPluralForm(key, localeKeys, locale) {
  const match = PLURAL_SUFFIX.exec(key);
  if (!match) return false;
  return (
    !pluralCategories(locale).has(match[1]) && localeKeys.has(`${key.slice(0, match.index)}_other`)
  );
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function compareLocales(localesDir) {
  const reference = path.join(localesDir, REFERENCE_LOCALE);
  const namespaces = fs
    .readdirSync(reference)
    .filter((name) => name.endsWith('.json'))
    .sort();
  const referenceKeys = new Map(
    namespaces.map((ns) => [ns, flattenKeys(readJson(path.join(reference, ns)))]),
  );
  const locales = fs
    .readdirSync(localesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== REFERENCE_LOCALE)
    .map((entry) => entry.name)
    .sort();
  const findings = [];
  for (const locale of locales) {
    for (const ns of namespaces) {
      const file = path.join(localesDir, locale, ns);
      if (!fs.existsSync(file)) {
        findings.push(`${locale}/${ns}: namespace missing`);
        continue;
      }
      let keys;
      try {
        keys = flattenKeys(readJson(file));
      } catch (error) {
        findings.push(`${locale}/${ns}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      const expected = referenceKeys.get(ns);
      const missing = [...expected].filter(
        (key) => !keys.has(key) && !unusedPluralForm(key, keys, locale),
      );
      const extra = unexpectedKeys(keys, expected, locale);
      if (missing.length > 0) findings.push(`${locale}/${ns}: missing ${missing.join(', ')}`);
      if (extra.length > 0) findings.push(`${locale}/${ns}: extra ${extra.join(', ')}`);
    }
  }
  const keyCount = [...referenceKeys.values()].reduce((sum, set) => sum + set.size, 0);
  return { locales, namespaces, keyCount, findings };
}

/** Every `namespace:group.key` an app writes out has to exist: a missing one is shown or read aloud as it is written. */
export function findUnknownKeys(localesDir, sources) {
  const reference = path.join(localesDir, REFERENCE_LOCALE);
  const keys = new Map(
    fs
      .readdirSync(reference)
      .filter((name) => name.endsWith('.json'))
      .map((ns) => [ns.slice(0, -'.json'.length), flattenKeys(readJson(path.join(reference, ns)))]),
  );
  const named = new RegExp(
    `['"\`](${[...keys.keys()].join('|')}):([A-Za-z]\\w*(?:\\.[\\w-]+)+)['"\`]`,
    'g',
  );
  const findings = [];
  let count = 0;
  for (const [file, source] of sources) {
    for (const [, ns, key] of source.matchAll(named)) {
      count += 1;
      const known = keys.get(ns);
      if (!known.has(key) && !known.has(`${key}_other`)) {
        findings.push(`${file}: ${ns}:${key} is in no locale file`);
      }
    }
  }
  return { count, findings };
}

function appSources(repoRoot) {
  return execFileSync(
    'git',
    [
      'ls-files',
      '-co',
      '--exclude-standard',
      '-z',
      '--',
      'apps/*.ts',
      'apps/*.tsx',
      'packages/*.ts',
      'packages/*.tsx',
    ],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
    .split('\0')
    .filter((file) => file && !/(?:__tests__\/|\.(?:test|spec)\.)/.test(file))
    .filter((file) => fs.existsSync(path.join(repoRoot, file)))
    .map((file) => [file, fs.readFileSync(path.join(repoRoot, file), 'utf8')]);
}

function main() {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const localesDir = path.join(repoRoot, LOCALES_DIR);
  const result = compareLocales(localesDir);
  const used = findUnknownKeys(localesDir, appSources(repoRoot));
  const findings = [...result.findings, ...used.findings];
  if (used.count === 0) findings.push('no text named by an app was read, so nothing was checked');
  if (findings.length > 0) {
    console.error('i18n parity check failed:');
    for (const finding of findings) console.error(`  ${finding}`);
    process.exit(1);
  }
  console.log(
    `i18n parity check passed (${result.locales.length} locale(s), ${result.namespaces.length} namespace(s), ${result.keyCount} key(s) each; ${used.count} named by the apps, all present).`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
