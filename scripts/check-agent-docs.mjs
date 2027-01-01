#!/usr/bin/env node
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { workspaceFiles } from './lib/comment-scan.mjs';

const root = process.cwd();
const errors = [];

// The previous agent-doc corpus was deleted in 0dbae4f2b at 1,482 lines across
// 17 files because nothing kept it honest. These are the properties that make
// the replacement different, enforced rather than intended.
const AGENTS = 'AGENTS.md';
const CLAUDE = 'CLAUDE.md';

// A contract nobody finishes reading is not a contract. AGENTS.md is loaded
// into every agent's context; CLAUDE.md is an adapter and must stay thin.
const MAX_LINES = { [AGENTS]: 160, [CLAUDE]: 30 };

// Rules an agent must not be able to miss, stated as substrings so a rewrite
// that drops the rule fails rather than silently weakening it.
const REQUIRED_IN_AGENTS = [
  'canonical owner',
  'working tree',
  'fails closed',
  'trust boundaries',
  'never hand-edit',
  'never edit an applied',
  'untrusted data',
  'never deploys',
  'authorship',
];

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

for (const [file, limit] of Object.entries(MAX_LINES)) {
  if (!fs.existsSync(path.join(root, file))) {
    errors.push(`${file} must exist; four shipped surfaces read it at runtime`);
    continue;
  }
  const lines = read(file).split('\n').length;
  if (lines > limit) {
    errors.push(
      `${file} is ${lines} lines, over the ${limit}-line budget; move detail into docs/ and leave a pointer`,
    );
  }
}

if (fs.existsSync(path.join(root, AGENTS))) {
  const body = read(AGENTS).toLowerCase();
  for (const rule of REQUIRED_IN_AGENTS) {
    if (!body.includes(rule.toLowerCase())) {
      errors.push(`${AGENTS} must still state the rule containing ${JSON.stringify(rule)}`);
    }
  }
}

if (fs.existsSync(path.join(root, CLAUDE))) {
  const body = read(CLAUDE);
  if (!body.includes(AGENTS)) {
    errors.push(`${CLAUDE} must point at ${AGENTS}; it is an adapter, not a second contract`);
  }
}

const KNOWN_SCOPED = new Set(['apps/web/AGENTS.md', 'apps/web/CLAUDE.md']);

function vendoredSkillPrefixes() {
  try {
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'skills-lock.json'), 'utf8'));
    const skills = lock.skills && typeof lock.skills === 'object' ? lock.skills : {};
    return Object.values(skills)
      .filter((skill) => skill?.sourceType && skill.sourceType !== 'first-party')
      .map((skill) => `${skill.path}/`);
  } catch {
    return [];
  }
}

const VENDORED_PREFIXES = vendoredSkillPrefixes();
const isVendored = (file) => VENDORED_PREFIXES.some((prefix) => file.startsWith(prefix));
const scoped = workspaceFiles()
  .filter((file) => /(?:AGENTS|CLAUDE)\.md$/.test(file))
  .filter((file) => file.includes('/') && !KNOWN_SCOPED.has(file) && !isVendored(file));

for (const file of scoped) {
  errors.push(
    `${file} is an unregistered scoped agent file; add it to KNOWN_SCOPED here with a reason, or fold its rules into ${AGENTS}`,
  );
}

// commands.json tells an agent which wrapper a command needs (AGENTS.md section 12). A command
// with no entry gets run bare, which on a small machine is the contention the wrappers prevent.
const COMMANDS = 'docs/agent-context/commands.json';
const WRAPPER_KINDS = new Set(['heavy', 'light']);

function commandKeys(node, prefix, keys) {
  for (const [key, value] of Object.entries(node)) {
    if (!prefix && key === 'wrappers') continue;
    if (prefix && typeof value === 'string') keys.push(`${prefix}${key}`);
    else if (value && typeof value === 'object' && !Array.isArray(value)) {
      commandKeys(value, `${prefix}${key}.`, keys);
    }
  }
  return keys;
}

if (fs.existsSync(path.join(root, COMMANDS))) {
  const commands = JSON.parse(read(COMMANDS));
  const wrappers = commands.wrappers ?? {};
  const keys = commandKeys(commands, '', []);
  const known = new Set(keys);
  for (const key of keys) {
    if (!WRAPPER_KINDS.has(wrappers[key])) {
      errors.push(`${COMMANDS} ${key} needs a wrappers entry of "heavy" or "light"`);
    }
  }
  for (const key of Object.keys(wrappers)) {
    if (!known.has(key)) errors.push(`${COMMANDS} wrappers names ${key}, which is not a command`);
  }
  for (const key of commands.spendsMoney ?? []) {
    if (!known.has(key))
      errors.push(`${COMMANDS} spendsMoney names ${key}, which is not a command`);
  }
}

if (errors.length > 0) {
  console.error('Agent documentation check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Agent documentation check passed (${AGENTS}, ${CLAUDE}, ${scoped.length} scoped).`);
