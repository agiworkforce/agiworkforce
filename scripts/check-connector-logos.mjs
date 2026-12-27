#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GIT_MAX_BUFFER } from './lib/git-output.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const SOURCE_FILE = /^(?:apps|packages)\/.+\.(?:[cm]?[jt]sx?|css|html|rs)$/;
const NOT_SHIPPED =
  /(?:^|\/)(?:__tests__|__mocks__|__fixtures__|fixtures|tests?|e2e|playwright|scripts|reference-bundles)\/|\.(?:test|spec|generated)\.|\.d\.ts$/;

/** Companies whose servers hand out the logo of another company. Their fonts are not logos. */
const LOGO_HOST =
  /https?:\/\/(?:[a-z0-9-]+\.)*(?:google\.com\/s2\/favicons|(?<!fonts\.)gstatic\.com|wikimedia\.org|slack-edge\.com|githubassets\.com|flaticon\.com|icons\.duckduckgo\.com|logo\.clearbit\.com|logo\.dev|cdn\.simpleicons\.org|cdn\.brandfetch\.io|icon\.horse)[^\s'"`)<>]*/gi;

/** Where connectors, plugins and channels are listed, no picture has the address of another server. */
const LISTS_OF_APPS =
  /(?:^|\/)(?:connectors?|cloud-connectors|plugins?|directory|settings-modal|channels?|mcp|customize)\//;
const FOREIGN_PICTURE = /https?:\/\/[^\s'"`)<>]+\.(?:svg|png|ico|gif|webp|avif|jpe?g)\b/gi;

/** The components that draw the logos name no address at all. */
const LOGO_COMPONENT = /connector-?logos?\.[cm]?[jt]sx?$/i;
const ANY_ADDRESS = /https?:\/\/[^\s'"`)<>]+/gi;

export function isShippedSource(path) {
  return SOURCE_FILE.test(path) && !NOT_SHIPPED.test(path);
}

export function foreignLogoAddresses(path, source) {
  const found = [...source.matchAll(LOGO_HOST)];
  if (LISTS_OF_APPS.test(path)) found.push(...source.matchAll(FOREIGN_PICTURE));
  if (LOGO_COMPONENT.test(path)) found.push(...source.matchAll(ANY_ADDRESS));
  const byLine = new Map();
  for (const match of found) {
    const line = source.slice(0, match.index).split('\n').length;
    if (!byLine.has(line)) byLine.set(line, match[0]);
  }
  return [...byLine].map(([line, address]) => ({ path, line, address }));
}

function shippedSources() {
  return execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', 'apps', 'packages'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  })
    .split('\0')
    .filter(isShippedSource);
}

function readIfPresent(path) {
  try {
    return readFileSync(join(REPO_ROOT, path), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sources = shippedSources();
  const failures = sources.flatMap((path) => foreignLogoAddresses(path, readIfPresent(path)));
  if (failures.length > 0) {
    console.error('check:connector-logos FAILED, a logo is loaded from another company:');
    for (const { path, line, address } of failures) console.error(`  ${path}:${line} ${address}`);
    console.error(
      'That company learns who opened the list. Use the marks of the repository, letters, or the' +
        ' routes that fetch an icon on our own server (/api/connectors/directory/icon, /api/favicon).',
    );
    process.exit(1);
  }
  console.log(
    `Connector logo check passed: ${sources.length} shipped files name no logo address of another company.`,
  );
}
