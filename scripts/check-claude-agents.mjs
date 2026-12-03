#!/usr/bin/env node
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

// Claude Code loads every Markdown file under .claude/agents/ (recursively) as a subagent, keyed by
// its `name`, ignores unknown frontmatter silently, and keeps only one of two files that share a
// name. `claude plugin validate` accepts a name with a colon, an unknown colour and duplicate names,
// so a typo here degrades delegation without any error. Field list and values:
// https://code.claude.com/docs/en/sub-agents (checked 2026-12-03).
export const AGENTS_DIR = '.claude/agents';
export const SKILLS_DIR = '.agents/skills';
export const CLAUDE_SKILLS_DIR = '.claude/skills';

export const ALLOWED_KEYS = new Set([
  'name',
  'description',
  'tools',
  'disallowedTools',
  'model',
  'effort',
  'skills',
  'mcpServers',
  'hooks',
  'memory',
  'background',
  'isolation',
  'color',
  'maxTurns',
  'initialPrompt',
  'omitClaudeMd',
  'autoCompactWindow',
  'experimental',
]);
// Documented, but refused here: a subagent never widens or narrows the session's permission mode.
export const REFUSED_KEYS = new Map([
  [
    'permissionMode',
    'agents inherit the session permission mode; set it per session, not per agent',
  ],
]);
// Family aliases only: a full model ID would be a literal the model registry owns (AGENTS.md section 4).
export const MODELS = new Set(['haiku', 'sonnet', 'opus', 'fable', 'inherit']);
export const EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
export const COLORS = new Set([
  'red',
  'blue',
  'green',
  'yellow',
  'purple',
  'orange',
  'pink',
  'cyan',
]);
export const CACHE_TTLS = new Set(['5m', '1h']);
export const BUILT_IN_NAMES = new Set([
  'general-purpose',
  'explore',
  'plan',
  'statusline-setup',
  'claude-code-guide',
  'web-fetch',
]);
// A project agent with a built-in name replaces the built-in on purpose; anything else is a clash.
export const INTENTIONAL_OVERRIDES = new Map([
  ['Explore', 'replaces the built-in search agent with a Haiku profile (CLAUDE.md, Delegation)'],
]);
export const NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const COORDINATION_TOOLS = ['Agent', 'Workflow'];
export const MAX_DESCRIPTION = 400;
// Every description is loaded into every session, so the roster's routing text has a budget.
export const MAX_TOTAL_DESCRIPTION = 12000;

function unquote(value) {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function inlineList(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(',')
      .map((item) => unquote(item))
      .filter(Boolean);
  }
  return null;
}

/**
 * Reads the frontmatter subset agent files use: scalars, inline or block lists, and one level of
 * nested map. Anything it cannot read is reported rather than guessed.
 */
