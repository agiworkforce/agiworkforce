#!/usr/bin/env node

// docs/MAC_STUDIO_SETUP.md lists every program that listens, every service the product calls and
// every tool version. This finds them in the code and fails when the document misses one.

import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

import { parse } from 'yaml';

import { GIT_MAX_BUFFER } from './lib/git-output.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const DOCUMENT = 'docs/MAC_STUDIO_SETUP.md';
const COMPOSE = ['infrastructure/self-host/compose.yaml', 'docker-compose.yml'];
const DEPENDENCIES = 'apps/web/lib/config/dependency-readiness.ts';

const TEST =
  /(?:^|\/)(?:__tests__|tests?|e2e|wdio|fixtures?|benches)\/|\.(?:test|spec)\.|\/test-|-fixture\./;
const SOURCE =
  /^(?:apps|services|crates|packages|scripts|infrastructure)\/.*\.(?:ts|mjs|cjs|js|rs)$/;

/** Fixed ports a program of ours opens. A port the system picks (0) needs no row. */
const LISTENERS = [
  /\b(?:[A-Z0-9]+_)*PORT(?:_[A-Z0-9_]+)?(?::\s*(?:u16|number))?\s*=\s*(\d{4,5})\b/g,
  /\bport\w*:\s*u16,?\s*=\s*(\d{4,5})\b|default_value(?:_t)?\s*=\s*"?(?:127\.0\.0\.1:)?(\d{4,5})"?[^\n]*\n\s*(?:pub )?(?:port|bind|listen)\b/g,
  /unwrap_or_else\(\|_\| "127\.0\.0\.1:(\d{4,5})"/g,
  /\bPORT\w*'?\]?\s*(?:\?\?|\|\|)\s*'?(\d{4,5})\b/g,
];

export function portsIn(file, source) {
  const found = [];
  if (/(?:^|\/)Dockerfile$/.test(file)) {
    for (const match of source.matchAll(/^EXPOSE\s+(\d+)/gm)) found.push(match[1]);
  } else if (file.endsWith('package.json')) {
    const scripts = Object.values(JSON.parse(source).scripts ?? {}).join('\n');
    for (const match of scripts.matchAll(/(?:--port|\s-p)[= ](\d{4,5})\b/g)) found.push(match[1]);
  } else if (SOURCE.test(file) && !TEST.test(file)) {
    // A Rust file keeps its tests at its end.
    const shipped = file.endsWith('.rs') ? source.split('#[cfg(test)]')[0] : source;
    for (const pattern of LISTENERS)
      for (const match of shipped.matchAll(pattern)) found.push(match[1] ?? match[2]);
  }
  return [...new Set(found)];
}

export function composeServices(source) {
  return Object.entries(parse(source, { merge: true }).services).map(([name, service]) => ({
    name,
    ports: (service.ports ?? []).map((port) => String(port).split(':').at(-2)),
  }));
}

/** Rows of the table under a heading, as cell arrays. */
export function tableUnder(document, heading) {
  const section = document.split(new RegExp(`^#+ ${heading}$`, 'm'))[1]?.split(/^#+ /m)[0];
  if (!section) throw new Error(`${DOCUMENT} has no section "${heading}"`);
  return section
    .split('\n')
    .filter((line) => /^\|/.test(line) && !/^\|[\s:|-]+\|$/.test(line))
    .slice(1)
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
}

/** Tool, and the file and pattern that own its version. */
const VERSIONS = [
  ['Node.js', '.nvmrc', /^(\d+)/],
  ['pnpm', 'package.json', /"packageManager": "pnpm@([\d.]+)/],
  ['Rust', 'rust-toolchain.toml', /^channel = "([\d.]+)"/m],
];

export function inventoryErrors({ document, files, read }) {
  const errors = [];
  const programs = tableUnder(document, 'Every program that listens');
  const names = programs.map((row) => row[0]).join('\n');
  const ports = new Set(programs.flatMap((row) => row[1].match(/\d{2,5}/g) ?? []));
  const services = tableUnder(document, 'Every company the product calls')
    .map((row) => row.join(' '))
    .join('\n');

  for (const file of COMPOSE) {
    for (const service of composeServices(read(file))) {
      if (!names.includes(`\`${service.name}\``))
        errors.push(`${file} starts ${service.name}, which has no row`);
      for (const port of service.ports)
        if (!ports.has(port))
          errors.push(`${file} opens ${port} for ${service.name}, which has no row`);
    }
  }
  for (const directory of new Set(
    files.map((file) => /^services\/([^/]+)\//.exec(file)?.[1]).filter(Boolean),
  )) {
    if (!names.includes(`services/${directory}`)) errors.push(`services/${directory} has no row`);
  }
  for (const file of files) {
    if (!SOURCE.test(file) && !/(?:^|\/)(?:Dockerfile|package\.json)$/.test(file)) continue;
    if (/^(?:cookbook|examples|tools)\//.test(file)) continue;
    for (const port of portsIn(file, read(file)))
      if (!ports.has(port))
        errors.push(`${file} listens on or defaults to ${port}, which has no row`);
  }
  for (const [, label] of read(DEPENDENCIES).matchAll(/^\s+id: '([a-z_0-9]+)',$/gm)) {
    if (!services.includes(`\`${label}\``))
      errors.push(`${DEPENDENCIES} depends on ${label}, which has no row`);
  }
  const jobs = JSON.parse(read('vercel.json')).crons.length;
  if (!document.includes(`${jobs} scheduled jobs`))
    errors.push(`vercel.json has ${jobs} scheduled jobs, and the document says another number`);
  const versions = tableUnder(document, 'Versions');
  for (const [tool, file, pattern] of VERSIONS) {
    const wanted = pattern.exec(read(file))?.[1];
    const row = versions.find((cells) => cells[0] === tool);
    if (!wanted || !row || !row[1].includes(wanted) || !row[2].includes(file))
      errors.push(`${tool} is ${wanted} in ${file}, and the version table says otherwise`);
  }
  return errors;
}

export function trackedFiles(root = ROOT) {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  })
    .split('\n')
    .filter(Boolean);
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const read = (file) => {
    try {
      return readFileSync(path.join(ROOT, file), 'utf8');
    } catch {
      return '';
    }
  };
  const files = trackedFiles();
  if (process.argv.includes('--list')) {
    for (const file of files)
      for (const port of portsIn(file, read(file) || '{}')) console.log(port, file);
    process.exit(0);
  }
  const errors = inventoryErrors({ document: read(DOCUMENT), files, read });
  if (errors.length > 0) {
    console.error(
      `${DOCUMENT} misses something the code has:\n${errors.map((error) => `- ${error}`).join('\n')}`,
    );
    process.exit(1);
  }
  console.log(`check-service-inventory: OK (${files.length} files)`);
}