export function parseFrontmatter(text) {
  const lines = text.split('\n');
  if (lines[0]?.trim() !== '---') return { error: 'does not start with a --- frontmatter block' };
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  if (end < 0) return { error: 'frontmatter block is not closed with ---' };
  const data = {};
  let listKey = null;
  let mapKey = null;
  for (let index = 1; index < end; index += 1) {
    const line = lines[index];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indented = /^\s+/.test(line);
    if (indented && listKey && /^\s+-\s+/.test(line)) {
      data[listKey].push(unquote(line.replace(/^\s+-\s+/, '')));
      continue;
    }
    if (indented && mapKey) {
      const nested = /^\s+([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
      if (!nested) return { error: `line ${index + 1} is not a key: value pair` };
      data[mapKey][nested[1]] = unquote(nested[2]);
      continue;
    }
    if (indented) return { error: `line ${index + 1} is indented under a scalar` };
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!pair) return { error: `line ${index + 1} is not a key: value pair` };
    const [, key, raw] = pair;
    listKey = null;
    mapKey = null;
    if (Object.hasOwn(data, key)) return { error: `key ${key} appears twice` };
    if (raw.trim() === '') {
      const next = lines[index + 1] ?? '';
      if (/^\s+-\s+/.test(next)) {
        data[key] = [];
        listKey = key;
      } else {
        data[key] = {};
        mapKey = key;
      }
      continue;
    }
    data[key] = inlineList(raw) ?? unquote(raw);
  }
  return { data, body: lines.slice(end + 1).join('\n') };
}

function listOf(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * @param {Array<{file: string, text: string}>} agents
 * @param {{skillExists: (name: string) => boolean, skillLinked: (name: string) => boolean}} env
 */
export function checkAgents(agents, env) {
  const errors = [];
  const names = new Map();
  let totalDescription = 0;
  for (const { file, text } of agents) {
    const where = (message) => errors.push(`${file}: ${message}`);
    if (!file.endsWith('.md')) {
      where('only agent definitions (.md) belong under .claude/agents');
      continue;
    }
    const parsed = parseFrontmatter(text);
    if (parsed.error) {
      where(`${parsed.error}; Claude Code would skip or misread this file`);
      continue;
    }
    const { data, body } = parsed;
    for (const key of Object.keys(data)) {
      if (REFUSED_KEYS.has(key)) where(`${key} is not allowed: ${REFUSED_KEYS.get(key)}`);
      else if (!ALLOWED_KEYS.has(key))
        where(`unknown field ${key} (Claude Code ignores it silently)`);
    }
    const name = typeof data.name === 'string' ? data.name : '';
    if (!name) where('name is required');
    else if (INTENTIONAL_OVERRIDES.has(name)) {
      // Allowed by name; still checked for uniqueness below.
    } else if (!NAME.test(name))
      where(`name ${JSON.stringify(name)} must be lowercase words joined by hyphens`);
    else if (BUILT_IN_NAMES.has(name.toLowerCase()))
      where(`name ${name} collides with a built-in agent`);
    if (name) {
      const key = name.toLowerCase();
      if (names.has(key))
        where(`name ${name} is also used by ${names.get(key)}; only one would load`);
      else names.set(key, file);
    }
    const description = typeof data.description === 'string' ? data.description : '';
    if (!description) where('description is required; the main session routes on it');
    else if (description.length > MAX_DESCRIPTION) {
      where(
        `description is ${description.length} characters, over ${MAX_DESCRIPTION}; it loads in every session`,
      );
    }
    totalDescription += description.length;
    if (data.model !== undefined && !MODELS.has(data.model)) {
      where(`model ${JSON.stringify(data.model)} must be one of ${[...MODELS].join(', ')}`);
    }
    if (data.effort !== undefined && !EFFORTS.has(data.effort)) {
      where(`effort ${JSON.stringify(data.effort)} must be one of ${[...EFFORTS].join(', ')}`);
    }
    if (data.color !== undefined && !COLORS.has(data.color)) {
      where(`color ${JSON.stringify(data.color)} must be one of ${[...COLORS].join(', ')}`);
    }
    if (data.experimental !== undefined) {
      const experimental = typeof data.experimental === 'object' ? data.experimental : {};
      for (const [key, value] of Object.entries(experimental)) {
        if (key !== 'cacheTtl') where(`experimental.${key} is not a documented field`);
        else if (!CACHE_TTLS.has(value)) where(`experimental.cacheTtl must be 5m or 1h`);
      }
    }
    const tools = listOf(data.tools);
    const disallowed = listOf(data.disallowedTools);
    if (tools.length > 0) {
      for (const tool of COORDINATION_TOOLS) {
        if (tools.includes(tool))
          where(`tools must not include ${tool}; the main session is the only coordinator`);
      }
    } else {
      for (const tool of COORDINATION_TOOLS) {
        if (!disallowed.includes(tool)) {
          where(
            `without a tools allowlist, disallowedTools must include ${tool}; nesting is on by default`,
          );
        }
      }
    }
    for (const skill of listOf(data.skills)) {
      if (!env.skillExists(skill)) where(`skill ${skill} has no ${SKILLS_DIR}/${skill}/SKILL.md`);
      else if (!env.skillLinked(skill))
        where(`skill ${skill} is not linked from ${CLAUDE_SKILLS_DIR}/${skill}`);
    }
    if (!body.trim()) where('has no instructions after the frontmatter');
  }
  if (totalDescription > MAX_TOTAL_DESCRIPTION) {
    errors.push(
      `${AGENTS_DIR}: descriptions total ${totalDescription} characters, over ${MAX_TOTAL_DESCRIPTION}; every session loads them`,
    );
  }
  return { errors, count: agents.length, totalDescription };
}

export function readAgents(root) {
  const base = path.join(root, AGENTS_DIR);
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else
        found.push({
          file: path.relative(root, full).split(path.sep).join('/'),
          text: fs.readFileSync(full, 'utf8'),
        });
    }
  };
  if (fs.existsSync(base)) walk(base);
  return found.sort((a, b) => a.file.localeCompare(b.file));
}

export function repoEnv(root) {
  return {
    skillExists: (name) => fs.existsSync(path.join(root, SKILLS_DIR, name, 'SKILL.md')),
    skillLinked: (name) => {
      try {
        return (
          fs.realpathSync(path.join(root, CLAUDE_SKILLS_DIR, name)) ===
          fs.realpathSync(path.join(root, SKILLS_DIR, name))
        );
      } catch {
        return false;
      }
    },
  };
}

function main() {
  const root = process.cwd();
  const { errors, count, totalDescription } = checkAgents(readAgents(root), repoEnv(root));
  if (errors.length > 0) {
    console.error('Claude agent check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log(
    `Claude agent check passed: ${count} agents, unique names, documented fields, ${totalDescription} description characters.`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
